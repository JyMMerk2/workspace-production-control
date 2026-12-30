import React from 'react';
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  History,
  Lock,
  MapPin,
  PackagePlus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DesgloseFilterTab } from './desgloseTypes';

interface DesgloseCounts {
  totalSinSoloNs: number;
  pendientes: number;
  validadosOk: number;
  revision: number;
  actualizadas: number;
  cerrados: number;
  nave7: number;
  enCero: number;
  soloNetSuite: number;
  soloProgreso: number;
  duplicados: number;
}

interface DesgloseFilterHeaderProps {
  filterStatus: DesgloseFilterTab;
  counts: DesgloseCounts;
  pageSize: number;
  showTopBars: boolean;
  filteredCount: number;
  safeBatchCount: number;
  archivingZeroRows: boolean;
  revisionUbiDropdownRef: React.RefObject<HTMLDivElement | null>;
  revisionUbiDropdownOpen: boolean;
  revisionUbicacionesSelected: string[];
  revisionUbicacionesLabel: string;
  revisionUbiSearch: string;
  filteredRevisionUbicaciones: Array<{ ubicacion: string; count: number }>;
  showTabPrintPrompt: boolean;
  activeTabLabel: string;
  exportingNewsoftCsv: boolean;
  totalEligibleNewsoftInTab: number;
  closedCsvBatchesCount: number;
  searchTerm: string;
  onSelectFilterTab: (tab: DesgloseFilterTab) => void;
  onPageSizeChange: (size: number) => void;
  onToggleTopBars: () => void;
  onArchiveZeroBatch: () => void;
  onToggleRevisionUbiDropdown: () => void;
  onRevisionUbiSearchChange: (val: string) => void;
  onClearRevisionUbicaciones: () => void;
  onToggleRevisionUbicacion: (ubi: string) => void;
  onOpenPrintModal: () => void;
  onDownloadTabCsv?: () => void;
  onOpenNewsoftCsvModal: () => void;
  onOpenNewsoftHistoryModal: () => void;
  onDismissPrintPrompt: () => void;
  onSearchTermChange: (val: string) => void;
}

export const DesgloseFilterHeader: React.FC<DesgloseFilterHeaderProps> = ({
  filterStatus,
  counts,
  pageSize,
  showTopBars,
  filteredCount,
  safeBatchCount,
  archivingZeroRows,
  revisionUbiDropdownRef,
  revisionUbiDropdownOpen,
  revisionUbicacionesSelected,
  revisionUbicacionesLabel,
  revisionUbiSearch,
  filteredRevisionUbicaciones,
  showTabPrintPrompt,
  activeTabLabel,
  exportingNewsoftCsv,
  totalEligibleNewsoftInTab,
  closedCsvBatchesCount,
  searchTerm,
  onSelectFilterTab,
  onPageSizeChange,
  onToggleTopBars,
  onArchiveZeroBatch,
  onToggleRevisionUbiDropdown,
  onRevisionUbiSearchChange,
  onClearRevisionUbicaciones,
  onToggleRevisionUbicacion,
  onOpenPrintModal,
  onDownloadTabCsv,
  onOpenNewsoftCsvModal,
  onOpenNewsoftHistoryModal,
  onDismissPrintPrompt,
  onSearchTermChange,
}) => {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 mb-2.5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center bg-[#0d1017] rounded-xl border border-white/10 p-1 text-xs gap-1">
            <button
              onClick={() => onSelectFilterTab('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterStatus === 'ALL' ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              Todos ({counts.totalSinSoloNs.toLocaleString()})
            </button>
            <button
              onClick={() => onSelectFilterTab('PENDIENTE')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterStatus === 'PENDIENTE'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Pendientes ({counts.pendientes.toLocaleString()})
            </button>
            <button
              onClick={() => onSelectFilterTab('OK')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                filterStatus === 'OK'
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Validados OK ({counts.validadosOk.toLocaleString()})
            </button>
            <button
              onClick={() => onSelectFilterTab('REVISION')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'REVISION'
                  ? 'bg-orange-500/25 text-orange-300 border border-orange-500/40'
                  : counts.revision > 0
                  ? 'text-orange-400 hover:bg-orange-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Revisión ({counts.revision.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('ACTUALIZADA')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'ACTUALIZADA'
                  ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
                  : counts.actualizadas > 0
                  ? 'text-cyan-400 hover:bg-cyan-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Cantidades Actualizadas ({counts.actualizadas.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('CERRADO')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'CERRADO'
                  ? 'bg-rose-500/20 text-rose-400'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>Cerrados ({counts.cerrados.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('NAVE7')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'NAVE7'
                  ? 'bg-purple-500/25 text-purple-300 border border-purple-500/40'
                  : counts.nave7 > 0
                  ? 'text-purple-400 hover:bg-purple-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <span>Nave 7 ({counts.nave7.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('ENCERO')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'ENCERO'
                  ? 'bg-slate-600/40 text-slate-200 border border-slate-400/50'
                  : counts.enCero > 0
                  ? 'text-slate-300 hover:bg-white/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Archive className="w-3.5 h-3.5 text-slate-300" />
              <span>En Cero ({counts.enCero.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('SOLO_NETSUITE')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'SOLO_NETSUITE'
                  ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/50'
                  : counts.soloNetSuite > 0
                  ? 'text-indigo-300 hover:bg-indigo-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Solo en NetSuite ({counts.soloNetSuite.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('SOLO_PROGRESO')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'SOLO_PROGRESO'
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                  : counts.soloProgreso > 0
                  ? 'text-amber-300 hover:bg-amber-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Solo en Progreso ({counts.soloProgreso.toLocaleString()})</span>
            </button>
            <button
              onClick={() => onSelectFilterTab('DUPLICADOS')}
              title="Revisar artículos con código repetido o descripción idéntica"
              className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                filterStatus === 'DUPLICADOS'
                  ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/50'
                  : counts.duplicados > 0
                  ? 'text-fuchsia-300 hover:bg-fuchsia-500/10'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicados ({counts.duplicados.toLocaleString()})</span>
            </button>
          </div>

          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="bg-[#0d1017] border border-white/10 text-xs text-gray-300 rounded-xl px-2.5 py-1.5 outline-none font-bold cursor-pointer"
          >
            <option value={25}>25 por pág.</option>
            <option value={50}>50 por pág.</option>
            <option value={100}>100 por pág.</option>
            <option value={200}>200 por pág.</option>
          </select>

          <button
            type="button"
            onClick={onToggleTopBars}
            title={
              showTopBars
                ? 'Ocultar barras superiores para ver en pantalla completa'
                : 'Mostrar barras superiores de controles y lotes'
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0d1017] hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-300 transition-all cursor-pointer"
          >
            {showTopBars ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Ocultar barras</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Mostrar barras</span>
              </>
            )}
          </button>

          {filterStatus === 'ENCERO' && filteredCount > 0 && (
            <button
              type="button"
              disabled={archivingZeroRows}
              onClick={onArchiveZeroBatch}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-50"
            >
              {archivingZeroRows ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>
                {archivingZeroRows
                  ? 'Moviendo lote...'
                  : `Mover lote seguro de ${safeBatchCount} a Papelera (Total: ${filteredCount.toLocaleString()})`}
              </span>
            </button>
          )}
        </div>

        {(filterStatus === 'REVISION' || (showTabPrintPrompt && filteredCount > 0)) && (
          <div className="flex flex-wrap items-center gap-2 pl-1">
            {filterStatus === 'REVISION' && (
              <div ref={revisionUbiDropdownRef} className="relative">
                <button
                  type="button"
                  onClick={onToggleRevisionUbiDropdown}
                  className="inline-flex items-center gap-1.5 bg-[#0d1017] hover:bg-orange-500/10 border border-orange-500/45 rounded-lg px-2.5 py-1 text-[11px] cursor-pointer transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span className="text-gray-400 font-bold">Ubicaciones:</span>
                  <span className="text-orange-300 font-mono font-black">
                    {revisionUbicacionesSelected.length === 0
                      ? `Todas (${counts.revision})`
                      : `${revisionUbicacionesSelected.length} sel. (${revisionUbicacionesLabel})`}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-orange-300" />
                </button>

                {revisionUbiDropdownOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-64 bg-[#0d1017] border border-orange-500/45 rounded-xl shadow-2xl z-40 overflow-hidden">
                    <div className="p-2 border-b border-white/10 bg-[#12161f] space-y-1.5">
                      <div className="relative">
                        <Search className="w-3 h-3 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Filtrar ubicación..."
                          value={revisionUbiSearch}
                          onChange={(e) => onRevisionUbiSearchChange(e.target.value)}
                          className="w-full pl-7 pr-2 py-1 rounded-lg bg-[#0d1017] border border-white/15 text-[11px] text-white font-mono uppercase placeholder:normal-case placeholder:font-sans focus:border-orange-400 outline-none"
                          autoFocus
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-gray-400 font-bold">Marca una o varias:</span>
                        {revisionUbicacionesSelected.length > 0 && (
                          <button
                            type="button"
                            onClick={onClearRevisionUbicaciones}
                            className="text-orange-300 hover:underline font-black cursor-pointer"
                          >
                            Limpiar ({revisionUbicacionesSelected.length})
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                      {filteredRevisionUbicaciones.length > 0 ? (
                        filteredRevisionUbicaciones.map((u) => {
                          const checked = revisionUbicacionesSelected.includes(u.ubicacion);
                          return (
                            <label
                              key={u.ubicacion}
                              className={`px-3 py-1.5 text-xs font-mono flex items-center justify-between gap-2 cursor-pointer select-none transition-colors ${
                                checked
                                  ? 'bg-orange-500/20 text-orange-200 font-bold'
                                  : 'text-gray-300 hover:bg-white/5'
                              }`}
                            >
                              <div className="flex items-center gap-2 truncate">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleRevisionUbicacion(u.ubicacion)}
                                  className="w-3.5 h-3.5 accent-orange-400 rounded cursor-pointer shrink-0"
                                />
                                <span className="truncate">{u.ubicacion}</span>
                              </div>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-gray-300 shrink-0">
                                {u.count}
                              </span>
                            </label>
                          );
                        })
                      ) : (
                        <div className="px-3 py-3 text-center text-[11px] text-gray-500">
                          Sin coincidencias
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {filterStatus === 'REVISION' &&
              revisionUbicacionesSelected.map((ubi) => (
                <span
                  key={ubi}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/15 border border-orange-400/40 text-[10px] font-mono font-bold text-orange-300"
                >
                  <span>{ubi}</span>
                  <button
                    type="button"
                    onClick={() => onToggleRevisionUbicacion(ubi)}
                    className="hover:text-white cursor-pointer"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </span>
              ))}

            {showTabPrintPrompt && filteredCount > 0 && (
              <>
                <button
                  type="button"
                  onClick={onOpenPrintModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    Imprimir {activeTabLabel} ({filteredCount.toLocaleString()})
                  </span>
                </button>

                {onDownloadTabCsv && (
                  <button
                    type="button"
                    onClick={onDownloadTabCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/45 text-[11px] font-black transition-all cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Descargar {activeTabLabel} ({filteredCount.toLocaleString()})
                    </span>
                  </button>
                )}

                {filterStatus === 'OK' && (
                  <>
                    <button
                      type="button"
                      disabled={exportingNewsoftCsv || totalEligibleNewsoftInTab === 0}
                      onClick={onOpenNewsoftCsvModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                    >
                      {exportingNewsoftCsv ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {exportingNewsoftCsv
                          ? 'Cerrando en Sheets...'
                          : `Descargar CSV NewSoft y Cerrar (${totalEligibleNewsoftInTab.toLocaleString()})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenNewsoftHistoryModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500 text-cyan-300 hover:text-black border border-cyan-400/45 text-[11px] font-black transition-all cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Lotes CSV Cerrados ({closedCsvBatchesCount})</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={onDismissPrintPrompt}
                  className="p-1 rounded-md text-gray-500 hover:text-gray-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Buscar SKU, código, ubicación o comentario..."
          value={searchTerm}
          onChange={(e) => onSearchTermChange(e.target.value)}
          className="pl-9 pr-4 py-2 rounded-xl bg-[#0d1017] border border-white/10 text-xs text-white placeholder-gray-500 focus:border-amber-400 outline-none w-64 sm:w-80"
        />
      </div>
    </div>
  );
};
