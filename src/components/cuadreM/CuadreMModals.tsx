import React from 'react';
import {
  CheckCircle2,
  Send,
  RotateCcw,
  Printer,
  History,
  Lock,
  X,
  ClipboardList,
  Eye,
} from 'lucide-react';
import {
  LINEAS_PRODUCCION,
  DiaSemana,
  LineaProduccion,
  BackupFileItem,
  ParsedSupervisorOrderRow,
  ParsedSupervisorView,
  ScreenshotItem,
} from './cuadreMTypes';
import { printCuadreMSupervisor } from './cuadreMPrintUtils';
import { CuadreMSupervisorPanel } from './CuadreMSupervisorPanel';
import { FaltaPorCapturarResultM } from './cuadreMAnalytics';

interface SupervisorModalMProps {
  isOpen: boolean;
  onClose: () => void;
  parsedSupervisor: ParsedSupervisorView | null;
  supervisorTabName: string;
  selectedLine: LineaProduccion;
  onSelectLine: (line: LineaProduccion) => void;
  isReadOnlyBackup: boolean;
  loadingSupervisor: boolean;
  hideZeroPcRows: boolean;
  setHideZeroPcRows: React.Dispatch<React.SetStateAction<boolean>>;
  hiddenOrderIds: Record<string, boolean>;
  setHiddenOrderIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  visibleSupervisorOrders: ParsedSupervisorOrderRow[];
  zeroPcCount: number;
  almacenKey: string;
  activeFaltaAlmacenStr: string;
  activeFaltaAlmacenNum: number;
  setFaltaAlmacenByLine: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  commitFaltaAlmacen: (rawVal: string) => void;
  activeScreenshotsList: ScreenshotItem[];
  onPasteScreenshot: (e: React.ClipboardEvent) => void;
  onFileUploadScreenshot: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpdateScreenshotLabel: (itemId: string, newLabel: string) => void;
  onRemoveSingleScreenshot: (itemId: string) => void;
  onClearAllScreenshots: () => void;
  onOpenPrintModal: () => void;
  onRefreshSupervisor: () => void;
}

export const CuadreMSupervisorModal: React.FC<SupervisorModalMProps> = ({
  isOpen,
  onClose,
  parsedSupervisor,
  supervisorTabName,
  selectedLine,
  onSelectLine,
  isReadOnlyBackup,
  loadingSupervisor,
  hideZeroPcRows,
  setHideZeroPcRows,
  hiddenOrderIds,
  setHiddenOrderIds,
  visibleSupervisorOrders,
  zeroPcCount,
  almacenKey,
  activeFaltaAlmacenStr,
  activeFaltaAlmacenNum,
  setFaltaAlmacenByLine,
  commitFaltaAlmacen,
  activeScreenshotsList,
  onPasteScreenshot,
  onFileUploadScreenshot,
  onUpdateScreenshotLabel,
  onRemoveSingleScreenshot,
  onClearAllScreenshots,
  onOpenPrintModal,
  onRefreshSupervisor,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10020] flex items-center justify-center p-3 md:p-5 bg-black/85 backdrop-blur-md">
      <div className="bg-[#0d1017] border border-amber-400/50 rounded-2xl w-full max-w-[1550px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="bg-[#12161f] px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
              <Eye className="w-4 h-4" /> Hoja del Supervisor • {supervisorTabName}
            </span>
            <div className="flex flex-wrap items-center gap-1 ml-2">
              {LINEAS_PRODUCCION.map((lKey) => (
                <button
                  key={lKey}
                  type="button"
                  onClick={() => onSelectLine(lKey)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-all ${
                    selectedLine === lKey
                      ? 'bg-amber-400 text-black'
                      : 'bg-white/5 text-gray-300 hover:bg-white/10'
                  }`}
                >
                  {lKey}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          <CuadreMSupervisorPanel
            parsedSupervisor={parsedSupervisor}
            supervisorTabName={supervisorTabName}
            selectedLine={selectedLine}
            isReadOnlyBackup={isReadOnlyBackup}
            loadingSupervisor={loadingSupervisor}
            hideZeroPcRows={hideZeroPcRows}
            setHideZeroPcRows={setHideZeroPcRows}
            hiddenOrderIds={hiddenOrderIds}
            setHiddenOrderIds={setHiddenOrderIds}
            visibleSupervisorOrders={visibleSupervisorOrders}
            zeroPcCount={zeroPcCount}
            almacenKey={almacenKey}
            activeFaltaAlmacenStr={activeFaltaAlmacenStr}
            activeFaltaAlmacenNum={activeFaltaAlmacenNum}
            setFaltaAlmacenByLine={setFaltaAlmacenByLine}
            commitFaltaAlmacen={commitFaltaAlmacen}
            activeScreenshotsList={activeScreenshotsList}
            onPasteScreenshot={onPasteScreenshot}
            onFileUploadScreenshot={onFileUploadScreenshot}
            onUpdateScreenshotLabel={onUpdateScreenshotLabel}
            onRemoveSingleScreenshot={onRemoveSingleScreenshot}
            onClearAllScreenshots={onClearAllScreenshots}
            onOpenPrintModal={onOpenPrintModal}
            onRefreshSupervisor={onRefreshSupervisor}
          />
        </div>
      </div>
    </div>
  );
};

interface FaltaCapturaModalMProps {
  isOpen: boolean;
  onClose: () => void;
  data: FaltaPorCapturarResultM;
}

export const CuadreMFaltaCapturaModal: React.FC<FaltaCapturaModalMProps> = ({
  isOpen,
  onClose,
  data,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10025] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-white text-slate-950 border-2 border-rose-500 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-rose-500 shrink-0">
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-rose-400" />
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide">
                Falta por Capturar por Módulo • Semana Completa (Cuadre M)
              </h3>
              <p className="text-[11px] text-slate-300">
                Total pendiente:{' '}
                <strong className="text-rose-400">
                  {data.grandFaltaPcs.toLocaleString()} piezas
                </strong>{' '}
                en{' '}
                <strong className="text-amber-300">
                  {data.grandFaltaOrders} órdenes
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
          {data.grandFaltaOrders === 0 ? (
            <div className="py-12 text-center space-y-1">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <div className="text-sm font-black text-slate-900">
                ¡No hay piezas pendientes por capturar en ningún módulo!
              </div>
            </div>
          ) : (
            data.modules
              .filter((m) => m.items.length > 0)
              .map((mGroup) => (
                <div
                  key={mGroup.module}
                  className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs"
                >
                  <div className="bg-slate-900 text-white px-3.5 py-2 flex items-center justify-between text-xs font-black">
                    <span className="text-cyan-300">{mGroup.module}</span>
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono">
                      {mGroup.items.length} orden(es) • Falta: {mGroup.totalFalta.toLocaleString()} pcs
                    </span>
                  </div>
                  <table className="w-full text-left text-xs border-collapse font-mono">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-300 text-[10px] font-sans font-black uppercase text-slate-700">
                        <th className="py-2 px-3">PO / Contrato</th>
                        <th className="py-2 px-3">Estilo</th>
                        <th className="py-2 px-3">Color</th>
                        <th className="py-2 px-3">Días</th>
                        <th className="py-2 px-3 text-right">Reportado</th>
                        <th className="py-2 px-3 text-right">Capturado</th>
                        <th className="py-2 px-3 text-right text-rose-700">Falta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {mGroup.items.map((it) => (
                        <tr key={it.orden} className="hover:bg-slate-50">
                          <td className="py-1.5 px-3 font-black text-slate-950">{it.orden}</td>
                          <td className="py-1.5 px-3 font-sans font-bold text-slate-700">
                            {it.estilo || '—'}
                          </td>
                          <td className="py-1.5 px-3 text-slate-600">{it.color || '—'}</td>
                          <td className="py-1.5 px-3 font-sans text-[11px] font-bold text-slate-600">
                            {it.days.join(', ')}
                          </td>
                          <td className="py-1.5 px-3 text-right font-bold text-blue-800">
                            {it.reportado.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-bold text-emerald-700">
                            {it.capturado.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-black text-rose-700 bg-rose-50">
                            {it.falta.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
};

interface WeeksModalMProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFileId: string;
  onSelectFileId: (id: string) => void;
  backups: BackupFileItem[];
}

export const CuadreMWeeksModal: React.FC<WeeksModalMProps> = ({
  isOpen,
  onClose,
  selectedFileId,
  onSelectFileId,
  backups,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10030] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-white text-slate-950 border-2 border-cyan-400 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-cyan-400 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-cyan-300">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide">
                Semanas de Producción • Cuadre M (7.0)
              </h3>
              <p className="text-[11px] text-slate-300">
                Selecciona la semana activa o consulta copias cerradas en modo lectura
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-100">
          <button
            type="button"
            onClick={() => {
              onSelectFileId('');
              onClose();
            }}
            className={`w-full p-4 rounded-xl border-2 text-left flex items-center justify-between transition-all cursor-pointer ${
              selectedFileId === ''
                ? 'bg-cyan-50 border-cyan-600 shadow-sm'
                : 'bg-white border-slate-300 hover:border-slate-900'
            }`}
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px] font-black uppercase">
                  EN VIVO
                </span>
                <span className="text-sm font-black text-slate-950">
                  Semana Actual (Activa)
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Libro maestro editable en tiempo real (Lunes a Sábado)
              </p>
            </div>
            {selectedFileId === '' && (
              <span className="px-3 py-1 rounded-lg bg-slate-900 text-cyan-300 font-mono text-xs font-black">
                ✓ Seleccionada
              </span>
            )}
          </button>

          {backups.length === 0 ? (
            <div className="p-6 text-center rounded-xl bg-white border border-slate-300 text-xs text-slate-500">
              No hay copias de semanas anteriores registradas aún.
            </div>
          ) : (
            backups.map((b, idx) => {
              const isSel = selectedFileId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelectFileId(b.id);
                    onClose();
                  }}
                  className={`w-full p-3.5 rounded-xl border-2 text-left flex items-center justify-between transition-all cursor-pointer ${
                    isSel
                      ? 'bg-amber-50 border-amber-500 shadow-sm'
                      : 'bg-white border-slate-300 hover:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-[10px] font-black">
                        #{backups.length - idx}
                      </span>
                      <span className="text-xs font-black text-slate-950">{b.shortLabel}</span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                        <Lock className="w-2.5 h-2.5" /> Solo Lectura
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono mt-1">
                      {b.name} {b.updatedAt ? `• Guardado: ${b.updatedAt}` : ''}
                    </div>
                  </div>
                  {isSel && (
                    <span className="px-3 py-1 rounded-lg bg-amber-500 text-black font-mono text-xs font-black">
                      ✓ Activa
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

interface ActionModalsMProps {
  isPrintOpen: boolean;
  onClosePrint: () => void;
  parsedSupervisor: ParsedSupervisorView | null;
  supervisorTabName: string;
  selectedDay: DiaSemana;
  authenticatedUser?: string | null;
  visibleSupervisorOrders: ParsedSupervisorOrderRow[];
  activeFaltaAlmacenNum: number;
  activeScreenshotsList: ScreenshotItem[];
  onBlockedPopup: () => void;
  isReportOpen: boolean;
  onCloseReport: () => void;
  reportDia: string;
  setReportDia: React.Dispatch<React.SetStateAction<string>>;
  reportTema: 'neon' | 'clasico';
  setReportTema: React.Dispatch<React.SetStateAction<'neon' | 'clasico'>>;
  reportNota: string;
  setReportNota: React.Dispatch<React.SetStateAction<string>>;
  reportEsPrueba: boolean;
  setReportEsPrueba: React.Dispatch<React.SetStateAction<boolean>>;
  sendingReport: boolean;
  onSendReport: () => void;
  isRestartOpen: boolean;
  onCloseRestart: () => void;
  restartingWeek: boolean;
  onConfirmRestart: () => void;
}

export const CuadreMActionModals: React.FC<ActionModalsMProps> = ({
  isPrintOpen,
  onClosePrint,
  parsedSupervisor,
  supervisorTabName,
  selectedDay,
  authenticatedUser,
  visibleSupervisorOrders,
  activeFaltaAlmacenNum,
  activeScreenshotsList,
  onBlockedPopup,
  isReportOpen,
  onCloseReport,
  reportDia,
  setReportDia,
  reportTema,
  setReportTema,
  reportNota,
  setReportNota,
  reportEsPrueba,
  setReportEsPrueba,
  sendingReport,
  onSendReport,
  isRestartOpen,
  onCloseRestart,
  restartingWeek,
  onConfirmRestart,
}) => {
  return (
    <>
      {isPrintOpen && parsedSupervisor && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Printer className="w-4 h-4" /> IMPRIMIR HOJA SUPERVISOR: {supervisorTabName}
              </span>
              <button
                type="button"
                onClick={onClosePrint}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Selecciona qué órdenes deseas incluir en la hoja de impresión (incluye resumen semanal,
              Falta por Almacén y las {activeScreenshotsList.length} captura(s) pegada(s)):
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  onClosePrint();
                  printCuadreMSupervisor({
                    mode: 'filtered',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleSupervisorOrders,
                    activeFaltaAlmacenNum,
                    activeScreenshotsList,
                    onBlockedPopup,
                  });
                }}
                className="w-full p-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-emerald-300">
                    Solo las Órdenes Seleccionadas / Visibles
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Excluye las filas ocultas o con PC = 0 desmarcadas
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-mono font-black text-xs">
                  {visibleSupervisorOrders.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClosePrint();
                  printCuadreMSupervisor({
                    mode: 'all',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleSupervisorOrders,
                    activeFaltaAlmacenNum,
                    activeScreenshotsList,
                    onBlockedPopup,
                  });
                }}
                className="w-full p-3.5 rounded-xl bg-[#0d1017] hover:bg-white/5 border border-white/15 text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-white">
                    Todas las Órdenes del Módulo ({supervisorTabName})
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Listado completo incluyendo las que tienen PC = 0
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe] text-[#0b0e14] font-mono font-black text-xs">
                  {parsedSupervisor.orderRows.length}
                </span>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onClosePrint}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {isReportOpen && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Send className="w-4 h-4" /> Enviar Reporte Dashboard Mochilas
              </span>
              <button
                type="button"
                onClick={onCloseReport}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Día / Tipo de Reporte
                </label>
                <select
                  value={reportDia}
                  onChange={(e) => setReportDia(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none"
                >
                  <option value="lunes">Lunes</option>
                  <option value="martes">Martes</option>
                  <option value="miercoles">Miércoles</option>
                  <option value="jueves">Jueves</option>
                  <option value="viernes">Viernes</option>
                  <option value="sabado">Sábado</option>
                  <option value="general">General (Semana)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Tema Visual del Correo
                </label>
                <select
                  value={reportTema}
                  onChange={(e) => setReportTema(e.target.value as 'neon' | 'clasico')}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none"
                >
                  <option value="neon">⚡ Estilo Neón (Oscuro)</option>
                  <option value="clasico">📄 Estilo Clásico (Normal)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Nota / Aclaración Adicional (Opcional)
                </label>
                <textarea
                  rows={3}
                  placeholder="Comentario o nota aclaratoria para el equipo..."
                  value={reportNota}
                  onChange={(e) => setReportNota(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer text-amber-300 font-bold">
                <input
                  type="checkbox"
                  checked={reportEsPrueba}
                  onChange={(e) => setReportEsPrueba(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Enviar solo como prueba a Juan Mercado</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onCloseReport}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={sendingReport}
                onClick={onSendReport}
                className="px-5 py-2 rounded-xl bg-[#00f2fe] text-[#0b0e14] font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {sendingReport ? 'Enviando...' : 'Enviar Ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isRestartOpen && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" /> Confirmar Reinicio de Semana
              </span>
              <button
                type="button"
                onClick={onCloseRestart}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Primero se creará automáticamente una <strong>copia de seguridad completa</strong> en
              Google Drive, luego se restaurarán los días de <strong>Lunes a Sábado</strong> desde{' '}
              <strong>FORMATO 7.1</strong> y se vaciarán <strong>CAPTURA</strong> y{' '}
              <strong>PO_NS</strong>.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onCloseRestart}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restartingWeek}
                onClick={onConfirmRestart}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {restartingWeek ? 'Creando Backup y Reiniciando...' : 'Confirmar y Reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
