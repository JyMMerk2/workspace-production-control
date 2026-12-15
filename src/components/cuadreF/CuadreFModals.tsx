import React from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Printer,
  History,
  Lock,
  X,
  ClipboardList,
  Eye,
} from 'lucide-react';
import {
  LINEAS_CUADRE_F,
  DiaSemana,
  LineaCuadreF,
  BackupFileItem,
  ParsedSupervisorOrderRowF,
  ParsedSupervisorViewF,
  ScreenshotItem,
} from './cuadreFTypes';
import { printCuadreFSupervisor } from './cuadreFPrintUtils';
import { CuadreFSupervisorPanel } from './CuadreFSupervisorPanel';

interface SupervisorModalFProps {
  isOpen: boolean;
  onClose: () => void;
  parsedSupervisor: ParsedSupervisorViewF | null;
  supervisorTabName: string;
  selectedLine: LineaCuadreF;
  onSelectLine: (line: LineaCuadreF) => void;
  selectedFileId: string;
  isReadOnlyBackup: boolean;
  loadingSupervisor: boolean;
  hideZeroPcRows: boolean;
  setHideZeroPcRows: React.Dispatch<React.SetStateAction<boolean>>;
  hiddenOrderIds: Record<string, boolean>;
  setHiddenOrderIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  visibleC1Orders: ParsedSupervisorOrderRowF[];
  visibleC2Orders: ParsedSupervisorOrderRowF[];
  visibleSingleOrders: ParsedSupervisorOrderRowF[];
  totalOrdersCount: number;
  visibleOrdersCount: number;
  zeroPcCount: number;
  faltaAlmacenByLine: Record<string, string>;
  setFaltaAlmacenByLine: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  getAlmacenKeyForLine: (line: LineaCuadreF) => string;
  commitFaltaAlmacenForLine: (targetLine: LineaCuadreF, rawVal: string) => void;
  activeScreenshotsList: ScreenshotItem[];
  onPasteScreenshot: (e: React.ClipboardEvent) => void;
  onFileUploadScreenshot: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUpdateScreenshotLabel: (itemId: string, newLabel: string) => void;
  onRemoveSingleScreenshot: (itemId: string) => void;
  onClearAllScreenshots: () => void;
  onOpenPrintModal: () => void;
  onRefreshSupervisor: () => void;
}

export const CuadreFSupervisorModal: React.FC<SupervisorModalFProps> = ({
  isOpen,
  onClose,
  parsedSupervisor,
  supervisorTabName,
  selectedLine,
  onSelectLine,
  selectedFileId,
  isReadOnlyBackup,
  loadingSupervisor,
  hideZeroPcRows,
  setHideZeroPcRows,
  hiddenOrderIds,
  setHiddenOrderIds,
  visibleC1Orders,
  visibleC2Orders,
  visibleSingleOrders,
  totalOrdersCount,
  visibleOrdersCount,
  zeroPcCount,
  faltaAlmacenByLine,
  setFaltaAlmacenByLine,
  getAlmacenKeyForLine,
  commitFaltaAlmacenForLine,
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
              {LINEAS_CUADRE_F.map((lKey) => (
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
          <CuadreFSupervisorPanel
            parsedSupervisor={parsedSupervisor}
            supervisorTabName={supervisorTabName}
            selectedLine={selectedLine}
            selectedFileId={selectedFileId}
            isReadOnlyBackup={isReadOnlyBackup}
            loadingSupervisor={loadingSupervisor}
            hideZeroPcRows={hideZeroPcRows}
            setHideZeroPcRows={setHideZeroPcRows}
            hiddenOrderIds={hiddenOrderIds}
            setHiddenOrderIds={setHiddenOrderIds}
            visibleC1Orders={visibleC1Orders}
            visibleC2Orders={visibleC2Orders}
            visibleSingleOrders={visibleSingleOrders}
            totalOrdersCount={totalOrdersCount}
            visibleOrdersCount={visibleOrdersCount}
            zeroPcCount={zeroPcCount}
            faltaAlmacenByLine={faltaAlmacenByLine}
            setFaltaAlmacenByLine={setFaltaAlmacenByLine}
            getAlmacenKeyForLine={getAlmacenKeyForLine}
            commitFaltaAlmacenForLine={commitFaltaAlmacenForLine}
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

interface FaltaCapturaModalFProps {
  isOpen: boolean;
  onClose: () => void;
  data: {
    modules: {
      module: LineaCuadreF;
      items: {
        orden: string;
        estilo: string;
        color: string;
        reportado: number;
        capturado: number;
        falta: number;
        days: string[];
      }[];
      totalFalta: number;
    }[];
    grandFaltaPcs: number;
    grandFaltaOrders: number;
  };
}

export const CuadreFFaltaCapturaModal: React.FC<FaltaCapturaModalFProps> = ({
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
                Falta por Capturar por Módulo • Semana Completa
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
                    <span className="text-emerald-400">{mGroup.module}</span>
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

interface WeeksModalFProps {
  isOpen: boolean;
  onClose: () => void;
  selectedFileId: string;
  onSelectFileId: (id: string) => void;
  backups: BackupFileItem[];
}

export const CuadreFWeeksModal: React.FC<WeeksModalFProps> = ({
  isOpen,
  onClose,
  selectedFileId,
  onSelectFileId,
  backups,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[10030] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-white text-slate-950 border-2 border-emerald-500 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-emerald-500 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-wide">
                Semanas de Producción • Cuadre F (6.1)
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
                ? 'bg-emerald-50 border-emerald-600 shadow-sm'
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
              <span className="px-3 py-1 rounded-lg bg-slate-900 text-emerald-400 font-mono text-xs font-black">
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

interface PrintAndRestartModalsFProps {
  isPrintOpen: boolean;
  onClosePrint: () => void;
  parsedSupervisor: ParsedSupervisorViewF | null;
  supervisorTabName: string;
  selectedDay: DiaSemana;
  authenticatedUser?: string | null;
  visibleC1Orders: ParsedSupervisorOrderRowF[];
  visibleC2Orders: ParsedSupervisorOrderRowF[];
  visibleSingleOrders: ParsedSupervisorOrderRowF[];
  visibleOrdersCount: number;
  totalOrdersCount: number;
  activeScreenshotsList: ScreenshotItem[];
  onBlockedPopup: () => void;
  isRestartOpen: boolean;
  onCloseRestart: () => void;
  restartingWeek: boolean;
  onConfirmRestart: () => void;
}

export const CuadreFActionModals: React.FC<PrintAndRestartModalsFProps> = ({
  isPrintOpen,
  onClosePrint,
  parsedSupervisor,
  supervisorTabName,
  selectedDay,
  authenticatedUser,
  visibleC1Orders,
  visibleC2Orders,
  visibleSingleOrders,
  visibleOrdersCount,
  totalOrdersCount,
  activeScreenshotsList,
  onBlockedPopup,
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
                  printCuadreFSupervisor({
                    mode: 'filtered',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleC1Orders,
                    visibleC2Orders,
                    visibleSingleOrders,
                    visibleOrdersCount,
                    totalOrdersCount,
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
                  {visibleOrdersCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClosePrint();
                  printCuadreFSupervisor({
                    mode: 'all',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleC1Orders,
                    visibleC2Orders,
                    visibleSingleOrders,
                    visibleOrdersCount,
                    totalOrdersCount,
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
                  {totalOrdersCount}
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

      {isRestartOpen && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" /> Confirmar Reinicio de Semana (Cuadre F)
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
