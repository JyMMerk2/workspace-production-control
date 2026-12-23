import React from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';

interface DesglosePaginationProps {
  paginatedCount: number;
  filteredCount: number;
  hasSelectedCell: boolean;
  trashCount: number;
  currentPage: number;
  totalPages: number;
  inputPage: string;
  onInputPageChange: (val: string) => void;
  onPageJump: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onOpenTrash: () => void;
}

export const DesglosePagination: React.FC<DesglosePaginationProps> = ({
  paginatedCount,
  filteredCount,
  hasSelectedCell,
  trashCount,
  currentPage,
  totalPages,
  inputPage,
  onInputPageChange,
  onPageJump,
  onPrevPage,
  onNextPage,
  onOpenTrash,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 mt-2 border-t border-white/10 text-xs text-gray-400">
      <span>
        Mostrando <strong>{paginatedCount}</strong> de{' '}
        <strong>{filteredCount.toLocaleString()}</strong> artículos
        {hasSelectedCell && (
          <span className="ml-2 text-[#00f2fe] font-mono text-[11px]">
            • Flechas / Enter para bajar • Tab para cambiar col • Ctrl+C para copiar
          </span>
        )}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenTrash}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 font-black text-xs transition-all cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Papelera</span>
          {trashCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500/30 text-rose-100 font-mono text-[10px]">
              {trashCount.toLocaleString()}
            </span>
          )}
        </button>
        <div className="flex items-center gap-1.5">
          <span>Página</span>
          <input
            type="number"
            min={1}
            max={totalPages}
            value={inputPage}
            onChange={(e) => onInputPageChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onPageJump()}
            onBlur={onPageJump}
            className="w-16 px-2 py-1 text-center font-bold text-white bg-[#0d1017] border border-white/15 rounded-lg outline-none focus:border-[#00f2fe] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span>
            de <strong>{totalPages}</strong>
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onPrevPage}
            disabled={currentPage === 1}
            className="p-1.5 rounded-lg border border-white/10 hover:bg-white/5 disabled:opacity-30 text-white cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onNextPage}
            disabled={currentPage === totalPages}
            className="p-1.5 rounded-lg border border-white/10 hover:bg-white/5 disabled:opacity-30 text-white cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
