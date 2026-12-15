import React, { useRef } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Search,
  Trash2,
  Printer,
  Layers,
  X,
  Plus,
  Database,
  GitCompare,
  Keyboard,
  Eye,
  Edit3,
} from 'lucide-react';
import {
  DIAS_SEMANA,
  LINEAS_PRODUCCION,
  DiaSemana,
  LineaProduccion,
  SubModoLineaM,
  CuadreLineRow,
  CuadreLineBlock,
  SupervisorSheetData,
  ParsedSupervisorView,
  roundCleanM,
  detectsTeamSpirit,
  detectsSharedComment,
  parsePriorWeekCapture,
  normalizeModuleCode,
} from './cuadreMTypes';
import { WeeklyValidationResultM } from './cuadreMAnalytics';
import { CuadreMMatchView } from './CuadreMMatchView';

interface CuadreMAvisosInicioViewProps {
  weeklyValidation: WeeklyValidationResultM;
  parallelEditingPo: string | null;
  setParallelEditingPo: React.Dispatch<React.SetStateAction<string | null>>;
  parallelPoRows: { day: DiaSemana; line: LineaProduccion; row: CuadreLineRow }[];
  selectedDay: DiaSemana;
  onSelectDay: (day: DiaSemana) => void;
  selectedLine: LineaProduccion;
  onSelectLine: (line: LineaProduccion) => void;
  lineSubMode: SubModoLineaM;
  setLineSubMode: React.Dispatch<React.SetStateAction<SubModoLineaM>>;
  onOpenModoDigitacion: () => void;
  onOpenSupervisorModal: () => void;
  onOpenPrintModal: () => void;
  supervisorTabName: string;
  searchTerm: string;
  setSearchTerm: React.Dispatch<React.SetStateAction<string>>;
  isGlobalSearchActive: boolean;
  dayTotals: {
    reportado: number;
    pide: number;
    capturado: number;
    diferencia: number;
  };
  linesData: Record<string, CuadreLineBlock>;
  effectiveSumReportadoByLine: Record<string, number>;
  isReadOnlyBackup: boolean;
  insertCount: number;
  setInsertCount: React.Dispatch<React.SetStateAction<number>>;
  insertPosition: 'above' | 'below';
  setInsertPosition: React.Dispatch<React.SetStateAction<'above' | 'below'>>;
  effectiveAnchorRow: number;
  setInsertAnchorRow: React.Dispatch<React.SetStateAction<number>>;
  setSelectedRowNumbers: React.Dispatch<React.SetStateAction<number[]>>;
  selectedRowNumbers: number[];
  onInsertRows: (anchor: number, pos: 'above' | 'below', count: number) => void;
  onDeleteRows: (rows: number[]) => void;
  confirmClearAllArmed: boolean;
  onClearAllInLine: () => void;
  loadingDay: boolean;
  visibleLineRows: (CuadreLineRow & { moduleKey: LineaProduccion })[];
  draftCells: Record<string, string>;
  setDraftCells: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  isOrderExcludedFromReport: (lineKey: LineaProduccion, ordenRaw: string) => boolean;
  commitCellChange: (
    row: CuadreLineRow,
    field: 'orden' | 'reportado' | 'comentario',
    rawInputValue: string,
    targetLine?: LineaProduccion,
    targetDay?: DiaSemana
  ) => void;
  supervisorSheet: SupervisorSheetData | null;
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>;
  parsedSupervisor: ParsedSupervisorView | null;
  loadingSupervisor: boolean;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
}

export const CuadreMAvisosInicioView: React.FC<CuadreMAvisosInicioViewProps> = ({
  weeklyValidation,
  parallelEditingPo,
  setParallelEditingPo,
  parallelPoRows,
  selectedDay,
  onSelectDay,
  selectedLine,
  onSelectLine,
  lineSubMode,
  setLineSubMode,
  onOpenModoDigitacion,
  onOpenSupervisorModal,
  onOpenPrintModal,
  supervisorTabName,
  searchTerm,
  setSearchTerm,
  isGlobalSearchActive,
  dayTotals,
  linesData,
  effectiveSumReportadoByLine,
  isReadOnlyBackup,
  insertCount,
  setInsertCount,
  insertPosition,
  setInsertPosition,
  effectiveAnchorRow,
  setInsertAnchorRow,
  setSelectedRowNumbers,
  selectedRowNumbers,
  onInsertRows,
  onDeleteRows,
  confirmClearAllArmed,
  onClearAllInLine,
  loadingDay,
  visibleLineRows,
  draftCells,
  setDraftCells,
  isOrderExcludedFromReport,
  commitCellChange,
  supervisorSheet,
  weekData,
  parsedSupervisor,
  loadingSupervisor,
  authenticatedUser,
  onBlockedPopup,
}) => {
  const skipGlobalBlurKeyRef = useRef<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const focusNextField = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario',
    rowsList: (CuadreLineRow & { moduleKey: LineaProduccion })[]
  ) => {
    const currentRow = rowsList[rowIndex];
    if (!currentRow) return;

    if (currentField === 'orden') {
      const nextEl = inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_reportado`];
      if (nextEl) {
        nextEl.focus();
        nextEl.select();
      }
    } else if (currentField === 'reportado') {
      const nextEl =
        inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_comentario`];
      if (nextEl) {
        nextEl.focus();
        nextEl.select();
      }
    } else {
      const nextRow = rowsList[rowIndex + 1];
      if (nextRow) {
        const nextEl = inputRefs.current[`${nextRow.moduleKey}_${nextRow.rowNumber}_orden`];
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    }
  };

  return (
    <div className="space-y-4">
      <div
        className={`grid grid-cols-1 ${
          parallelEditingPo ? 'xl:grid-cols-12 gap-4 items-start' : ''
        }`}
      >
        <div className={parallelEditingPo ? 'xl:col-span-6 space-y-3' : 'space-y-3'}>
          {weeklyValidation.allWeekAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-500/60 text-rose-100 text-xs space-y-2 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
              <div className="flex items-center justify-between gap-2 font-black uppercase text-rose-300">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 animate-pulse" />
                  <span>
                    ¡Revisar y Corregir PO en Toda la Semana ({weeklyValidation.allWeekAlerts.length})!
                  </span>
                </div>
                <span className="text-[10px] font-normal text-rose-200">
                  Haz clic en un aviso para editarlo en paralelo
                </span>
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                {weeklyValidation.allWeekAlerts.map((alert) => {
                  const locationsText = alert.occurrences
                    .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado} pcs]`)
                    .join(' + ');
                  const isEditingThis = parallelEditingPo === alert.po;

                  return (
                    <button
                      key={alert.po}
                      type="button"
                      onClick={() => setParallelEditingPo(alert.po)}
                      className={`w-full text-left flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                        isEditingThis
                          ? 'bg-rose-600/45 border-white ring-2 ring-white/60'
                          : 'bg-rose-950/65 hover:bg-rose-900/70 border-rose-500/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-white bg-rose-600 px-2 py-0.5 rounded">
                          {alert.po}
                        </span>

                        {alert.isOverPide && (
                          <span className="font-bold text-rose-200">
                            Excede Pide{alert.isSharedPO ? ' (Compartido)' : ''}:{' '}
                            <strong className="text-white">{alert.totalReportadoWeek}</strong> vs{' '}
                            <strong className="text-amber-300">{alert.maxPide}</strong> (
                            <strong className="text-rose-300">+{alert.excessAmount}</strong>)
                          </span>
                        )}

                        {alert.sameDayDuplicateDays.length > 0 && !alert.isOverPide && (
                          <span className="font-bold text-rose-200">
                            Repetido en {alert.sameDayDuplicateDays.join(', ')}
                          </span>
                        )}

                        <span className="text-gray-300 font-mono text-[11px]">
                          → <strong>{locationsText}</strong>
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 text-white text-[10px] font-black shrink-0">
                        <Edit3 className="w-3 h-3" />
                        <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {weeklyValidation.allWeekModuleMismatches.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/60 text-amber-100 text-xs space-y-2 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
              <div className="flex items-center justify-between gap-2 font-black uppercase text-amber-300">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                  <span>
                    ¡Diferencias de Módulo en Toda la Semana ({weeklyValidation.allWeekModuleMismatches.length})!
                  </span>
                </div>
                <span className="text-[10px] font-normal text-amber-200">
                  Clic para editar en paralelo
                </span>
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                {weeklyValidation.allWeekModuleMismatches.map((m, idx) => {
                  const isEditingThis = parallelEditingPo === m.po;
                  return (
                    <button
                      key={`${m.day}_${m.po}_${m.reportedIn}_${m.rowNumber}_${idx}`}
                      type="button"
                      onClick={() => setParallelEditingPo(m.po)}
                      className={`w-full text-left flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                        isEditingThis
                          ? 'bg-amber-500/35 border-white ring-2 ring-white/60'
                          : 'bg-amber-950/65 hover:bg-amber-900/70 border-amber-500/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-[10px] font-black">
                          {m.day}
                        </span>
                        <span className="font-mono font-black text-black bg-amber-400 px-2 py-0.5 rounded">
                          {m.po}
                        </span>
                        <span>
                          Reportado en <strong className="text-[#00f2fe]">{m.reportedIn}</strong>{' '}
                          (Fila <strong>#{m.rowNumber}</strong>, {m.reportado} pcs), capturado en{' '}
                          <strong className="text-amber-300">{m.capturedIn}</strong>.
                        </span>
                      </div>

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 text-white text-[10px] font-black shrink-0">
                        <Edit3 className="w-3 h-3" />
                        <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {weeklyValidation.allWeekAlerts.length === 0 &&
            weeklyValidation.allWeekModuleMismatches.length === 0 && (
              <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Sin errores de PO ni diferencias de módulo en toda la semana. Todo cuadrado.
                </span>
              </div>
            )}
        </div>

        {parallelEditingPo && (
          <div className="xl:col-span-6 bg-[#12161f] border-2 border-[#00f2fe]/60 rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe]">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase text-white flex items-center gap-2">
                    <span>Edición en Paralelo • PO</span>
                    <span className="px-2 py-0.5 rounded bg-[#00f2fe] text-black font-mono">
                      {parallelEditingPo}
                    </span>
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {parallelPoRows.length} aparición(es) en toda la semana • Edita directo y presiona Enter
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setParallelEditingPo(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-gray-200 hover:text-white text-xs font-black cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cerrar</span>
              </button>
            </div>

            {parallelPoRows.length === 0 ? (
              <div className="py-8 text-center text-xs text-emerald-300 font-bold">
                ✓ Este PO ya fue corregido o no tiene filas pendientes.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#161b26] text-[10px] font-black uppercase text-gray-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 px-2.5">Día / Mód</th>
                      <th className="py-2 px-2">Cap. PO_NS</th>
                      <th className="py-2 px-2 text-[#00f2fe]">Orden</th>
                      <th className="py-2 px-2 text-right text-emerald-400">Reportado</th>
                      <th className="py-2 px-2 text-right">Pide / Cap</th>
                      <th className="py-2 px-2 text-purple-300">Comentario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {parallelPoRows.map(({ day, line, row }) => {
                      const ordenKey = `${day}_${line}_${row.rowNumber}_orden`;
                      const repKey = `${day}_${line}_${row.rowNumber}_reportado`;
                      const comKey = `${day}_${line}_${row.rowNumber}_comentario`;

                      const ordenVal =
                        draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                      const repVal =
                        draftCells[repKey] !== undefined
                          ? draftCells[repKey]
                          : String(row.reportado);
                      const comVal =
                        draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                      return (
                        <tr key={`${day}_${line}_${row.rowNumber}`} className="hover:bg-white/5">
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectDay(day);
                                onSelectLine(line);
                                onOpenModoDigitacion();
                              }}
                              title="Abrir esta fila en Modo Digitación"
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-[#00f2fe] text-amber-300 hover:text-black font-mono text-[10px] font-black transition-colors cursor-pointer"
                            >
                              {day.slice(0, 3)} • {line} #{row.rowNumber}
                            </button>
                          </td>

                          <td className="py-2 px-2 font-mono text-[11px] font-bold text-amber-300">
                            {row.capturadoEn || '—'}
                          </td>

                          <td className="py-2 px-2">
                            <input
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={ordenVal}
                              onChange={(e) =>
                                setDraftCells((prev) => ({
                                  ...prev,
                                  [ordenKey]: e.target.value.toUpperCase(),
                                }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value.toUpperCase();
                                if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                  commitCellChange(row, 'orden', val, line, day);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                              }}
                              className="w-28 px-2 py-1 rounded bg-[#12161f] border border-white/15 focus:border-[#00f2fe] font-mono text-xs font-bold text-[#00f2fe] uppercase outline-none"
                            />
                          </td>

                          <td className="py-2 px-2 text-right">
                            <input
                              type="number"
                              disabled={isReadOnlyBackup}
                              value={repVal}
                              onChange={(e) =>
                                setDraftCells((prev) => ({
                                  ...prev,
                                  [repKey]: e.target.value,
                                }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value;
                                if (
                                  roundCleanM(Number(val) || 0) !==
                                  roundCleanM(Number(row.reportado) || 0)
                                ) {
                                  commitCellChange(row, 'reportado', val, line, day);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                              }}
                              className="w-20 px-2 py-1 text-right rounded bg-[#12161f] border border-emerald-500/40 focus:border-emerald-400 font-mono text-xs font-black text-emerald-300 outline-none"
                            />
                          </td>

                          <td className="py-2 px-2 text-right font-mono text-[11px] whitespace-nowrap">
                            <span className="text-amber-300">{row.pide}</span> /{' '}
                            <span className="text-white font-bold">{row.capturado}</span>
                          </td>

                          <td className="py-2 px-2">
                            <input
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={comVal}
                              placeholder="Nota..."
                              onChange={(e) =>
                                setDraftCells((prev) => ({
                                  ...prev,
                                  [comKey]: e.target.value,
                                }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value;
                                if (val.trim() !== String(row.comentario || '').trim()) {
                                  commitCellChange(row, 'comentario', val, line, day);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur();
                              }}
                              className="w-32 px-2 py-1 rounded bg-[#12161f] border border-white/15 focus:border-purple-400 text-[11px] text-gray-200 outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase text-gray-400">
            Total Reportado ({selectedDay})
          </div>
          <div className="text-xl font-black font-mono text-pink-400 mt-1">
            {dayTotals.reportado.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase text-gray-400">
            Total Pide ({selectedDay})
          </div>
          <div className="text-xl font-black font-mono text-amber-300 mt-1">
            {dayTotals.pide.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase text-gray-400">
            Total Capturado N/S ({selectedDay})
          </div>
          <div className="text-xl font-black font-mono text-emerald-400 mt-1">
            {dayTotals.capturado.toLocaleString()}
          </div>
        </div>
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
          <div className="text-[10px] font-bold uppercase text-gray-400">
            Diferencia (Capturado - Reportado)
          </div>
          <div
            className={`text-xl font-black font-mono mt-1 ${
              dayTotals.diferencia === 0
                ? 'text-emerald-400'
                : dayTotals.diferencia > 0
                ? 'text-[#00f2fe]'
                : 'text-rose-400'
            }`}
          >
            {dayTotals.diferencia > 0 ? `+${dayTotals.diferencia}` : dayTotals.diferencia}
          </div>
        </div>
      </div>

      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center bg-[#0d1017] p-1 rounded-xl border border-white/10 gap-1">
            {DIAS_SEMANA.map((dia) => (
              <button
                key={dia}
                type="button"
                onClick={() => onSelectDay(dia)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  selectedDay === dia
                    ? 'bg-[#00f2fe] text-[#0b0e14]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {dia}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenSupervisorModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-400/50 text-xs font-black transition-all cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Hoja Supervisor ({supervisorTabName})</span>
            </button>

            <button
              type="button"
              onClick={onOpenPrintModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-xs font-black transition-all cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir {supervisorTabName}</span>
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar PO en todos los módulos..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={`pl-8 pr-7 py-1.5 rounded-xl bg-[#0d1017] border text-xs text-white placeholder-gray-500 outline-none w-64 transition-colors ${
                  isGlobalSearchActive
                    ? 'border-[#00f2fe] shadow-[0_0_12px_rgba(0,242,254,0.2)]'
                    : 'border-white/10 focus:border-[#00f2fe]'
                }`}
              />
              {isGlobalSearchActive && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  title="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {!isGlobalSearchActive ? (
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
                  <Layers className="w-3.5 h-3.5 text-[#39ff14]" />
                  <span>Módulo:</span>
                </div>

                {LINEAS_PRODUCCION.map((lineKey) => {
                  const blk = linesData[lineKey];
                  const totalCap = blk ? Number(blk.sumCapturado) || 0 : 0;
                  const totalRep = effectiveSumReportadoByLine[lineKey] || 0;
                  const isSelected = selectedLine === lineKey;
                  const lineAlertCount = weeklyValidation.alertCountByLine[lineKey] || 0;

                  return (
                    <button
                      key={lineKey}
                      type="button"
                      onClick={() => onSelectLine(lineKey)}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                        lineAlertCount > 0
                          ? isSelected
                            ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                            : 'bg-rose-500/15 border-rose-500/50 text-rose-300 hover:border-rose-400'
                          : isSelected
                          ? 'bg-[#39ff14]/20 border-[#39ff14]/60 text-[#39ff14]'
                          : 'bg-[#0d1017] border-white/10 text-gray-300 hover:border-white/30'
                      }`}
                    >
                      <span>{lineKey}</span>
                      <span className="px-1.5 py-0.5 rounded bg-black/40 font-mono text-[10px] text-white">
                        Cap: {totalCap} / Rep: {totalRep}
                      </span>
                      {lineAlertCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[9px] font-black">
                          {lineAlertCount} REV
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {!isReadOnlyBackup && lineSubMode === 'CAPTURA' && (
                <div className="flex flex-wrap items-center gap-2 bg-[#0d1017] px-3 py-1.5 rounded-xl border border-white/10">
                  <span className="text-[10px] font-bold uppercase text-gray-400">Insertar</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={insertCount}
                    onChange={(e) =>
                      setInsertCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                    }
                    className="w-11 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-[#00f2fe] outline-none"
                  />

                  <select
                    value={insertPosition}
                    onChange={(e) => setInsertPosition(e.target.value as 'above' | 'below')}
                    className="px-2 py-0.5 rounded bg-[#12161f] border border-white/15 text-[11px] font-bold text-amber-300 outline-none cursor-pointer"
                  >
                    <option value="below">Abajo de</option>
                    <option value="above">Arriba de</option>
                  </select>

                  <span className="text-[10px] font-bold uppercase text-gray-400">fila #</span>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={effectiveAnchorRow}
                    onChange={(e) => {
                      const val = Math.max(2, Math.min(500, Number(e.target.value) || 2));
                      setInsertAnchorRow(val);
                      setSelectedRowNumbers([]);
                    }}
                    className="w-12 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-white outline-none"
                  />

                  <button
                    type="button"
                    onClick={() =>
                      onInsertRows(effectiveAnchorRow, insertPosition, insertCount)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar</span>
                  </button>

                  {selectedRowNumbers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onDeleteRows(selectedRowNumbers)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar ({selectedRowNumbers.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onClearAllInLine}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                      confirmClearAllArmed
                        ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-300 animate-pulse'
                        : 'bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {confirmClearAllArmed
                        ? `¿Confirmar Borrar Todo ${selectedLine}?`
                        : 'Borrar Todo'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1017] p-1.5 rounded-xl border border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setLineSubMode('CAPTURA');
                    onOpenModoDigitacion();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                    lineSubMode === 'CAPTURA'
                      ? 'bg-cyan-400 text-slate-950 shadow-[0_0_12px_rgba(0,242,254,0.35)]'
                      : 'bg-cyan-500/15 hover:bg-cyan-400 text-cyan-300 hover:text-slate-950 border border-cyan-400/35'
                  }`}
                >
                  <Keyboard className="w-3.5 h-3.5" />
                  <span>Modo Digitación ({selectedLine})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLineSubMode('MATCH')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                    lineSubMode === 'MATCH'
                      ? 'bg-emerald-400 text-[#0b0e14] shadow-[0_0_12px_rgba(52,211,153,0.3)]'
                      : 'text-emerald-300/80 hover:text-emerald-200 hover:bg-emerald-500/10 border border-emerald-500/25'
                  }`}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>
                    Auditoría / Match ({supervisorTabName}: Capturado vs Reportado)
                  </span>
                </button>
              </div>

              <span className="text-[11px] text-gray-400 px-2">
                Línea activa: <strong className="text-[#00f2fe]">{selectedLine}</strong> (Hoja{' '}
                <strong className="text-white">{supervisorTabName}</strong>)
              </span>
            </div>
          </div>
        ) : (
          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#00f2fe] font-black">
              <Search className="w-4 h-4" />
              <span>
                Búsqueda Global en todos los módulos de {selectedDay} ({visibleLineRows.length}{' '}
                coincidencias)
              </span>
            </div>
            <span className="text-[11px] text-gray-400">
              Muestra qué módulo lo reportó y en qué línea se capturó según la fórmula de{' '}
              <code className="text-amber-300">PO_NS</code>.
            </span>
          </div>
        )}

        {isGlobalSearchActive && (
          <div className="overflow-x-auto max-h-[52vh] custom-scrollbar border border-white/10 rounded-xl">
            {loadingDay ? (
              <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                <span>Buscando en Cuadre M...</span>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#0d1017] z-10">
                  <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                    <th className="py-3 px-2.5 text-center w-14">Fila</th>
                    <th className="py-3 px-3">Reportado En (Módulo)</th>
                    <th className="py-3 px-3 text-amber-300">Capturado En (Fórmula PO_NS)</th>
                    <th className="py-3 px-3 text-[#00f2fe]">Orden (Col B)</th>
                    <th className="py-3 px-3">Estilo</th>
                    <th className="py-3 px-3">Color</th>
                    <th className="py-3 px-3 text-right text-emerald-400">Reportado (Col E)</th>
                    <th className="py-3 px-3 text-right">Pide</th>
                    <th className="py-3 px-3 text-right">Capturado</th>
                    <th className="py-3 px-3 text-purple-300">Comentario (Col H)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visibleLineRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-xs text-gray-500">
                        No se encontró "{searchTerm}" en ninguno de los 7 módulos de {selectedDay}.
                      </td>
                    </tr>
                  ) : (
                    visibleLineRows.map((row, rowIndex) => {
                      const rowModule = row.moduleKey;
                      const ordenKey = `${selectedDay}_${rowModule}_${row.rowNumber}_orden`;
                      const repKey = `${selectedDay}_${rowModule}_${row.rowNumber}_reportado`;
                      const comKey = `${selectedDay}_${rowModule}_${row.rowNumber}_comentario`;

                      const ordenDisplay =
                        draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                      const repDisplay =
                        draftCells[repKey] !== undefined
                          ? draftCells[repKey]
                          : row.reportado === 0 && row.orden === ''
                          ? ''
                          : String(row.reportado);
                      const comDisplay =
                        draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                      const priorWeekInfo = parsePriorWeekCapture(comDisplay);
                      const normalizedOrden = ordenDisplay.trim().toUpperCase();
                      const isExcludedInCuadre = isOrderExcludedFromReport(
                        rowModule,
                        normalizedOrden
                      );
                      const poStatus = normalizedOrden
                        ? weeklyValidation.statusByPO.get(normalizedOrden)
                        : undefined;

                      const isRowTS = Boolean(
                        poStatus?.isTeamSpirit ||
                          detectsTeamSpirit(ordenDisplay, comDisplay, row.estilo)
                      );
                      const isRowSharedPO = Boolean(
                        detectsSharedComment(comDisplay) || poStatus?.isSharedPO
                      );

                      const missingInContractsDb = Boolean(
                        normalizedOrden &&
                          !priorWeekInfo.isPrior &&
                          !isExcludedInCuadre &&
                          !isRowTS &&
                          Number(row.pide) === 0
                      );

                      const capturedNorm = row.capturadoEn
                        ? normalizeModuleCode(row.capturadoEn)
                        : '';
                      const hasModuleMismatch = Boolean(
                        !priorWeekInfo.isPrior &&
                          !isExcludedInCuadre &&
                          !isRowSharedPO &&
                          normalizedOrden &&
                          capturedNorm &&
                          capturedNorm !== rowModule
                      );

                      const hasRedAlert = Boolean(
                        !priorWeekInfo.isPrior &&
                          !isExcludedInCuadre &&
                          poStatus &&
                          (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                      );

                      return (
                        <tr
                          key={`${rowModule}_${row.rowNumber}`}
                          className={`transition-colors ${
                            hasRedAlert
                              ? 'bg-rose-500/20'
                              : hasModuleMismatch
                              ? 'bg-amber-500/15'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-1.5 px-2.5 text-center font-mono text-gray-400">
                            #{row.rowNumber}
                          </td>
                          <td className="py-1.5 px-3 font-mono font-black">
                            <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/35 text-[#00f2fe] text-[10px]">
                              {rowModule}
                            </span>
                          </td>
                          <td className="py-1.5 px-3 font-mono font-bold">
                            {row.capturadoEn || '—'}
                          </td>
                          <td className="py-1.5 px-3 font-mono font-bold">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${rowModule}_${row.rowNumber}_orden`] = el;
                              }}
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={ordenDisplay}
                              onChange={(e) =>
                                setDraftCells((prev) => ({
                                  ...prev,
                                  [ordenKey]: e.target.value.toUpperCase(),
                                }))
                              }
                              onBlur={(e) => {
                                if (skipGlobalBlurKeyRef.current === ordenKey) {
                                  skipGlobalBlurKeyRef.current = null;
                                  return;
                                }
                                const val = e.target.value.toUpperCase();
                                if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                  setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                  commitCellChange(row, 'orden', val, rowModule);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[ordenKey];
                                    return next;
                                  });
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  skipGlobalBlurKeyRef.current = ordenKey;
                                  const val = (e.target as HTMLInputElement).value.toUpperCase();
                                  if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                    setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                    commitCellChange(row, 'orden', val, rowModule);
                                  } else {
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[ordenKey];
                                      return next;
                                    });
                                  }
                                  focusNextField(rowIndex, 'orden', visibleLineRows);
                                }
                              }}
                              className="w-32 px-2.5 py-1 rounded-lg border bg-[#0d1017]/80 border-white/10 focus:border-[#00f2fe] text-[#00f2fe] font-mono font-bold uppercase outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-3 font-bold text-white">
                            {row.estilo || '—'}
                          </td>
                          <td className="py-1.5 px-3 font-mono text-gray-300">
                            {row.color || '—'}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-bold">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${rowModule}_${row.rowNumber}_reportado`] =
                                  el;
                              }}
                              type="number"
                              disabled={isReadOnlyBackup}
                              value={repDisplay}
                              onChange={(e) =>
                                setDraftCells((prev) => ({ ...prev, [repKey]: e.target.value }))
                              }
                              onBlur={(e) => {
                                if (skipGlobalBlurKeyRef.current === repKey) {
                                  skipGlobalBlurKeyRef.current = null;
                                  return;
                                }
                                const val = e.target.value;
                                if ((Number(val) || 0) !== (Number(row.reportado) || 0)) {
                                  setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                  commitCellChange(row, 'reportado', val, rowModule);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[repKey];
                                    return next;
                                  });
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  skipGlobalBlurKeyRef.current = repKey;
                                  const val = (e.target as HTMLInputElement).value;
                                  if ((Number(val) || 0) !== (Number(row.reportado) || 0)) {
                                    setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                    commitCellChange(row, 'reportado', val, rowModule);
                                  } else {
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[repKey];
                                      return next;
                                    });
                                  }
                                  focusNextField(rowIndex, 'reportado', visibleLineRows);
                                }
                              }}
                              className="w-22 px-2.5 py-1 text-right rounded-lg border bg-[#0d1017]/80 border-white/10 focus:border-emerald-400 text-emerald-300 font-mono font-bold outline-none"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                            {missingInContractsDb ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase">
                                <Database className="w-3 h-3" />
                                <span>Actualizar DATABASE</span>
                              </span>
                            ) : (
                              row.pide.toLocaleString()
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-black text-white">
                            {row.capturado.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${rowModule}_${row.rowNumber}_comentario`] =
                                  el;
                              }}
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={comDisplay}
                              onChange={(e) =>
                                setDraftCells((prev) => ({ ...prev, [comKey]: e.target.value }))
                              }
                              onBlur={(e) => {
                                if (skipGlobalBlurKeyRef.current === comKey) {
                                  skipGlobalBlurKeyRef.current = null;
                                  return;
                                }
                                const val = e.target.value;
                                if (val.trim() !== String(row.comentario || '').trim()) {
                                  setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                  commitCellChange(row, 'comentario', val, rowModule);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[comKey];
                                    return next;
                                  });
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  skipGlobalBlurKeyRef.current = comKey;
                                  const val = (e.target as HTMLInputElement).value;
                                  if (val.trim() !== String(row.comentario || '').trim()) {
                                    setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                    commitCellChange(row, 'comentario', val, rowModule);
                                  } else {
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[comKey];
                                      return next;
                                    });
                                  }
                                  focusNextField(rowIndex, 'comentario', visibleLineRows);
                                }
                              }}
                              className="w-40 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-purple-400 text-gray-200 text-[11px] outline-none"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        )}

        {!isGlobalSearchActive && lineSubMode === 'MATCH' && (
          <CuadreMMatchView
            supervisorSheet={supervisorSheet}
            supervisorTabName={supervisorTabName}
            selectedLine={selectedLine}
            selectedDay={selectedDay}
            weekData={weekData}
            parsedSupervisor={parsedSupervisor}
            loadingSupervisor={loadingSupervisor}
            authenticatedUser={authenticatedUser}
            onBlockedPopup={onBlockedPopup}
          />
        )}
      </div>
    </div>
  );
};
