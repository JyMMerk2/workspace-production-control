import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Search,
  Send,
  RotateCcw,
  Trash2,
  Printer,
  History,
  Lock,
  Calendar,
  BarChart3,
  Layers,
  X,
} from 'lucide-react';

// URL /exec de la implementación de Apps Script de 7.0 CUADRE M
const CUADRE_M_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxEat8pLxn28Jlkq9gHIbw4ilGtXk51St54JuxThXOtA7ZmQ2501rsaQ0LO3vFyWsmI/exec';

const MASTER_CUADRE_M_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1R1-Cc4moIA6TSBDKP_vjONmO6fA51pNN5eQUSWgsNfo/edit?gid=460242429#gid=460242429';

const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'] as const;
type DiaSemana = (typeof DIAS_SEMANA)[number];

const LINEAS_PRODUCCION = ['CUSTOM', 'SP1', 'SP2', 'BB1', 'BB2', 'UBL3', 'UBL4'] as const;
type LineaProduccion = (typeof LINEAS_PRODUCCION)[number];

const VISTAS_RESUMEN = [
  'VALIDACIÓN DE REPORTE SUPERVISO',
  'RG/DIA',
  'RG',
  'IMPORTE DE META',
  'TABLAS REVISION CAPTURADO POR M',
  'VERIFICACION CAPTURA LINEA',
] as const;

type VistaCuadreM =
  | 'DIAS_LINEAS'
  | 'VALIDACIÓN DE REPORTE SUPERVISO'
  | 'RG/DIA'
  | 'RG'
  | 'IMPORTE DE META'
  | 'TABLAS REVISION CAPTURADO POR M'
  | 'VERIFICACION CAPTURA LINEA';

interface CuadreLineRow {
  rowNumber: number;
  capturadoEn: string;
  orden: string;
  estilo: string;
  color: string;
  reportado: number;
  pide: number;
  capturado: number;
  comentario: string;
  isEmpty?: boolean;
}

interface CuadreLineBlock {
  key: LineaProduccion;
  label: string;
  isLegacyUbl4?: boolean;
  totalHeader: string;
  sumReportado: number;
  sumPide: number;
  sumCapturado: number;
  rows: CuadreLineRow[];
}

interface BackupFileItem {
  id: string;
  name: string;
  shortLabel: string;
  url: string;
  updatedAt: string;
  timestamp: number;
}

interface PendingCellMutation {
  fileId: string;
  day: DiaSemana;
  line: LineaProduccion;
  rowNumber: number;
  field: 'orden' | 'reportado';
  value: string;
}

interface CuadreMViewProps {
  authenticatedUser?: string | null;
}

async function callCuadreMGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${CUADRE_M_APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // Fallback JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_cuadrem_cb_' + Math.round(100000 * Math.random());
    (window as any)[cb] = (data: any) => {
      delete (window as any)[cb];
      if (document.body.contains(script)) document.body.removeChild(script);
      resolve(data);
    };
    const script = document.createElement('script');
    script.src = `${url}&callback=${cb}`;
    script.onerror = () => {
      delete (window as any)[cb];
      if (document.body.contains(script)) document.body.removeChild(script);
      reject(new Error('No se pudo conectar con Google Apps Script de Cuadre M.'));
    };
    document.body.appendChild(script);
  });
}

export const CuadreMView: React.FC<CuadreMViewProps> = ({ authenticatedUser }) => {
  const [activeView, setActiveView] = useState<VistaCuadreM>('DIAS_LINEAS');
  const [selectedDay, setSelectedDay] = useState<DiaSemana>('LUNES');
  const [selectedLine, setSelectedLine] = useState<LineaProduccion>('CUSTOM');
  const [showEmptyRows, setShowEmptyRows] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Archivo activo (Semana actual vs Backups históricos cerrados)
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [activeFileName, setActiveFileName] = useState<string>('7.0 CUADRE M - SEMANA ACTUAL');
  const [activeFileUrl, setActiveFileUrl] = useState<string>(MASTER_CUADRE_M_SHEET_URL);
  const [isReadOnlyBackup, setIsReadOnlyBackup] = useState<boolean>(false);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);

  // Datos del día activo (7 líneas)
  const [linesData, setLinesData] = useState<Record<string, CuadreLineBlock>>({});
  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  // Datos de pestañas de resumen / validación
  const [summaryRows, setSummaryRows] = useState<string[][]>([]);
  const [summaryBg, setSummaryBg] = useState<string[][]>([]);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);

  // Borradores locales instantáneos + Cola de guardado en segundo plano (0ms de espera al digitar)
  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutation[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Modales de Acciones de Control de Producción
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [reportDia, setReportDia] = useState<string>('lunes');
  const [reportTema, setReportTema] = useState<'neon' | 'clasico'>('neon');
  const [reportNota, setReportNota] = useState<string>('');
  const [reportEsPrueba, setReportEsPrueba] = useState<boolean>(false);
  const [sendingReport, setSendingReport] = useState<boolean>(false);

  const [isRestartModalOpen, setIsRestartModalOpen] = useState<boolean>(false);
  const [restartingWeek, setRestartingWeek] = useState<boolean>(false);
  const [deletingClosed, setDeletingClosed] = useState<boolean>(false);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadBootstrap = useCallback(async (targetFileId = '') => {
    try {
      const res = await callCuadreMGAS({
        action: 'GET_BOOTSTRAP',
        fileId: targetFileId,
      });
      if (res && res.success) {
        setActiveFileName(res.activeFileName || '7.0 CUADRE M');
        setActiveFileUrl(res.activeFileUrl || MASTER_CUADRE_M_SHEET_URL);
        setIsReadOnlyBackup(Boolean(res.isReadOnlyBackup));
        if (Array.isArray(res.backups)) {
          setBackups(res.backups);
        }
      }
    } catch {
      // Silencioso si aún no se configura la URL
    }
  }, []);

  const loadDayData = useCallback(
    async (day: DiaSemana, fileId: string, silent = false) => {
      if (!silent) setLoadingDay(true);
      try {
        const res = await callCuadreMGAS({
          action: 'GET_DAY_DATA',
          day,
          fileId,
        });
        if (res && res.success && res.lines) {
          setLinesData(res.lines);
          setDraftCells({});
          setLastSync(new Date().toLocaleTimeString());
        } else if (!silent && res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        if (!silent) {
          setNotification({ type: 'error', text: err.message });
        }
      } finally {
        if (!silent) setLoadingDay(false);
      }
    },
    []
  );

  const loadSummaryTab = useCallback(async (sheetName: string, fileId: string) => {
    setLoadingSummary(true);
    try {
      const res = await callCuadreMGAS({
        action: 'GET_TAB_DATA',
        sheetName,
        fileId,
      });
      if (res && res.success) {
        setSummaryRows(res.rows || []);
        setSummaryBg(res.backgrounds || []);
        setLastSync(new Date().toLocaleTimeString());
      } else if (res?.error) {
        setNotification({ type: 'error', text: res.error });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap(selectedFileId);
  }, [loadBootstrap, selectedFileId]);

  useEffect(() => {
    if (activeView === 'DIAS_LINEAS') {
      loadDayData(selectedDay, selectedFileId, false);
    } else {
      loadSummaryTab(activeView, selectedFileId);
    }
  }, [activeView, selectedDay, selectedFileId, loadDayData, loadSummaryTab]);

  // Procesador secuencial en segundo plano para enviar cambios a Google Sheets sin bloquear el teclado
  const processMutationQueue = useCallback(async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;

    while (mutationQueueRef.current.length > 0) {
      const task = mutationQueueRef.current.shift();
      setPendingSyncCount(mutationQueueRef.current.length + 1);
      if (!task) continue;

      try {
        const res = await callCuadreMGAS({
          action: 'UPDATE_CELL',
          fileId: task.fileId,
          day: task.day,
          line: task.line,
          rowNumber: String(task.rowNumber),
          field: task.field,
          value: task.value,
        });

        if (res && res.success && res.row) {
          setLinesData((prev) => {
            const currentBlock = prev[task.line];
            if (!currentBlock) return prev;
            const nextRows = currentBlock.rows.map((r) =>
              r.rowNumber === task.rowNumber ? { ...r, ...res.row, isEmpty: false } : r
            );
            const sumReportado = nextRows.reduce((acc, r) => acc + (Number(r.reportado) || 0), 0);
            const sumPide = nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0);
            const sumCapturado = nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);
            return {
              ...prev,
              [task.line]: {
                ...currentBlock,
                rows: nextRows,
                sumReportado,
                sumPide,
                sumCapturado,
              },
            };
          });
          setLastSync(new Date().toLocaleTimeString());
        } else if (res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        setNotification({
          type: 'error',
          text: 'Error al sincronizar fila #' + task.rowNumber + ': ' + err.message,
        });
      }
    }

    isProcessingQueueRef.current = false;
    setPendingSyncCount(0);
  }, []);

  // Confirmar cambio de una celda (Actualización optimista inmediata + Encolado)
  const commitCellChange = useCallback(
    (row: CuadreLineRow, field: 'orden' | 'reportado', rawInputValue: string) => {
      if (isReadOnlyBackup) return;

      const cleanVal =
        field === 'orden' ? rawInputValue.trim().toUpperCase() : rawInputValue.trim();

      if (field === 'orden' && cleanVal === row.orden) return;
      if (field === 'reportado') {
        const numNew = cleanVal === '' ? 0 : parseFloat(cleanVal) || 0;
        if (numNew === row.reportado && !(cleanVal === '' && row.reportado !== 0)) return;
      }

      // 1. Actualizar estado local instantáneamente (0 ms)
      setLinesData((prev) => {
        const currentBlock = prev[selectedLine];
        if (!currentBlock) return prev;
        const nextRows = currentBlock.rows.map((r) => {
          if (r.rowNumber !== row.rowNumber) return r;
          const updatedOrden = field === 'orden' ? cleanVal : r.orden;
          const updatedRep =
            field === 'reportado'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.reportado;
          return {
            ...r,
            orden: updatedOrden,
            reportado: updatedRep,
            isEmpty: updatedOrden === '' && updatedRep === 0 && r.pide === 0 && r.capturado === 0,
          };
        });

        const sumReportado = nextRows.reduce((acc, r) => acc + (Number(r.reportado) || 0), 0);
        const sumPide = nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0);
        const sumCapturado = nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);

        return {
          ...prev,
          [selectedLine]: {
            ...currentBlock,
            rows: nextRows,
            sumReportado,
            sumPide,
            sumCapturado,
          },
        };
      });

      // 2. Reemplazar si ya había una edición pendiente para la misma celda o agregar a la cola
      mutationQueueRef.current = mutationQueueRef.current.filter(
        (m) =>
          !(
            m.day === selectedDay &&
            m.line === selectedLine &&
            m.rowNumber === row.rowNumber &&
            m.field === field
          )
      );
      mutationQueueRef.current.push({
        fileId: selectedFileId,
        day: selectedDay,
        line: selectedLine,
        rowNumber: row.rowNumber,
        field,
        value: cleanVal,
      });

      setPendingSyncCount(mutationQueueRef.current.length + (isProcessingQueueRef.current ? 1 : 0));
      processMutationQueue();
    },
    [isReadOnlyBackup, selectedLine, selectedDay, selectedFileId, processMutationQueue]
  );

  // Enfocar el siguiente campo al presionar Enter (Orden -> Reportado -> Orden de la fila siguiente)
  const focusNextField = (
    rowIndex: number,
    currentField: 'orden' | 'reportado',
    visibleRows: CuadreLineRow[]
  ) => {
    const currentRow = visibleRows[rowIndex];
    if (!currentRow) return;

    if (currentField === 'orden') {
      const nextEl = inputRefs.current[`${currentRow.rowNumber}_reportado`];
      if (nextEl) {
        nextEl.focus();
        nextEl.select();
      }
    } else {
      const nextRow = visibleRows[rowIndex + 1];
      if (nextRow) {
        const nextEl = inputRefs.current[`${nextRow.rowNumber}_orden`];
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    }
  };

  // Ejecutar envío de reporte (Neón / Clásico)
  const handleSendReport = async () => {
    setSendingReport(true);
    setNotification(null);
    try {
      const res = await callCuadreMGAS({
        action: 'SEND_REPORT',
        dia: reportDia,
        tema: reportTema,
        esPrueba: String(reportEsPrueba),
        nota: reportNota,
      });
      if (res && res.success) {
        setIsReportModalOpen(false);
        setReportNota('');
        setNotification({ type: 'success', text: res.message || 'Reporte enviado correctamente.' });
      } else {
        setNotification({ type: 'error', text: res?.error || 'No se pudo enviar el reporte.' });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setSendingReport(false);
    }
  };

  // Ejecutar Reiniciar Semana (Crea backup en Drive y restaura FORMATO 7.1)
  const handleRestartWeek = async () => {
    setRestartingWeek(true);
    setNotification(null);
    try {
      const res = await callCuadreMGAS({ action: 'RESTART_WEEK' });
      if (res && res.success) {
        setIsRestartModalOpen(false);
        if (Array.isArray(res.backups)) {
          setBackups(res.backups);
        } else {
          await loadBootstrap('');
        }
        setSelectedFileId('');
        await loadDayData(selectedDay, '', false);
        setNotification({
          type: 'success',
          text: res.message || 'Semana reiniciada y backup creado con éxito.',
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo reiniciar la semana.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setRestartingWeek(false);
    }
  };

  // Ejecutar Borrar Contratos Cerrados (CE)
  const handleDeleteClosedContracts = async () => {
    if (isReadOnlyBackup) return;
    setDeletingClosed(true);
    setNotification(null);
    try {
      const res = await callCuadreMGAS({ action: 'DELETE_CLOSED_CONTRACTS' });
      if (res && res.success) {
        setNotification({
          type: 'success',
          text: res.message || 'Contratos cerrados (CE) eliminados.',
        });
        await loadDayData(selectedDay, selectedFileId, false);
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'Error al borrar contratos cerrados.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setDeletingClosed(false);
    }
  };

  // Imprimir PDF de la línea seleccionada
  const handlePrintLinePdf = async () => {
    try {
      const res = await callCuadreMGAS({
        action: 'GET_PDF_URL',
        sheetName: selectedLine,
      });
      if (res && res.success && res.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
      } else {
        setNotification({
          type: 'error',
          text: res?.error || `No se pudo generar el PDF de ${selectedLine}.`,
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    }
  };

  // Totales consolidados del día seleccionado en las 7 líneas
  const dayTotals = useMemo(() => {
    let reportado = 0;
    let pide = 0;
    let capturado = 0;
    for (const lineKey of LINEAS_PRODUCCION) {
      const blk = linesData[lineKey];
      if (!blk) continue;
      reportado += Number(blk.sumReportado) || 0;
      pide += Number(blk.sumPide) || 0;
      capturado += Number(blk.sumCapturado) || 0;
    }
    return {
      reportado,
      pide,
      capturado,
      diferencia: capturado - reportado,
    };
  }, [linesData]);

  const currentLineBlock = linesData[selectedLine];

  const visibleLineRows = useMemo(() => {
    if (!currentLineBlock) return [];
    const q = searchTerm.trim().toLowerCase();
    return currentLineBlock.rows.filter((r) => {
      if (!showEmptyRows && r.isEmpty) return false;
      if (!q) return true;
      return (
        r.orden.toLowerCase().includes(q) ||
        r.estilo.toLowerCase().includes(q) ||
        r.color.toLowerCase().includes(q) ||
        r.comentario.toLowerCase().includes(q)
      );
    });
  }, [currentLineBlock, showEmptyRows, searchTerm]);

  return (
    <div className="space-y-4 pb-12">
      {/* Encabezado Principal + Herramientas de Control de Producción */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#00f2fe]/10 border border-[#00f2fe]/30 text-[#00f2fe]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>CUADRE M (7.0) • CONTROL DE PRODUCCIÓN</span>
                {isReadOnlyBackup ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/35">
                    <Lock className="w-3 h-3" /> Backup Solo Lectura
                  </span>
                ) : pendingSyncCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/35">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Guardando ({pendingSyncCount})...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    En Vivo
                  </span>
                )}
              </h2>
              <span className="text-xs text-gray-400">
                Archivo: <strong className="text-white">{activeFileName}</strong>
                {lastSync ? ` • Sincronizado: ${lastSync}` : ''}
                {authenticatedUser ? ` • Usuario: ${authenticatedUser}` : ''}
              </span>
            </div>
          </div>

          {/* Botones de Acción (conectados directo al Apps Script) */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setReportDia(selectedDay.toLowerCase());
                setIsReportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(0,242,254,0.25)]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar Reporte</span>
            </button>

            <button
              type="button"
              disabled={isReadOnlyBackup || deletingClosed}
              onClick={handleDeleteClosedContracts}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingClosed ? 'Borrando...' : 'Borrar Contratos (CE)'}</span>
            </button>

            <button
              type="button"
              disabled={isReadOnlyBackup}
              onClick={() => setIsRestartModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar Semana</span>
            </button>

            <button
              type="button"
              onClick={() =>
                activeView === 'DIAS_LINEAS'
                  ? loadDayData(selectedDay, selectedFileId, false)
                  : loadSummaryTab(activeView, selectedFileId)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingDay || loadingSummary ? 'animate-spin text-[#00f2fe]' : ''
                }`}
              />
              <span>Actualizar</span>
            </button>

            <a
              href={activeFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 font-bold text-xs border border-white/10 transition-all"
            >
              <span>Abrir Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Barra Dinámica de Semanas Cerradas (Backups generados al reiniciar semana) */}
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-gray-400 mr-1">
            <History className="w-3.5 h-3.5 text-[#00f2fe]" />
            <span>Semanas / Backups:</span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedFileId('')}
            className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
              selectedFileId === ''
                ? 'bg-[#39ff14]/20 text-[#39ff14] border border-[#39ff14]/50'
                : 'bg-[#0d1017] text-gray-400 hover:text-white border border-white/10'
            }`}
          >
            Semana Actual (Activa)
          </button>

          {backups.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedFileId(b.id)}
              title={`Consultar copia cerrada: ${b.name} (${b.updatedAt})`}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedFileId === b.id
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-400/60'
                  : 'bg-[#0d1017] text-gray-300 hover:text-amber-300 border border-white/10'
              }`}
            >
              {b.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Notificaciones */}
      {notification && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
            notification.type === 'success'
              ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notification.text}</span>
          </div>
          <button onClick={() => setNotification(null)} className="hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Selector de Módulo / Pestaña Principal del Libro */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#12161f] p-2 rounded-2xl border border-white/10">
        <button
          type="button"
          onClick={() => setActiveView('DIAS_LINEAS')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeView === 'DIAS_LINEAS'
              ? 'bg-[#00f2fe]/20 text-[#00f2fe] border border-[#00f2fe]/45'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Captura Diaria (7 Líneas)</span>
        </button>

        {VISTAS_RESUMEN.map((vista) => (
          <button
            key={vista}
            type="button"
            onClick={() => setActiveView(vista)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeView === vista
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-black'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{vista}</span>
          </button>
        ))}
      </div>

      {/* VISTA 1: CAPTURA DIARIA POR DÍA Y LÍNEA (DIGITACIÓN RÁPIDA CONTINUA CON ENTER / TAB) */}
      {activeView === 'DIAS_LINEAS' && (
        <div className="space-y-4">
          {/* KPIs Consolidados del Día Seleccionado */}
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

          {/* Selector de Día + Selector de Línea */}
          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Pestañas de Días */}
              <div className="flex flex-wrap items-center bg-[#0d1017] p-1 rounded-xl border border-white/10 gap-1">
                {DIAS_SEMANA.map((dia) => (
                  <button
                    key={dia}
                    type="button"
                    onClick={() => setSelectedDay(dia)}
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

              {/* Buscador + Mostrar filas vacías + Imprimir PDF de línea */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs text-gray-300 font-bold cursor-pointer bg-[#0d1017] px-3 py-1.5 rounded-xl border border-white/10">
                  <input
                    type="checkbox"
                    checked={showEmptyRows}
                    onChange={(e) => setShowEmptyRows(e.target.checked)}
                    className="accent-[#00f2fe]"
                  />
                  <span>Mostrar filas vacías</span>
                </label>

                <button
                  type="button"
                  onClick={handlePrintLinePdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#00f2fe]" />
                  <span>PDF {selectedLine}</span>
                </button>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar orden, estilo, color..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/10 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-52"
                  />
                </div>
              </div>
            </div>

            {/* Pestañas de las 7 Líneas de Producción con Total en Vivo */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
              <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
                <Layers className="w-3.5 h-3.5 text-[#39ff14]" />
                <span>Línea:</span>
              </div>

              {LINEAS_PRODUCCION.map((lineKey) => {
                const blk = linesData[lineKey];
                const totalCap = blk ? blk.sumCapturado : 0;
                const totalRep = blk ? blk.sumReportado : 0;
                const isSelected = selectedLine === lineKey;

                return (
                  <button
                    key={lineKey}
                    type="button"
                    onClick={() => setSelectedLine(lineKey)}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-[#39ff14]/20 border-[#39ff14]/60 text-[#39ff14]'
                        : 'bg-[#0d1017] border-white/10 text-gray-300 hover:border-white/30'
                    }`}
                  >
                    <span>{lineKey}</span>
                    <span className="px-1.5 py-0.5 rounded bg-black/40 font-mono text-[10px] text-white">
                      Cap: {totalCap} / Rep: {totalRep}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Tabla Rápida Tipo Hoja de Cálculo (Inputs Directos en Col B y Col E) */}
            <div className="overflow-x-auto max-h-[62vh] custom-scrollbar border border-white/10 rounded-xl">
              {loadingDay ? (
                <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                  <span>Cargando datos de {selectedDay}...</span>
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#0d1017] z-10">
                    <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                      <th className="py-3 px-3 text-center w-14">Fila</th>
                      <th className="py-3 px-3">Capturado En</th>
                      <th className="py-3 px-3 text-[#00f2fe]">Orden (Col B • Enter → Reportado)</th>
                      <th className="py-3 px-3">Estilo</th>
                      <th className="py-3 px-3">Color</th>
                      <th className="py-3 px-3 text-right text-emerald-400">
                        Reportado (Col E • Enter → Siguiente)
                      </th>
                      <th className="py-3 px-3 text-right">Pide</th>
                      <th className="py-3 px-3 text-right">Capturado</th>
                      <th className="py-3 px-3">Comentario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {visibleLineRows.map((row, rowIndex) => {
                      const ordenKey = `${selectedDay}_${selectedLine}_${row.rowNumber}_orden`;
                      const repKey = `${selectedDay}_${selectedLine}_${row.rowNumber}_reportado`;

                      const ordenDisplay =
                        draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                      const repDisplay =
                        draftCells[repKey] !== undefined
                          ? draftCells[repKey]
                          : row.reportado === 0 && row.orden === ''
                          ? ''
                          : String(row.reportado);

                      const cuadraOk =
                        row.reportado > 0 && row.reportado === row.capturado;

                      return (
                        <tr
                          key={row.rowNumber}
                          className={`transition-colors ${
                            cuadraOk
                              ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                              : 'hover:bg-white/5'
                          }`}
                        >
                          <td className="py-1.5 px-3 text-center font-mono text-gray-500">
                            #{row.rowNumber}
                          </td>

                          <td className="py-1.5 px-3 font-mono font-bold text-gray-300">
                            {row.capturadoEn || selectedLine}
                          </td>

                          {/* COLUMNA B: INPUT DIRECTO ULTRARRÁPIDO */}
                          <td className="py-1.5 px-3 font-mono font-bold">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${row.rowNumber}_orden`] = el;
                              }}
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={ordenDisplay}
                              placeholder="+ Orden"
                              onChange={(e) => {
                                const val = e.target.value.toUpperCase();
                                setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                              }}
                              onBlur={(e) => {
                                const val = e.target.value;
                                setDraftCells((prev) => {
                                  const next = { ...prev };
                                  delete next[ordenKey];
                                  return next;
                                });
                                commitCellChange(row, 'orden', val);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const val = (e.target as HTMLInputElement).value;
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[ordenKey];
                                    return next;
                                  });
                                  commitCellChange(row, 'orden', val);
                                  focusNextField(rowIndex, 'orden', visibleLineRows);
                                }
                              }}
                              className="w-36 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-[#00f2fe] focus:bg-[#0d1017] text-[#00f2fe] font-mono font-bold uppercase placeholder-gray-600 outline-none transition-colors disabled:opacity-60"
                            />
                          </td>

                          <td className="py-1.5 px-3 font-bold text-white">{row.estilo || '—'}</td>
                          <td className="py-1.5 px-3 font-mono text-gray-300">{row.color || '—'}</td>

                          {/* COLUMNA E: INPUT DIRECTO ULTRARRÁPIDO */}
                          <td className="py-1.5 px-3 text-right font-mono font-bold">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${row.rowNumber}_reportado`] = el;
                              }}
                              type="number"
                              disabled={isReadOnlyBackup}
                              value={repDisplay}
                              placeholder="0"
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                              }}
                              onBlur={(e) => {
                                const val = e.target.value;
                                setDraftCells((prev) => {
                                  const next = { ...prev };
                                  delete next[repKey];
                                  return next;
                                });
                                commitCellChange(row, 'reportado', val);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const val = (e.target as HTMLInputElement).value;
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[repKey];
                                    return next;
                                  });
                                  commitCellChange(row, 'reportado', val);
                                  focusNextField(rowIndex, 'reportado', visibleLineRows);
                                }
                              }}
                              className="w-24 px-2.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-emerald-400 focus:bg-[#0d1017] text-emerald-300 font-mono font-bold placeholder-gray-600 outline-none transition-colors disabled:opacity-60 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </td>

                          <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                            {row.pide.toLocaleString()}
                          </td>

                          <td className="py-1.5 px-3 text-right font-mono font-black text-white">
                            {row.capturado.toLocaleString()}
                          </td>

                          <td className="py-1.5 px-3 text-gray-300 text-[11px]">
                            {row.comentario || <span className="text-gray-600">—</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VISTA 2: PESTAÑAS DE RESUMEN Y AUDITORÍA (VALIDACIÓN SUPERVISOR, RG/DIA, RG, IMPORTE DE META, ETC.) */}
      {activeView !== 'DIAS_LINEAS' && (
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase text-amber-300">{activeView}</h3>
            <span className="text-xs text-gray-400">
              {summaryRows.length.toLocaleString()} filas cargadas
            </span>
          </div>

          <div className="overflow-auto max-h-[68vh] custom-scrollbar border border-white/10 rounded-xl">
            {loadingSummary ? (
              <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span>Cargando hoja {activeView}...</span>
              </div>
            ) : summaryRows.length > 0 ? (
              <table className="w-full text-left text-xs border-collapse">
                <tbody>
                  {summaryRows.map((rowVals, rIdx) => {
                    const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
                    if (!hasContent) return null;
                    return (
                      <tr key={rIdx} className="border-b border-white/5 hover:bg-white/5">
                        {rowVals.map((cellVal, cIdx) => {
                          const bg = (summaryBg[rIdx]?.[cIdx] || '').toLowerCase();
                          const isGreen = bg === '#00ff00' || bg === '#d4edda';
                          const isRed = bg === '#ff0000' || bg === '#f8d7da';
                          return (
                            <td
                              key={cIdx}
                              className={`py-2 px-2.5 whitespace-nowrap font-mono ${
                                rIdx < 2
                                  ? 'bg-[#0d1017] text-[#00f2fe] font-black uppercase text-[10px]'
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
      )}

      {/* Modal Enviar Reporte (Neón / Clásico + Nota Aclaratoria) */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Send className="w-4 h-4" /> Enviar Reporte Dashboard Mochilas
              </span>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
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
                onClick={() => setIsReportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={sendingReport}
                onClick={handleSendReport}
                className="px-5 py-2 rounded-xl bg-[#00f2fe] text-[#0b0e14] font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {sendingReport ? 'Enviando...' : 'Enviar Ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Reiniciar Semana */}
      {isRestartModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" /> Confirmar Reinicio de Semana
              </span>
              <button
                type="button"
                onClick={() => setIsRestartModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Primero se creará automáticamente una <strong>copia de seguridad completa</strong> en
              Google Drive (aparecerá como botón arriba en Semanas / Backups), luego se restaurarán
              los días de <strong>Lunes a Sábado</strong> desde <strong>FORMATO 7.1</strong> y se
              vaciarán <strong>CAPTURA</strong> y <strong>PO_NS</strong>.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsRestartModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restartingWeek}
                onClick={handleRestartWeek}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {restartingWeek ? 'Creando Backup y Reiniciando...' : 'Confirmar y Reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
