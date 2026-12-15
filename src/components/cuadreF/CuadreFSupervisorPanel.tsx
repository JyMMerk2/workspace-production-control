import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  Trash2,
  Printer,
  ClipboardPaste,
  Image as ImageIcon,
  EyeOff,
  Eye,
  CheckSquare,
  Upload,
} from 'lucide-react';
import {
  MASTER_DB_APPS_SCRIPT_URL,
  MASTER_DB_LOCAL_CACHE_KEY,
  LineaCuadreF,
  ParsedSupervisorViewF,
  ParsedSupervisorOrderRowF,
  ScreenshotItem,
} from './cuadreFTypes';
import { MasterDbCsvDropdown, MasterDbCsvModal } from '../MasterDbCsvModal';

interface CuadreFSupervisorPanelProps {
  parsedSupervisor: ParsedSupervisorViewF | null;
  supervisorTabName: string;
  selectedLine: LineaCuadreF;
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

export const CuadreFSupervisorPanel: React.FC<CuadreFSupervisorPanelProps> = ({
  parsedSupervisor,
  supervisorTabName,
  selectedLine,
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [csvTargetSheet, setCsvTargetSheet] = useState<string>('PO_NS FullDye & Apparel');
  const hiddenCountTotal = totalOrdersCount - visibleOrdersCount;

  const openCsvForSheet = (sheetName: string) => {
    setCsvTargetSheet(sheetName);
    setIsCsvModalOpen(true);
  };

  const renderDualMiniTable = (blockTitle: string, list: ParsedSupervisorOrderRowF[]) => (
    <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0d1017]">
      <div className="px-3 py-2 bg-blue-700/45 border-b border-white/10 flex items-center justify-between text-xs">
        <span className="font-black uppercase text-white">{blockTitle}</span>
        <span className="font-mono text-[11px] text-[#00f2fe] font-bold">
          {list.length} orden(es)
        </span>
      </div>
      <table className="w-full text-center text-xs font-mono border-collapse">
        <thead>
          <tr className="bg-[#121722] text-[10px] font-bold uppercase text-gray-400 border-b border-white/10">
            <th className="py-2 px-2 w-12">Imp.</th>
            <th className="py-2 px-2">#</th>
            <th className="py-2 px-2.5 text-[#00f2fe]">CONTRATO</th>
            <th className="py-2 px-2.5 text-emerald-300">REPORTADO</th>
            <th className="py-2 px-2.5">ED</th>
            <th className="py-2 px-2.5">PC</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {list.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-6 text-center text-xs text-gray-500">
                Sin órdenes pendientes para imprimir.
              </td>
            </tr>
          ) : (
            list.map((r, i) => (
              <tr
                key={r.id}
                className={
                  r.isPcZero ? 'bg-emerald-500/10 hover:bg-emerald-500/15' : 'hover:bg-white/5'
                }
              >
                <td className="py-1.5 px-2">
                  <input
                    type="checkbox"
                    checked={!hiddenOrderIds[r.id]}
                    onChange={() =>
                      setHiddenOrderIds((prev) => ({
                        ...prev,
                        [r.id]: !prev[r.id],
                      }))
                    }
                    className="accent-[#00f2fe] cursor-pointer"
                  />
                </td>
                <td className="py-1.5 px-2 text-gray-400 font-bold">
                  {r.orderNo || String(i + 1)}
                </td>
                <td className="py-1.5 px-2.5 font-black text-[#00f2fe]">{r.contrato}</td>
                <td className="py-1.5 px-2.5 text-emerald-300 font-bold">
                  {r.reportado || '0'}
                </td>
                <td className="py-1.5 px-2.5 text-gray-300">{r.ed || '0'}</td>
                <td className="py-1.5 px-2.5">
                  {r.isPcZero ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500 text-black font-black text-[11px]">
                      0
                    </span>
                  ) : (
                    <span className="font-black text-amber-300">{r.pcRaw}</span>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 md:p-5 shadow-lg space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-500/15 border border-blue-400/35 text-blue-300">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-black uppercase text-white tracking-wide flex flex-wrap items-center gap-2">
              <span>
                Hoja del Supervisor •{' '}
                <span className="text-[#00f2fe]">{supervisorTabName}</span>
              </span>
            </h3>
            <p className="text-[11px] text-gray-400">
              {parsedSupervisor?.isDualC1C2
                ? 'Incluye Celda 1 (Reversible / FB. Rev.) y Celda 2 (Falditas) en paralelo listos para imprimir'
                : 'Se actualiza al instante al digitar arriba • Usa "Ocultar PC = 0" para ocultar órdenes completadas'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MasterDbCsvDropdown
            appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
            defaultPrioritySheet="PO_NS FullDye & Apparel"
            onSelectSheet={openCsvForSheet}
            iconOnly
          />

          <button
            type="button"
            onClick={() => openCsvForSheet('PO_NS FullDye & Apparel')}
            title="Subir CSV directo a PO_NS FullDye & Apparel y refrescar"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/40 text-xs font-black transition-all cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Subir PO_NS</span>
          </button>

          <button
            type="button"
            onClick={() => openCsvForSheet('CAPTURA')}
            title="Subir CSV directo a CAPTURA y refrescar"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-400 text-cyan-300 hover:text-black border border-cyan-400/40 text-xs font-black transition-all cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Subir CAPTURA</span>
          </button>

          <button
            type="button"
            onClick={() => setHideZeroPcRows((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black transition-all cursor-pointer ${
              hideZeroPcRows
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-[#0d1017] border-white/15 text-gray-300 hover:border-white/30'
            }`}
          >
            {hideZeroPcRows ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>
              {hideZeroPcRows
                ? `Mostrando pendientes (${zeroPcCount} en 0 ocultas)`
                : `Ocultar PC = 0 (${zeroPcCount})`}
            </span>
          </button>

          {hiddenCountTotal > 0 && (
            <button
              type="button"
              onClick={() => {
                setHideZeroPcRows(false);
                setHiddenOrderIds({});
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 border border-white/10 text-xs font-bold cursor-pointer"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Mostrar todas ({totalOrdersCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenPrintModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir Hoja</span>
          </button>

          <button
            type="button"
            onClick={onRefreshSupervisor}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold border border-white/10 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                loadingSupervisor ? 'animate-spin text-[#00f2fe]' : ''
              }`}
            />
            <span>Refrescar</span>
          </button>
        </div>
      </div>

      {loadingSupervisor ? (
        <div className="py-12 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
          <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
          <span>Cargando datos nativos de {supervisorTabName}...</span>
        </div>
      ) : parsedSupervisor ? (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0d1017]">
            <div className="bg-blue-700/80 text-white text-center font-black uppercase text-xs py-1.5 tracking-wider border-b border-white/15">
              {parsedSupervisor.subtitle} • {parsedSupervisor.title}
              {parsedSupervisor.semana ? ` (${parsedSupervisor.semana})` : ''}
            </div>

            <table className="w-full text-center text-[11px] font-mono border-collapse">
              <thead>
                <tr className="bg-[#161c28] text-gray-200 border-b border-white/10">
                  <th rowSpan={2} className="px-2.5 py-2 border-r border-white/10 font-black">
                    SUPERVISOR
                  </th>
                  <th rowSpan={2} className="px-2 py-2 border-r border-white/10 font-black">
                    NO. MÓDULO
                  </th>
                  {parsedSupervisor.dayHeaders.map((dh, idx) => (
                    <th
                      key={idx}
                      colSpan={2}
                      className="px-2 py-1.5 border-r border-white/10 font-black text-[#00f2fe]"
                    >
                      <div>{dh.day}</div>
                      <div className="text-[9px] text-gray-400 font-normal">{dh.date}</div>
                    </th>
                  ))}
                  <th
                    rowSpan={2}
                    className="px-2 py-2 border-r border-white/10 font-black text-amber-200"
                  >
                    META
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-2 border-r border-white/10 font-black text-pink-300"
                  >
                    TOTAL SUP.
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-2 border-r border-white/10 font-black text-emerald-300"
                  >
                    DIGITADA N/S
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-2 border-r border-white/10 font-black text-amber-300"
                  >
                    DIFERENCIA
                  </th>
                  <th
                    rowSpan={2}
                    className={`px-2.5 py-2 font-black text-orange-300 bg-orange-500/15 ${
                      parsedSupervisor.isDualC1C2 ? 'border-r border-white/10' : ''
                    }`}
                  >
                    FALTA POR ALMACÉN
                  </th>
                  {parsedSupervisor.isDualC1C2 && (
                    <th
                      rowSpan={2}
                      className="px-2.5 py-2 font-black bg-indigo-500/20 text-indigo-200"
                    >
                      <div className="text-[9px] uppercase tracking-wider text-indigo-300">
                        {parsedSupervisor.totalPlusRevHeaderTop}
                      </div>
                      <div className="text-sm font-black text-amber-300 mt-0.5">
                        {parsedSupervisor.totalPlusRevHeaderValue}
                      </div>
                    </th>
                  )}
                </tr>
                <tr className="bg-[#121722] text-[9px] text-gray-400 border-b border-white/10">
                  {parsedSupervisor.dayHeaders.map((_, idx) => (
                    <React.Fragment key={idx}>
                      <th className="px-1.5 py-1 border-r border-white/5">REP. SUP</th>
                      <th className="px-1.5 py-1 border-r border-white/10">REP. N/S</th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {parsedSupervisor.summaryRows.map((sr) => {
                  const rowCls = sr.isGrandTotal
                    ? 'bg-blue-500/15 font-black text-white'
                    : sr.isSubTotal
                    ? 'bg-white/[0.05] font-black text-gray-200'
                    : sr.isSubMetric
                    ? 'bg-white/[0.02] text-gray-400 text-[10px]'
                    : 'text-white font-bold';

                  const lineAlmacenKey = sr.lineKey ? getAlmacenKeyForLine(sr.lineKey) : '';
                  const lineAlmacenVal = lineAlmacenKey
                    ? faltaAlmacenByLine[lineAlmacenKey] ?? ''
                    : '';

                  return (
                    <tr key={`${selectedLine}_${sr.id}`} className={rowCls}>
                      <td className="px-2.5 py-1.5 border-r border-white/10 font-black">
                        {sr.supervisorName}
                      </td>
                      <td
                        className={`px-2 py-1.5 border-r border-white/10 ${
                          sr.isSubMetric
                            ? 'text-cyan-300 font-bold'
                            : 'text-[#00f2fe] font-black'
                        }`}
                      >
                        {sr.moduleLabel}
                      </td>
                      {sr.dayPairs.map((p, idx) => (
                        <React.Fragment key={idx}>
                          <td className="px-1.5 py-1.5 border-r border-white/5 text-pink-300">
                            {p.sup}
                          </td>
                          <td className="px-1.5 py-1.5 border-r border-white/10 text-emerald-300">
                            {sr.isSubMetric ? '' : p.ns}
                          </td>
                        </React.Fragment>
                      ))}
                      <td className="px-2 py-1.5 border-r border-white/10 text-amber-200">
                        {sr.meta || ''}
                      </td>
                      <td className="px-2 py-1.5 border-r border-white/10 text-pink-300">
                        {sr.prodTotalSup}
                      </td>
                      <td className="px-2 py-1.5 border-r border-white/10 text-emerald-300">
                        {sr.isSubMetric ? '' : sr.prodTotalNs}
                      </td>
                      <td
                        className={`px-2 py-1.5 border-r border-white/10 ${
                          sr.isSubMetric
                            ? ''
                            : sr.diferencia === 0
                            ? 'text-emerald-300'
                            : sr.diferencia > 0
                            ? 'text-[#00f2fe]'
                            : 'text-rose-400'
                        }`}
                      >
                        {sr.isSubMetric ? '' : sr.diferencia}
                      </td>
                      <td
                        className={`px-2 py-1 bg-orange-500/10 ${
                          parsedSupervisor.isDualC1C2 ? 'border-r border-white/10' : ''
                        }`}
                      >
                        {sr.lineKey ? (
                          <input
                            key={lineAlmacenKey}
                            type="number"
                            disabled={isReadOnlyBackup}
                            value={lineAlmacenVal}
                            placeholder="0"
                            onChange={(e) => {
                              const val = e.target.value;
                              setFaltaAlmacenByLine((prev) => ({
                                ...prev,
                                [lineAlmacenKey]: val,
                              }));
                            }}
                            onBlur={(e) =>
                              commitFaltaAlmacenForLine(sr.lineKey!, e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitFaltaAlmacenForLine(
                                  sr.lineKey!,
                                  (e.target as HTMLInputElement).value
                                );
                                (e.target as HTMLInputElement).blur();
                              }
                            }}
                            className="w-16 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-orange-400/50 focus:border-orange-300 text-orange-300 font-mono font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        ) : sr.isSubTotal || sr.isGrandTotal ? (
                          <span className="text-orange-300 font-black">
                            {sr.faltaAlmacen}
                          </span>
                        ) : (
                          ''
                        )}
                      </td>
                      {parsedSupervisor.isDualC1C2 && (
                        <td className="px-2.5 py-1.5 bg-indigo-500/10 text-[10px] font-black text-indigo-200 whitespace-nowrap">
                          {sr.extraSVal || ''}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {parsedSupervisor.isDualC1C2 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderDualMiniTable(parsedSupervisor.c1Title, visibleC1Orders)}
              {renderDualMiniTable(parsedSupervisor.c2Title, visibleC2Orders)}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0d1017]">
              <table className="w-full text-center text-xs font-mono border-collapse">
                <thead>
                  <tr className="bg-[#121722] text-[10px] font-black uppercase border-b border-white/10">
                    <th className="py-2 px-2.5 w-12 text-gray-400">Imprimir</th>
                    <th className="py-2 px-2 text-gray-400">#</th>
                    <th
                      colSpan={4}
                      className="py-2 px-3 bg-blue-600/25 text-blue-200 border-x border-white/10"
                    >
                      DATOS QUE VAN PARA EL SHIPPING
                    </th>
                    <th
                      colSpan={4}
                      className="py-2 px-3 bg-cyan-600/20 text-[#00f2fe]"
                    >
                      {parsedSupervisor.title}
                    </th>
                  </tr>
                  <tr className="bg-[#0f141e] text-[10px] font-bold uppercase text-gray-400 border-b border-white/10">
                    <th className="py-2 px-2.5">Imp.</th>
                    <th className="py-2 px-2">Orden</th>
                    <th className="py-2 px-2.5 border-l border-white/10">PO</th>
                    <th className="py-2 px-2.5">QTY</th>
                    <th className="py-2 px-2.5">STYLE</th>
                    <th className="py-2 px-2.5 border-r border-white/10">COLOR</th>
                    <th className="py-2 px-2.5">CONTRATO</th>
                    <th className="py-2 px-2.5">REPORTADO</th>
                    <th className="py-2 px-2.5">ED</th>
                    <th className="py-2 px-2.5">PC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visibleSingleOrders.map((r) => (
                    <tr
                      key={r.id}
                      className={
                        r.isPcZero
                          ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                          : 'hover:bg-white/5'
                      }
                    >
                      <td className="py-2 px-2.5">
                        <input
                          type="checkbox"
                          checked={!hiddenOrderIds[r.id]}
                          onChange={() =>
                            setHiddenOrderIds((prev) => ({
                              ...prev,
                              [r.id]: !prev[r.id],
                            }))
                          }
                          className="accent-[#00f2fe] cursor-pointer"
                        />
                      </td>
                      <td className="py-2 px-2 text-gray-400 font-bold">{r.orderNo}</td>
                      <td className="py-2 px-2.5 border-l border-white/10 font-black text-white">
                        {r.shippingPo}
                      </td>
                      <td className="py-2 px-2.5 text-gray-200">{r.shippingQty}</td>
                      <td className="py-2 px-2.5 font-bold text-gray-200">
                        {r.shippingStyle}
                      </td>
                      <td className="py-2 px-2.5 border-r border-white/10 text-gray-300">
                        {r.shippingColor}
                      </td>
                      <td className="py-2 px-2.5 font-black text-[#00f2fe]">
                        {r.contrato}
                      </td>
                      <td className="py-2 px-2.5 text-emerald-300 font-bold">
                        {r.reportado || '0'}
                      </td>
                      <td className="py-2 px-2.5 text-gray-300">{r.ed || '0'}</td>
                      <td className="py-2 px-2.5">
                        {r.isPcZero ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-500 text-black font-black text-[11px]">
                            0
                          </span>
                        ) : (
                          <span className="font-black text-amber-300">{r.pcRaw}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="py-10 text-center text-xs text-gray-500">
          No se pudo cargar la hoja del supervisor ({supervisorTabName}).
        </div>
      )}

      {/* Galería de Capturas de Pantalla Múltiples (Ctrl + V) */}
      <div
        tabIndex={0}
        onPaste={onPasteScreenshot}
        className="rounded-2xl border-2 border-dashed border-[#00f2fe]/40 hover:border-[#00f2fe] focus:border-[#39ff14] bg-[#0d1017] p-4 transition-colors outline-none space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black uppercase text-[#00f2fe]">
            <ClipboardPaste className="w-4 h-4" />
            <span>
              Capturas de Pantalla ({supervisorTabName}) — Haz clic aquí y presiona Ctrl + V
              para agregar una o varias fotos ({activeScreenshotsList.length})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={onFileUploadScreenshot}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-xs font-bold cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5 text-[#00f2fe]" />
              <span>Subir Imagen(es)</span>
            </button>

            {activeScreenshotsList.length > 0 && (
              <button
                type="button"
                onClick={onClearAllScreenshots}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Quitar Todas ({activeScreenshotsList.length})</span>
              </button>
            )}
          </div>
        </div>

        {activeScreenshotsList.length > 0 ? (
          <div
            className={`grid gap-4 ${
              activeScreenshotsList.length > 1 ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {activeScreenshotsList.map((item) => (
              <div
                key={item.id}
                className="rounded-xl overflow-hidden border border-white/15 bg-[#12161f] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) => onUpdateScreenshotLabel(item.id, e.target.value)}
                    placeholder="Etiqueta (ej. CELDA 1, CELDA 2)..."
                    className="px-2.5 py-1 rounded-lg bg-[#0d1017] border border-white/15 focus:border-[#00f2fe] text-xs font-black uppercase text-[#00f2fe] outline-none flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => onRemoveSingleScreenshot(item.id)}
                    title="Eliminar esta captura"
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="rounded-lg overflow-hidden bg-white p-2 flex justify-center">
                  <img
                    src={item.dataUrl}
                    alt={item.label}
                    className="max-h-[300px] w-auto object-contain"
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-gray-400">
            Haz clic dentro de este recuadro y presiona{' '}
            <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">
              Ctrl + V
            </kbd>{' '}
            para pegar la captura de <strong>CELDA 1</strong> y luego vuelve a presionar{' '}
            <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">
              Ctrl + V
            </kbd>{' '}
            para agregar la captura de <strong>CELDA 2</strong>. Todas saldrán juntas al
            imprimir.
          </div>
        )}
      </div>

      {/* Modal Directo de Carga CSV desde Hoja del Supervisor */}
      <MasterDbCsvModal
        isOpen={isCsvModalOpen}
        initialSheet={csvTargetSheet}
        appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
        onClose={() => setIsCsvModalOpen(false)}
        onUploadSuccess={(uploadedSheet, message) => {
          try {
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY);
          } catch {}
          window.dispatchEvent(
            new CustomEvent('boombah_master_db_updated', {
              detail: { uploadedSheet, message },
            })
          );
          onRefreshSupervisor();
        }}
        onUploadError={() => {}}
      />
    </div>
  );
};
