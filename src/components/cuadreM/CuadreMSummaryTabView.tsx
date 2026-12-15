import React, { useState, useMemo, useCallback } from 'react';
import { RefreshCw, Search, Printer, BarChart3, X } from 'lucide-react';
import { VistaCuadreM } from './cuadreMTypes';
import { printCuadreMSummaryTab } from './cuadreMPrintUtils';

interface CuadreMSummaryTabViewProps {
  activeView: VistaCuadreM;
  summaryRows: string[][] ;
  summaryBg: string[][];
  loadingSummary: boolean;
  summarySearchTerm: string;
  setSummarySearchTerm: React.Dispatch<React.SetStateAction<string>>;
  isReadOnlyBackup: boolean;
  activeFileName: string;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
  onRefresh: () => void;
  commitSummaryCellChange: (rIdx: number, cIdx: number, rawInputValue: string) => void;
}

export const CuadreMSummaryTabView: React.FC<CuadreMSummaryTabViewProps> = ({
  activeView,
  summaryRows,
  summaryBg,
  loadingSummary,
  summarySearchTerm,
  setSummarySearchTerm,
  isReadOnlyBackup,
  activeFileName,
  authenticatedUser,
  onBlockedPopup,
  onRefresh,
  commitSummaryCellChange,
}) => {
  const [summaryDraftCells, setSummaryDraftCells] = useState<Record<string, string>>({});

  const filteredSummaryEntries = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    return summaryRows
      .map((rowVals, rIdx) => ({ rowVals, rIdx }))
      .filter(({ rowVals, rIdx }) => {
        const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
        if (!hasContent) return false;
        if (!q || rIdx < 2) return true;
        return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
      });
  }, [summaryRows, summarySearchTerm]);

  const filteredSummaryRows = useMemo(
    () => filteredSummaryEntries.map((entry) => entry.rowVals),
    [filteredSummaryEntries]
  );

  const isEditableMetaCell = useCallback(
    (rowVals: string[], rIdx: number, cIdx: number): boolean => {
      if (activeView !== 'IMPORTE DE META' || isReadOnlyBackup) return false;
      if (rIdx < 2 || cIdx === 0) return false;

      const label0 = String(rowVals[0] || '').toUpperCase().trim();
      if (!label0) return false;
      if (label0.includes('TOTAL') || label0.includes('ENC.') || label0 === 'DEPARTAMENTOS') {
        return false;
      }

      const editableCols = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13];
      return editableCols.includes(cIdx);
    },
    [activeView, isReadOnlyBackup]
  );

  return (
    <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 md:p-5 shadow-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide flex items-center gap-2">
              <span>{activeView}</span>
              {activeView === 'IMPORTE DE META' && !isReadOnlyBackup && (
                <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
                  ✎ Celdas Editables
                </span>
              )}
            </h3>
            <p className="text-[11px] text-gray-400">
              {filteredSummaryEntries.length} filas visibles •{' '}
              {activeView === 'IMPORTE DE META' && !isReadOnlyBackup
                ? 'Haz clic en cualquier valor de Lunes–Viernes, Unidades Planes, Días, V o Supervisor para editar la meta en vivo'
                : 'Vista nativa lista para impresión'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={`Buscar en ${activeView}...`}
              value={summarySearchTerm}
              onChange={(e) => setSummarySearchTerm(e.target.value)}
              className="pl-8 pr-7 py-1.5 rounded-xl bg-[#0d1017] border border-white/10 focus:border-[#00f2fe] text-xs text-white placeholder-gray-500 outline-none w-56"
            />
            {summarySearchTerm && (
              <button
                type="button"
                onClick={() => setSummarySearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              printCuadreMSummaryTab({
                filteredSummaryRows,
                activeView,
                activeFileName,
                authenticatedUser,
                onBlockedPopup,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir {activeView}</span>
          </button>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold border border-white/10 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loadingSummary ? 'animate-spin text-amber-400' : ''
              }`}
            />
            <span>Refrescar</span>
          </button>
        </div>
      </div>

      <div className="overflow-auto max-h-[68vh] custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
        {loadingSummary ? (
          <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
            <span>Cargando hoja {activeView}...</span>
          </div>
        ) : filteredSummaryEntries.length > 0 ? (
          <table className="w-full text-center text-xs border-collapse font-mono">
            <tbody>
              {filteredSummaryEntries.map(({ rowVals, rIdx }) => {
                const isTotalRow = rowVals.some((cell) =>
                  String(cell || '').toUpperCase().includes('TOTAL')
                );
                const isDeptSectionHeader =
                  rIdx >= 2 &&
                  String(rowVals[0] || '').toUpperCase().includes('ENC.');

                return (
                  <tr
                    key={rIdx}
                    className={`border-b border-white/10 ${
                      isTotalRow
                        ? 'bg-white/[0.06] font-black'
                        : isDeptSectionHeader
                        ? 'bg-[#141b29] font-black text-amber-300'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    {rowVals.map((cellVal, cIdx) => {
                      const bg = (summaryBg[rIdx]?.[cIdx] || '').toLowerCase();
                      const isGreen = bg === '#00ff00' || bg === '#d4edda' || bg === '#b7e1cd';
                      const isRed = bg === '#ff0000' || bg === '#f8d7da' || bg === '#f4cccc';
                      const isBlueHeader = bg === '#1155cc' || bg === '#1c4587' || rIdx < 2;
                      const canEdit = isEditableMetaCell(rowVals, rIdx, cIdx);
                      const cellDraftKey = `${rIdx}_${cIdx}`;
                      const displayValue =
                        summaryDraftCells[cellDraftKey] !== undefined
                          ? summaryDraftCells[cellDraftKey]
                          : cellVal;
                      const isSupervisorCol = activeView === 'IMPORTE DE META' && cIdx === 10;

                      return (
                        <td
                          key={cIdx}
                          className={`py-1.5 px-2 border-r border-white/5 whitespace-nowrap ${
                            isBlueHeader
                              ? 'bg-[#161c28] text-[#00f2fe] font-black uppercase text-[10px] py-2'
                              : isGreen
                              ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                              : isRed
                              ? 'bg-rose-500/20 text-rose-300 font-bold'
                              : activeView === 'IMPORTE DE META' && cIdx === 9 && !isTotalRow
                              ? 'text-amber-300 font-black'
                              : 'text-gray-200'
                          }`}
                        >
                          {canEdit ? (
                            <input
                              type="text"
                              value={displayValue}
                              onChange={(e) =>
                                setSummaryDraftCells((prev) => ({
                                  ...prev,
                                  [cellDraftKey]: e.target.value,
                                }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value;
                                setSummaryDraftCells((prev) => {
                                  const next = { ...prev };
                                  delete next[cellDraftKey];
                                  return next;
                                });
                                commitSummaryCellChange(rIdx, cIdx, val);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  (e.target as HTMLInputElement).blur();
                                }
                              }}
                              className={`${
                                isSupervisorCol ? 'w-36 text-left px-2' : 'w-16 text-center px-1'
                              } py-0.5 rounded bg-[#12161f]/90 border border-white/10 hover:border-[#00f2fe]/50 focus:border-[#00f2fe] focus:bg-[#0b0e14] text-white font-mono text-xs font-bold outline-none transition-colors`}
                            />
                          ) : (
                            cellVal
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="py-16 text-center text-xs text-gray-500">
            Sin datos disponibles en la pestaña {activeView}.
          </div>
        )}
      </div>
    </div>
  );
};
