import React, { useMemo } from 'react';
import { RefreshCw, Search, Printer, BarChart3, X } from 'lucide-react';
import { VistaCuadreF } from './cuadreFTypes';
import { printCuadreFSummaryTab } from './cuadreFPrintUtils';

interface CuadreFSummaryTabViewProps {
  activeView: VistaCuadreF;
  summaryRows: string[][];
  summaryBg: string[][];
  loadingSummary: boolean;
  summarySearchTerm: string;
  setSummarySearchTerm: React.Dispatch<React.SetStateAction<string>>;
  activeFileName: string;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
  onRefresh: () => void;
}

export const CuadreFSummaryTabView: React.FC<CuadreFSummaryTabViewProps> = ({
  activeView,
  summaryRows,
  summaryBg,
  loadingSummary,
  summarySearchTerm,
  setSummarySearchTerm,
  activeFileName,
  authenticatedUser,
  onBlockedPopup,
  onRefresh,
}) => {
  const filteredSummaryRows = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    if (!q) return summaryRows;
    return summaryRows.filter((rowVals, rIdx) => {
      if (rIdx < 2) return true;
      return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
    });
  }, [summaryRows, summarySearchTerm]);

  return (
    <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 md:p-5 shadow-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide">
              {activeView}
            </h3>
            <p className="text-[11px] text-gray-400">
              {
                filteredSummaryRows.filter((r) =>
                  r.some((c) => String(c || '').trim() !== '')
                ).length
              }{' '}
              filas visibles • Vista nativa lista para impresión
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
              printCuadreFSummaryTab({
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
        ) : filteredSummaryRows.length > 0 ? (
          <table className="w-full text-center text-xs border-collapse font-mono">
            <tbody>
              {filteredSummaryRows.map((rowVals, rIdx) => {
                const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
                if (!hasContent) return null;
                const isTotalRow = rowVals.some((cell) =>
                  String(cell || '').toUpperCase().includes('TOTAL')
                );
                return (
                  <tr
                    key={rIdx}
                    className={`border-b border-white/10 ${
                      isTotalRow ? 'bg-white/[0.05] font-black' : 'hover:bg-white/5'
                    }`}
                  >
                    {rowVals.map((cellVal, cIdx) => {
                      const bg = (summaryBg[rIdx]?.[cIdx] || '').toLowerCase();
                      const isGreen = bg === '#00ff00' || bg === '#d4edda' || bg === '#b7e1cd';
                      const isRed = bg === '#ff0000' || bg === '#f8d7da' || bg === '#f4cccc';
                      const isBlueHeader = bg === '#1155cc' || bg === '#1c4587' || rIdx < 2;

                      return (
                        <td
                          key={cIdx}
                          className={`py-2 px-2.5 border-r border-white/5 whitespace-nowrap ${
                            isBlueHeader
                              ? 'bg-[#161c28] text-[#00f2fe] font-black uppercase text-[10px]'
                              : isGreen
                              ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                              : isRed
                              ? 'bg-rose-500/20 text-rose-300 font-bold'
                              : 'text-gray-200'
                          }`}
                        >
                          {cellVal}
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
