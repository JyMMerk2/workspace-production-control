import React, { useMemo, useState } from 'react';
import { RefreshCw, Search, Printer, BarChart3, X, Pencil } from 'lucide-react';
import { VistaCuadreF } from './cuadreFTypes';
import { printCuadreFSummaryTab } from './cuadreFPrintUtils';

interface CuadreFSummaryTabViewProps {
  activeView: VistaCuadreF;
  summaryRows: string[][];
  summaryBg: string[][];
  loadingSummary: boolean;
  summarySearchTerm: string;
  setSummarySearchTerm: React.Dispatch<React.SetStateAction<string>>;
  isReadOnlyBackup?: boolean;
  activeFileName: string;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
  onRefresh: () => void;
  commitSummaryCellChange?: (rIdx: number, cIdx: number, rawInputValue: string) => void;
}

export const CuadreFSummaryTabView: React.FC<CuadreFSummaryTabViewProps> = ({
  activeView,
  summaryRows,
  summaryBg,
  loadingSummary,
  summarySearchTerm,
  setSummarySearchTerm,
  isReadOnlyBackup = false,
  activeFileName,
  authenticatedUser,
  onBlockedPopup,
  onRefresh,
  commitSummaryCellChange,
}) => {
  const [editingCell, setEditingCell] = useState<{
    rIdx: number;
    cIdx: number;
    value: string;
  } | null>(null);

  const isImporteMeta = activeView === 'IMPORTE DE META';
  const canEditMeta = isImporteMeta && !isReadOnlyBackup && Boolean(commitSummaryCellChange);

  const indexedFilteredRows = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    return summaryRows
      .map((rowVals, originalRowIndex) => ({ rowVals, originalRowIndex }))
      .filter(({ rowVals, originalRowIndex }) => {
        if (!q) return true;
        if (originalRowIndex < 2) return true;
        return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
      });
  }, [summaryRows, summarySearchTerm]);

  const filteredSummaryRows = useMemo(
    () => indexedFilteredRows.map((item) => item.rowVals),
    [indexedFilteredRows]
  );

  const handleCommitEdit = (rIdx: number, cIdx: number, val: string) => {
    setEditingCell(null);
    if (commitSummaryCellChange) {
      commitSummaryCellChange(rIdx, cIdx, val);
    }
  };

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
              {canEditMeta && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[9px] font-mono font-bold">
                  <Pencil className="w-2.5 h-2.5" />
                  Celdas Editables
                </span>
              )}
            </h3>
            <p className="text-[11px] text-gray-400">
              {
                filteredSummaryRows.filter((r) =>
                  r.some((c) => String(c || '').trim() !== '')
                ).length
              }{' '}
              filas visibles •{' '}
              {canEditMeta
                ? 'Haz clic en cualquier valor de Lunes–Sábado, Unidades Planes, Días, V o Supervisor para editar la meta en vivo'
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
        ) : indexedFilteredRows.length > 0 ? (
          <table className="w-full text-center text-xs border-collapse font-mono">
            <tbody>
              {indexedFilteredRows.map(({ rowVals, originalRowIndex }) => {
                const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
                if (!hasContent) return null;
                const firstCellUp = String(rowVals[0] || '').trim().toUpperCase();
                const isTotalRow = rowVals.some((cell) =>
                  String(cell || '').toUpperCase().includes('TOTAL')
                );
                const isSectionHeader =
                  isImporteMeta &&
                  originalRowIndex >= 2 &&
                  firstCellUp.includes('ENC.');

                return (
                  <tr
                    key={originalRowIndex}
                    className={`border-b border-white/10 ${
                      isSectionHeader
                        ? 'bg-blue-900/35 font-black text-white'
                        : isTotalRow
                        ? 'bg-white/[0.05] font-black'
                        : 'hover:bg-white/5'
                    }`}
                  >
                    {rowVals.map((cellVal, cIdx) => {
                      const bg = (summaryBg[originalRowIndex]?.[cIdx] || '').toLowerCase();
                      const isGreen = bg === '#00ff00' || bg === '#d4edda' || bg === '#b7e1cd';
                      const isRed = bg === '#ff0000' || bg === '#f8d7da' || bg === '#f4cccc';
                      const isBlueHeader =
                        bg === '#1155cc' || bg === '#1c4587' || originalRowIndex < 2;

                      const isCellEditable =
                        canEditMeta &&
                        originalRowIndex >= 2 &&
                        !isTotalRow &&
                        !isSectionHeader &&
                        cIdx > 0;

                      const isEditing =
                        editingCell?.rIdx === originalRowIndex &&
                        editingCell?.cIdx === cIdx;

                      return (
                        <td
                          key={cIdx}
                          onClick={() => {
                            if (isCellEditable && !isEditing) {
                              setEditingCell({
                                rIdx: originalRowIndex,
                                cIdx,
                                value: String(cellVal ?? ''),
                              });
                            }
                          }}
                          className={`py-2 px-2.5 border-r border-white/5 whitespace-nowrap ${
                            isBlueHeader
                              ? 'bg-[#161c28] text-[#00f2fe] font-black uppercase text-[10px]'
                              : isGreen
                              ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                              : isRed
                              ? 'bg-rose-500/20 text-rose-300 font-bold'
                              : 'text-gray-200'
                          } ${isCellEditable ? 'cursor-text hover:bg-amber-500/10' : ''}`}
                        >
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingCell.value}
                              onChange={(e) =>
                                setEditingCell({
                                  rIdx: originalRowIndex,
                                  cIdx,
                                  value: e.target.value,
                                })
                              }
                              onBlur={() =>
                                handleCommitEdit(
                                  originalRowIndex,
                                  cIdx,
                                  editingCell.value
                                )
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleCommitEdit(
                                    originalRowIndex,
                                    cIdx,
                                    editingCell.value
                                  );
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full min-w-[60px] px-1.5 py-0.5 text-center rounded bg-[#0d1017] border border-amber-400 text-amber-300 font-mono text-xs font-bold outline-none"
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
