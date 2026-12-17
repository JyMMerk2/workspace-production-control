import React from 'react';
import {
  Printer,
  X,
  PackagePlus,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  Trash2,
  Search,
  ExternalLink,
  Download,
  RotateCcw,
  Archive,
  Lock,
  KeyRound,
  Unlock,
} from 'lucide-react';
import {
  ArchivedZeroItem,
  MAX_ARCHIVE_BATCH,
  PAPELERA_SHEET_URL,
  SheetRowItem,
} from './desgloseTypes';

interface DesglosePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeTabLabel: string;
  currentPage: number;
  totalPages: number;
  paginatedCount: number;
  filteredCount: number;
  searchTerm: string;
  onPrint: (scope: 'CURRENT_PAGE' | 'FULL_TAB') => void;
}

export const DesglosePrintModal: React.FC<DesglosePrintModalProps> = ({
  isOpen,
  onClose,
  activeTabLabel,
  currentPage,
  totalPages,
  paginatedCount,
  filteredCount,
  searchTerm,
  onPrint,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
      <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-[0_0_30px_rgba(0,242,254,0.25)]">
        <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2 text-[#00f2fe] font-black text-xs uppercase tracking-wider">
            <Printer className="w-4 h-4" />
            <span>Imprimir Pestaña: {activeTabLabel}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-gray-300">
          Selecciona el alcance que deseas imprimir en la hoja de conteo (incluye columna vacía de{' '}
          <strong className="text-amber-300">Conteo Físico</strong>):
        </p>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onPrint('CURRENT_PAGE')}
            disabled={paginatedCount === 0}
            className="w-full p-3 rounded-xl bg-[#0d1017] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/50 flex items-center justify-between text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <div>
              <div className="text-xs font-black text-white">Solo la Página Actual</div>
              <div className="text-[11px] text-gray-400">
                Página {currentPage} de {totalPages} visible en pantalla
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-mono font-black text-xs">
              {paginatedCount.toLocaleString()}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onPrint('FULL_TAB')}
            disabled={filteredCount === 0}
            className="w-full p-3 rounded-xl bg-[#0d1017] hover:bg-[#00f2fe]/15 border border-white/10 hover:border-[#00f2fe]/50 flex items-center justify-between text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <div>
              <div className="text-xs font-black text-white">
                Toda la Pestaña ({activeTabLabel})
              </div>
              <div className="text-[11px] text-gray-400">
                {searchTerm.trim()
                  ? `Todos los resultados filtrados por "${searchTerm.trim()}"`
                  : 'Listado completo de esta pestaña'}
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe] font-mono font-black text-xs">
              {filteredCount.toLocaleString()}
            </span>
          </button>
        </div>

        <div className="pt-1 text-right">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-white/10 text-xs font-bold text-gray-400 hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};

interface DesgloseNewItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  newCodigo: string;
  onNewCodigoChange: (val: string) => void;
  newItemDesc: string;
  onNewItemDescChange: (val: string) => void;
  newNs: string;
  onNewNsChange: (val: string) => void;
  newAlmacen: string;
  onNewAlmacenChange: (val: string) => void;
  newSalida: string;
  onNewSalidaChange: (val: string) => void;
  newNave7: string;
  onNewNave7Change: (val: string) => void;
  newUbicacion: string;
  onNewUbicacionChange: (val: string) => void;
  newComentario: string;
  onNewComentarioChange: (val: string) => void;
  newValidado: boolean;
  onNewValidadoChange: (val: boolean) => void;
  savingNewItem: boolean;
  newItemServerError: string | null;
  newItemDuplicateMatch: { reason: string; item: SheetRowItem } | null;
  onSave: () => void;
}

export const DesgloseNewItemModal: React.FC<DesgloseNewItemModalProps> = ({
  isOpen,
  onClose,
  newCodigo,
  onNewCodigoChange,
  newItemDesc,
  onNewItemDescChange,
  newNs,
  onNewNsChange,
  newAlmacen,
  onNewAlmacenChange,
  newSalida,
  onNewSalidaChange,
  newNave7,
  onNewNave7Change,
  newUbicacion,
  onNewUbicacionChange,
  newComentario,
  onNewComentarioChange,
  newValidado,
  onNewValidadoChange,
  savingNewItem,
  newItemServerError,
  newItemDuplicateMatch,
  onSave,
}) => {
  if (!isOpen) return null;

  const previewNewsoft =
    (parseFloat(newAlmacen) || 0) -
    (parseFloat(newSalida) || 0) +
    (parseFloat(newNave7) || 0);
  const previewDif = previewNewsoft - (parseFloat(newNs) || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-lg p-6 shadow-[0_0_40px_rgba(0,242,254,0.25)] space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
            <PackagePlus className="w-4 h-4" /> Agregar Artículo Nuevo a PROGRESO
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {(newItemDuplicateMatch || newItemServerError) && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/50 text-rose-200 text-xs flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-black uppercase text-rose-300 text-[11px]">
                {newItemDuplicateMatch ||
                (newItemServerError && newItemServerError.includes('DUPLICADO'))
                  ? '¡Registro Duplicado Detectado!'
                  : 'Error al Guardar Artículo'}
              </div>
              <p>
                {newItemDuplicateMatch
                  ? newItemDuplicateMatch.reason
                  : newItemServerError}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Código Componente (Col B) *
            </label>
            <input
              type="text"
              placeholder="Ej. 1054890"
              value={newCodigo}
              onChange={(e) => onNewCodigoChange(e.target.value)}
              autoFocus
              className={`w-full px-3 py-2 rounded-xl bg-[#0d1017] border text-white font-mono font-bold outline-none ${
                newItemDuplicateMatch
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#00f2fe]'
              }`}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Ubicación (Col H)
            </label>
            <input
              type="text"
              placeholder="Ej. B-12-1"
              value={newUbicacion}
              onChange={(e) => onNewUbicacionChange(e.target.value.toUpperCase())}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-[#00f2fe] text-white font-mono uppercase outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Descripción del Ítem NT/NS (Col C) *
            </label>
            <input
              type="text"
              placeholder="Ej. BM-11002-14 RD/W-L"
              value={newItemDesc}
              onChange={(e) => onNewItemDescChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-[#00f2fe] text-white font-semibold outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Cantidad NetSuite (Col D)
            </label>
            <input
              type="number"
              value={newNs}
              onChange={(e) => onNewNsChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-indigo-400 text-white font-mono text-right outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-emerald-400 mb-1">
              Cantidad Inventario / Almacén (Col E)
            </label>
            <input
              type="number"
              value={newAlmacen}
              onChange={(e) => onNewAlmacenChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-emerald-400 text-white font-mono text-right outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-rose-400 mb-1">
              Salida (Col G)
            </label>
            <input
              type="number"
              value={newSalida}
              onChange={(e) => onNewSalidaChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-rose-400 text-white font-mono text-right outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-purple-400 mb-1">
              Nave 7 (Col N)
            </label>
            <input
              type="number"
              value={newNave7}
              onChange={(e) => onNewNave7Change(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-purple-400 text-white font-mono text-right outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              Comentarios (Col L)
            </label>
            <input
              type="text"
              placeholder="Observación opcional..."
              value={newComentario}
              onChange={(e) => onNewComentarioChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 focus:border-amber-400 text-white outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#0d1017] border border-white/10 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-gray-200 font-bold">
            <input
              type="checkbox"
              checked={newValidado}
              onChange={(e) => onNewValidadoChange(e.target.checked)}
              className="w-4 h-4 accent-emerald-400 rounded"
            />
            <span>Marcar como Validado OK (Col A)</span>
          </label>

          <div className="flex items-center gap-4 font-mono">
            <div>
              <span className="text-gray-400">Bal. Newsoft: </span>
              <strong className="text-[#00f2fe]">
                {previewNewsoft.toLocaleString()}
              </strong>
            </div>
            <div>
              <span className="text-gray-400">Diferencia: </span>
              <strong
                className={
                  previewDif === 0
                    ? 'text-emerald-400'
                    : previewDif > 0
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }
              >
                {previewDif > 0 ? `+${previewDif}` : previewDif}
              </strong>
            </div>
          </div>
        </div>

        <div className="flex gap-2 justify-end pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={
              savingNewItem ||
              Boolean(newItemDuplicateMatch) ||
              !newCodigo.trim() ||
              !newItemDesc.trim()
            }
            onClick={onSave}
            className="px-5 py-2 bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black rounded-xl text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {savingNewItem ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Verificando y Guardando...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Guardar Ítem Nuevo</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DesgloseTrashModalProps {
  isOpen: boolean;
  onClose: () => void;
  trashItems: ArchivedZeroItem[];
  filteredTrashItems: ArchivedZeroItem[];
  loadingTrash: boolean;
  trashSearchTerm: string;
  onTrashSearchChange: (val: string) => void;
  onRefresh: () => void;
  onDownloadExcel: () => void;
  restoringTrashItem: ArchivedZeroItem | null;
  onSelectRestoreItem: (item: ArchivedZeroItem | null) => void;
  restorePinInput: string;
  onRestorePinChange: (val: string) => void;
  restorePinError: boolean;
  restoringInProgress: boolean;
  onConfirmRestore: () => void;
}

export const DesgloseTrashModal: React.FC<DesgloseTrashModalProps> = ({
  isOpen,
  onClose,
  trashItems,
  filteredTrashItems,
  loadingTrash,
  trashSearchTerm,
  onTrashSearchChange,
  onRefresh,
  onDownloadExcel,
  restoringTrashItem,
  onSelectRestoreItem,
  restorePinInput,
  onRestorePinChange,
  restorePinError,
  restoringInProgress,
  onConfirmRestore,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#12161f] border border-rose-500/40 rounded-2xl w-full max-w-5xl max-h-[88vh] flex flex-col p-5 shadow-[0_0_40px_rgba(244,63,94,0.25)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>Papelera Externa • Artículos Archivados</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono text-[11px]">
                  {trashItems.length.toLocaleString()}
                </span>
              </h3>
              <p className="text-[11px] text-gray-400">
                Almacenados en documento independiente para mantener PROGRESO liviano
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar código, ítem, ubicación o usuario..."
                value={trashSearchTerm}
                onChange={(e) => onTrashSearchChange(e.target.value)}
                className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-rose-400 outline-none w-56 sm:w-64"
              />
            </div>

            <a
              href={PAPELERA_SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-500/40 text-xs font-black transition-all"
            >
              <span>Abrir Sheet Papelera</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              type="button"
              onClick={onDownloadExcel}
              disabled={trashItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 text-xs font-black transition-all cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Excel</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loadingTrash}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 border border-white/10 text-xs font-bold transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingTrash ? 'animate-spin text-rose-400' : ''
                }`}
              />
              <span>Refrescar</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {restoringTrashItem && (
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-amber-200">
              Restaurar{' '}
              <strong className="font-mono text-white">
                {restoringTrashItem.codigo}
              </strong>{' '}
              ({restoringTrashItem.item}) a la hoja <strong>PROGRESO</strong>:
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                maxLength={6}
                placeholder="PIN 030621"
                value={restorePinInput}
                onChange={(e) => onRestorePinChange(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onConfirmRestore()}
                className="w-28 px-2.5 py-1 text-center font-mono text-white bg-[#0d1017] border border-amber-400/50 rounded-lg outline-none"
                autoFocus
              />
              {restorePinError && (
                <span className="text-rose-400 font-bold">PIN inválido</span>
              )}
              <button
                type="button"
                disabled={restoringInProgress}
                onClick={onConfirmRestore}
                className="px-3.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer disabled:opacity-50"
              >
                {restoringInProgress ? 'Restaurando...' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => onSelectRestoreItem(null)}
                className="px-2.5 py-1 rounded-lg border border-white/15 text-gray-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        <div className="overflow-auto flex-1 custom-scrollbar border border-white/10 rounded-xl">
          {loadingTrash ? (
            <div className="py-16 text-center text-gray-400 text-xs flex items-center justify-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-rose-400" />
              <span>Cargando artículos de la papelera...</span>
            </div>
          ) : filteredTrashItems.length > 0 ? (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#0d1017] z-10">
                <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3 text-center">Fila Orig.</th>
                  <th className="py-2.5 px-3">Código</th>
                  <th className="py-2.5 px-3">Item NT/NS Descripción</th>
                  <th className="py-2.5 px-3">Ubicación</th>
                  <th className="py-2.5 px-3">Eliminado Por</th>
                  <th className="py-2.5 px-3">Fecha / Hora</th>
                  <th className="py-2.5 px-3 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredTrashItems.map((t) => (
                  <tr key={t.trashRowNumber} className="hover:bg-white/5">
                    <td className="py-2 px-3 text-center font-mono text-gray-400">
                      #{t.filaOriginal}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-amber-400">
                      {t.codigo}
                    </td>
                    <td className="py-2 px-3 text-white font-semibold">
                      {t.item}
                    </td>
                    <td className="py-2 px-3 font-mono text-gray-300">
                      {t.ubicacion}
                    </td>
                    <td className="py-2 px-3 font-bold text-cyan-300 uppercase">
                      {t.eliminadoPor}
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-gray-400">
                      {t.fechaEliminacion}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onSelectRestoreItem(t)}
                        title="Devolver este artículo a la hoja PROGRESO"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 text-[11px] font-bold transition-all cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restaurar</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-16 text-center text-gray-500 text-xs space-y-1">
              <Archive className="w-8 h-8 mx-auto opacity-30" />
              <p className="font-bold text-gray-400">La papelera está vacía</p>
              <p>
                Aquí aparecerán los artículos movidos al Google Sheet de Papelera.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DesgloseSecurityModalsProps {
  isPinModalOpen: boolean;
  pinInput: string;
  pinError: boolean;
  onPinInputChange: (val: string) => void;
  onClosePinModal: () => void;
  onVerifyPin: () => void;
  unlockTargetRow: SheetRowItem | null;
  unlockPinInput: string;
  unlockPinError: boolean;
  onUnlockPinChange: (val: string) => void;
  onCloseUnlockModal: () => void;
  onConfirmUnlock: () => void;
  archiveZeroTargets: SheetRowItem[] | null;
  archiveZeroPinInput: string;
  archiveZeroPinError: boolean;
  onArchiveZeroPinChange: (val: string) => void;
  onCloseArchiveModal: () => void;
  onConfirmArchive: () => void;
}

export const DesgloseSecurityModals: React.FC<DesgloseSecurityModalsProps> = ({
  isPinModalOpen,
  pinInput,
  pinError,
  onPinInputChange,
  onClosePinModal,
  onVerifyPin,
  unlockTargetRow,
  unlockPinInput,
  unlockPinError,
  onUnlockPinChange,
  onCloseUnlockModal,
  onConfirmUnlock,
  archiveZeroTargets,
  archiveZeroPinInput,
  archiveZeroPinError,
  onArchiveZeroPinChange,
  onCloseArchiveModal,
  onConfirmArchive,
}) => {
  return (
    <>
      {isPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl w-full max-w-sm p-6 shadow-[0_0_35px_rgba(0,242,254,0.3)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400" /> Acceso Protegido
              </span>
              <button
                onClick={onClosePinModal}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-gray-300 text-center">
              Ingresa la contraseña para abrir Google Sheets:
            </p>
            <input
              type="password"
              maxLength={6}
              value={pinInput}
              onChange={(e) => onPinInputChange(e.target.value)}
              placeholder="••••"
              className="w-full text-center text-2xl tracking-[0.4em] py-2.5 rounded-xl bg-[#0d1017] border border-white/20 text-white focus:border-[#00f2fe] outline-none"
              onKeyDown={(e) => e.key === 'Enter' && onVerifyPin()}
              autoFocus
            />
            {pinError && (
              <p className="text-xs text-rose-400 font-bold text-center">
                Contraseña incorrecta.
              </p>
            )}
            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={onClosePinModal}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={onVerifyPin}
                className="px-5 py-2 bg-[#00f2fe] text-[#0b0e14] font-black rounded-xl text-xs cursor-pointer"
              >
                Abrir Documento
              </button>
            </div>
          </div>
        </div>
      )}

      {unlockTargetRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-rose-500/50 rounded-2xl w-full max-w-sm p-6 shadow-[0_0_35px_rgba(244,63,94,0.3)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-rose-400 flex items-center gap-2">
                <KeyRound className="w-4 h-4" /> Desbloquear Candado (Col I)
              </span>
              <button
                onClick={onCloseUnlockModal}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 text-center">
              Introduce el PIN maestro de 6 dígitos para abrir el candado del código{' '}
              <strong className="text-amber-400 font-mono">
                {unlockTargetRow.codigo}
              </strong>
              :
            </p>

            <input
              type="password"
              maxLength={6}
              value={unlockPinInput}
              onChange={(e) => onUnlockPinChange(e.target.value)}
              placeholder="••••••"
              className="w-full text-center text-xl tracking-[0.4em] py-2.5 rounded-xl bg-[#0d1017] border border-rose-500/40 text-white focus:border-rose-400 outline-none font-mono"
              onKeyDown={(e) => e.key === 'Enter' && onConfirmUnlock()}
              autoFocus
            />

            {unlockPinError && (
              <p className="text-xs text-rose-400 font-bold text-center">
                PIN maestro incorrecto. Inténtalo de nuevo.
              </p>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={onCloseUnlockModal}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={onConfirmUnlock}
                className="px-5 py-2 bg-rose-500 text-white font-black rounded-xl text-xs hover:bg-rose-600 flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Desbloquear</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {archiveZeroTargets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 shadow-[0_0_35px_rgba(245,158,11,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <Archive className="w-4 h-4" /> Mover a Papelera Externa (Máx.{' '}
                {MAX_ARCHIVE_BATCH})
              </span>
              <button
                onClick={onCloseArchiveModal}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-gray-300 space-y-2">
              <p>
                Se moverá(n){' '}
                <strong className="text-white">{archiveZeroTargets.length}</strong>{' '}
                artículo(s) desde <strong className="text-white">PROGRESO</strong>{' '}
                hacia el libro externo{' '}
                <strong className="text-amber-300">
                  PAPELERA INVENTARIO NAVE 6
                </strong>
                .
              </p>

              {archiveZeroTargets.length === 1 && (
                <div className="p-2.5 rounded-xl bg-[#0d1017] border border-white/10 font-mono text-[11px]">
                  <span className="text-amber-400 font-bold">
                    {archiveZeroTargets[0].codigo}
                  </span>{' '}
                  •{' '}
                  <span className="text-white">
                    {archiveZeroTargets[0].item}
                  </span>{' '}
                  (Ubi: {archiveZeroTargets[0].ubicacion} • NS:{' '}
                  {archiveZeroTargets[0].ns} • Newsoft:{' '}
                  {archiveZeroTargets[0].newsoft})
                </div>
              )}

              <p className="text-[11px] text-gray-400">
                Introduce el PIN maestro de 6 dígitos para confirmar esta operación:
              </p>
            </div>

            <input
              type="password"
              maxLength={6}
              value={archiveZeroPinInput}
              onChange={(e) => onArchiveZeroPinChange(e.target.value)}
              placeholder="••••••"
              className="w-full text-center text-xl tracking-[0.4em] py-2.5 rounded-xl bg-[#0d1017] border border-amber-500/40 text-white focus:border-amber-400 outline-none font-mono"
              onKeyDown={(e) => e.key === 'Enter' && onConfirmArchive()}
              autoFocus
            />

            {archiveZeroPinError && (
              <p className="text-xs text-rose-400 font-bold text-center">
                PIN maestro incorrecto. Inténtalo de nuevo.
              </p>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={onCloseArchiveModal}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={onConfirmArchive}
                className="px-5 py-2 bg-rose-500 text-white font-black rounded-xl text-xs hover:bg-rose-600 flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Confirmar y Mover</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
