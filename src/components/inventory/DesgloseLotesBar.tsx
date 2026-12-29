import React, { useMemo, useState } from 'react';
import {
  Users,
  Plus,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  X,
  ArrowUp,
  ArrowDown,
  Edit2,
  Check,
  Repeat,
  Sparkles,
  CheckSquare,
  Square,
  Trash2,
} from 'lucide-react';
import {
  DesgloseFilterTab,
  LoteActivo,
  SheetRowItem,
  UserColorTheme,
} from './desgloseTypes';

export interface ParsedLoteActivo extends LoteActivo {
  theme: UserColorTheme;
  initials: string;
  targetQty: number | null;
  targetLocation: string | null;
  matchedRows: SheetRowItem[];
  matchCount: number;
}

export interface SuggestedLote {
  label: string;
  count: number;
}

interface DesgloseLotesBarProps {
  parsedLotesActivos: ParsedLoteActivo[];
  operadorNombre: string;
  onOperadorNombreChange: (val: string) => void;
  loteInput: string;
  onLoteInputChange: (val: string) => void;
  claimingLote: boolean;
  onClaimLote: (loteOverride?: string) => void;
  onReplaceLote: (oldId: string, newLote: string) => Promise<boolean> | boolean;
  releasingLoteId: string | null;
  onReleaseLote: (id: string) => void;
  onReleaseMultipleLotes?: (ids: string[]) => Promise<void> | void;
  activeMatchIndices: Record<string, number>;
  onJumpToMatch: (
    loteId: string,
    matchedRows: SheetRowItem[],
    direction: -1 | 1
  ) => void;
  lotesBarPosition: 'top' | 'bottom';
  onToggleLotesBarPosition: () => void;
  showControlsBar?: boolean;
  suggestedLotes?: SuggestedLote[];
  suggestedLotesLeast?: SuggestedLote[];
  selectedRows?: number[];
  onToggleSelectLoteRows?: (matchedRows: SheetRowItem[]) => void;
  filterStatus?: DesgloseFilterTab;
}

export const DesgloseLotesBar: React.FC<DesgloseLotesBarProps> = ({
  parsedLotesActivos,
  operadorNombre,
  onOperadorNombreChange,
  loteInput,
  onLoteInputChange,
  claimingLote,
  onClaimLote,
  onReplaceLote,
  releasingLoteId,
  onReleaseLote,
  onReleaseMultipleLotes,
  activeMatchIndices,
  onJumpToMatch,
  lotesBarPosition,
  onToggleLotesBarPosition,
  showControlsBar = true,
  suggestedLotes = [],
  suggestedLotesLeast = [],
  selectedRows = [],
  onToggleSelectLoteRows,
  filterStatus,
}) => {
  const [editingLoteId, setEditingLoteId] = useState<string | null>(null);
  const [editingLoteValue, setEditingLoteValue] = useState<string>('');
  const [replacingInChip, setReplacingInChip] = useState<boolean>(false);
  const [pendingSuggestion, setPendingSuggestion] = useState<SuggestedLote | null>(
    null
  );
  const [confirmClearModal, setConfirmClearModal] = useState<{
    title: string;
    ids: string[];
  } | null>(null);
  const [clearingBulk, setClearingBulk] = useState<boolean>(false);

  const isDuplicadosTab = filterStatus === 'DUPLICADOS';

  const normalizedUser = operadorNombre.trim().toLowerCase();
  const userLotes = parsedLotesActivos.filter(
    (l) => l.usuario.trim().toLowerCase() === normalizedUser
  );
  const latestUserLote =
    userLotes.length > 0 ? userLotes[userLotes.length - 1] : null;

  const userMatchedRows = userLotes.flatMap((l) => l.matchedRows);
  const allUserRowsSelected =
    userMatchedRows.length > 0 &&
    userMatchedRows.every((r) => selectedRows.includes(r.rowNumber));

  // Agrupar lotes activos por usuario para permitir limpiar por persona (Juan, Mayelin, Joel, etc.)
  const lotesByUser = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        usuario: string;
        initials: string;
        theme: UserColorTheme;
        ids: string[];
      }
    >();

    for (const lote of parsedLotesActivos) {
      const key = lote.usuario.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.ids.push(lote.id);
      } else {
        map.set(key, {
          key,
          usuario: lote.usuario,
          initials: lote.initials,
          theme: lote.theme,
          ids: [lote.id],
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.usuario.localeCompare(b.usuario, 'es', { sensitivity: 'base' })
    );
  }, [parsedLotesActivos]);

  const usersWithMultipleLotes = lotesByUser.filter((g) => g.ids.length > 1);

  const handleStartEdit = (lote: ParsedLoteActivo) => {
    setEditingLoteId(lote.id);
    setEditingLoteValue(lote.lote);
  };

  const handleCancelEdit = () => {
    setEditingLoteId(null);
    setEditingLoteValue('');
  };

  const handleConfirmInlineReplace = async (oldId: string) => {
    const nextVal = editingLoteValue.trim();
    if (!nextVal) return;
    setReplacingInChip(true);
    try {
      const ok = await onReplaceLote(oldId, nextVal);
      if (ok) {
        setEditingLoteId(null);
        setEditingLoteValue('');
      }
    } finally {
      setReplacingInChip(false);
    }
  };

  const handleTopReplace = async () => {
    if (!latestUserLote || !loteInput.trim()) return;
    await onReplaceLote(latestUserLote.id, loteInput.trim());
  };

  const handlePickSuggestion = async (sug: SuggestedLote) => {
    if (claimingLote) return;
    if (latestUserLote && operadorNombre.trim()) {
      setPendingSuggestion(sug);
    } else if (operadorNombre.trim()) {
      onClaimLote(sug.label);
    } else {
      onLoteInputChange(sug.label);
    }
  };

  const handleConfirmReplaceSuggestion = async () => {
    if (!pendingSuggestion || !latestUserLote) return;
    const label = pendingSuggestion.label;
    setPendingSuggestion(null);
    await onReplaceLote(latestUserLote.id, label);
  };

  const handleConfirmAddSuggestion = () => {
    if (!pendingSuggestion) return;
    const label = pendingSuggestion.label;
    setPendingSuggestion(null);
    onClaimLote(label);
  };

  const handleExecuteBulkClear = async () => {
    if (!confirmClearModal || confirmClearModal.ids.length === 0) return;
    const ids = [...confirmClearModal.ids];
    setClearingBulk(true);
    try {
      if (onReleaseMultipleLotes) {
        await onReleaseMultipleLotes(ids);
      } else {
        for (const id of ids) {
          await onReleaseLote(id);
        }
      }
    } finally {
      setClearingBulk(false);
      setConfirmClearModal(null);
    }
  };

  const hasAnySuggestions =
    suggestedLotes.length > 0 || suggestedLotesLeast.length > 0;

  const showFloatingBar =
    parsedLotesActivos.length > 0 || (!showControlsBar && hasAnySuggestions);

  return (
    <>
      {/* Ventana Colaborativa de Lotes / Grupos Activos en Tiempo Real */}
      {showControlsBar && (
        <div className="bg-[#12161f] border border-cyan-500/25 rounded-2xl p-3.5 shadow-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-[#00f2fe]/10 border border-[#00f2fe]/30 text-[#00f2fe]">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-black uppercase text-white tracking-wide flex items-center gap-2">
                  <span>Lotes en Proceso (Equipo en Vivo)</span>
                  <span className="text-[10px] font-mono font-bold text-[#00f2fe] bg-[#00f2fe]/10 px-2 py-0.5 rounded-full border border-[#00f2fe]/25">
                    {parsedLotesActivos.length}{' '}
                    {parsedLotesActivos.length === 1 ? 'activo' : 'activos'}
                  </span>
                </h3>
                <p className="text-[11px] text-gray-400">
                  Anota la cantidad fija, grupo o estilo que estás pasando a Newsoft (ej. 14, Cant. 12 A-11 o TY-11002) para resaltarlo por color
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Tu nombre..."
                value={operadorNombre}
                onChange={(e) => onOperadorNombreChange(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-32 sm:w-36 font-bold"
              />
              <input
                type="text"
                placeholder="Cant., Grupo o Estilo (ej. 14 o TY-11002)..."
                value={loteInput}
                onChange={(e) => onLoteInputChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (latestUserLote) {
                      handleTopReplace();
                    } else {
                      onClaimLote();
                    }
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-52 sm:w-64"
              />
              <button
                type="button"
                onClick={handleTopReplace}
                disabled={
                  claimingLote ||
                  !operadorNombre.trim() ||
                  !loteInput.trim() ||
                  !latestUserLote
                }
                title={
                  latestUserLote
                    ? `Cambiar tu lote "${latestUserLote.lote}" por el nuevo valor`
                    : 'Primero debes tener un lote activo para cambiarlo'
                }
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-[#0b0e14] border border-amber-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Cambiar Lote</span>
              </button>
              <button
                type="button"
                onClick={() => onClaimLote()}
                disabled={claimingLote || !operadorNombre.trim() || !loteInput.trim()}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {claimingLote ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>Tomar Lote</span>
              </button>
            </div>
          </div>

          {hasAnySuggestions && (
            <div className="flex flex-col gap-2 pt-2 border-t border-white/5">
              {suggestedLotes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-amber-300 mr-1">
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {isDuplicadosTab
                        ? 'Ítems duplicados sugeridos:'
                        : 'Sugeridos (más ítems):'}
                    </span>
                  </span>
                  {suggestedLotes.map((sug) => (
                    <button
                      key={sug.label}
                      type="button"
                      disabled={claimingLote}
                      onClick={() => handlePickSuggestion(sug)}
                      title={
                        latestUserLote && operadorNombre.trim()
                          ? `Elegir si cambiar tu lote actual o tomar también "${sug.label}" (${sug.count} ítems)`
                          : operadorNombre.trim()
                          ? isDuplicadosTab
                            ? `Tomar ítem duplicado "${sug.label}" (${sug.count} filas)`
                            : `Tomar lote "${sug.label}" (${sug.count} ítems)`
                          : isDuplicadosTab
                          ? `Seleccionar ítem duplicado "${sug.label}" (${sug.count} filas)`
                          : `Seleccionar lote "${sug.label}" (${sug.count} ítems)`
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0d1017] hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/50 text-[11px] font-mono font-bold text-gray-200 hover:text-amber-200 transition-all cursor-pointer disabled:opacity-40"
                    >
                      <span>{sug.label}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {sug.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {suggestedLotesLeast.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-cyan-300 mr-1">
                    <Sparkles className="w-3 h-3" />
                    <span>Menos ítems:</span>
                  </span>
                  {suggestedLotesLeast.map((sug) => (
                    <button
                      key={sug.label}
                      type="button"
                      disabled={claimingLote}
                      onClick={() => handlePickSuggestion(sug)}
                      title={
                        latestUserLote && operadorNombre.trim()
                          ? `Elegir si cambiar tu lote actual o tomar también "${sug.label}" (${sug.count} ítems)`
                          : operadorNombre.trim()
                          ? `Tomar lote "${sug.label}" (${sug.count} ítems)`
                          : `Seleccionar lote "${sug.label}" (${sug.count} ítems)`
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0d1017] hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/50 text-[11px] font-mono font-bold text-gray-200 hover:text-cyan-200 transition-all cursor-pointer disabled:opacity-40"
                    >
                      <span>{sug.label}</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        {sug.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {parsedLotesActivos.length === 0 && (
            <div className="text-[11px] text-gray-500 pt-1 border-t border-white/5">
              Ningún lote registrado en este momento. Escribe tu nombre y la cantidad fija, grupo o estilo que estás trabajando para avisar al equipo.
            </div>
          )}
        </div>
      )}

      {/* Barra Flotante Fija con Selector Arriba / Abajo para Píldoras Activas + Sugeridos + Toma Rápida */}
      {showFloatingBar && (
        <div
          className={
            lotesBarPosition === 'top'
              ? 'sticky top-16 z-30 bg-[#0d1017]/95 backdrop-blur-md border border-cyan-500/35 rounded-2xl px-3.5 py-2.5 shadow-[0_8px_25px_rgba(0,0,0,0.65)] flex flex-col gap-2'
              : 'fixed bottom-4 left-4 right-4 lg:left-72 z-40 bg-[#0d1017]/95 backdrop-blur-md border border-cyan-500/45 rounded-2xl px-3.5 py-2.5 shadow-[0_-8px_30px_rgba(0,0,0,0.85)] flex flex-col gap-2 max-w-[1600px] mx-auto'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase text-[#00f2fe] pr-1 whitespace-nowrap">
                <Users className="w-3.5 h-3.5" />
                <span>En Proceso ({parsedLotesActivos.length}):</span>
              </div>

              {onToggleSelectLoteRows && userLotes.length > 1 && userMatchedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => onToggleSelectLoteRows(userMatchedRows)}
                  title={
                    allUserRowsSelected
                      ? 'Desmarcar casillas de todos tus lotes activos'
                      : 'Marcar casillas de todos tus lotes activos'
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase transition-colors cursor-pointer whitespace-nowrap ${
                    allUserRowsSelected
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/25'
                  }`}
                >
                  {allUserRowsSelected ? (
                    <CheckSquare className="w-3.5 h-3.5" />
                  ) : (
                    <Square className="w-3.5 h-3.5" />
                  )}
                  <span>{allUserRowsSelected ? 'Quitar mis lotes' : 'Sel. mis lotes'}</span>
                </button>
              )}

              {/* Botones rápidos para limpiar lotes por cada usuario */}
              {usersWithMultipleLotes.map((group) => (
                <button
                  key={`clear-user-${group.key}`}
                  type="button"
                  disabled={clearingBulk}
                  onClick={() =>
                    setConfirmClearModal({
                      title: `¿Liberar los ${group.ids.length} lotes de ${group.usuario}?`,
                      ids: group.ids,
                    })
                  }
                  title={`Liberar todos los lotes activos de ${group.usuario} (${group.ids.length})`}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border text-[10px] font-black uppercase transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${group.theme.chipBg} ${group.theme.chipBorder} ${group.theme.chipText} hover:brightness-125`}
                >
                  <Trash2 className="w-3 h-3" />
                  <span>
                    Limpiar {group.usuario} ({group.ids.length})
                  </span>
                </button>
              ))}

              {/* Botón para limpiar todos cuando hay varios usuarios o lotes */}
              {parsedLotesActivos.length > 1 && lotesByUser.length > 1 && (
                <button
                  type="button"
                  disabled={clearingBulk}
                  onClick={() =>
                    setConfirmClearModal({
                      title: `¿Liberar los ${parsedLotesActivos.length} lotes activos de todos los usuarios?`,
                      ids: parsedLotesActivos.map((l) => l.id),
                    })
                  }
                  title="Liberar todos los lotes activos de todos los usuarios de un solo clic"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/25 text-rose-200 text-[10px] font-black uppercase transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpiar todos ({parsedLotesActivos.length})</span>
                </button>
              )}

              {parsedLotesActivos.map((itemLote) => {
                const isReleasing = releasingLoteId === itemLote.id;
                const isEditing = editingLoteId === itemLote.id;
                const { theme } = itemLote;
                const currentMatchIdx = Math.min(
                  activeMatchIndices[itemLote.id] ?? 0,
                  Math.max(0, itemLote.matchCount - 1)
                );
                const isLoteAllSelected =
                  itemLote.matchCount > 0 &&
                  itemLote.matchedRows.every((r) => selectedRows.includes(r.rowNumber));

                return (
                  <div
                    key={itemLote.id}
                    className={`inline-flex items-center gap-2 px-3 py-1 rounded-xl border text-xs transition-all whitespace-nowrap ${theme.chipBg} ${theme.chipBorder}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${theme.dotBg} animate-pulse shrink-0`}
                    />
                    <span className={`font-black ${theme.chipText}`}>
                      {itemLote.usuario} ({itemLote.initials}):
                    </span>

                    {isEditing ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          onFocus={(e) => e.target.select()}
                          value={editingLoteValue}
                          disabled={replacingInChip}
                          onChange={(e) => setEditingLoteValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleConfirmInlineReplace(itemLote.id);
                            if (e.key === 'Escape') handleCancelEdit();
                          }}
                          className="w-24 px-1.5 py-0.5 rounded-md bg-black/50 border border-white/25 text-xs font-black text-white outline-none focus:border-[#00f2fe]"
                        />
                        <button
                          type="button"
                          disabled={replacingInChip || !editingLoteValue.trim()}
                          onClick={() => handleConfirmInlineReplace(itemLote.id)}
                          title="Guardar nuevo lote"
                          className="p-0.5 rounded-md text-emerald-300 hover:bg-emerald-500/20 cursor-pointer disabled:opacity-40"
                        >
                          {replacingInChip ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={replacingInChip}
                          onClick={handleCancelEdit}
                          title="Cancelar edición"
                          className="p-0.5 rounded-md text-gray-300 hover:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-black text-white">{itemLote.lote}</span>
                        {(itemLote.targetQty !== null || itemLote.matchCount > 0) && (
                          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/40 border border-white/15 text-[10px] font-mono font-black text-emerald-300">
                            <span>
                              {itemLote.matchCount > 0
                                ? `${currentMatchIdx + 1}/${itemLote.matchCount} ${
                                    itemLote.matchCount === 1 ? 'ítem' : 'ítems'
                                  }`
                                : '0 ítems'}
                            </span>
                            {itemLote.matchCount > 0 && (
                              <div className="inline-flex items-center border-l border-white/15 pl-1 ml-0.5 gap-0.5">
                                {onToggleSelectLoteRows && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleSelectLoteRows(itemLote.matchedRows)}
                                    title={
                                      isLoteAllSelected
                                        ? `Desmarcar casillas del lote "${itemLote.lote}"`
                                        : `Marcar casillas de los ${itemLote.matchCount} ítems del lote "${itemLote.lote}"`
                                    }
                                    className={`p-0.5 rounded hover:bg-white/15 cursor-pointer transition-colors ${
                                      isLoteAllSelected
                                        ? 'text-cyan-300'
                                        : 'text-gray-300 hover:text-cyan-300'
                                    }`}
                                  >
                                    {isLoteAllSelected ? (
                                      <CheckSquare className="w-3 h-3" />
                                    ) : (
                                      <Square className="w-3 h-3" />
                                    )}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToMatch(
                                      itemLote.id,
                                      itemLote.matchedRows,
                                      -1
                                    )
                                  }
                                  title="Ir al ítem anterior de este lote"
                                  className="p-0.5 rounded hover:bg-white/15 text-gray-200 hover:text-white cursor-pointer"
                                >
                                  <ChevronUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToMatch(
                                      itemLote.id,
                                      itemLote.matchedRows,
                                      1
                                    )
                                  }
                                  title="Ir al siguiente ítem de este lote"
                                  className="p-0.5 rounded hover:bg-white/15 text-gray-200 hover:text-white cursor-pointer"
                                >
                                  <ChevronDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                        <span className="text-[10px] font-mono text-gray-300/80">
                          ({itemLote.hora})
                        </span>
                        <button
                          type="button"
                          disabled={isReleasing || clearingBulk}
                          onClick={() => handleStartEdit(itemLote)}
                          title="Cambiar este lote por otro"
                          className="p-0.5 rounded-md text-gray-300 hover:text-amber-300 hover:bg-amber-500/20 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={isReleasing || clearingBulk}
                          onClick={() => onReleaseLote(itemLote.id)}
                          title="Liberar lote al terminar"
                          className="ml-0.5 p-0.5 rounded-md text-gray-300 hover:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {isReleasing ? (
                            <RefreshCw className="w-3 h-3 animate-spin" />
                          ) : (
                            <X className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleLotesBarPosition}
              title={
                lotesBarPosition === 'top'
                  ? 'Fijar esta barra en la parte inferior de la pantalla'
                  : 'Fijar esta barra en la parte superior de la pantalla'
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-gray-300 hover:text-cyan-200 border border-white/15 hover:border-cyan-400/40 text-[10px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              {lotesBarPosition === 'top' ? (
                <>
                  <ArrowDown className="w-3 h-3 text-cyan-400" />
                  <span>Abajo</span>
                </>
              ) : (
                <>
                  <ArrowUp className="w-3 h-3 text-cyan-400" />
                  <span>Arriba</span>
                </>
              )}
            </button>
          </div>

          {/* Sugeridos y toma rápida visibles incluso con las barras superiores ocultas */}
          {!showControlsBar && (hasAnySuggestions || !latestUserLote) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {suggestedLotes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-amber-300 mr-0.5">
                      <Sparkles className="w-3 h-3" />
                      <span>
                        {isDuplicadosTab ? 'Duplicados sugeridos:' : 'Sugeridos:'}
                      </span>
                    </span>
                    {suggestedLotes.map((sug) => (
                      <button
                        key={sug.label}
                        type="button"
                        disabled={claimingLote}
                        onClick={() => handlePickSuggestion(sug)}
                        title={
                          latestUserLote && operadorNombre.trim()
                            ? `Elegir si cambiar tu lote actual o tomar también "${sug.label}" (${sug.count} ítems)`
                            : operadorNombre.trim()
                            ? isDuplicadosTab
                              ? `Tomar ítem duplicado "${sug.label}" (${sug.count} filas)`
                              : `Tomar lote "${sug.label}" (${sug.count} ítems)`
                            : isDuplicadosTab
                            ? `Seleccionar ítem duplicado "${sug.label}" (${sug.count} filas)`
                            : `Seleccionar lote "${sug.label}" (${sug.count} ítems)`
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/40 hover:bg-amber-500/20 border border-white/10 hover:border-amber-400/50 text-[11px] font-mono font-bold text-gray-200 hover:text-amber-200 transition-all cursor-pointer disabled:opacity-40"
                      >
                        <span>{sug.label}</span>
                        <span className="text-[10px] px-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {sug.count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {suggestedLotesLeast.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-cyan-300 mr-0.5">
                      <Sparkles className="w-3 h-3" />
                      <span>Menos ítems:</span>
                    </span>
                    {suggestedLotesLeast.map((sug) => (
                      <button
                        key={sug.label}
                        type="button"
                        disabled={claimingLote}
                        onClick={() => handlePickSuggestion(sug)}
                        title={
                          latestUserLote && operadorNombre.trim()
                            ? `Elegir si cambiar tu lote actual o tomar también "${sug.label}" (${sug.count} ítems)`
                            : operadorNombre.trim()
                            ? `Tomar lote "${sug.label}" (${sug.count} ítems)`
                            : `Seleccionar lote "${sug.label}" (${sug.count} ítems)`
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/40 hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/50 text-[11px] font-mono font-bold text-gray-200 hover:text-cyan-200 transition-all cursor-pointer disabled:opacity-40"
                      >
                        <span>{sug.label}</span>
                        <span className="text-[10px] px-1 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {sug.count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!latestUserLote && (
                <div className="flex items-center gap-1.5 ml-auto">
                  <input
                    type="text"
                    placeholder={isDuplicadosTab ? 'Código o ítem...' : 'Cant. o estilo...'}
                    value={loteInput}
                    onChange={(e) => onLoteInputChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && operadorNombre.trim() && loteInput.trim()) {
                        onClaimLote();
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-black/50 border border-white/15 text-[11px] text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-32 sm:w-40"
                  />
                  <button
                    type="button"
                    onClick={() => onClaimLote()}
                    disabled={claimingLote || !operadorNombre.trim() || !loteInput.trim()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-[11px] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {claimingLote ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : (
                      <Plus className="w-3 h-3" />
                    )}
                    <span>Tomar</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal de confirmación cuando ya tienes un lote activo y eliges una sugerencia */}
      {pendingSuggestion && latestUserLote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setPendingSuggestion(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#12161f] border border-cyan-500/35 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-white">
                  Ya tienes un lote activo
                </h4>
                <p className="text-xs text-gray-300 mt-1">
                  Actualmente tienes el lote{' '}
                  <span className="font-mono font-black text-amber-300">
                    {latestUserLote.lote}
                  </span>
                  . ¿Qué deseas hacer con{' '}
                  <span className="font-mono font-black text-[#00f2fe]">
                    {pendingSuggestion.label}
                  </span>{' '}
                  ({pendingSuggestion.count}{' '}
                  {pendingSuggestion.count === 1 ? 'ítem' : 'ítems'})?
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingSuggestion(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={handleConfirmReplaceSuggestion}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-[#0b0e14] border border-amber-500/40 font-black text-xs transition-all cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5" />
                <span>Cambiar lote</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmAddSuggestion}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tomar también</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPendingSuggestion(null)}
              className="w-full py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Modal de confirmación para liberar varios lotes a la vez */}
      {confirmClearModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => !clearingBulk && setConfirmClearModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#12161f] border border-rose-500/35 shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-white">
                  {confirmClearModal.title}
                </h4>
                <p className="text-xs text-gray-300 mt-1">
                  Se liberarán {confirmClearModal.ids.length} lotes de la barra en tiempo real.
                </p>
              </div>
              <button
                type="button"
                disabled={clearingBulk}
                onClick={() => setConfirmClearModal(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={clearingBulk}
                onClick={handleExecuteBulkClear}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs transition-all cursor-pointer disabled:opacity-50"
              >
                {clearingBulk ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>{clearingBulk ? 'Liberando...' : 'Sí, liberar'}</span>
              </button>
              <button
                type="button"
                disabled={clearingBulk}
                onClick={() => setConfirmClearModal(null)}
                className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
