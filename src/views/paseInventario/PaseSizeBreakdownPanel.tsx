import React, { useMemo, useRef } from 'react';
import {
  Lock,
  Unlock,
  Save,
  Edit3,
  MapPin,
  KeyRound,
  X,
  Plus,
  Trash2,
  Loader2,
} from 'lucide-react';
import { InventoryItem, SizeBreakdownDraftRow } from './paseInventarioTypes';

interface PaseSizeBreakdownPanelProps {
  isCreatingBreakdown: boolean;
  isEditingStructure: boolean;
  onToggleEditStructure: () => void;
  sizeBreakdownBaseLabel: string;
  onChangeBaseLabel: (val: string) => void;
  sizeBreakdownRows: SizeBreakdownDraftRow[];
  focusedBreakdownRowKey: string | number | null;
  onFocusRowKey: (key: string | number | null) => void;
  breakdownColA: boolean;
  onChangeColA: (val: boolean) => void;
  breakdownColI: boolean;
  onChangeColI: (val: boolean) => void;
  breakdownUbicacion: string;
  onChangeUbicacion: (val: string) => void;
  breakdownComentario: string;
  onChangeComentario: (val: string) => void;
  ubicacionesList: string[];
  isUnlockedByPin: boolean;
  unlockedRowNumbers: number[];
  saving: boolean;
  archivingZeroRows: boolean;
  savingBreakdownProgress: string;
  breakdownHasPendingChanges: boolean;
  leftListItemRefs: React.MutableRefObject<Record<number, HTMLDivElement | null>>;
  onOpenPinModal: (rowNumber?: number) => void;
  onAgregarFilaSize: () => void;
  onEliminarFilaNuevaSize: (tempId: string) => void;
  onPromptRemoveExistingSize: (item: InventoryItem) => void;
  onClearRevisionComment: (rowNumber: number) => void;
  onClearAllRevisionComments: () => void;
  onUpdateField: (
    rowKey: string | number,
    field: 'sizeLabel' | 'colA' | 'colB' | 'colD' | 'colE' | 'colG' | 'colI' | 'colN' | 'colL',
    value: string | boolean
  ) => void;
  onSave: () => void;
  onClose: () => void;
}

export const PaseSizeBreakdownPanel: React.FC<PaseSizeBreakdownPanelProps> = ({
  isCreatingBreakdown,
  isEditingStructure,
  onToggleEditStructure,
  sizeBreakdownBaseLabel,
  onChangeBaseLabel,
  sizeBreakdownRows,
  focusedBreakdownRowKey,
  onFocusRowKey,
  breakdownColA,
  onChangeColA,
  breakdownColI,
  onChangeColI,
  breakdownUbicacion,
  onChangeUbicacion,
  breakdownComentario,
  onChangeComentario,
  ubicacionesList,
  isUnlockedByPin,
  unlockedRowNumbers,
  saving,
  archivingZeroRows,
  savingBreakdownProgress,
  breakdownHasPendingChanges,
  leftListItemRefs,
  onOpenPinModal,
  onAgregarFilaSize,
  onEliminarFilaNuevaSize,
  onPromptRemoveExistingSize,
  onClearRevisionComment,
  onClearAllRevisionComments,
  onUpdateField,
  onSave,
  onClose,
}) => {
  const breakdownInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const breakdownTotals = useMemo(() => {
    let sumNs = 0;
    let sumAlm = 0;
    let sumSal = 0;
    let sumN7 = 0;
    let sumBal = 0;
    for (const r of sizeBreakdownRows) {
      const ns = Number(r.colD) || 0;
      const alm = Number(r.colE) || 0;
      const sal = Number(r.colG) || 0;
      const n7 = Number(r.colN) || 0;
      sumNs += ns;
      sumAlm += alm;
      sumSal += sal;
      sumN7 += n7;
      sumBal += alm - sal + n7;
    }
    return { sumNs, sumAlm, sumSal, sumN7, sumBal, sumDif: sumBal - sumNs };
  }, [sizeBreakdownRows]);

  const hasNewRows = useMemo(
    () => sizeBreakdownRows.some((r) => Boolean(r.isNew)),
    [sizeBreakdownRows]
  );

  const breakdownHasSomeLockedRows = useMemo(
    () =>
      sizeBreakdownRows.some(
        (r) => !r.isNew && r.item.isLocked && !unlockedRowNumbers.includes(r.item.rowNumber)
      ) && !isUnlockedByPin,
    [sizeBreakdownRows, isUnlockedByPin, unlockedRowNumbers]
  );

  const breakdownAllRowsLocked = useMemo(
    () =>
      sizeBreakdownRows.length > 0 &&
      sizeBreakdownRows.every(
        (r) => !r.isNew && r.item.isLocked && !unlockedRowNumbers.includes(r.item.rowNumber)
      ) &&
      !isUnlockedByPin,
    [sizeBreakdownRows, isUnlockedByPin, unlockedRowNumbers]
  );

  const handleBreakdownCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colField: 'sizeLabel' | 'colB' | 'colD' | 'colE' | 'colG' | 'colN' | 'colL'
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const isUp = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
      const step = isUp ? -1 : 1;
      let targetIdx = rowIndex + step;
      while (targetIdx >= 0 && targetIdx < sizeBreakdownRows.length) {
        const targetEl = breakdownInputRefs.current[`${colField}_${targetIdx}`];
        if (targetEl && !targetEl.disabled) {
          targetEl.focus();
          targetEl.select();
          return;
        }
        targetIdx += step;
      }
      return;
    }

    if (
      (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
      (colField === 'colD' || colField === 'colE' || colField === 'colG' || colField === 'colN')
    ) {
      e.preventDefault();
      const draft = sizeBreakdownRows[rowIndex];
      if (!draft) return;
      const rowUnlocked = isUnlockedByPin || unlockedRowNumbers.includes(draft.item.rowNumber);
      const rowLocked = Boolean(!draft.isNew && draft.item.isLocked && !rowUnlocked);
      if (rowLocked) return;

      const rowKey = draft.isNew ? draft.tempId || rowIndex : draft.item.rowNumber;
      const currentVal = Number(draft[colField]) || 0;
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextVal = Math.max(0, currentVal + delta);

      onUpdateField(rowKey, colField, String(nextVal));
      requestAnimationFrame(() => {
        e.currentTarget?.select?.();
      });
    }
  };

  const canModifySizes = isCreatingBreakdown || isEditingStructure;

  return (
    <div className="relative h-full flex flex-col bg-[#12161f] border border-emerald-500/40 rounded-2xl p-3.5 shadow-xl space-y-3.5 overflow-hidden">
      {/* Overlay de carga que bloquea clics mientras se guarda en Google Sheets */}
      {saving && (
        <div className="absolute inset-0 z-50 bg-[#0b0e14]/80 backdrop-blur-sm flex flex-col items-center justify-center gap-3 p-6 text-center rounded-2xl">
          <div className="p-4 rounded-2xl bg-[#12161f] border border-emerald-500/40 shadow-[0_0_30px_rgba(16,185,129,0.25)] flex flex-col items-center gap-3 max-w-xs w-full">
            <Loader2 className="w-9 h-9 text-emerald-400 animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-black text-white">
                {savingBreakdownProgress || 'Guardando en Google Sheets...'}
              </p>
              <p className="text-[11px] text-gray-400">
                No cierres ni hagas clic hasta que termine.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Cabecera con botón Edit para activar Agregar / Quitar Size */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        {breakdownAllRowsLocked ? (
          <div className="flex-1 p-2.5 bg-rose-500/15 border border-rose-500/40 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Todas las tallas de este Size Breakdown están cerradas con candado.</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isCreatingBreakdown && (
                <button
                  type="button"
                  onClick={onToggleEditStructure}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black transition-colors cursor-pointer ${
                    isEditingStructure
                      ? 'bg-amber-400 text-black border-amber-300'
                      : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditingStructure ? 'Listo' : 'Edit'}</span>
                </button>
              )}

              {canModifySizes && (
                <button
                  type="button"
                  onClick={onAgregarFilaSize}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 text-[11px] font-black transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar Size</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenPinModal()}
                className="px-3 py-1 bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-rose-600 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Desbloquear con PIN</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-emerald-400 text-xs font-bold">
            <div className="flex flex-wrap items-center gap-2">
              {isCreatingBreakdown ? (
                <Plus className="w-4 h-4 text-[#00f2fe]" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
              <span>
                {isCreatingBreakdown
                  ? `Crear Nuevo • Size Breakdown (${sizeBreakdownRows.length})`
                  : `Modo Edición • Size Breakdown (${sizeBreakdownRows.length} tallas)`}
              </span>
              {!isCreatingBreakdown && (
                <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-[11px]">
                  {sizeBreakdownBaseLabel}
                </span>
              )}
              {breakdownHasSomeLockedRows && (
                <button
                  type="button"
                  onClick={() => onOpenPinModal()}
                  title="Hay tallas cerradas con candado en esta lista. Haz clic para desbloquearlas todas con PIN."
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-black cursor-pointer transition-colors"
                >
                  <Lock className="w-3 h-3" />
                  <span>Desbloquear cerradas</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!isCreatingBreakdown && (
                <button
                  type="button"
                  onClick={onToggleEditStructure}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black transition-colors cursor-pointer ${
                    isEditingStructure
                      ? 'bg-amber-400 text-black border-amber-300'
                      : 'bg-white/10 hover:bg-white/20 text-white border-white/20'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>{isEditingStructure ? 'Listo' : 'Edit'}</span>
                </button>
              )}

              {canModifySizes && (
                <button
                  type="button"
                  onClick={onAgregarFilaSize}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 text-[11px] font-black transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar Size</span>
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          title="Cerrar Formulario"
          className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nombre base editable al crear nuevo Size Breakdown */}
      {isCreatingBreakdown && (
        <div className="space-y-1 shrink-0">
          <label className="text-[10px] font-bold text-[#00f2fe] uppercase">
            Estilo + Color / Nombre Base del Ítem (se le añadirá "-SIZE" si indicas talla)
          </label>
          <input
            type="text"
            value={sizeBreakdownBaseLabel}
            onChange={(e) => onChangeBaseLabel(e.target.value)}
            placeholder="Ej. M2606553W-51 RB/GY/W/W"
            className="w-full bg-[#0d1017] border border-[#00f2fe]/40 rounded-xl p-2 text-xs text-white font-mono uppercase outline-none focus:border-[#00f2fe]"
          />
        </div>
      )}

      {/* Casillas globales Col A y Col I */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#0d1017] rounded-xl border border-white/10 shrink-0">
        <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
          <input
            type="checkbox"
            disabled={breakdownAllRowsLocked}
            checked={breakdownColA}
            onChange={(e) => onChangeColA(e.target.checked)}
            className="w-4 h-4 accent-[#00f2fe] rounded cursor-pointer"
          />
          <span>Col A: Marcar todos los Sizes como Validados</span>
        </label>

        {!isCreatingBreakdown && (
          <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
            <input
              type="checkbox"
              disabled={breakdownAllRowsLocked}
              checked={breakdownColI}
              onChange={(e) => onChangeColI(e.target.checked)}
              className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
            />
            <span>Col I: Cerrar Candado en los Sizes que cuadren</span>
          </label>
        )}
      </div>

      {/* Vista Responsive: Tarjetas en pantallas estrechas (md:hidden) */}
      <div className="md:hidden flex-1 space-y-2 max-h-[580px] overflow-y-auto custom-scrollbar pr-0.5">
        {sizeBreakdownRows.map((draft, idx) => {
          const it = draft.item;
          const rowKey = draft.isNew ? draft.tempId || idx : it.rowNumber;
          const ns = Number(draft.colD) || 0;
          const alm = Number(draft.colE) || 0;
          const sal = Number(draft.colG) || 0;
          const n7 = Number(draft.colN) || 0;
          const bal = alm - sal + n7;
          const dif = bal - ns;
          const canLockThisRow = dif === 0;
          const rowUnlocked = isUnlockedByPin || unlockedRowNumbers.includes(it.rowNumber);
          const rowLocked = Boolean(!draft.isNew && it.isLocked && !rowUnlocked);
          const isRowActive = focusedBreakdownRowKey === rowKey;
          const currentComment = draft.colL !== undefined ? draft.colL : it.colL_Comentario || '';
          const hasRevisionTag = /\[?revisi[óo]n/i.test(String(currentComment));
          const rowColA = draft.colA !== undefined ? Boolean(draft.colA) : Boolean(it.colA_Validado);
          const rowColI = draft.colI !== undefined ? Boolean(draft.colI) : Boolean(it.colI_Candado);

          const activateRowFocus = () => {
            onFocusRowKey(rowKey);
            if (!draft.isNew && it.rowNumber > 0) {
              leftListItemRefs.current[it.rowNumber]?.scrollIntoView({
                block: 'nearest',
                behavior: 'smooth',
              });
            }
          };

          return (
            <div
              key={rowKey}
              onClick={activateRowFocus}
              className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                isRowActive
                  ? 'bg-amber-500/15 border-amber-400'
                  : 'bg-[#0d1017] border-white/10'
              }`}
            >
              {/* Fila superior: Size, Código, Newsoft, DIF */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  {draft.isNew ? (
                    <input
                      type="text"
                      value={draft.sizeLabel}
                      placeholder="Size"
                      onFocus={activateRowFocus}
                      onChange={(e) => onUpdateField(rowKey, 'sizeLabel', e.target.value)}
                      className="w-16 bg-[#12161f] border border-[#00f2fe]/40 rounded-lg py-1 px-2 text-xs font-mono font-black text-amber-300 uppercase outline-none"
                    />
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-mono font-black text-xs">
                      {draft.sizeLabel}
                    </span>
                  )}
                  {draft.isNew ? (
                    <input
                      type="text"
                      value={draft.colB}
                      placeholder="Código Col B..."
                      onFocus={activateRowFocus}
                      onChange={(e) => onUpdateField(rowKey, 'colB', e.target.value)}
                      className="w-28 bg-[#12161f] border border-[#00f2fe]/40 rounded-lg py-1 px-2 text-xs font-mono text-white outline-none"
                    />
                  ) : (
                    <span className="font-mono text-[11px] text-gray-300 font-bold">
                      {draft.colB}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-cyan-300 font-black">Bal: {bal}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded font-black text-[11px] ${
                      dif === 0
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-rose-500/15 text-rose-400'
                    }`}
                  >
                    DIF: {dif}
                  </span>
                </div>
              </div>

              {/* Campos numéricos en grid 4 columnas */}
              <div className="grid grid-cols-4 gap-1.5">
                <label className="space-y-0.5">
                  <span className="block text-[9px] font-bold text-indigo-400 uppercase text-center">
                    NS (D)
                  </span>
                  <input
                    type="number"
                    disabled={rowLocked}
                    value={draft.colD}
                    onFocus={activateRowFocus}
                    onChange={(e) => onUpdateField(rowKey, 'colD', e.target.value)}
                    className="w-full rounded-lg py-1 px-1 text-center text-xs font-bold text-white bg-[#12161f] border border-indigo-500/40 outline-none disabled:opacity-50"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="block text-[9px] font-bold text-amber-400 uppercase text-center">
                    Alm (E)
                  </span>
                  <input
                    type="number"
                    disabled={rowLocked}
                    value={draft.colE}
                    onFocus={activateRowFocus}
                    onChange={(e) => onUpdateField(rowKey, 'colE', e.target.value)}
                    className="w-full rounded-lg py-1 px-1 text-center text-xs font-black text-white bg-[#12161f] border border-amber-500/40 outline-none disabled:opacity-50"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="block text-[9px] font-bold text-rose-400 uppercase text-center">
                    Sal (G)
                  </span>
                  <input
                    type="number"
                    disabled={rowLocked}
                    value={draft.colG}
                    onFocus={activateRowFocus}
                    onChange={(e) => onUpdateField(rowKey, 'colG', e.target.value)}
                    className="w-full rounded-lg py-1 px-1 text-center text-xs font-bold text-white bg-[#12161f] border border-rose-500/35 outline-none disabled:opacity-50"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="block text-[9px] font-bold text-purple-400 uppercase text-center">
                    N7 (N)
                  </span>
                  <input
                    type="number"
                    disabled={rowLocked}
                    value={draft.colN}
                    onFocus={activateRowFocus}
                    onChange={(e) => onUpdateField(rowKey, 'colN', e.target.value)}
                    className="w-full rounded-lg py-1 px-1 text-center text-xs font-bold text-white bg-[#12161f] border border-purple-500/35 outline-none disabled:opacity-50"
                  />
                </label>
              </div>

              {/* Comentario + Controles de Estado */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  disabled={rowLocked}
                  value={currentComment}
                  placeholder="Obs. talla..."
                  onFocus={activateRowFocus}
                  onChange={(e) => onUpdateField(rowKey, 'colL', e.target.value)}
                  className="flex-1 min-w-[120px] rounded-lg py-1 px-2 text-[11px] text-white bg-[#12161f] border border-white/15 focus:border-amber-400 outline-none disabled:opacity-50"
                />

                {draft.isNew ? (
                  <div className="inline-flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 text-[10px] font-bold text-[#00f2fe] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rowColA}
                        onChange={(e) => onUpdateField(rowKey, 'colA', e.target.checked)}
                        className="w-3 h-3 accent-[#00f2fe] rounded cursor-pointer"
                      />
                      <span>Val</span>
                    </label>
                    <span className="px-1.5 py-0.5 rounded bg-[#00f2fe]/15 text-[#00f2fe] text-[9px] font-black">
                      Nuevo
                    </span>
                    {sizeBreakdownRows.length > 1 && draft.tempId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEliminarFilaNuevaSize(draft.tempId!);
                        }}
                        title="Quitar fila nueva"
                        className="text-gray-400 hover:text-rose-400 cursor-pointer p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1 flex-wrap">
                    {rowLocked ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPinModal(it.rowNumber);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-bold cursor-pointer"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Abrir</span>
                      </button>
                    ) : (
                      <>
                        <label className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={rowColA}
                            onChange={(e) => onUpdateField(rowKey, 'colA', e.target.checked)}
                            className="w-3 h-3 accent-emerald-400 rounded cursor-pointer"
                          />
                          <span>Val</span>
                        </label>
                        <label
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold select-none ${
                            canLockThisRow
                              ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 cursor-pointer'
                              : 'bg-white/5 border-white/10 text-gray-500 opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={!canLockThisRow}
                            checked={canLockThisRow && rowColI}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              onUpdateField(rowKey, 'colI', checked);
                              if (checked && !rowColA) {
                                onUpdateField(rowKey, 'colA', true);
                              }
                            }}
                            className="w-3 h-3 accent-amber-400 rounded cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span>Cerrar</span>
                        </label>
                      </>
                    )}
                    {hasRevisionTag && !rowColI && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearRevisionComment(it.rowNumber);
                        }}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-orange-500/20 text-orange-300 border border-orange-400/40 text-[9px] font-black cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                        <span>Quitar Rev.</span>
                      </button>
                    )}
                    {isEditingStructure && (
                      <button
                        type="button"
                        disabled={rowLocked || archivingZeroRows}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPromptRemoveExistingSize(it);
                        }}
                        className="p-1 rounded-md bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white cursor-pointer disabled:opacity-30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Totales en móvil */}
        <div className="bg-[#161b26] border border-white/10 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-black">
          <span className="text-gray-300 uppercase">Totales ({sizeBreakdownRows.length})</span>
          <div className="flex items-center gap-2.5">
            <span className="text-indigo-300">NS: {breakdownTotals.sumNs}</span>
            <span className="text-amber-300">Alm: {breakdownTotals.sumAlm}</span>
            <span className="text-cyan-300">Bal: {breakdownTotals.sumBal}</span>
            <span
              className={`px-1.5 py-0.5 rounded ${
                breakdownTotals.sumDif === 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              DIF: {breakdownTotals.sumDif}
            </span>
          </div>
        </div>
      </div>

      {/* Tabla de Size Breakdown en escritorio (hidden md:block) */}
      <div className="hidden md:flex md:flex-col flex-1 min-h-0 bg-[#0d1017] border border-white/10 rounded-xl overflow-hidden">
        <div className="overflow-x-auto overflow-y-auto flex-1 max-h-[580px] custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#161b26] border-b border-white/10 text-[10px] font-black uppercase text-gray-400 sticky top-0 z-10">
                <th className="py-2 px-2">Size</th>
                <th className="py-2 px-1.5">Código</th>
                <th className="py-2 px-1 text-center text-indigo-400 w-16">NS (D)</th>
                <th className="py-2 px-1 text-center text-amber-400 w-16">Alm (E)</th>
                <th className="py-2 px-1 text-center text-rose-400 w-14">Sal (G)</th>
                <th className="py-2 px-1 text-center text-purple-400 w-14">N7 (N)</th>
                <th className="py-2 px-1.5 text-center text-cyan-400">Newsoft</th>
                <th className="py-2 px-1.5 text-center text-[#00f2fe]">DIF</th>
                <th className="py-2 px-1.5 text-left text-gray-300 min-w-[110px]">Comentario (L)</th>
                <th className="py-2 px-1.5 text-center min-w-[130px]">Estado (A / I)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {sizeBreakdownRows.map((draft, idx) => {
                const it = draft.item;
                const rowKey = draft.isNew ? draft.tempId || idx : it.rowNumber;
                const ns = Number(draft.colD) || 0;
                const alm = Number(draft.colE) || 0;
                const sal = Number(draft.colG) || 0;
                const n7 = Number(draft.colN) || 0;
                const bal = alm - sal + n7;
                const dif = bal - ns;
                const canLockThisRow = dif === 0;
                const rowUnlocked = isUnlockedByPin || unlockedRowNumbers.includes(it.rowNumber);
                const rowLocked = Boolean(!draft.isNew && it.isLocked && !rowUnlocked);
                const isRowActive = focusedBreakdownRowKey === rowKey;
                const currentComment = draft.colL !== undefined ? draft.colL : it.colL_Comentario || '';
                const hasRevisionTag = /\[?revisi[óo]n/i.test(String(currentComment));
                const rowColA = draft.colA !== undefined ? Boolean(draft.colA) : Boolean(it.colA_Validado);
                const rowColI = draft.colI !== undefined ? Boolean(draft.colI) : Boolean(it.colI_Candado);

                const activateRowFocus = (e?: React.FocusEvent<HTMLInputElement>) => {
                  onFocusRowKey(rowKey);
                  if (!draft.isNew && it.rowNumber > 0) {
                    leftListItemRefs.current[it.rowNumber]?.scrollIntoView({
                      block: 'nearest',
                      behavior: 'smooth',
                    });
                  }
                  e?.target.select();
                };

                return (
                  <tr
                    key={rowKey}
                    onClick={() => onFocusRowKey(rowKey)}
                    className={`transition-colors ${
                      isRowActive
                        ? 'bg-amber-500/20 border-l-4 border-l-amber-400 shadow-[inset_0_0_18px_rgba(245,158,11,0.18)]'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <td className="py-1.5 px-2 font-black font-mono whitespace-nowrap">
                      {draft.isNew ? (
                        <input
                          ref={(el) => {
                            breakdownInputRefs.current[`sizeLabel_${idx}`] = el;
                          }}
                          type="text"
                          value={draft.sizeLabel}
                          placeholder="Ej. 11"
                          onFocus={activateRowFocus}
                          onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'sizeLabel')}
                          onChange={(e) => onUpdateField(rowKey, 'sizeLabel', e.target.value)}
                          className="w-14 bg-[#12161f] border border-[#00f2fe]/40 focus:border-[#00f2fe] rounded-lg py-1 px-1.5 text-xs font-mono font-black text-amber-300 uppercase outline-none"
                        />
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md ${
                            isRowActive
                              ? 'bg-amber-400 text-black font-black shadow-sm'
                              : 'text-amber-300'
                          }`}
                        >
                          {draft.sizeLabel}
                        </span>
                      )}
                    </td>

                    <td
                      className={`py-1.5 px-1.5 font-mono text-[11px] whitespace-nowrap ${
                        isRowActive ? 'text-white font-bold' : 'text-gray-300'
                      }`}
                    >
                      {draft.isNew ? (
                        <input
                          ref={(el) => {
                            breakdownInputRefs.current[`colB_${idx}`] = el;
                          }}
                          type="text"
                          value={draft.colB}
                          placeholder="Código..."
                          onFocus={activateRowFocus}
                          onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colB')}
                          onChange={(e) => onUpdateField(rowKey, 'colB', e.target.value)}
                          className="w-24 bg-[#12161f] border border-[#00f2fe]/40 focus:border-[#00f2fe] rounded-lg py-1 px-1.5 text-xs font-mono text-white outline-none"
                        />
                      ) : (
                        draft.colB
                      )}
                    </td>

                    <td className="py-1.5 px-1 text-center">
                      <input
                        ref={(el) => {
                          breakdownInputRefs.current[`colD_${idx}`] = el;
                        }}
                        type="number"
                        disabled={rowLocked}
                        value={draft.colD}
                        onFocus={activateRowFocus}
                        onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colD')}
                        onChange={(e) => onUpdateField(rowKey, 'colD', e.target.value)}
                        className={`w-16 rounded-lg py-1 px-1 text-center font-bold text-white outline-none disabled:opacity-50 transition-all ${
                          isRowActive
                            ? 'bg-[#0b0e14] border-2 border-indigo-400 ring-2 ring-indigo-400/30'
                            : 'bg-[#12161f] border border-indigo-500/40 focus:border-indigo-400'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-1 text-center">
                      <input
                        ref={(el) => {
                          breakdownInputRefs.current[`colE_${idx}`] = el;
                        }}
                        type="number"
                        disabled={rowLocked}
                        value={draft.colE}
                        onFocus={activateRowFocus}
                        onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colE')}
                        onChange={(e) => onUpdateField(rowKey, 'colE', e.target.value)}
                        className={`w-16 rounded-lg py-1 px-1 text-center font-black text-white outline-none disabled:opacity-50 transition-all ${
                          isRowActive
                            ? 'bg-[#0b0e14] border-2 border-amber-400 ring-2 ring-amber-400/30'
                            : 'bg-[#12161f] border border-amber-500/40 focus:border-amber-400'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-1 text-center">
                      <input
                        ref={(el) => {
                          breakdownInputRefs.current[`colG_${idx}`] = el;
                        }}
                        type="number"
                        disabled={rowLocked}
                        value={draft.colG}
                        onFocus={activateRowFocus}
                        onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colG')}
                        onChange={(e) => onUpdateField(rowKey, 'colG', e.target.value)}
                        className={`w-14 rounded-lg py-1 px-1 text-center font-bold text-white outline-none disabled:opacity-50 transition-all ${
                          isRowActive
                            ? 'bg-[#0b0e14] border border-rose-400'
                            : 'bg-[#12161f] border border-rose-500/35 focus:border-rose-400'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-1 text-center">
                      <input
                        ref={(el) => {
                          breakdownInputRefs.current[`colN_${idx}`] = el;
                        }}
                        type="number"
                        disabled={rowLocked}
                        value={draft.colN}
                        onFocus={activateRowFocus}
                        onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colN')}
                        onChange={(e) => onUpdateField(rowKey, 'colN', e.target.value)}
                        className={`w-14 rounded-lg py-1 px-1 text-center font-bold text-white outline-none disabled:opacity-50 transition-all ${
                          isRowActive
                            ? 'bg-[#0b0e14] border border-purple-400'
                            : 'bg-[#12161f] border border-purple-500/35 focus:border-purple-400'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-1.5 text-center font-black text-cyan-300">{bal}</td>

                    <td className="py-1.5 px-1.5 text-center">
                      <span
                        className={`inline-block min-w-[28px] px-1.5 py-0.5 rounded font-black text-[11px] ${
                          dif === 0
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {dif}
                      </span>
                    </td>

                    <td className="py-1.5 px-1.5">
                      <input
                        ref={(el) => {
                          breakdownInputRefs.current[`colL_${idx}`] = el;
                        }}
                        type="text"
                        disabled={rowLocked}
                        value={currentComment}
                        placeholder="Obs. talla..."
                        onFocus={activateRowFocus}
                        onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colL')}
                        onChange={(e) => onUpdateField(rowKey, 'colL', e.target.value)}
                        className={`w-28 rounded-lg py-1 px-1.5 text-[11px] text-white outline-none disabled:opacity-50 transition-all ${
                          isRowActive
                            ? 'bg-[#0b0e14] border border-amber-400'
                            : 'bg-[#12161f] border border-white/15 focus:border-amber-400'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-1.5 text-center">
                      {draft.isNew ? (
                        <div className="inline-flex items-center gap-1">
                          <label className="inline-flex items-center gap-1 text-[10px] font-bold text-[#00f2fe] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rowColA}
                              onChange={(e) => onUpdateField(rowKey, 'colA', e.target.checked)}
                              className="w-3 h-3 accent-[#00f2fe] rounded cursor-pointer"
                            />
                            <span>Val</span>
                          </label>
                          <span className="px-1.5 py-0.5 rounded bg-[#00f2fe]/15 text-[#00f2fe] text-[9px] font-black">
                            Nuevo
                          </span>
                          {sizeBreakdownRows.length > 1 && draft.tempId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onEliminarFilaNuevaSize(draft.tempId!);
                              }}
                              title="Quitar fila nueva"
                              className="text-gray-400 hover:text-rose-400 cursor-pointer p-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-center gap-1 flex-wrap">
                          {rowLocked ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenPinModal(it.rowNumber);
                              }}
                              title="Clic para desbloquear con PIN únicamente esta talla"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-bold transition-colors cursor-pointer"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Abrir</span>
                            </button>
                          ) : (
                            <>
                              <label
                                title="Marcar/desmarcar Validado (Col A) solo en esta talla"
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 cursor-pointer select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={rowColA}
                                  onChange={(e) => onUpdateField(rowKey, 'colA', e.target.checked)}
                                  className="w-3 h-3 accent-emerald-400 rounded cursor-pointer"
                                />
                                <span>Val</span>
                              </label>

                              <label
                                title={
                                  canLockThisRow
                                    ? 'Cerrar/abrir Candado (Col I) solo en esta talla'
                                    : 'Requiere DIF = 0 para cerrar candado'
                                }
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold select-none ${
                                  canLockThisRow
                                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-300 cursor-pointer'
                                    : 'bg-white/5 border-white/10 text-gray-500 opacity-50 cursor-not-allowed'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={!canLockThisRow}
                                  checked={canLockThisRow && rowColI}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    onUpdateField(rowKey, 'colI', checked);
                                    if (checked && !rowColA) {
                                      onUpdateField(rowKey, 'colA', true);
                                    }
                                  }}
                                  className="w-3 h-3 accent-amber-400 rounded cursor-pointer disabled:cursor-not-allowed"
                                />
                                <span>Cerrar</span>
                              </label>
                            </>
                          )}

                          {hasRevisionTag && !rowColI && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onClearRevisionComment(it.rowNumber);
                              }}
                              title={`Borrar etiqueta de revisión: ${currentComment}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-orange-500/20 hover:bg-orange-500 text-orange-300 hover:text-black border border-orange-400/40 text-[9px] font-black transition-colors cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                              <span>Quitar Rev.</span>
                            </button>
                          )}

                          {isEditingStructure && (
                            <button
                              type="button"
                              disabled={rowLocked || archivingZeroRows}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPromptRemoveExistingSize(it);
                              }}
                              title={
                                rowLocked
                                  ? 'Desbloquea el candado con PIN para quitar esta talla'
                                  : `Quitar talla ${draft.sizeLabel} (${it.colB_Codigo})`
                              }
                              className="p-1 rounded-md bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-[#161b26] border-t border-white/15 font-black text-xs">
                <td colSpan={2} className="py-2 px-2 text-gray-300 uppercase text-[10px]">
                  Totales ({sizeBreakdownRows.length})
                </td>
                <td className="py-2 px-1 text-center text-indigo-300">
                  {breakdownTotals.sumNs}
                </td>
                <td className="py-2 px-1 text-center text-amber-300">
                  {breakdownTotals.sumAlm}
                </td>
                <td className="py-2 px-1 text-center text-rose-300">
                  {breakdownTotals.sumSal}
                </td>
                <td className="py-2 px-1 text-center text-purple-300">
                  {breakdownTotals.sumN7}
                </td>
                <td className="py-2 px-1.5 text-center text-cyan-300">
                  {breakdownTotals.sumBal}
                </td>
                <td className="py-2 px-1.5 text-center">
                  <span
                    className={`px-2 py-0.5 rounded ${
                      breakdownTotals.sumDif === 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {breakdownTotals.sumDif}
                  </span>
                </td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Ubicación y Comentario general */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0">
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-400" /> Col H: Ubicación (Size Breakdown)
          </label>
          <input
            type="text"
            list="pase-ubicaciones-datalist"
            disabled={breakdownAllRowsLocked && !hasNewRows}
            value={breakdownUbicacion}
            onChange={(e) => onChangeUbicacion(e.target.value)}
            placeholder="Escribe ubicación (ej. H-1-7)..."
            className="w-full bg-[#0d1017] border border-white/10 focus:border-amber-400 rounded-xl p-2 text-xs text-white font-mono uppercase outline-none disabled:opacity-50"
          />
          <datalist id="pase-ubicaciones-datalist">
            {ubicacionesList.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-bold text-gray-400 uppercase">
              Col L: Comentario general (opcional)
            </label>
            <button
              type="button"
              disabled={breakdownAllRowsLocked}
              onClick={onClearAllRevisionComments}
              title="Borra la etiqueta [REVISIÓN] de todas las tallas editables"
              className="text-[10px] font-bold text-orange-300 hover:text-orange-200 underline cursor-pointer disabled:opacity-40"
            >
              Limpiar [REVISIÓN] en todas
            </button>
          </div>
          <input
            type="text"
            disabled={breakdownAllRowsLocked && !hasNewRows}
            value={breakdownComentario}
            onChange={(e) => onChangeComentario(e.target.value)}
            placeholder="Aplicar observación a todas las tallas..."
            className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white disabled:opacity-50"
          />
        </div>
      </div>

      {/* Botonera Guardar */}
      <div className="pt-3 flex flex-wrap justify-between items-center gap-2 border-t border-white/10 shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
        >
          Cancelar
        </button>

        <button
          type="button"
          onClick={onSave}
          disabled={saving || (breakdownAllRowsLocked && !hasNewRows) || !breakdownHasPendingChanges}
          className="px-7 py-2.5 rounded-xl bg-emerald-500 text-black font-black text-xs hover:bg-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all cursor-pointer flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          <span>
            {saving
              ? savingBreakdownProgress || 'Guardando...'
              : !breakdownHasPendingChanges
              ? 'Sin cambios pendientes'
              : isCreatingBreakdown
              ? `Crear & Guardar Size Breakdown (${sizeBreakdownRows.length})`
              : `Confirmar & Guardar Size Breakdown (${sizeBreakdownRows.length})`}
          </span>
        </button>
      </div>
    </div>
  );
};
