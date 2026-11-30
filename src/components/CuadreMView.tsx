import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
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
  Plus,
  ArrowUp,
  ArrowDown,
  Database,
  ClipboardPaste,
  Image as ImageIcon,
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

const SUPERVISOR_TAB_BY_LINE: Record<LineaProduccion, string> = {
  CUSTOM: 'CTM',
  SP1: 'SP1',
  SP2: 'SP2',
  BB1: 'BB1',
  BB2: 'BB2',
  UBL3: 'UBL3',
  UBL4: 'UBL4',
};

const VISTAS_RESUMEN = [
  'VALIDACIÓN DE REPORTE SUPERVISOR',
  'RG/DIA',
  'RG',
  'IMPORTE DE META',
  'TABLAS REVISION CAPTURADO POR M',
  'VERIFICACION CAPTURA LINEA',
] as const;

type VistaCuadreM =
  | 'DIAS_LINEAS'
  | 'VALIDACIÓN DE REPORTE SUPERVISOR'
  | 'RG/DIA'
  | 'RG'
  | 'IMPORTE DE META'
  | 'TABLAS REVISION CAPTURADO POR M'
  | 'VERIFICACION CAPTURA LINEA';

interface CuadreLineRow {
  rowNumber: number;
  capturadoEn: string;
  reportedLine?: string;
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
  field: 'orden' | 'reportado' | 'comentario';
  value: string;
}

interface POOccurrenceDetail {
  day: DiaSemana;
  line: LineaProduccion;
  rowNumber: number;
  reportado: number;
  pide: number;
  isTeamSpirit: boolean;
}

interface POValidationStatus {
  po: string;
  totalReportadoWeek: number;
  maxPide: number;
  occurrences: POOccurrenceDetail[];
  sameDayDuplicateDays: DiaSemana[];
  isSameDayDuplicateInActiveDay: boolean;
  isTeamSpirit: boolean;
  isOverPide: boolean;
  isMultiDayValidPartial: boolean;
  excessAmount: number;
}

interface ModuleMismatchAlert {
  po: string;
  rowNumber: number;
  reportedIn: LineaProduccion;
  capturedIn: string;
  reportado: number;
}

interface SupervisorSheetData {
  sheetName: string;
  values: string[][];
  backgrounds: string[][];
  fontColors: string[][];
  fontWeights: string[][];
  merged: { row: number; col: number; numRows: number; numCols: number }[];
}

interface CuadreMViewProps {
  authenticatedUser?: string | null;
}

const SCREENSHOT_STORAGE_PREFIX = 'boombah_cuadrem_sup_screenshot_v1_';

function detectsTeamSpirit(orden: string, comentario: string, estilo: string): boolean {
  const combined = `${orden} ${comentario} ${estilo}`.toLowerCase();
  return /\bteam\s*spirit\b/.test(combined) || /\bts\b/.test(combined);
}

// Normaliza el nombre del módulo para comparar "Reportado En" vs "Capturado En"
function normalizeModuleCode(val: string): string {
  const clean = val.trim().toUpperCase();
  if (clean === 'CTM' || clean === 'CUSTOM') return 'CUSTOM';
  if (clean === 'SPUT 1' || clean === 'SPUT1' || clean === 'SP1') return 'SP1';
  if (clean === 'SPUT 2' || clean === 'SPUT2' || clean === 'SP2') return 'SP2';
  return clean;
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

  // Datos de toda la semana (LUNES a SABADO)
  const [weekData, setWeekData] = useState<
    Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>
  >({});
  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  // Datos de la Hoja del Supervisor (A1:Q36 de CTM, SP1, SP2, BB1, BB2, UBL3, UBL4) + Captura pegada
  const [supervisorSheet, setSupervisorSheet] = useState<SupervisorSheetData | null>(null);
  const [loadingSupervisor, setLoadingSupervisor] = useState<boolean>(false);
  const [pastedScreenshots, setPastedScreenshots] = useState<Record<string, string>>({});

  // Datos de pestañas de resumen / validación
  const [summaryRows, setSummaryRows] = useState<string[][]>([]);
  const [summaryBg, setSummaryBg] = useState<string[][]>([]);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);

  // Selección múltiple de filas + Inserción masiva (Arriba o Abajo) + Confirmación Borrar Todo
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('above');
  const [insertAnchorRow, setInsertAnchorRow] = useState<number>(2);
  const [isRowActionLoading, setIsRowActionLoading] = useState<boolean>(false);
  const [confirmClearAllArmed, setConfirmClearAllArmed] = useState<boolean>(false);

  // Borradores locales instantáneos + Cola de guardado en segundo plano
  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutation[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const linesData = useMemo(() => weekData[selectedDay] || {}, [weekData, selectedDay]);

  const screenshotKey = useMemo(
    () => `${SCREENSHOT_STORAGE_PREFIX}${selectedFileId || 'active'}_${selectedLine}`,
    [selectedFileId, selectedLine]
  );

  // Cargar captura guardada localmente para la línea/semana actual
  useEffect(() => {
    try {
      const saved = localStorage.getItem(screenshotKey);
      if (saved) {
        setPastedScreenshots((prev) => ({ ...prev, [screenshotKey]: saved }));
      }
    } catch {
      // Ignorar
    }
  }, [screenshotKey]);

  const saveScreenshotDataUrl = useCallback(
    (dataUrl: string) => {
      setPastedScreenshots((prev) => ({ ...prev, [screenshotKey]: dataUrl }));
      try {
        localStorage.setItem(screenshotKey, dataUrl);
      } catch {
        setNotification({
          type: 'error',
          text: 'La imagen es muy pesada para guardarla en caché local, pero se muestra en pantalla.',
        });
      }
    },
    [screenshotKey]
  );

  const handleClearScreenshot = () => {
    setPastedScreenshots((prev) => {
      const next = { ...prev };
      delete next[screenshotKey];
      return next;
    });
    try {
      localStorage.removeItem(screenshotKey);
    } catch {
      // Ignorar
    }
  };

  const handlePasteScreenshot = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === 'string') {
            saveScreenshotDataUrl(ev.target.result);
            setNotification({
              type: 'success',
              text: `Captura pegada en la Hoja del Supervisor (${SUPERVISOR_TAB_BY_LINE[selectedLine]}).`,
            });
          }
        };
        reader.readAsDataURL(file);
        e.preventDefault();
        break;
      }
    }
  };

  const handleFileUploadScreenshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        saveScreenshotDataUrl(ev.target.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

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
      // Silencioso
    }
  }, []);

  const loadWeekData = useCallback(async (fileId: string, silent = false) => {
    if (!silent) setLoadingDay(true);
    try {
      const res = await callCuadreMGAS({
        action: 'GET_WEEK_DATA',
        fileId,
      });
      if (res && res.success && res.weekLines) {
        setWeekData(res.weekLines);
        setDraftCells({});
        setSelectedRowNumbers([]);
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
  }, []);

  // Carga el bloque A1:Q36 de la Hoja del Supervisor correspondiente a la línea seleccionada
  const loadSupervisorSheet = useCallback(async (line: LineaProduccion, fileId: string) => {
    setLoadingSupervisor(true);
    try {
      const res = await callCuadreMGAS({
        action: 'GET_SUPERVISOR_SHEET',
        line,
        fileId,
      });
      if (res && res.success) {
        setSupervisorSheet({
          sheetName: res.sheetName || SUPERVISOR_TAB_BY_LINE[line],
          values: res.values || [],
          backgrounds: res.backgrounds || [],
          fontColors: res.fontColors || [],
          fontWeights: res.fontWeights || [],
          merged: res.merged || [],
        });
      } else {
        setSupervisorSheet(null);
      }
    } catch {
      setSupervisorSheet(null);
    } finally {
      setLoadingSupervisor(false);
    }
  }, []);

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
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
    if (activeView === 'DIAS_LINEAS') {
      loadWeekData(selectedFileId, false);
    } else {
      loadSummaryTab(activeView, selectedFileId);
    }
  }, [activeView, selectedFileId, loadWeekData, loadSummaryTab]);

  useEffect(() => {
    if (activeView === 'DIAS_LINEAS') {
      loadSupervisorSheet(selectedLine, selectedFileId);
    }
  }, [activeView, selectedLine, selectedFileId, loadSupervisorSheet]);

  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
  }, [selectedDay, selectedLine]);

  useEffect(() => {
    if (!confirmClearAllArmed) return;
    const timer = setTimeout(() => setConfirmClearAllArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClearAllArmed]);

  // Procesador secuencial en segundo plano para enviar cambios a Google Sheets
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
          setWeekData((prev) => {
            const dayBlocks = prev[task.day] || {};
            const currentBlock = dayBlocks[task.line];
            if (!currentBlock) return prev;
            const nextRows = currentBlock.rows.map((r) =>
              r.rowNumber === task.rowNumber ? { ...r, ...res.row, isEmpty: false } : r
            );
            const sumReportado = nextRows.reduce((acc, r) => acc + (Number(r.reportado) || 0), 0);
            const sumPide = nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0);
            const sumCapturado = nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);
            return {
              ...prev,
              [task.day]: {
                ...dayBlocks,
                [task.line]: {
                  ...currentBlock,
                  rows: nextRows,
                  sumReportado,
                  sumPide,
                  sumCapturado,
                },
              },
            };
          });
          setLastSync(new Date().toLocaleTimeString());
          loadSupervisorSheet(task.line, task.fileId);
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
  }, [loadSupervisorSheet]);

  // Confirmar cambio de una celda
  const commitCellChange = useCallback(
    (
      row: CuadreLineRow,
      field: 'orden' | 'reportado' | 'comentario',
      rawInputValue: string,
      targetLine: LineaProduccion = selectedLine
    ) => {
      if (isReadOnlyBackup) return;

      const cleanVal =
        field === 'orden' ? rawInputValue.trim().toUpperCase() : rawInputValue.trim();

      if (field === 'orden' && cleanVal === row.orden) return;
      if (field === 'comentario' && cleanVal === row.comentario) return;
      if (field === 'reportado') {
        const numNew = cleanVal === '' ? 0 : parseFloat(cleanVal) || 0;
        if (numNew === row.reportado && !(cleanVal === '' && row.reportado !== 0)) return;
      }

      setWeekData((prev) => {
        const dayBlocks = prev[selectedDay] || {};
        const currentBlock = dayBlocks[targetLine];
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
          const updatedCom = field === 'comentario' ? cleanVal : r.comentario;
          return {
            ...r,
            orden: updatedOrden,
            reportado: updatedRep,
            comentario: updatedCom,
            isEmpty:
              updatedOrden === '' &&
              updatedRep === 0 &&
              r.pide === 0 &&
              r.capturado === 0 &&
              updatedCom === '',
          };
        });

        const sumReportado = nextRows.reduce((acc, r) => acc + (Number(r.reportado) || 0), 0);
        const sumPide = nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0);
        const sumCapturado = nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);

        return {
          ...prev,
          [selectedDay]: {
            ...dayBlocks,
            [targetLine]: {
              ...currentBlock,
              rows: nextRows,
              sumReportado,
              sumPide,
              sumCapturado,
            },
          },
        };
      });

      mutationQueueRef.current = mutationQueueRef.current.filter(
        (m) =>
          !(
            m.day === selectedDay &&
            m.line === targetLine &&
            m.rowNumber === row.rowNumber &&
            m.field === field
          )
      );
      mutationQueueRef.current.push({
        fileId: selectedFileId,
        day: selectedDay,
        line: targetLine,
        rowNumber: row.rowNumber,
        field,
        value: cleanVal,
      });

      setPendingSyncCount(mutationQueueRef.current.length + (isProcessingQueueRef.current ? 1 : 0));
      processMutationQueue();
    },
    [isReadOnlyBackup, selectedLine, selectedDay, selectedFileId, processMutationQueue]
  );

  // Enfocar el siguiente campo al presionar Enter
  const focusNextField = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario',
    visibleRows: (CuadreLineRow & { moduleKey: LineaProduccion })[]
  ) => {
    const currentRow = visibleRows[rowIndex];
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
      const nextRow = visibleRows[rowIndex + 1];
      if (nextRow) {
        const nextEl = inputRefs.current[`${nextRow.moduleKey}_${nextRow.rowNumber}_orden`];
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    }
  };

  // Insertar 1 o N filas ARRIBA o ABAJO
  const handleInsertRows = async (
    anchorRowNumber: number,
    position: 'above' | 'below',
    countToInsert: number
  ) => {
    if (isReadOnlyBackup || isRowActionLoading) return;
    setIsRowActionLoading(true);
    setNotification(null);

    const targetStartRow =
      position === 'below'
        ? Math.min(98, anchorRowNumber + 1)
        : Math.max(2, anchorRowNumber);

    try {
      const res = await callCuadreMGAS({
        action: 'INSERT_ROWS',
        fileId: selectedFileId,
        day: selectedDay,
        line: selectedLine,
        atRow: String(targetStartRow),
        count: String(countToInsert),
      });

      if (res && res.success && res.lines) {
        setWeekData((prev) => ({ ...prev, [selectedDay]: res.lines }));
        setDraftCells({});
        setSelectedRowNumbers([]);
        setLastSync(new Date().toLocaleTimeString());
        setNotification({
          type: 'success',
          text: `Se insertaron ${countToInsert} fila(s) ${
            position === 'above' ? 'arriba' : 'abajo'
          } de la fila #${anchorRowNumber} en ${selectedLine}.`,
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron insertar filas.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setIsRowActionLoading(false);
    }
  };

  // Eliminar 1 o varias filas
  const handleDeleteRows = async (rowsToRemove: number[]) => {
    if (isReadOnlyBackup || isRowActionLoading || rowsToRemove.length === 0) return;
    setIsRowActionLoading(true);
    setNotification(null);

    try {
      const res = await callCuadreMGAS({
        action: 'DELETE_ROWS',
        fileId: selectedFileId,
        day: selectedDay,
        line: selectedLine,
        rows: rowsToRemove.join(','),
      });

      if (res && res.success && res.lines) {
        setWeekData((prev) => ({ ...prev, [selectedDay]: res.lines }));
        setDraftCells({});
        setSelectedRowNumbers([]);
        setLastSync(new Date().toLocaleTimeString());
        setNotification({
          type: 'success',
          text: `Se eliminaron ${rowsToRemove.length} fila(s) en ${selectedLine} (${selectedDay}).`,
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron eliminar las filas.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setIsRowActionLoading(false);
    }
  };

  // Borrar TODO el contenido de la línea activa con 1 solo clic
  const handleClearAllInLine = async () => {
    if (isReadOnlyBackup || isRowActionLoading) return;
    const block = linesData[selectedLine];
    if (!block) return;

    const allRowNumbers = block.rows
      .filter((r) => !r.isEmpty || r.orden !== '' || r.reportado !== 0 || r.comentario !== '')
      .map((r) => r.rowNumber);

    if (allRowNumbers.length === 0) {
      setConfirmClearAllArmed(false);
      setNotification({
        type: 'error',
        text: `La línea ${selectedLine} (${selectedDay}) ya está vacía.`,
      });
      return;
    }

    if (!confirmClearAllArmed) {
      setConfirmClearAllArmed(true);
      return;
    }

    setConfirmClearAllArmed(false);
    await handleDeleteRows(allRowNumbers);
  };

  const toggleSelectRow = (rowNum: number) => {
    setInsertAnchorRow(rowNum);
    setSelectedRowNumbers((prev) =>
      prev.includes(rowNum) ? prev.filter((n) => n !== rowNum) : [...prev, rowNum]
    );
  };

  // Ejecutar envío de reporte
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

  // Ejecutar Reiniciar Semana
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
        await loadWeekData('', false);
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
        await loadWeekData(selectedFileId, false);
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
        sheetName: SUPERVISOR_TAB_BY_LINE[selectedLine] || selectedLine,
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

  // =========================================================================
  // VALIDACIÓN SEMANAL DE PO REPETIDOS + DISCREPANCIA DE LÍNEA (REPORTADO VS CAPTURADO)
  // =========================================================================
  const weeklyValidation = useMemo(() => {
    const poMap = new Map<
      string,
      {
        po: string;
        totalReportadoWeek: number;
        maxPide: number;
        isTeamSpirit: boolean;
        occurrences: POOccurrenceDetail[];
      }
    >();

    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;

      for (const lineKey of LINEAS_PRODUCCION) {
        const blk = dayBlocks[lineKey];
        if (!blk) continue;

        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();

          if (!effectiveOrden) continue;

          const effectiveRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effectivePide = Number(r.pide) || 0;
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          const rowIsTS = detectsTeamSpirit(effectiveOrden, effectiveCom, r.estilo);

          if (!poMap.has(effectiveOrden)) {
            poMap.set(effectiveOrden, {
              po: effectiveOrden,
              totalReportadoWeek: 0,
              maxPide: 0,
              isTeamSpirit: rowIsTS,
              occurrences: [],
            });
          }

          const entry = poMap.get(effectiveOrden)!;
          entry.totalReportadoWeek += effectiveRep;
          if (rowIsTS) entry.isTeamSpirit = true;
          if (effectivePide > entry.maxPide) {
            entry.maxPide = effectivePide;
          }
          entry.occurrences.push({
            day: dayKey,
            line: lineKey,
            rowNumber: r.rowNumber,
            reportado: effectiveRep,
            pide: effectivePide,
            isTeamSpirit: rowIsTS,
          });
        }
      }
    }

    const statusByPO = new Map<string, POValidationStatus>();
    const activeDayAlerts: POValidationStatus[] = [];

    poMap.forEach((entry, po) => {
      const countByDay = new Map<DiaSemana, number>();
      for (const occ of entry.occurrences) {
        countByDay.set(occ.day, (countByDay.get(occ.day) || 0) + 1);
      }

      const sameDayDuplicateDays: DiaSemana[] = [];
      countByDay.forEach((cnt, d) => {
        if (cnt > 1) sameDayDuplicateDays.push(d);
      });

      const isSameDayDuplicateInActiveDay = (countByDay.get(selectedDay) || 0) > 1;
      const isOverPide =
        !entry.isTeamSpirit && entry.maxPide > 0 && entry.totalReportadoWeek > entry.maxPide;
      const excessAmount = isOverPide ? entry.totalReportadoWeek - entry.maxPide : 0;

      const isMultiDayValidPartial =
        !entry.isTeamSpirit &&
        entry.occurrences.length > 1 &&
        sameDayDuplicateDays.length === 0 &&
        !isOverPide;

      const status: POValidationStatus = {
        po,
        totalReportadoWeek: entry.totalReportadoWeek,
        maxPide: entry.maxPide,
        occurrences: entry.occurrences,
        sameDayDuplicateDays,
        isSameDayDuplicateInActiveDay,
        isTeamSpirit: entry.isTeamSpirit,
        isOverPide,
        isMultiDayValidPartial,
        excessAmount,
      };

      statusByPO.set(po, status);

      const appearsInActiveDay = entry.occurrences.some((o) => o.day === selectedDay);
      if (appearsInActiveDay && (isSameDayDuplicateInActiveDay || isOverPide)) {
        activeDayAlerts.push(status);
      }
    });

    // Detectar discrepancias de módulo en el día activo (ej. reportado en CUSTOM pero capturado en SP1)
    const moduleMismatchAlerts: ModuleMismatchAlert[] = [];
    const alertCountByLine: Record<string, number> = {};

    for (const lineKey of LINEAS_PRODUCCION) {
      let count = 0;
      const blk = linesData[lineKey];
      if (blk) {
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${selectedDay}_${lineKey}_${r.rowNumber}_reportado`;
          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effectiveRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;

          const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
          const hasDupOrExcess = Boolean(
            st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
          );

          const capturedNorm = r.capturadoEn ? normalizeModuleCode(r.capturadoEn) : '';
          const hasModuleMismatch = Boolean(
            effectiveOrden && capturedNorm && capturedNorm !== lineKey
          );

          if (hasModuleMismatch) {
            moduleMismatchAlerts.push({
              po: effectiveOrden,
              rowNumber: r.rowNumber,
              reportedIn: lineKey,
              capturedIn: r.capturadoEn.trim(),
              reportado: effectiveRep,
            });
          }

          if (hasDupOrExcess || hasModuleMismatch) {
            count++;
          }
        }
      }
      alertCountByLine[lineKey] = count;
    }

    return {
      statusByPO,
      activeDayAlerts,
      moduleMismatchAlerts,
      alertCountByLine,
    };
  }, [weekData, linesData, draftCells, selectedDay]);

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
  const isGlobalSearchActive = searchTerm.trim().length > 0;

  // Buscador global en los 7 módulos del día seleccionado
  const visibleLineRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    if (q) {
      const matches: (CuadreLineRow & { moduleKey: LineaProduccion })[] = [];
      for (const lineKey of LINEAS_PRODUCCION) {
        const blk = linesData[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;
          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          ).trim();
          const effectiveCom = (
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario
          ).trim();

          if (
            effectiveOrden === '' &&
            r.estilo === '' &&
            r.color === '' &&
            r.reportado === 0 &&
            r.capturado === 0 &&
            effectiveCom === ''
          ) {
            continue;
          }

          if (
            effectiveOrden.toLowerCase().includes(q) ||
            r.estilo.toLowerCase().includes(q) ||
            r.color.toLowerCase().includes(q) ||
            effectiveCom.toLowerCase().includes(q) ||
            lineKey.toLowerCase().includes(q) ||
            (r.capturadoEn || '').toLowerCase().includes(q)
          ) {
            matches.push({ ...r, moduleKey: lineKey });
          }
        }
      }
      return matches;
    }

    if (!currentLineBlock) return [];
    return currentLineBlock.rows
      .filter((r) => {
        const ordenKey = `${selectedDay}_${selectedLine}_${r.rowNumber}_orden`;
        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        ).trim();
        if (!showEmptyRows && r.isEmpty && effectiveOrden === '') return false;
        return true;
      })
      .map((r) => ({ ...r, moduleKey: selectedLine }));
  }, [currentLineBlock, linesData, showEmptyRows, searchTerm, draftCells, selectedDay, selectedLine]);

  const effectiveAnchorRow =
    selectedRowNumbers.length > 0
      ? selectedRowNumbers[selectedRowNumbers.length - 1]
      : insertAnchorRow;

  // Renderizado fiel de la Hoja del Supervisor (rango A1:Q36)
  const supervisorTableRender = useMemo(() => {
    if (!supervisorSheet || supervisorSheet.values.length === 0) return null;

    const { values, backgrounds, fontColors, fontWeights, merged } = supervisorSheet;
    const skipCells = new Set<string>();
    const spanMap = new Map<string, { rowSpan: number; colSpan: number }>();

    for (const m of merged) {
      const r0 = m.row - 1;
      const c0 = m.col - 1;
      spanMap.set(`${r0}_${c0}`, { rowSpan: m.numRows, colSpan: m.numCols });
      for (let rr = r0; rr < r0 + m.numRows; rr++) {
        for (let cc = c0; cc < c0 + m.numCols; cc++) {
          if (rr !== r0 || cc !== c0) {
            skipCells.add(`${rr}_${cc}`);
          }
        }
      }
    }

    return values.map((rowVals, rIdx) => {
      // Omitir filas completamente vacías al final del bloque A1:Q36
      const rowHasText = rowVals.some((v) => String(v || '').trim() !== '');
      const rowHasFill = (backgrounds[rIdx] || []).some(
        (bg) => bg && bg.toLowerCase() !== '#ffffff'
      );
      if (!rowHasText && !rowHasFill && rIdx > 25) return null;

      return (
        <tr key={rIdx}>
          {rowVals.map((val, cIdx) => {
            const key = `${rIdx}_${cIdx}`;
            if (skipCells.has(key)) return null;
            const span = spanMap.get(key);
            const rawBg = (backgrounds[rIdx]?.[cIdx] || '#ffffff').toLowerCase();
            const rawFg = (fontColors[rIdx]?.[cIdx] || '#000000').toLowerCase();
            const isBold = fontWeights[rIdx]?.[cIdx] === 'bold';

            // Adaptar celdas blancas por defecto al modo oscuro legible manteniendo los colores reales de énfasis
            const isDefaultWhite = rawBg === '#ffffff';
            const cellStyle: React.CSSProperties = isDefaultWhite
              ? {
                  backgroundColor: '#0d1017',
                  color: '#e5e7eb',
                  fontWeight: isBold ? 800 : 500,
                }
              : {
                  backgroundColor: rawBg,
                  color: rawFg,
                  fontWeight: isBold ? 800 : 600,
                };

            return (
              <td
                key={cIdx}
                rowSpan={span?.rowSpan}
                colSpan={span?.colSpan}
                style={cellStyle}
                className="border border-white/15 px-2 py-1 text-center font-mono text-[11px] whitespace-nowrap"
              >
                {val}
              </td>
            );
          })}
        </tr>
      );
    });
  }, [supervisorSheet]);

  const activeScreenshotUrl = pastedScreenshots[screenshotKey] || '';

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
                ) : pendingSyncCount > 0 || isRowActionLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/35">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Guardando{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}...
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

          {/* Botones de Acción */}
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
              onClick={() => {
                if (activeView === 'DIAS_LINEAS') {
                  loadWeekData(selectedFileId, false);
                  loadSupervisorSheet(selectedLine, selectedFileId);
                } else {
                  loadSummaryTab(activeView, selectedFileId);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingDay || loadingSummary || loadingSupervisor
                    ? 'animate-spin text-[#00f2fe]'
                    : ''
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

        {/* Barra Dinámica de Semanas Cerradas */}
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

      {/* VISTA 1: CAPTURA DIARIA POR DÍA Y LÍNEA */}
      {activeView === 'DIAS_LINEAS' && (
        <div className="space-y-4">
          {/* Alerta Roja Detallada: PO Repetido en el mismo día O Exceso Semanal sobre Cantidad Pedida */}
          {weeklyValidation.activeDayAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-500/60 text-rose-100 text-xs space-y-2 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
              <div className="flex items-center gap-2 font-black uppercase text-rose-300">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 animate-pulse" />
                <span>¡Revisar y Corregir PO en {selectedDay}!</span>
              </div>

              <div className="space-y-1.5 pl-7">
                {weeklyValidation.activeDayAlerts.map((alert) => {
                  const locationsText = alert.occurrences
                    .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado} pcs]`)
                    .join(' + ');

                  return (
                    <div
                      key={alert.po}
                      className="flex flex-wrap items-center gap-2 bg-rose-950/60 px-2.5 py-1.5 rounded-xl border border-rose-500/40"
                    >
                      <span className="font-mono font-black text-white bg-rose-600 px-2 py-0.5 rounded">
                        {alert.po}
                      </span>

                      {alert.isOverPide && (
                        <span className="font-bold text-rose-200">
                          Excede cantidad pedida: Reportado{' '}
                          <strong className="text-white">{alert.totalReportadoWeek}</strong> vs Pide{' '}
                          <strong className="text-amber-300">{alert.maxPide}</strong> (
                          <strong className="text-rose-300">+{alert.excessAmount} de más</strong>)
                        </span>
                      )}

                      {alert.isSameDayDuplicateInActiveDay && !alert.isOverPide && (
                        <span className="font-bold text-rose-200">
                          Repetido dentro de {selectedDay}
                        </span>
                      )}

                      <span className="text-gray-300 font-mono text-[11px]">
                        → Ubicación: <strong>{locationsText}</strong>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Alerta Ámbar Detallada: PO Reportado en una línea pero Capturado en otra (ej. CUSTOM vs SP1) */}
          {weeklyValidation.moduleMismatchAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/60 text-amber-100 text-xs space-y-2 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
              <div className="flex items-center gap-2 font-black uppercase text-amber-300">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <span>¡Diferencia de Módulo en {selectedDay} — Revisar y Corregir!</span>
              </div>

              <div className="space-y-1.5 pl-7">
                {weeklyValidation.moduleMismatchAlerts.map((m, idx) => (
                  <div
                    key={`${m.po}_${m.reportedIn}_${m.rowNumber}_${idx}`}
                    className="flex flex-wrap items-center gap-2 bg-amber-950/60 px-2.5 py-1.5 rounded-xl border border-amber-500/40"
                  >
                    <span className="font-mono font-black text-black bg-amber-400 px-2 py-0.5 rounded">
                      {m.po}
                    </span>
                    <span>
                      Reportado en <strong className="text-[#00f2fe]">{m.reportedIn}</strong> (Fila{' '}
                      <strong>#{m.rowNumber}</strong>, {m.reportado} pcs), pero figura capturado en{' '}
                      <strong className="text-amber-300">{m.capturedIn}</strong>.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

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

          {/* Selector de Día + Buscador Global + Tabla de Captura */}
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

              {/* Buscador Global + Mostrar filas vacías + PDF */}
              <div className="flex flex-wrap items-center gap-2">
                {!isGlobalSearchActive && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-gray-300 font-bold cursor-pointer bg-[#0d1017] px-3 py-1.5 rounded-xl border border-white/10">
                    <input
                      type="checkbox"
                      checked={showEmptyRows}
                      onChange={(e) => setShowEmptyRows(e.target.checked)}
                      className="accent-[#00f2fe]"
                    />
                    <span>Mostrar filas vacías</span>
                  </label>
                )}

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

            {/* Pestañas de las 7 Líneas de Producción */}
            {!isGlobalSearchActive ? (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
                    <Layers className="w-3.5 h-3.5 text-[#39ff14]" />
                    <span>Línea:</span>
                  </div>

                  {LINEAS_PRODUCCION.map((lineKey) => {
                    const blk = linesData[lineKey];
                    const totalCap = blk ? blk.sumCapturado : 0;
                    const totalRep = blk ? blk.sumReportado : 0;
                    const isSelected = selectedLine === lineKey;
                    const lineAlertCount = weeklyValidation.alertCountByLine[lineKey] || 0;

                    return (
                      <button
                        key={lineKey}
                        type="button"
                        onClick={() => setSelectedLine(lineKey)}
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
                          <span
                            title={`${lineAlertCount} fila(s) por revisar`}
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[9px] font-black"
                          >
                            {lineAlertCount} REV
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Barra de Gestión de Filas */}
                {!isReadOnlyBackup && (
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
                      <option value="above">Arriba de</option>
                      <option value="below">Abajo de</option>
                    </select>

                    <span className="text-[10px] font-bold uppercase text-gray-400">fila #</span>
                    <input
                      type="number"
                      min={2}
                      max={98}
                      value={effectiveAnchorRow}
                      onChange={(e) => {
                        const val = Math.max(2, Math.min(98, Number(e.target.value) || 2));
                        setInsertAnchorRow(val);
                        setSelectedRowNumbers([]);
                      }}
                      className="w-11 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-white outline-none"
                    />

                    <button
                      type="button"
                      disabled={isRowActionLoading}
                      onClick={() =>
                        handleInsertRows(effectiveAnchorRow, insertPosition, insertCount)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar</span>
                    </button>

                    {selectedRowNumbers.length > 0 && (
                      <button
                        type="button"
                        disabled={isRowActionLoading}
                        onClick={() => handleDeleteRows(selectedRowNumbers)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Eliminar ({selectedRowNumbers.length})</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isRowActionLoading}
                      onClick={handleClearAllInLine}
                      title={`Borrar todas las filas de ${selectedLine} (${selectedDay})`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer disabled:opacity-40 ${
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

            {/* Tabla Rápida Tipo Hoja de Cálculo */}
            <div className="overflow-x-auto max-h-[55vh] custom-scrollbar border border-white/10 rounded-xl">
              {loadingDay ? (
                <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                  <span>Cargando datos de la semana...</span>
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-[#0d1017] z-10">
                    <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                      {!isGlobalSearchActive && !isReadOnlyBackup && (
                        <th className="py-3 px-2 text-center w-9">
                          <input
                            type="checkbox"
                            checked={
                              visibleLineRows.length > 0 &&
                              selectedRowNumbers.length === visibleLineRows.length
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedRowNumbers(visibleLineRows.map((r) => r.rowNumber));
                              } else {
                                setSelectedRowNumbers([]);
                              }
                            }}
                            className="accent-rose-500 cursor-pointer"
                            title="Seleccionar todas las filas visibles"
                          />
                        </th>
                      )}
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
                      {!isGlobalSearchActive && !isReadOnlyBackup && (
                        <th className="py-3 px-2 text-center w-28">Insertar / Borrar</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {visibleLineRows.length === 0 ? (
                      <tr>
                        <td colSpan={12} className="py-12 text-center text-xs text-gray-500">
                          {isGlobalSearchActive
                            ? `No se encontró "${searchTerm}" en ninguno de los 7 módulos de ${selectedDay}.`
                            : 'No hay filas para mostrar.'}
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

                        const normalizedOrden = ordenDisplay.trim().toUpperCase();
                        const poStatus = normalizedOrden
                          ? weeklyValidation.statusByPO.get(normalizedOrden)
                          : undefined;

                        const isRowTS = Boolean(
                          poStatus?.isTeamSpirit ||
                            detectsTeamSpirit(ordenDisplay, comDisplay, row.estilo)
                        );

                        const missingInContractsDb = Boolean(
                          normalizedOrden && !isRowTS && Number(row.pide) === 0
                        );

                        const capturedNorm = row.capturadoEn
                          ? normalizeModuleCode(row.capturadoEn)
                          : '';
                        const hasModuleMismatch = Boolean(
                          normalizedOrden && capturedNorm && capturedNorm !== rowModule
                        );

                        const hasRedAlert = Boolean(
                          poStatus && (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                        );
                        const isValidMultiDayPartial = Boolean(
                          poStatus && !hasRedAlert && !isRowTS && poStatus.isMultiDayValidPartial
                        );

                        const cuadraOk =
                          !hasRedAlert &&
                          !hasModuleMismatch &&
                          !missingInContractsDb &&
                          row.reportado > 0 &&
                          row.reportado === row.capturado;

                        const isRowSelected = selectedRowNumbers.includes(row.rowNumber);

                        return (
                          <tr
                            key={`${rowModule}_${row.rowNumber}`}
                            className={`transition-colors ${
                              hasRedAlert
                                ? 'bg-rose-500/20 hover:bg-rose-500/25 border-l-4 border-l-rose-500'
                                : hasModuleMismatch
                                ? 'bg-amber-500/15 hover:bg-amber-500/20 border-l-4 border-l-amber-400'
                                : isRowSelected
                                ? 'bg-amber-500/15'
                                : cuadraOk
                                ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                                : 'hover:bg-white/5'
                            }`}
                          >
                            {!isGlobalSearchActive && !isReadOnlyBackup && (
                              <td className="py-1.5 px-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={isRowSelected}
                                  onChange={() => toggleSelectRow(row.rowNumber)}
                                  className="accent-rose-500 cursor-pointer"
                                />
                              </td>
                            )}

                            <td
                              className={`py-1.5 px-2.5 text-center font-mono ${
                                hasRedAlert
                                  ? 'text-rose-300 font-black'
                                  : hasModuleMismatch
                                  ? 'text-amber-300 font-black'
                                  : 'text-gray-500'
                              }`}
                            >
                              #{row.rowNumber}
                            </td>

                            {/* QUIÉN LO REPORTÓ (TABLA/MÓDULO) */}
                            <td className="py-1.5 px-3 font-mono font-black">
                              <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/35 text-[#00f2fe] text-[10px]">
                                {rowModule}
                              </span>
                            </td>

                            {/* DÓNDE SE CAPTURÓ (RESULTADO REAL DE LA FÓRMULA PO_NS) */}
                            <td className="py-1.5 px-3 font-mono font-bold">
                              {row.capturadoEn ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                      hasModuleMismatch
                                        ? 'bg-amber-500 text-black'
                                        : 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                    }`}
                                  >
                                    {row.capturadoEn}
                                  </span>
                                  {hasModuleMismatch && (
                                    <span
                                      title={`Reportado en ${rowModule} pero capturado en ${row.capturadoEn}`}
                                      className="text-[9px] font-black uppercase text-amber-300 whitespace-nowrap"
                                    >
                                      ⚠ Revisar módulo
                                    </span>
                                  )}
                                </div>
                              ) : normalizedOrden ? (
                                <span className="text-[10px] text-gray-500 italic">
                                  Sin captura PO_NS
                                </span>
                              ) : (
                                <span className="text-gray-600">—</span>
                              )}
                            </td>

                            {/* COLUMNA B: ORDEN */}
                            <td className="py-1.5 px-3 font-mono font-bold">
                              <div className="inline-flex items-center gap-2">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${rowModule}_${row.rowNumber}_orden`] = el;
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
                                    commitCellChange(row, 'orden', val, rowModule);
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
                                      commitCellChange(row, 'orden', val, rowModule);
                                      focusNextField(rowIndex, 'orden', visibleLineRows);
                                    }
                                  }}
                                  className={`w-32 px-2.5 py-1 rounded-lg border font-mono font-bold uppercase placeholder-gray-600 outline-none transition-colors disabled:opacity-60 ${
                                    hasRedAlert
                                      ? 'bg-rose-950/80 border-rose-500 text-rose-200 focus:border-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                                      : hasModuleMismatch
                                      ? 'bg-amber-950/60 border-amber-400 text-amber-200 focus:border-amber-300'
                                      : 'bg-[#0d1017]/80 border-white/10 focus:border-[#00f2fe] focus:bg-[#0d1017] text-[#00f2fe]'
                                  }`}
                                />

                                {hasRedAlert && poStatus && (
                                  <span
                                    title={poStatus.occurrences
                                      .map((o) => `${o.day} (${o.line} #${o.rowNumber}: ${o.reportado})`)
                                      .join(' + ')}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase tracking-wider shrink-0"
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                    <span>
                                      {poStatus.isOverPide
                                        ? `Exceso (${poStatus.totalReportadoWeek}/${poStatus.maxPide})`
                                        : `Repetido en ${selectedDay}`}
                                    </span>
                                  </span>
                                )}

                                {!hasRedAlert && isRowTS && (
                                  <span
                                    title={
                                      poStatus
                                        ? `Team Spirit (${poStatus.occurrences
                                            .map((o) => `${o.day}: ${o.reportado}`)
                                            .join(' + ')})`
                                        : 'Team Spirit'
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/50 text-sky-300 text-[9px] font-black uppercase tracking-wider shrink-0"
                                  >
                                    <span>Team Spirit</span>
                                  </span>
                                )}

                                {isValidMultiDayPartial && poStatus && (
                                  <span
                                    title={`Entrega parcial válida en la semana: ${poStatus.occurrences
                                      .map((o) => `${o.day} (${o.reportado})`)
                                      .join(' + ')} = ${poStatus.totalReportadoWeek}/${poStatus.maxPide}`}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-black uppercase tracking-wider shrink-0"
                                  >
                                    <span>
                                      Parcial OK ({poStatus.totalReportadoWeek}/{poStatus.maxPide})
                                    </span>
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-1.5 px-3 font-bold text-white">
                              {row.estilo || '—'}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-gray-300">
                              {row.color || '—'}
                            </td>

                            {/* COLUMNA E: REPORTADO */}
                            <td className="py-1.5 px-3 text-right font-mono font-bold">
                              <input
                                ref={(el) => {
                                  inputRefs.current[`${rowModule}_${row.rowNumber}_reportado`] =
                                    el;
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
                                  commitCellChange(row, 'reportado', val, rowModule);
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
                                    commitCellChange(row, 'reportado', val, rowModule);
                                    focusNextField(rowIndex, 'reportado', visibleLineRows);
                                  }
                                }}
                                className={`w-22 px-2.5 py-1 text-right rounded-lg border font-mono font-bold placeholder-gray-600 outline-none transition-colors disabled:opacity-60 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                  hasRedAlert
                                    ? 'bg-rose-950/60 border-rose-500/70 text-rose-200 focus:border-rose-400'
                                    : 'bg-[#0d1017]/80 border-white/10 focus:border-emerald-400 focus:bg-[#0d1017] text-emerald-300'
                                }`}
                              />
                            </td>

                            {/* COLUMNA F: PIDE */}
                            <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                              {missingInContractsDb ? (
                                <span
                                  title="Este PO no aparece en la base de contratos (Pide = 0)"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase tracking-wider whitespace-nowrap"
                                >
                                  <Database className="w-3 h-3 shrink-0" />
                                  <span>Actualizar DATABASE DE CONTRATOS</span>
                                </span>
                              ) : (
                                row.pide.toLocaleString()
                              )}
                            </td>

                            <td className="py-1.5 px-3 text-right font-mono font-black text-white">
                              {row.capturado.toLocaleString()}
                            </td>

                            {/* COLUMNA H: COMENTARIO EDITABLE */}
                            <td className="py-1.5 px-3">
                              <input
                                ref={(el) => {
                                  inputRefs.current[`${rowModule}_${row.rowNumber}_comentario`] =
                                    el;
                                }}
                                type="text"
                                disabled={isReadOnlyBackup}
                                value={comDisplay}
                                placeholder="Nota / Comentario..."
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                }}
                                onBlur={(e) => {
                                  const val = e.target.value;
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[comKey];
                                    return next;
                                  });
                                  commitCellChange(row, 'comentario', val, rowModule);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const val = (e.target as HTMLInputElement).value;
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[comKey];
                                      return next;
                                    });
                                    commitCellChange(row, 'comentario', val, rowModule);
                                    focusNextField(rowIndex, 'comentario', visibleLineRows);
                                  }
                                }}
                                className="w-40 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-purple-400 focus:bg-[#0d1017] text-gray-200 text-[11px] placeholder-gray-600 outline-none transition-colors disabled:opacity-60"
                              />
                            </td>

                            {/* ACCIONES POR FILA */}
                            {!isGlobalSearchActive && !isReadOnlyBackup && (
                              <td className="py-1.5 px-2 text-center">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isRowActionLoading}
                                    onClick={() => handleInsertRows(row.rowNumber, 'above', 1)}
                                    title={`Insertar 1 fila ARRIBA de #${row.rowNumber}`}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-[#00f2fe]/20 text-gray-400 hover:text-[#00f2fe] text-[9px] font-black transition-colors cursor-pointer disabled:opacity-40"
                                  >
                                    <Plus className="w-2.5 h-2.5" />
                                    <ArrowUp className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowActionLoading}
                                    onClick={() => handleInsertRows(row.rowNumber, 'below', 1)}
                                    title={`Insertar 1 fila ABAJO de #${row.rowNumber}`}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-emerald-500/20 text-gray-400 hover:text-emerald-300 text-[9px] font-black transition-colors cursor-pointer disabled:opacity-40"
                                  >
                                    <Plus className="w-2.5 h-2.5" />
                                    <ArrowDown className="w-2.5 h-2.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRowActionLoading}
                                    onClick={() => handleDeleteRows([row.rowNumber])}
                                    title={`Eliminar fila #${row.rowNumber}`}
                                    className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-40"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* SECCIÓN DEBAJO DEL REPORTE: HOJA DEL SUPERVISOR (A1:Q36) + PEGAR CAPTURA DE PANTALLA */}
          <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 shadow-lg space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#00f2fe]" />
                <h3 className="text-xs md:text-sm font-black uppercase text-white tracking-wide">
                  Hoja del Supervisor •{' '}
                  <span className="text-[#00f2fe]">
                    {supervisorSheet?.sheetName || SUPERVISOR_TAB_BY_LINE[selectedLine]}
                  </span>{' '}
                  <span className="text-gray-400 font-mono text-[11px]">(Rango A1:Q36)</span>
                </h3>
              </div>

              <button
                type="button"
                onClick={() => loadSupervisorSheet(selectedLine, selectedFileId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold border border-white/10 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingSupervisor ? 'animate-spin text-[#00f2fe]' : ''
                  }`}
                />
                <span>Refrescar Hoja Supervisor</span>
              </button>
            </div>

            {/* Tabla fiel de A1:Q36 de la Hoja del Supervisor */}
            <div className="overflow-x-auto border border-white/15 rounded-xl bg-[#0d1017]">
              {loadingSupervisor ? (
                <div className="py-12 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                  <span>
                    Cargando hoja del supervisor ({SUPERVISOR_TAB_BY_LINE[selectedLine]})...
                  </span>
                </div>
              ) : supervisorTableRender ? (
                <table className="w-full border-collapse">
                  <tbody>{supervisorTableRender}</tbody>
                </table>
              ) : (
                <div className="py-10 text-center text-xs text-gray-500">
                  No se pudo cargar el rango A1:Q36 de {SUPERVISOR_TAB_BY_LINE[selectedLine]}.
                </div>
              )}
            </div>

            {/* ZONA DEBAJO PARA PEGAR LA CAPTURA DE PANTALLA DEL REPORTE (Ctrl + V) */}
            <div
              tabIndex={0}
              onPaste={handlePasteScreenshot}
              className="rounded-2xl border-2 border-dashed border-[#00f2fe]/40 hover:border-[#00f2fe] focus:border-[#39ff14] bg-[#0d1017] p-4 transition-colors outline-none space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase text-[#00f2fe]">
                  <ClipboardPaste className="w-4 h-4" />
                  <span>
                    Captura de Pantalla del Supervisor (
                    {SUPERVISOR_TAB_BY_LINE[selectedLine]}) — Haz clic aquí y presiona Ctrl + V
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUploadScreenshot}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-xs font-bold cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#00f2fe]" />
                    <span>Subir Imagen</span>
                  </button>

                  {activeScreenshotUrl && (
                    <button
                      type="button"
                      onClick={handleClearScreenshot}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar Captura</span>
                    </button>
                  )}
                </div>
              </div>

              {activeScreenshotUrl ? (
                <div className="rounded-xl overflow-hidden border border-white/15 bg-white p-2 flex justify-center">
                  <img
                    src={activeScreenshotUrl}
                    alt={`Captura de pantalla ${SUPERVISOR_TAB_BY_LINE[selectedLine]}`}
                    className="max-h-[420px] w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-gray-400">
                  Haz clic dentro de este recuadro y presiona{' '}
                  <kbd className="px-2 py-0.5 rounded bg-white/10 text-white font-mono">
                    Ctrl + V
                  </kbd>{' '}
                  para pegar aquí la captura de Código Dept./Módulo (igual que debajo de la fila 25 en
                  la hoja).
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VISTA 2: PESTAÑAS DE RESUMEN Y AUDITORÍA */}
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

      {/* Modal Enviar Reporte */}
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
