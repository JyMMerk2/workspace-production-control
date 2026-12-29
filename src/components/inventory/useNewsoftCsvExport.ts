import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../data/supabaseClient';
import {
  NewsoftCsvCandidateItem,
  NewsoftCsvClosedBatchLog,
  NewsoftCsvFailedItem,
  NewsoftCsvScopeChoice,
  openNewsoftBatchPreviewWindow,
} from './NewsoftCsvBatchModals';
import {
  SheetRowItem,
  DigitadoMeta,
  Nave6ActivityEvent,
  OverridesCacheMap,
  DesgloseFilterTab,
  MASTER_PIN,
  MAX_NEWSOFT_CSV_BATCH,
  NEWSOFT_CLOSED_BATCHES_CACHE_KEY,
} from './desgloseTypes';
import {
  limpiarEtiquetaRevision,
  tieneDiferenciaCero,
  postSheetRowGAS,
} from './desgloseHelpers';
import { triggerNewsoftCsvFileDownload } from './desgloseExportUtils';
import { esSoloEnNetSuite } from './desgloseCommentHelpers';
import { ParsedLoteActivo } from './DesgloseLotesBar';

interface UseNewsoftCsvExportParams {
  items: SheetRowItem[];
  filteredItems: SheetRowItem[];
  paginatedItems: SheetRowItem[];
  filterStatus: DesgloseFilterTab;
  parsedLotesActivos: ParsedLoteActivo[];
  operadorNombre: string;
  activeUserLabel: string;
  digitadoMetaMap: Record<string, DigitadoMeta>;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  serverVersionRef: React.MutableRefObject<string>;
  getOverridesMap: () => OverridesCacheMap;
  setAndCacheItems: (
    updater: SheetRowItem[] | ((prev: SheetRowItem[]) => SheetRowItem[])
  ) => void;
  persistDigitadoMeta: (nextMap: Record<string, DigitadoMeta>) => Promise<void> | void;
  recordOperatorActivity: (
    accion: Nave6ActivityEvent['accion'],
    row: SheetRowItem,
    cantidadOverride?: number
  ) => Promise<void> | void;
  setNotification: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; text: string } | null>
  >;
  onVersionUpdated?: (version: string) => void;
}

export const useNewsoftCsvExport = ({
  items,
  filteredItems,
  paginatedItems,
  filterStatus,
  parsedLotesActivos,
  operadorNombre,
  activeUserLabel,
  digitadoMetaMap,
  currentPage,
  totalPages,
  pageSize,
  serverVersionRef,
  getOverridesMap,
  setAndCacheItems,
  persistDigitadoMeta,
  recordOperatorActivity,
  setNotification,
  onVersionUpdated,
}: UseNewsoftCsvExportParams) => {
  const [exportingNewsoftCsv, setExportingNewsoftCsv] = useState<boolean>(false);
  const [isNewsoftCsvModalOpen, setIsNewsoftCsvModalOpen] = useState<boolean>(false);
  const [isNewsoftHistoryModalOpen, setIsNewsoftHistoryModalOpen] = useState<boolean>(false);
  const [reopeningBatchId, setReopeningBatchId] = useState<string | null>(null);
  const [newsoftProgressState, setNewsoftProgressState] = useState<{
    active: boolean;
    done: boolean;
    processed: number;
    total: number;
    closedCount: number;
    failedCount: number;
    alcanceLabel: string;
    fileName: string;
  } | null>(null);
  const [newsoftFailedItemsModal, setNewsoftFailedItemsModal] = useState<
    NewsoftCsvFailedItem[] | null
  >(null);
  const [closedCsvBatches, setClosedCsvBatches] = useState<NewsoftCsvClosedBatchLog[]>(() => {
    try {
      const saved = localStorage.getItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const persistClosedCsvBatches = useCallback(
    async (nextBatches: NewsoftCsvClosedBatchLog[]) => {
      const trimmed = nextBatches.slice(0, 60);
      setClosedCsvBatches(trimmed);
      try {
        localStorage.setItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY, JSON.stringify(trimmed));
      } catch {}
      try {
        if (supabase) {
          await supabase.from('boombah_announcements').upsert({
            id: 'global_nave6_newsoft_csv_batches',
            message: JSON.stringify(trimmed),
            active: true,
            priority: 'AVISO',
            updated_by: activeUserLabel,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {}
    },
    [activeUserLabel]
  );

  useEffect(() => {
    (async () => {
      try {
        if (!supabase) return;
        const { data } = await supabase
          .from('boombah_announcements')
          .select('message')
          .eq('id', 'global_nave6_newsoft_csv_batches')
          .maybeSingle();
        if (data?.message) {
          const parsed = JSON.parse(data.message);
          if (Array.isArray(parsed)) {
            setClosedCsvBatches(parsed);
            localStorage.setItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY, JSON.stringify(parsed));
          }
        }
      } catch {}
    })();
  }, []);

  const userActiveLotesForCsv = useMemo(() => {
    const sesionActiva = operadorNombre.trim().toLowerCase();
    return parsedLotesActivos
      .filter((l) => l.usuario.trim().toLowerCase() === sesionActiva)
      .map((l) => ({
        id: l.id,
        lote: l.lote,
        eligibleCount: l.matchedRows.filter(
          (r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== ''
        ).length,
      }));
  }, [parsedLotesActivos, operadorNombre]);

  const availableLocationsForCsv = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of items) {
      if (r.soloEnNetSuite || !r.validado || r.candado || r.enRevision) continue;
      if (!tieneDiferenciaCero(r) || !r.codigo.trim()) continue;
      const ubi = (r.ubicacion || '-').trim().toUpperCase() || '-';
      map.set(ubi, (map.get(ubi) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([ubicacion, eligibleCount]) => ({ ubicacion, eligibleCount }))
      .sort((a, b) =>
        a.ubicacion.localeCompare(b.ubicacion, undefined, { numeric: true, sensitivity: 'base' })
      );
  }, [items]);

  const eligibleNewsoftPageRows = useMemo(() => {
    if (filterStatus !== 'OK') return [];
    return paginatedItems
      .filter((r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== '')
      .slice(0, MAX_NEWSOFT_CSV_BATCH);
  }, [filterStatus, paginatedItems]);

  const totalEligibleNewsoftInTab = useMemo(() => {
    if (filterStatus !== 'OK') return 0;
    return filteredItems.filter(
      (r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== ''
    ).length;
  }, [filterStatus, filteredItems]);

  const executeCloseAndDownloadCandidates = useCallback(
    async (candidates: SheetRowItem[], alcanceLabel: string) => {
      if (exportingNewsoftCsv || candidates.length === 0) return;
      setExportingNewsoftCsv(true);
      setNewsoftProgressState({
        active: true,
        done: false,
        processed: 0,
        total: candidates.length,
        closedCount: 0,
        failedCount: 0,
        alcanceLabel,
        fileName: '',
      });

      const confirmedClosed: SheetRowItem[] = [];
      const failedList: NewsoftCsvFailedItem[] = [];
      const chunkSize = 3;

      try {
        for (let i = 0; i < candidates.length; i += chunkSize) {
          const chunk = candidates.slice(i, i + chunkSize);
          const results = await Promise.all(
            chunk.map(async (row) => {
              const comentarioFinal = limpiarEtiquetaRevision(row.comentario);
              const payload: Record<string, any> = {
                rowNumber: row.rowNumber,
                codigo: row.codigo,
                colI: true,
                colO: true,
                usuario: activeUserLabel,
              };
              if (comentarioFinal !== row.comentario) payload.colL = comentarioFinal;
              try {
                const res = await postSheetRowGAS('UPDATE_ITEM', payload);
                if (res && res.success) {
                  if (res.version) {
                    serverVersionRef.current = res.version;
                    onVersionUpdated?.(res.version);
                  }
                  return { ok: true as const, row };
                }
                return {
                  ok: false as const,
                  row,
                  motivo: String(res?.error || 'No respondió o ya estaba cerrado'),
                };
              } catch (err: any) {
                return {
                  ok: false as const,
                  row,
                  motivo: err?.message || 'Timeout de red al cerrar',
                };
              }
            })
          );

          results.forEach((r) => {
            if (r.ok) confirmedClosed.push(r.row);
            else
              failedList.push({
                rowNumber: r.row.rowNumber,
                codigo: r.row.codigo,
                item: r.row.item,
                ubicacion: r.row.ubicacion,
                cantidad: Number(r.row.newsoft) || 0,
                motivo: r.motivo,
              });
          });

          setNewsoftProgressState((prev) =>
            prev
              ? {
                  ...prev,
                  processed: Math.min(i + chunk.length, candidates.length),
                  closedCount: confirmedClosed.length,
                  failedCount: failedList.length,
                }
              : null
          );
        }

        const now = new Date();
        const fechaStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
          2,
          '0'
        )}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(
          2,
          '0'
        )}${String(now.getMinutes()).padStart(2, '0')}`;
        const fileName = `carga_inventario_${fechaStr}.csv`;

        if (confirmedClosed.length > 0) {
          const fechaHoraLabel = now.toLocaleString('es-DO', {
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
          const closedMap = new Map<number, SheetRowItem>();
          const overridesMap = getOverridesMap();
          const overrideExpires = Date.now() + 25000;

          confirmedClosed.forEach((row) => {
            const closedRow: SheetRowItem = {
              ...row,
              candado: true,
              digitado: true,
              enRevision: false,
              soloEnNetSuite: esSoloEnNetSuite(limpiarEtiquetaRevision(row.comentario)),
              comentario: limpiarEtiquetaRevision(row.comentario),
            };
            closedMap.set(row.rowNumber, closedRow);
            if (row.codigo) {
              overridesMap.set(row.codigo.trim().toUpperCase(), {
                item: closedRow,
                expiresAt: overrideExpires,
              });
            }
          });

          setAndCacheItems((prev) => prev.map((it) => closedMap.get(it.rowNumber) || it));

          const nextMetaMap = { ...digitadoMetaMap };
          confirmedClosed.forEach((row) => {
            nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
              usuario: activeUserLabel,
              fechaHora: fechaHoraLabel,
              timestamp: Date.now(),
            };
          });
          persistDigitadoMeta(nextMetaMap);

          triggerNewsoftCsvFileDownload(
            confirmedClosed.map((r) => ({
              codigo: r.codigo.trim(),
              cantidad: Number(r.newsoft) || 0,
            })),
            fileName
          );

          persistClosedCsvBatches([
            {
              id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              fechaHora: fechaHoraLabel,
              timestamp: Date.now(),
              usuario: activeUserLabel,
              alcanceLabel,
              fileName,
              totalItems: confirmedClosed.length,
              totalCantidad: confirmedClosed.reduce(
                (acc, r) => acc + (Number(r.newsoft) || 0),
                0
              ),
              items: confirmedClosed.map((r) => ({
                rowNumber: r.rowNumber,
                codigo: r.codigo,
                item: r.item,
                cantidad: Number(r.newsoft) || 0,
                ubicacion: r.ubicacion,
              })),
            },
            ...closedCsvBatches,
          ]);

          recordOperatorActivity('CERRADO', confirmedClosed[0], confirmedClosed.length);
          openNewsoftBatchPreviewWindow({
            closedRows: confirmedClosed as NewsoftCsvCandidateItem[],
            usuario: activeUserLabel,
            alcanceLabel,
            fileName,
          });
        }

        setNewsoftProgressState({
          active: true,
          done: true,
          processed: candidates.length,
          total: candidates.length,
          closedCount: confirmedClosed.length,
          failedCount: failedList.length,
          alcanceLabel,
          fileName: confirmedClosed.length > 0 ? fileName : '',
        });
        if (failedList.length > 0) setNewsoftFailedItemsModal(failedList);
      } finally {
        setExportingNewsoftCsv(false);
      }
    },
    [
      exportingNewsoftCsv,
      activeUserLabel,
      serverVersionRef,
      onVersionUpdated,
      getOverridesMap,
      setAndCacheItems,
      digitadoMetaMap,
      persistDigitadoMeta,
      persistClosedCsvBatches,
      closedCsvBatches,
      recordOperatorActivity,
    ]
  );

  const handleConfirmNewsoftChoice = useCallback(
    async (choice: NewsoftCsvScopeChoice) => {
      setIsNewsoftCsvModalOpen(false);
      let candidates: SheetRowItem[] = [];
      let alcanceLabel = '';

      if (choice.type === 'ACTIVE_LOTES') {
        const seen = new Set<number>();
        const combined: SheetRowItem[] = [];
        for (const loteObj of parsedLotesActivos) {
          if (!choice.loteIds.includes(loteObj.id)) continue;
          for (const r of loteObj.matchedRows) {
            if (seen.has(r.rowNumber)) continue;
            if (r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== '') {
              seen.add(r.rowNumber);
              combined.push(r);
            }
          }
        }
        candidates = combined.slice(0, MAX_NEWSOFT_CSV_BATCH);
        alcanceLabel = `Lotes: ${choice.loteLabels.join(', ')}`;
      } else if (choice.type === 'ACTIVE_LOTE') {
        const loteObj = parsedLotesActivos.find((l) => l.id === choice.loteId);
        candidates = (loteObj?.matchedRows || [])
          .filter((r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== '')
          .slice(0, MAX_NEWSOFT_CSV_BATCH);
        alcanceLabel = `Lote: ${choice.loteLabel}`;
      } else if (choice.type === 'LOCATION') {
        const targetUbi = choice.ubicacion.trim().toUpperCase();
        candidates = items
          .filter(
            (r) =>
              !r.soloEnNetSuite &&
              r.validado &&
              !r.candado &&
              !r.enRevision &&
              tieneDiferenciaCero(r) &&
              r.codigo.trim() !== '' &&
              ((r.ubicacion || '-').trim().toUpperCase() || '-') === targetUbi
          )
          .slice(0, MAX_NEWSOFT_CSV_BATCH);
        alcanceLabel = `Ubicación: ${targetUbi}`;
      } else {
        candidates = eligibleNewsoftPageRows;
        alcanceLabel = `Página ${currentPage} de ${totalPages} (${pageSize} por pág.)`;
      }

      await executeCloseAndDownloadCandidates(candidates, alcanceLabel);
    },
    [
      parsedLotesActivos,
      items,
      eligibleNewsoftPageRows,
      currentPage,
      totalPages,
      pageSize,
      executeCloseAndDownloadCandidates,
    ]
  );

  const handleReopenBatchWithPin = useCallback(
    async (batch: NewsoftCsvClosedBatchLog, pin: string): Promise<boolean> => {
      if (pin.trim() !== MASTER_PIN) return false;
      setReopeningBatchId(batch.id);
      try {
        const rowSet = new Set(batch.items.map((it) => it.rowNumber));
        for (let i = 0; i < batch.items.length; i += 3) {
          await Promise.all(
            batch.items.slice(i, i + 3).map((it) =>
              postSheetRowGAS('UPDATE_ITEM', {
                rowNumber: it.rowNumber,
                codigo: it.codigo,
                colI: false,
                forceUnlock: true,
              }).catch(() => null)
            )
          );
        }
        setAndCacheItems((prev) =>
          prev.map((row) => (rowSet.has(row.rowNumber) ? { ...row, candado: false } : row))
        );
        setNotification({
          type: 'success',
          text: `Se reabrieron ${batch.totalItems} artículo(s) del lote ${batch.fileName}.`,
        });
        return true;
      } finally {
        setReopeningBatchId(null);
      }
    },
    [setAndCacheItems, setNotification]
  );

  return {
    exportingNewsoftCsv,
    isNewsoftCsvModalOpen,
    setIsNewsoftCsvModalOpen,
    isNewsoftHistoryModalOpen,
    setIsNewsoftHistoryModalOpen,
    reopeningBatchId,
    newsoftProgressState,
    setNewsoftProgressState,
    newsoftFailedItemsModal,
    setNewsoftFailedItemsModal,
    closedCsvBatches,
    userActiveLotesForCsv,
    availableLocationsForCsv,
    eligibleNewsoftPageRows,
    totalEligibleNewsoftInTab,
    executeCloseAndDownloadCandidates,
    handleConfirmNewsoftChoice,
    handleReopenBatchWithPin,
  };
};
