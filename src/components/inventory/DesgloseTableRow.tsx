import React from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  Loader2,
  Lock,
  PackagePlus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { DigitadoMeta, SheetRowItem } from './desgloseTypes';
import { getInitials } from './desgloseHelpers';
import { ParsedLoteActivo } from './DesgloseLotesBar';
import { EditableColKey } from './desgloseCommentHelpers';

const NUMERIC_INPUT_BASE =
  'w-20 px-2 py-1 text-right font-bold text-white bg-[#0d1017] rounded-lg outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';

export interface DuplicateHint {
  action: 'KEEP' | 'DELETE' | 'REVIEW';
  label: string;
  reason: string;
}

interface DesgloseTableRowProps {
  row: SheetRowItem;
  rowRef: (el: HTMLTableRowElement | null) => void;
  isRowDraftActive: boolean;
  isRowSavingBg: boolean;
  rowDraft: Partial<SheetRowItem>;
  isRowUpdating: boolean;
  isDigitadoUpdating: boolean;
  isSendingSlack: boolean;
  archivingZeroRows: boolean;
  matchedLote: ParsedLoteActivo | null;
  digitadoMeta?: DigitadoMeta;
  duplicateHint?: DuplicateHint | null;
  isRowSelected: boolean;
  highlightedRowNum: number | null;
  selectedCell: { rowNumber: number; col: 'codigo' | 'item' } | null;
  copiedCellKey: string | null;
  editingNsRow: number | null;
  editingNsValue: string;
  editingAlmacenRow: number | null;
  editingAlmacenValue: string;
  editingSalidaRow: number | null;
  editingSalidaValue: string;
  editingNave7Row: number | null;
  editingNave7Value: string;
  editingUbicacionRow: number | null;
  editingUbicacionValue: string;
  editingCommentRow: number | null;
  editingCommentValue: string;
  onToggleSelectRow: (rowNumber: number) => void;
  onToggleDigitado: (row: SheetRowItem) => void;
  onToggleCandado: (row: SheetRowItem, nextLocked: boolean) => void;
  onSelectCell: (cell: { rowNumber: number; col: 'codigo' | 'item' }) => void;
  onCopyText: (text: string, cellKey: string) => void;
  onOpenColForEdit: (row: SheetRowItem, col: EditableColKey) => void;
  onMoveEditableCol: (row: SheetRowItem, col: EditableColKey, direction: 1 | -1) => void;
  onMoveEditableRow: (row: SheetRowItem, col: EditableColKey, direction: 1 | -1) => void;
  onEditingNsChange: (v: string) => void;
  onEditingAlmacenChange: (v: string) => void;
  onEditingSalidaChange: (v: string) => void;
  onEditingNave7Change: (v: string) => void;
  onEditingUbicacionChange: (v: string) => void;
  onEditingCommentChange: (v: string) => void;
  onStageNs: (row: SheetRowItem) => void;
  onStageAlmacen: (row: SheetRowItem) => void;
  onStageSalida: (row: SheetRowItem) => void;
  onStageNave7: (row: SheetRowItem) => void;
  onStageUbicacion: (row: SheetRowItem) => void;
  onStageComment: (row: SheetRowItem, saveNow?: boolean) => void;
  onCancelEditCol: (col: EditableColKey) => void;
  onSendSlackAlert: (row: SheetRowItem) => void;
  onPromptArchiveZero: (targets: SheetRowItem[]) => void;
}

export const DesgloseTableRow: React.FC<DesgloseTableRowProps> = React.memo(
  ({
    row,
    rowRef,
    isRowDraftActive,
    isRowSavingBg,
    rowDraft,
    isRowUpdating,
    isDigitadoUpdating,
    isSendingSlack,
    archivingZeroRows,
    matchedLote,
    digitadoMeta,
    duplicateHint,
    isRowSelected,
    highlightedRowNum,
    selectedCell,
    copiedCellKey,
    editingNsRow,
    editingNsValue,
    editingAlmacenRow,
    editingAlmacenValue,
    editingSalidaRow,
    editingSalidaValue,
    editingNave7Row,
    editingNave7Value,
    editingUbicacionRow,
    editingUbicacionValue,
    editingCommentRow,
    editingCommentValue,
    onToggleSelectRow,
    onToggleDigitado,
    onToggleCandado,
    onSelectCell,
    onCopyText,
    onOpenColForEdit,
    onMoveEditableCol,
    onMoveEditableRow,
    onEditingNsChange,
    onEditingAlmacenChange,
    onEditingSalidaChange,
    onEditingNave7Change,
    onEditingUbicacionChange,
    onEditingCommentChange,
    onStageNs,
    onStageAlmacen,
    onStageSalida,
    onStageNave7,
    onStageUbicacion,
    onStageComment,
    onCancelEditCol,
    onSendSlackAlert,
    onPromptArchiveZero,
  }) => {
    const effNs = isRowDraftActive && rowDraft.ns !== undefined ? rowDraft.ns : row.ns;
    const effAlmacen =
      isRowDraftActive && rowDraft.almacen !== undefined ? rowDraft.almacen : row.almacen;
    const effSalida =
      isRowDraftActive && rowDraft.salida !== undefined ? rowDraft.salida : row.salida;
    const effNave7 =
      isRowDraftActive && rowDraft.nave7 !== undefined ? rowDraft.nave7 : row.nave7;
    const effNewsoft = isRowDraftActive ? effAlmacen - effSalida + effNave7 : row.newsoft;
    const effDif = isRowDraftActive ? effNewsoft - effNs : row.dif;
    const effUbicacion =
      isRowDraftActive && rowDraft.ubicacion !== undefined ? rowDraft.ubicacion : row.ubicacion;
    const effComentario =
      isRowDraftActive && rowDraft.comentario !== undefined ? rowDraft.comentario : row.comentario;

    const isDifCero = effNewsoft - effNs === 0;
    const isCodigoSelected =
      selectedCell?.rowNumber === row.rowNumber && selectedCell.col === 'codigo';
    const isItemSelected =
      selectedCell?.rowNumber === row.rowNumber && selectedCell.col === 'item';
    const isCodigoCopied = copiedCellKey === `${row.rowNumber}_codigo`;
    const isItemCopied = copiedCellKey === `${row.rowNumber}_item`;

    return (
      <tr
        ref={rowRef}
        className={`transition-colors ${
          isRowDraftActive
            ? 'bg-emerald-500/10'
            : isRowSelected
            ? 'bg-cyan-500/15'
            : highlightedRowNum === row.rowNumber
            ? matchedLote
              ? `${matchedLote.theme.badgeBg} brightness-110`
              : 'bg-[#00f2fe]/15'
            : matchedLote
            ? `${matchedLote.theme.badgeBg} hover:brightness-110`
            : row.enRevision
            ? 'bg-orange-500/5 hover:bg-orange-500/10'
            : row.soloEnNetSuite
            ? 'bg-indigo-500/5 hover:bg-indigo-500/10'
            : 'hover:bg-white/5'
        }`}
      >
        <td
          className={`py-2.5 px-3 ${
            isRowDraftActive
              ? 'border-l-4 border-emerald-400'
              : matchedLote
              ? `border-l-4 ${matchedLote.theme.badgeBorder}`
              : highlightedRowNum === row.rowNumber
              ? 'border-l-4 border-[#00f2fe]'
              : 'border-l-4 border-transparent'
          }`}
        >
          <div className="flex flex-col items-start gap-1">
            {isRowSavingBg ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded border border-cyan-400/40">
                <Loader2 className="w-3 h-3 animate-spin" /> Guardando...
              </span>
            ) : row.soloEnNetSuite ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-indigo-300 bg-indigo-500/15 px-2 py-0.5 rounded border border-indigo-400/40">
                <PackagePlus className="w-3 h-3" /> Solo NetSuite
              </span>
            ) : row.validado && row.candado ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30">
                <ShieldCheck className="w-3 h-3" /> Cerrado
              </span>
            ) : row.enRevision ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-orange-300 bg-orange-500/15 px-2 py-0.5 rounded border border-orange-500/40">
                <AlertTriangle className="w-3 h-3" /> Revisión
              </span>
            ) : row.validado ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                <CheckCircle2 className="w-3 h-3" /> OK
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                <Clock className="w-3 h-3" /> Pendiente
              </span>
            )}
            <div className="inline-flex items-center gap-1.5 flex-wrap">
              <input
                type="checkbox"
                checked={isRowSelected}
                onChange={() => onToggleSelectRow(row.rowNumber)}
                title="Seleccionar fila para acciones masivas"
                className="w-3.5 h-3.5 accent-[#00f2fe] rounded cursor-pointer shrink-0"
              />
              {row.cantidadActualizada && (
                <span className="inline-flex items-center gap-1 text-[9px] font-black text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded border border-cyan-400/40">
                  <RefreshCw className="w-2.5 h-2.5" />
                  <span>Cant. Actualizada</span>
                </span>
              )}
              {duplicateHint && (
                <span
                  title={duplicateHint.reason}
                  className={`inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded border whitespace-nowrap ${
                    duplicateHint.action === 'KEEP'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
                      : duplicateHint.action === 'DELETE'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-400/45'
                      : 'bg-amber-500/15 text-amber-300 border-amber-400/40'
                  }`}
                >
                  {duplicateHint.action === 'KEEP' ? (
                    <CheckCircle2 className="w-2.5 h-2.5" />
                  ) : duplicateHint.action === 'DELETE' ? (
                    <Trash2 className="w-2.5 h-2.5" />
                  ) : (
                    <AlertTriangle className="w-2.5 h-2.5" />
                  )}
                  <span>{duplicateHint.label}</span>
                </span>
              )}
            </div>
          </div>
        </td>

        <td className="py-2.5 px-3 text-center">
          <div className="inline-flex flex-col items-center justify-center">
            <button
              type="button"
              disabled={isDigitadoUpdating}
              onClick={() => onToggleDigitado(row)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                isDigitadoUpdating
                  ? 'bg-white/10 border-white/20 text-gray-400 cursor-wait'
                  : row.digitado
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30'
                  : 'bg-white/5 border-white/15 text-gray-400 hover:border-cyan-400/50 hover:text-cyan-200'
              }`}
            >
              {isDigitadoUpdating ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#00f2fe]" />
              ) : (
                <input
                  type="checkbox"
                  checked={row.digitado}
                  readOnly
                  className="w-3.5 h-3.5 accent-[#00f2fe] pointer-events-none rounded"
                />
              )}
              <span>{row.digitado ? 'Digitado' : 'Marcar'}</span>
            </button>
            {row.digitado && digitadoMeta && (
              <span className="text-[9px] font-mono text-cyan-300/80 mt-0.5 max-w-[125px] truncate">
                {getInitials(digitadoMeta.usuario)} • {digitadoMeta.fechaHora}
              </span>
            )}
          </div>
        </td>

        <td className="py-2.5 px-3 text-center">
          {row.validado ? (
            <button
              type="button"
              disabled={isRowUpdating || (!row.candado && !isDifCero)}
              onClick={() => onToggleCandado(row, !row.candado)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all ${
                isRowUpdating
                  ? 'bg-white/10 border-white/20 text-gray-400 cursor-wait'
                  : row.candado
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30 cursor-pointer'
                  : isDifCero
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-black cursor-pointer'
                  : 'bg-white/5 border-white/10 text-gray-600 cursor-not-allowed opacity-50'
              }`}
            >
              {isRowUpdating ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : row.candado ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Cerrado</span>
                </>
              ) : (
                <>
                  <input
                    type="checkbox"
                    checked={false}
                    readOnly
                    disabled={!isDifCero}
                    className="w-3.5 h-3.5 accent-amber-400 pointer-events-none"
                  />
                  <span>Cerrar</span>
                </>
              )}
            </button>
          ) : (
            <span className="text-[10px] text-gray-600 font-mono">—</span>
          )}
        </td>

        <td
          onClick={() => onSelectCell({ rowNumber: row.rowNumber, col: 'codigo' })}
          onDoubleClick={() => onCopyText(row.codigo, `${row.rowNumber}_codigo`)}
          title="Clic para seleccionar (Flechas/Enter para mover, Ctrl+C para copiar, Tab para editar Qty)"
          className={`py-2.5 px-3 font-mono font-bold cursor-pointer select-text transition-all rounded-md ${
            isCodigoSelected
              ? 'bg-[#00f2fe]/15 text-[#00f2fe] ring-2 ring-[#00f2fe]/80'
              : 'text-gray-300 hover:bg-white/5'
          }`}
        >
          <div className="inline-flex items-center gap-1.5">
            <span>{row.codigo || '—'}</span>
            {isCodigoCopied ? (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-sans font-black px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                <Check className="w-2.5 h-2.5" /> OK
              </span>
            ) : (
              isCodigoSelected && <Copy className="w-3 h-3 text-[#00f2fe]/70 shrink-0" />
            )}
          </div>
        </td>

        <td
          onClick={() => onSelectCell({ rowNumber: row.rowNumber, col: 'item' })}
          onDoubleClick={() => onCopyText(row.item, `${row.rowNumber}_item`)}
          title="Clic para seleccionar (Flechas/Enter para mover, Ctrl+C para copiar, Tab para editar Qty)"
          className={`py-2.5 px-3 font-bold cursor-pointer select-text transition-all rounded-md ${
            isItemSelected
              ? 'bg-[#00f2fe]/15 text-[#00f2fe] ring-2 ring-[#00f2fe]/80'
              : 'text-white hover:bg-white/5'
          }`}
        >
          <div className="inline-flex items-center gap-1.5">
            <span>{row.item}</span>
            {isItemCopied ? (
              <span className="inline-flex items-center gap-0.5 text-[9px] font-sans font-black px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                <Check className="w-2.5 h-2.5" /> OK
              </span>
            ) : (
              isItemSelected && <Copy className="w-3 h-3 text-[#00f2fe]/70 shrink-0" />
            )}
          </div>
        </td>

        <td className="py-2.5 px-3 text-right font-mono">
          {editingNsRow === row.rowNumber ? (
            <input
              type="number"
              autoFocus
              value={editingNsValue}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingNsChange(e.target.value)}
              onBlur={() => onStageNs(row)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageNs(row);
                  onMoveEditableCol(row, 'ns', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageNs(row);
                  onMoveEditableRow(row, 'ns', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('ns');
                }
              }}
              className={`${NUMERIC_INPUT_BASE} border border-indigo-400`}
            />
          ) : (
            <div
              onClick={() => !row.candado && !isRowUpdating && onOpenColForEdit(row, 'ns')}
              className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                row.candado
                  ? 'text-gray-400'
                  : 'text-gray-200 hover:bg-indigo-500/15 hover:text-indigo-300 cursor-pointer group'
              }`}
            >
              <span>{effNs.toLocaleString()}</span>
              {!row.candado && (
                <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-indigo-400" />
              )}
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-right font-mono font-bold">
          {editingAlmacenRow === row.rowNumber ? (
            <input
              type="number"
              autoFocus
              value={editingAlmacenValue}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingAlmacenChange(e.target.value)}
              onBlur={() => onStageAlmacen(row)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageAlmacen(row);
                  onMoveEditableCol(row, 'almacen', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageAlmacen(row);
                  onMoveEditableRow(row, 'almacen', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('almacen');
                }
              }}
              className={`${NUMERIC_INPUT_BASE} border border-emerald-400`}
            />
          ) : (
            <div
              onClick={() => !row.candado && !isRowUpdating && onOpenColForEdit(row, 'almacen')}
              className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                row.candado
                  ? 'text-emerald-400/60'
                  : 'text-emerald-300 hover:bg-emerald-500/15 cursor-pointer group'
              }`}
            >
              <span>{effAlmacen.toLocaleString()}</span>
              {!row.candado && (
                <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-emerald-400" />
              )}
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-right font-mono">
          {editingSalidaRow === row.rowNumber ? (
            <input
              type="number"
              autoFocus
              value={editingSalidaValue}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingSalidaChange(e.target.value)}
              onBlur={() => onStageSalida(row)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageSalida(row);
                  onMoveEditableCol(row, 'salida', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageSalida(row);
                  onMoveEditableRow(row, 'salida', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('salida');
                }
              }}
              className={`${NUMERIC_INPUT_BASE} border border-rose-400`}
            />
          ) : (
            <div
              onClick={() => !row.candado && !isRowUpdating && onOpenColForEdit(row, 'salida')}
              className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                row.candado
                  ? 'text-gray-400'
                  : effSalida > 0
                  ? 'text-rose-300 hover:bg-rose-500/15 cursor-pointer group font-bold'
                  : 'text-gray-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer group'
              }`}
            >
              <span>{effSalida.toLocaleString()}</span>
              {!row.candado && (
                <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-rose-400" />
              )}
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-right font-mono">
          {editingNave7Row === row.rowNumber ? (
            <input
              type="number"
              autoFocus
              value={editingNave7Value}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingNave7Change(e.target.value)}
              onBlur={() => onStageNave7(row)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageNave7(row);
                  onMoveEditableCol(row, 'nave7', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageNave7(row);
                  onMoveEditableRow(row, 'nave7', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('nave7');
                }
              }}
              className={`${NUMERIC_INPUT_BASE} border border-purple-400`}
            />
          ) : (
            <div
              onClick={() => !row.candado && !isRowUpdating && onOpenColForEdit(row, 'nave7')}
              className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                row.candado
                  ? 'text-gray-400'
                  : effNave7 > 0
                  ? 'text-purple-300 hover:bg-purple-500/15 cursor-pointer group font-bold'
                  : 'text-gray-400 hover:bg-purple-500/15 hover:text-purple-300 cursor-pointer group'
              }`}
            >
              <span>{effNave7.toLocaleString()}</span>
              {!row.candado && (
                <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-purple-400" />
              )}
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-right font-mono font-bold">
          {matchedLote ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-black ${matchedLote.theme.badgeBg} ${matchedLote.theme.badgeBorder} ${matchedLote.theme.badgeText}`}
            >
              <span>{effNewsoft.toLocaleString()}</span>
              <span className="text-[10px] opacity-90">({matchedLote.initials})</span>
            </span>
          ) : (
            <span className="text-[#00f2fe]">{effNewsoft.toLocaleString()}</span>
          )}
        </td>

        <td className="py-2.5 px-3 text-right font-mono">
          {typeof effDif === 'number' && effDif > 0 ? (
            <span className="text-amber-400 font-bold">+{effDif}</span>
          ) : typeof effDif === 'number' && effDif < 0 ? (
            <span className="text-rose-400 font-bold">{effDif}</span>
          ) : typeof effDif === 'string' &&
            (effDif.includes('Restar') ||
              effDif.includes('Agregar') ||
              effDif.includes('No')) ? (
            <span className="text-rose-400 font-bold text-[10px] bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
              {effDif}
            </span>
          ) : (
            <span className="text-emerald-400 font-bold">0</span>
          )}
        </td>

        <td className="py-2.5 px-3 font-mono font-bold">
          {editingUbicacionRow === row.rowNumber ? (
            <input
              type="text"
              autoFocus
              value={editingUbicacionValue}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingUbicacionChange(e.target.value.toUpperCase())}
              onBlur={() => onStageUbicacion(row)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageUbicacion(row);
                  onMoveEditableCol(row, 'ubicacion', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageUbicacion(row);
                  onMoveEditableRow(row, 'ubicacion', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('ubicacion');
                }
              }}
              className="w-24 px-2 py-1 font-bold text-white uppercase bg-[#0d1017] border border-amber-400 rounded-lg outline-none"
            />
          ) : (
            <div
              onClick={() => !row.candado && !isRowUpdating && onOpenColForEdit(row, 'ubicacion')}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg ${
                row.candado
                  ? 'text-gray-400'
                  : 'text-gray-300 hover:bg-amber-500/15 hover:text-amber-300 cursor-pointer group'
              }`}
            >
              <span>{effUbicacion}</span>
              {!row.candado && (
                <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-amber-400" />
              )}
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-gray-300 text-[11px] min-w-[200px] max-w-[280px]">
          {editingCommentRow === row.rowNumber ? (
            <input
              type="text"
              autoFocus
              value={editingCommentValue}
              onFocus={(e) => e.target.select()}
              onChange={(e) => onEditingCommentChange(e.target.value)}
              onBlur={() => onStageComment(row, false)}
              onKeyDown={(e) => {
                if (e.key === 'Tab') {
                  e.preventDefault();
                  onStageComment(row, !e.shiftKey);
                  if (e.shiftKey) onMoveEditableCol(row, 'comentario', -1);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  onStageComment(row, false);
                  onMoveEditableRow(row, 'comentario', e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  onCancelEditCol('comentario');
                }
              }}
              className="w-full px-2 py-1 text-xs text-white bg-[#0d1017] border border-amber-400 rounded-lg outline-none"
            />
          ) : (
            <div
              onClick={() => !isRowUpdating && onOpenColForEdit(row, 'comentario')}
              title="Clic para editar comentario (Tab cambia columna, Enter baja de fila)"
              className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg cursor-pointer group ${
                row.enRevision
                  ? 'text-orange-300 hover:bg-orange-500/15 font-semibold'
                  : row.soloEnNetSuite
                  ? 'text-indigo-200 hover:bg-indigo-500/15 font-semibold'
                  : 'hover:bg-amber-500/15 hover:text-amber-200'
              }`}
            >
              <span className="truncate">
                {effComentario || <span className="text-gray-600">—</span>}
              </span>
              <Edit2 className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 text-amber-400" />
            </div>
          )}
        </td>

        <td className="py-2.5 px-3 text-center">
          <div className="inline-flex items-center justify-center gap-1.5">
            {!isDifCero && (
              <button
                type="button"
                disabled={isSendingSlack}
                onClick={() => onSendSlackAlert(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4A154B]/60 hover:bg-[#611f69] text-purple-200 hover:text-white border border-purple-400/30 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {isSendingSlack ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <Send className="w-3 h-3" />
                )}
                <span>Alertar</span>
              </button>
            )}
            <button
              type="button"
              disabled={archivingZeroRows}
              onClick={() => onPromptArchiveZero([row])}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-700/60 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-500/40 hover:border-rose-400 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3 h-3" />
              <span>Papelera</span>
            </button>
          </div>
        </td>
      </tr>
    );
  }
);
