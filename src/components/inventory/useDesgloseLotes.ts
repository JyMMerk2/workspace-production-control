import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  SheetRowItem,
  LoteActivo,
  UserColorTheme,
  DesgloseFilterTab,
  USER_COLOR_PALETTE,
  LOTES_CACHE_KEY,
  LOTES_BAR_POS_KEY,
} from './desgloseTypes';
import {
  broadcastSyncMessage,
  getInitials,
  parseLoteTarget,
  updateSheetRowGAS,
} from './desgloseHelpers';
import { ParsedLoteActivo } from './DesgloseLotesBar';

interface UseDesgloseLotesParams {
  authenticatedUser?: string;
  items: SheetRowItem[];
  filterStatus: DesgloseFilterTab;
  searchTerm: string;
  pageSize: number;
  currentPage: number;
  serverVersionRef: React.MutableRefObject<string>;
  rowRefs: React.MutableRefObject<Record<number, HTMLTableRowElement | null>>;
  setFilterStatus: React.Dispatch<React.SetStateAction<DesgloseFilterTab>>;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  setHighlightedRowNum: React.Dispatch<React.SetStateAction<number | null>>;
  setNotification: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; text: string } | null>
  >;
  onVersionUpdated?: (version: string) => void;
}

const getStableUserTheme = (userKey: string): UserColorTheme => {
  let hash = 0;
  for (let i = 0; i < userKey.length; i++) {
    hash = (hash * 31 + userKey.charCodeAt(i)) >>> 0;
  }
  return USER_COLOR_PALETTE[hash % USER_COLOR_PALETTE.length];
};

const matchesStyleQuery = (row: SheetRowItem, styleQuery: string): boolean => {
  const q = styleQuery.trim().toUpperCase();
  if (!q) return false;
  const codigo = (row.codigo || '').trim().toUpperCase();
  const item = (row.item || '').trim().toUpperCase();
  return codigo.includes(q) || item.includes(q);
};

const matchesCurrentTab = (
  row: SheetRowItem,
  filterStatus: DesgloseFilterTab,
  duplicateRowNumbers?: Set<number>
): boolean => {
  if (filterStatus === 'DUPLICADOS') {
    return duplicateRowNumbers ? duplicateRowNumbers.has(row.rowNumber) : true;
  }
  if (filterStatus === 'SOLO_NETSUITE') return Boolean(row.soloEnNetSuite);
  if (row.soloEnNetSuite) return false;
  if (filterStatus === 'PENDIENTE') return !row.validado && !row.candado;
  if (filterStatus === 'OK')
    return row.validado && !row.candado && !row.enRevision && !row.cantidadActualizada;
  if (filterStatus === 'ACTUALIZADA') return row.cantidadActualizada && !row.enRevision;
  if (filterStatus === 'REVISION') return Boolean(row.enRevision);
  if (filterStatus === 'CERRADO') return row.validado && row.candado;
  if (filterStatus === 'NAVE7') return (Number(row.nave7) || 0) > 0;
  if (filterStatus === 'ENCERO')
    return (Number(row.ns) || 0) === 0 && (Number(row.newsoft) || 0) === 0;
  return true;
};

export const useDesgloseLotes = ({
  authenticatedUser,
  items,
  filterStatus,
  searchTerm,
  pageSize,
  currentPage,
  serverVersionRef,
  rowRefs,
  setFilterStatus,
  setCurrentPage,
  setHighlightedRowNum,
  setNotification,
  onVersionUpdated,
}: UseDesgloseLotesParams) => {
  // Inicia vacío para evitar mostrar lotes "fantasma" de localStorage antes de sincronizar con el servidor
  const [lotesActivos, setLotesActivos] = useState<LoteActivo[]>([]);

  const [operadorNombre, setOperadorNombre] = useState<string>(() => {
    try {
      return authenticatedUser || localStorage.getItem('nave6_operador_lote') || '';
    } catch {
      return authenticatedUser || '';
    }
  });

  const [loteInput, setLoteInput] = useState<string>('');
  const [claimingLote, setClaimingLote] = useState<boolean>(false);
  const [releasingLoteId, setReleasingLoteId] = useState<string | null>(null);
  const [activeMatchIndices, setActiveMatchIndices] = useState<Record<string, number>>({});
  const [lotesBarPosition, setLotesBarPosition] = useState<'top' | 'bottom'>(() => {
    try {
      const saved = localStorage.getItem(LOTES_BAR_POS_KEY);
      if (saved === 'bottom' || saved === 'top') return saved;
    } catch {}
    return 'top';
  });

  const handleToggleLotesBarPosition = useCallback(() => {
    setLotesBarPosition((prev) => {
      const next = prev === 'top' ? 'bottom' : 'top';
      try {
        localStorage.setItem(LOTES_BAR_POS_KEY, next);
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    if (authenticatedUser && !operadorNombre) setOperadorNombre(authenticatedUser);
  }, [authenticatedUser, operadorNombre]);

  const duplicateRowNumbers = useMemo(() => {
    const codeCounts = new Map<string, number>();
    const descCounts = new Map<string, number>();

    for (const it of items) {
      const codeKey = (it.codigo || '').trim().toUpperCase();
      if (codeKey) {
        codeCounts.set(codeKey, (codeCounts.get(codeKey) || 0) + 1);
      }
      const descKey = (it.item || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (descKey) {
        descCounts.set(descKey, (descCounts.get(descKey) || 0) + 1);
      }
    }

    const dupSet = new Set<number>();
    for (const it of items) {
      const codeKey = (it.codigo || '').trim().toUpperCase();
      const descKey = (it.item || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (
        (codeKey && (codeCounts.get(codeKey) || 0) > 1) ||
        (descKey && (descCounts.get(descKey) || 0) > 1)
      ) {
        dupSet.add(it.rowNumber);
      }
    }
    return dupSet;
  }, [items]);

  const parsedLotesActivos: ParsedLoteActivo[] = useMemo(() => {
    const mapped = lotesActivos.map((itemLote, originalIndex) => {
      const userKey = itemLote.usuario.trim().toLowerCase();
      const theme = getStableUserTheme(userKey);
      const { qty, locationFilter } = parseLoteTarget(itemLote.lote);
      const styleQuery = qty === null ? itemLote.lote.trim() : '';
      const matchedRows: SheetRowItem[] = [];

      if (qty !== null) {
        for (const row of items) {
          if (!matchesCurrentTab(row, filterStatus, duplicateRowNumbers)) continue;
          if (Number(row.newsoft) !== qty) continue;
          if (locationFilter) {
            const rowUbi = row.ubicacion.trim().toUpperCase();
            if (rowUbi !== locationFilter && !rowUbi.startsWith(`${locationFilter}-`)) continue;
          }
          matchedRows.push(row);
        }
      } else if (styleQuery) {
        for (const row of items) {
          if (!matchesCurrentTab(row, filterStatus, duplicateRowNumbers)) continue;
          if (matchesStyleQuery(row, styleQuery)) {
            matchedRows.push(row);
          }
        }
      }

      return {
        originalIndex,
        data: {
          ...itemLote,
          theme,
          initials: getInitials(itemLote.usuario),
          targetQty: qty,
          targetLocation: locationFilter,
          matchedRows,
          matchCount: matchedRows.length,
        },
      };
    });

    mapped.sort((a, b) => {
      const cmp = a.data.usuario
        .trim()
        .toUpperCase()
        .localeCompare(b.data.usuario.trim().toUpperCase(), 'es', { sensitivity: 'base' });
      return cmp !== 0 ? cmp : a.originalIndex - b.originalIndex;
    });

    return mapped.map((entry) => entry.data);
  }, [lotesActivos, items, filterStatus, duplicateRowNumbers]);

  const { suggestedLotes, suggestedLotesLeast } = useMemo(() => {
    // En la pestaña Duplicados sugiere el nombre del ítem (descripción) repetido en lugar del código
    if (filterStatus === 'DUPLICADOS') {
      const takenLabels = new Set(
        parsedLotesActivos.map((l) => l.lote.trim().toUpperCase()).filter(Boolean)
      );
      const dupKeyMap = new Map<string, number>();

      for (const r of items) {
        if (!duplicateRowNumbers.has(r.rowNumber)) continue;
        const label =
          (r.item || '').trim().replace(/\s+/g, ' ') || (r.codigo || '').trim();
        if (!label) continue;
        const norm = label.toUpperCase();
        if (takenLabels.has(norm)) continue;
        dupKeyMap.set(label, (dupKeyMap.get(label) || 0) + 1);
      }

      const dupSuggestions = Array.from(dupKeyMap.entries())
        .filter(([, count]) => count > 1)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], undefined, { numeric: true }))
        .slice(0, 12)
        .map(([label, count]) => ({ label, count }));

      return { suggestedLotes: dupSuggestions, suggestedLotesLeast: [] };
    }

    const takenQtys = new Set(
      parsedLotesActivos
        .filter((l) => l.targetQty !== null && !l.targetLocation)
        .map((l) => l.targetQty as number)
    );
    const qtyMap = new Map<number, number>();
    for (const r of items) {
      if (r.soloEnNetSuite || !r.validado || r.candado || r.enRevision) continue;
      const q = Number(r.newsoft) || 0;
      if (takenQtys.has(q)) continue;
      qtyMap.set(q, (qtyMap.get(q) || 0) + 1);
    }
    const entries = Array.from(qtyMap.entries());
    const most = [...entries]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([qty, count]) => ({ label: String(qty), count }));

    const mostLabels = new Set(most.map((m) => m.label));
    const least = [...entries]
      .sort((a, b) => a[1] - b[1])
      .filter(([qty]) => !mostLabels.has(String(qty)))
      .slice(0, 6)
      .map(([qty, count]) => ({ label: String(qty), count }));

    return { suggestedLotes: most, suggestedLotesLeast: least };
  }, [items, parsedLotesActivos, filterStatus, duplicateRowNumbers]);

  const getMatchLoteForRow = useCallback(
    (row: SheetRowItem) => {
      if (!matchesCurrentTab(row, filterStatus, duplicateRowNumbers)) return null;
      const sesionActiva = operadorNombre.trim().toLowerCase();
      if (!sesionActiva) return null;
      const rowUbi = row.ubicacion.trim().toUpperCase();

      for (const lote of parsedLotesActivos) {
        if (lote.usuario.trim().toLowerCase() !== sesionActiva) continue;

        if (lote.targetQty !== null) {
          if (Number(row.newsoft) !== lote.targetQty) continue;
          if (
            lote.targetLocation &&
            rowUbi !== lote.targetLocation &&
            !rowUbi.startsWith(`${lote.targetLocation}-`)
          ) {
            continue;
          }
          return lote;
        }

        if (lote.lote.trim() && matchesStyleQuery(row, lote.lote)) {
          return lote;
        }
      }
      return null;
    },
    [parsedLotesActivos, operadorNombre, filterStatus, duplicateRowNumbers]
  );

  const findConflictingLote = useCallback(
    (loteStr: string, ignoreId?: string): ParsedLoteActivo | null => {
      const rawNorm = loteStr.trim().toUpperCase();
      const { qty, locationFilter } = parseLoteTarget(loteStr);

      for (const existing of parsedLotesActivos) {
        if (ignoreId && existing.id === ignoreId) continue;
        if (existing.lote.trim().toUpperCase() === rawNorm) return existing;
        if (qty !== null && existing.targetQty !== null && qty === existing.targetQty) {
          if (!locationFilter || !existing.targetLocation) return existing;
          if (
            locationFilter === existing.targetLocation ||
            locationFilter.startsWith(`${existing.targetLocation}-`) ||
            existing.targetLocation.startsWith(`${locationFilter}-`)
          ) {
            return existing;
          }
        }
      }
      return null;
    },
    [parsedLotesActivos]
  );

  const syncLotesToLocalAndBroadcast = useCallback((nextLotes: LoteActivo[]) => {
    setLotesActivos(nextLotes);
    try {
      localStorage.setItem(LOTES_CACHE_KEY, JSON.stringify(nextLotes));
    } catch {}
    broadcastSyncMessage({ type: 'LOTES_UPDATED', lotes: nextLotes });
  }, []);

  const handleClaimLote = useCallback(
    async (loteOverride?: string) => {
      const user = operadorNombre.trim();
      const lote = (loteOverride !== undefined ? loteOverride : loteInput).trim();
      if (!user || !lote) {
        setNotification({
          type: 'error',
          text: 'Escribe tu nombre y el grupo, estilo o cantidad fija que vas a trabajar.',
        });
        return;
      }

      const conflict = findConflictingLote(lote);
      if (conflict) {
        setNotification({
          type: 'error',
          text: `El lote "${lote}" ya está tomado por ${conflict.usuario} (${conflict.lote}). Elige otro o usa "Cambiar Lote".`,
        });
        return;
      }

      try {
        localStorage.setItem('nave6_operador_lote', user);
      } catch {}

      setClaimingLote(true);
      setNotification(null);
      try {
        const res = await updateSheetRowGAS({ action: 'CLAIM_LOTE', usuario: user, lote });
        if (res && res.success && Array.isArray(res.lotes)) {
          if (res.version) {
            serverVersionRef.current = res.version;
            onVersionUpdated?.(res.version);
          }
          syncLotesToLocalAndBroadcast(res.lotes);
          setLoteInput('');
        } else {
          setNotification({ type: 'error', text: res?.error || 'No se pudo registrar el lote.' });
        }
      } catch (err: any) {
        setNotification({ type: 'error', text: 'Error al registrar lote: ' + err.message });
      } finally {
        setClaimingLote(false);
      }
    },
    [
      operadorNombre,
      loteInput,
      findConflictingLote,
      setNotification,
      serverVersionRef,
      onVersionUpdated,
      syncLotesToLocalAndBroadcast,
    ]
  );

  const handleReplaceLote = useCallback(
    async (oldId: string, newLote: string): Promise<boolean> => {
      const user = operadorNombre.trim();
      const lote = newLote.trim();
      if (!user || !lote) {
        setNotification({
          type: 'error',
          text: 'Escribe tu nombre y el nuevo grupo, estilo o cantidad para cambiar el lote.',
        });
        return false;
      }

      const conflict = findConflictingLote(lote, oldId);
      if (conflict) {
        setNotification({
          type: 'error',
          text: `El lote "${lote}" ya está tomado por ${conflict.usuario} (${conflict.lote}).`,
        });
        return false;
      }

      try {
        localStorage.setItem('nave6_operador_lote', user);
      } catch {}

      setClaimingLote(true);
      setReleasingLoteId(oldId);
      setNotification(null);
      try {
        await updateSheetRowGAS({ action: 'RELEASE_LOTE', id: oldId });
        const res = await updateSheetRowGAS({ action: 'CLAIM_LOTE', usuario: user, lote });
        if (res && res.success && Array.isArray(res.lotes)) {
          if (res.version) {
            serverVersionRef.current = res.version;
            onVersionUpdated?.(res.version);
          }
          syncLotesToLocalAndBroadcast(res.lotes);
          setLoteInput('');
          setNotification({
            type: 'success',
            text: `Lote actualizado a "${lote}" correctamente.`,
          });
          return true;
        }
        setNotification({ type: 'error', text: res?.error || 'No se pudo cambiar el lote.' });
        return false;
      } catch (err: any) {
        setNotification({ type: 'error', text: 'Error al cambiar lote: ' + err.message });
        return false;
      } finally {
        setClaimingLote(false);
        setReleasingLoteId(null);
      }
    },
    [
      operadorNombre,
      findConflictingLote,
      setNotification,
      serverVersionRef,
      onVersionUpdated,
      syncLotesToLocalAndBroadcast,
    ]
  );

  const handleReleaseLote = useCallback(
    async (id: string) => {
      setReleasingLoteId(id);
      try {
        const res = await updateSheetRowGAS({ action: 'RELEASE_LOTE', id });
        if (res && res.success && Array.isArray(res.lotes)) {
          if (res.version) {
            serverVersionRef.current = res.version;
            onVersionUpdated?.(res.version);
          }
          syncLotesToLocalAndBroadcast(res.lotes);
        }
      } catch {} finally {
        setReleasingLoteId(null);
      }
    },
    [serverVersionRef, onVersionUpdated, syncLotesToLocalAndBroadcast]
  );

  const handleReleaseMultipleLotes = useCallback(
    async (ids: string[]) => {
      if (!ids || ids.length === 0) return;
      setNotification(null);
      let latestLotes: LoteActivo[] | null = null;
      let latestVersion = '';
      let releasedCount = 0;

      for (const id of ids) {
        setReleasingLoteId(id);
        try {
          const res = await updateSheetRowGAS({ action: 'RELEASE_LOTE', id });
          if (res && res.success && Array.isArray(res.lotes)) {
            latestLotes = res.lotes;
            if (res.version) latestVersion = String(res.version);
            releasedCount++;
          }
        } catch {}
      }

      setReleasingLoteId(null);

      if (latestVersion) {
        serverVersionRef.current = latestVersion;
        onVersionUpdated?.(latestVersion);
      }
      if (latestLotes) {
        syncLotesToLocalAndBroadcast(latestLotes);
      }

      if (releasedCount > 0) {
        setNotification({
          type: 'success',
          text: `Se liberaron ${releasedCount} lote(s) correctamente.`,
        });
      } else {
        setNotification({
          type: 'error',
          text: 'No se pudieron liberar los lotes seleccionados.',
        });
      }
    },
    [serverVersionRef, onVersionUpdated, syncLotesToLocalAndBroadcast, setNotification]
  );

  const handleJumpToMatch = useCallback(
    (loteId: string, matchedRows: SheetRowItem[], direction: -1 | 1) => {
      if (matchedRows.length === 0) return;
      const currentIdx = activeMatchIndices[loteId] ?? 0;
      const nextIdx = (currentIdx + direction + matchedRows.length) % matchedRows.length;
      setActiveMatchIndices((prev) => ({ ...prev, [loteId]: nextIdx }));
      const targetRow = matchedRows[nextIdx];
      if (!targetRow) return;

      const q = searchTerm.toLowerCase();
      let targetList = items.filter((it) => {
        if (!matchesCurrentTab(it, filterStatus, duplicateRowNumbers)) return false;
        const matchSearch =
          it.item.toLowerCase().includes(q) ||
          it.codigo.toLowerCase().includes(q) ||
          it.ubicacion.toLowerCase().includes(q) ||
          it.comentario.toLowerCase().includes(q);
        return matchSearch;
      });

      if (filterStatus === 'DUPLICADOS') {
        targetList = [...targetList].sort((a, b) => {
          const cmpCode = (a.codigo || '')
            .trim()
            .toUpperCase()
            .localeCompare((b.codigo || '').trim().toUpperCase(), undefined, {
              numeric: true,
              sensitivity: 'base',
            });
          if (cmpCode !== 0) return cmpCode;
          const cmpItem = (a.item || '')
            .trim()
            .toUpperCase()
            .localeCompare((b.item || '').trim().toUpperCase(), undefined, {
              numeric: true,
              sensitivity: 'base',
            });
          if (cmpItem !== 0) return cmpItem;
          return a.rowNumber - b.rowNumber;
        });
      }

      const targetIndex = targetList.findIndex((it) => it.rowNumber === targetRow.rowNumber);
      if (targetIndex !== -1) {
        const targetPage = Math.floor(targetIndex / pageSize) + 1;
        if (targetPage !== currentPage) setCurrentPage(targetPage);
      }
      setHighlightedRowNum(targetRow.rowNumber);
      setTimeout(() => {
        rowRefs.current[targetRow.rowNumber]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 90);
    },
    [
      activeMatchIndices,
      filterStatus,
      items,
      searchTerm,
      pageSize,
      currentPage,
      setCurrentPage,
      setHighlightedRowNum,
      rowRefs,
      duplicateRowNumbers,
    ]
  );

  return {
    lotesActivos,
    setLotesActivos,
    operadorNombre,
    setOperadorNombre,
    loteInput,
    setLoteInput,
    claimingLote,
    releasingLoteId,
    activeMatchIndices,
    lotesBarPosition,
    handleToggleLotesBarPosition,
    parsedLotesActivos,
    suggestedLotes,
    suggestedLotesLeast,
    getMatchLoteForRow,
    syncLotesToLocalAndBroadcast,
    handleClaimLote,
    handleReplaceLote,
    handleReleaseLote,
    handleReleaseMultipleLotes,
    handleJumpToMatch,
  };
};
