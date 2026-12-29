import React from 'react';
import {
  CheckCircle2,
  Eraser,
  Lock,
  MonitorCheck,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { DesgloseFilterTab } from './desgloseTypes';

export type BulkActionKey =
  | 'CLEAR_REVISION'
  | 'CLEAR_ACTUALIZADO'
  | 'CLEAR_COMMENT'
  | 'SEND_SLACK'
  | 'MARK_VALIDADO'
  | 'MARK_CERRADO'
  | 'MARK_DIGITADO'
  | 'DELETE';

interface DesgloseBulkActionsBarProps {
  selectedCount: number;
  filterStatus: DesgloseFilterTab;
  hasSelectedRevision: boolean;
  hasSelectedActualizado: boolean;
  selectedBulkActions: BulkActionKey[];
  disabled: boolean;
  onToggleBulkAction: (action: BulkActionKey) => void;
  onExecute: () => void;
  onClearSelection: () => void;
}

export const DesgloseBulkActionsBar: React.FC<DesgloseBulkActionsBarProps> = ({
  selectedCount,
  filterStatus,
  hasSelectedRevision,
  hasSelectedActualizado,
  selectedBulkActions,
  disabled,
  onToggleBulkAction,
  onExecute,
  onClearSelection,
}) => {
  if (selectedCount === 0) return null;

  return (
    <div className="mb-2.5 p-2.5 rounded-xl bg-[#0d1017] border border-[#00f2fe]/40 flex flex-wrap items-center justify-between gap-2 shadow-lg">
      <div className="flex items-center gap-2 text-xs">
        <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe] font-mono font-black">
          {selectedCount} seleccionada{selectedCount > 1 ? 's' : ''}
        </span>
        <span className="text-gray-400 hidden sm:inline">Marca una o varias acciones:</span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(filterStatus === 'REVISION' || hasSelectedRevision) && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleBulkAction('CLEAR_REVISION')}
            title="Borra únicamente la etiqueta de Revisión y deja el resto del comentario"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
              selectedBulkActions.includes('CLEAR_REVISION')
                ? 'bg-orange-500 text-black border-orange-300 shadow-[0_0_10px_rgba(249,115,22,0.4)]'
                : 'bg-orange-500/15 hover:bg-orange-500/30 text-orange-200 border-orange-400/50'
            }`}
          >
            <input
              type="checkbox"
              checked={selectedBulkActions.includes('CLEAR_REVISION')}
              readOnly
              className="w-3 h-3 accent-black pointer-events-none"
            />
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Revisado</span>
          </button>
        )}

        {(filterStatus === 'ACTUALIZADA' || hasSelectedActualizado) && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggleBulkAction('CLEAR_ACTUALIZADO')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
              selectedBulkActions.includes('CLEAR_ACTUALIZADO')
                ? 'bg-cyan-500 text-black border-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.4)]'
                : 'bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/50'
            }`}
          >
            <input
              type="checkbox"
              checked={selectedBulkActions.includes('CLEAR_ACTUALIZADO')}
              readOnly
              className="w-3 h-3 accent-black pointer-events-none"
            />
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Quitar "Actualizado"</span>
          </button>
        )}

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('CLEAR_COMMENT')}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('CLEAR_COMMENT')
              ? 'bg-amber-500 text-black border-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.4)]'
              : 'bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 border-amber-400/50'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('CLEAR_COMMENT')}
            readOnly
            className="w-3 h-3 accent-black pointer-events-none"
          />
          <Eraser className="w-3.5 h-3.5" />
          <span>Borrar comentario</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('SEND_SLACK')}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('SEND_SLACK')
              ? 'bg-[#611f69] text-white border-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.4)]'
              : 'bg-[#4A154B]/60 hover:bg-[#611f69]/80 text-purple-100 border-purple-400/40'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('SEND_SLACK')}
            readOnly
            className="w-3 h-3 accent-purple-300 pointer-events-none"
          />
          <Send className="w-3.5 h-3.5" />
          <span>Enviar a Slack</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('MARK_VALIDADO')}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('MARK_VALIDADO')
              ? 'bg-emerald-500 text-black border-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.4)]'
              : 'bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border-emerald-400/45'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('MARK_VALIDADO')}
            readOnly
            className="w-3 h-3 accent-black pointer-events-none"
          />
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Validado</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('MARK_CERRADO')}
          title="Cierra con candado (solo en las filas cuya DIF real en Google Sheets sea 0)"
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('MARK_CERRADO')
              ? 'bg-rose-500 text-white border-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.4)]'
              : 'bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 border-rose-400/45'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('MARK_CERRADO')}
            readOnly
            className="w-3 h-3 accent-white pointer-events-none"
          />
          <Lock className="w-3.5 h-3.5" />
          <span>Cerrado</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('MARK_DIGITADO')}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('MARK_DIGITADO')
              ? 'bg-sky-500 text-black border-sky-300 shadow-[0_0_10px_rgba(14,165,233,0.4)]'
              : 'bg-sky-500/15 hover:bg-sky-500/30 text-sky-200 border-sky-400/45'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('MARK_DIGITADO')}
            readOnly
            className="w-3 h-3 accent-black pointer-events-none"
          />
          <MonitorCheck className="w-3.5 h-3.5" />
          <span>Digitado</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onToggleBulkAction('DELETE')}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-all cursor-pointer disabled:opacity-50 ${
            selectedBulkActions.includes('DELETE')
              ? 'bg-red-600 text-white border-red-300 shadow-[0_0_10px_rgba(239,68,68,0.4)]'
              : 'bg-red-500/15 hover:bg-red-600/40 text-red-300 border-red-400/45'
          }`}
        >
          <input
            type="checkbox"
            checked={selectedBulkActions.includes('DELETE')}
            readOnly
            className="w-3 h-3 accent-white pointer-events-none"
          />
          <Trash2 className="w-3.5 h-3.5" />
          <span>Eliminar</span>
        </button>

        {selectedBulkActions.length > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={onExecute}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-[11px] transition-all cursor-pointer shadow-[0_0_15px_rgba(0,242,254,0.35)] disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              Aplicar ({selectedBulkActions.length}{' '}
              {selectedBulkActions.length === 1 ? 'acción' : 'acciones'})
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onClearSelection}
          title="Quitar selección"
          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
