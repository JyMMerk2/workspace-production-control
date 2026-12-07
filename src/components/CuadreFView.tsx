import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Search,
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
  EyeOff,
  Eye,
  CheckSquare,
  GitCompare,
  Filter,
  Sparkles,
} from 'lucide-react';

// URL /exec de la implementación de Apps Script de 6.1 CUADRE F
const CUADRE_F_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwv25duzkoZzhFv1jFXm3IvWxvCCHp2Rien6ELGGh-phzWDXVOJon37SRQ2itdGPGLnew/exec';

const MASTER_CUADRE_F_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1pmkNCpBGeLZEgM2gq6XwLqQHrr0nb5QpA2gnFoArCAg/edit?gid=344777990#gid=344777990';

const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'] as const;
type DiaSemana = (typeof DIAS_SEMANA)[number];

const LINEAS_CUADRE_F = ['CELDA 1', 'CELDA 2', 'C3', 'C4', 'P1', 'P2', 'H'] as const;
type LineaCuadreF = (typeof LINEAS_CUADRE_F)[number];

const SUPERVISOR_TAB_BY_LINE_F: Record<LineaCuadreF, string> = {
  'CELDA 1': 'C1 y C2',
  'CELDA 2': 'C1 y C2',
  C3: 'C3',
  C4: 'C4',
  P1: 'P1',
  P2: 'P2',
  H: 'H',
};

const VISTAS_RESUMEN_F = [
  'VALIDACIÓN DE REPORTE SUPERVISOR',
  'RG/DIA',
  'RG',
  'VERIFICACION CAPTURA LINEA',
] as const;

type VistaCuadreF =
  | 'DIAS_LINEAS'
  | 'MODO_CUADRE'
  | 'VALIDACIÓN DE REPORTE SUPERVISOR'
  | 'RG/DIA'
  | 'RG'
  | 'VERIFICACION CAPTURA LINEA';

type SubModoModuloF = 'CAPTURA' | 'MATCH';
type MatchFilterState = 'ALL' | 'MATCHED' | 'ONLY_CAPTURED' | 'ONLY_REPORTED';
type MatchCategoryFilter = 'ALL' | 'CUSTOM' | 'SIZING_PACK' | 'STOCK' | 'TS';

interface CuadreFLineRow {
  rowNumber: number;
  capturadoEn: string;
  reportedLine?: string;
  orden: string;
  estilo: string;
  color: string;
  reportado: number;
  pide: number;
  capturado: number;
  rev: number;
  fbRev: number;
  falditas: number;
  comentario: string;
  isEmpty?: boolean;
}

interface CuadreFLineBlock {
  key: LineaCuadreF;
  label: string;
  hasRev: boolean;
  hasFalditas: boolean;
  totalHeader: string;
  sumReportado: number;
  sumPide: number;
  sumCapturado: number;
  sumRev: number;
  sumFbRev: number;
  sumFalditas: number;
  rows: CuadreFLineRow[];
}

interface BackupFileItem {
  id: string;
  name: string;
  shortLabel: string;
  url: string;
  updatedAt: string;
  timestamp: number;
}

interface PendingCellMutationF {
  fileId: string;
  day: DiaSemana;
  line: LineaCuadreF;
  rowNumber: number;
  field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario';
  value: string;
}

interface POOccurrenceDetailF {
  day: DiaSemana;
  line: LineaCuadreF;
  rowNumber: number;
  reportado: number;
  capturado: number;
  capturadoEn: string;
  pide: number;
  isTeamSpirit: boolean;
}

interface POValidationStatusF {
  po: string;
  totalReportadoWeek: number;
  maxPide: number;
  occurrences: POOccurrenceDetailF[];
  activeDayCapturedBreakdown: { label: string; qty: number }[];
  sameDayDuplicateDays: DiaSemana[];
  isSameDayDuplicateInActiveDay: boolean;
  isTeamSpirit: boolean;
  isSharedPO: boolean;
  isOverPide: boolean;
  isMultiDayValidPartial: boolean;
  excessAmount: number;
}

interface ModuleMismatchAlertF {
  po: string;
  rowNumber: number;
  reportedIn: LineaCuadreF;
  capturedIn: string;
  reportado: number;
}

interface SupervisorSheetDataF {
  sheetName: string;
  faltaAlmacen?: number;
  faltaAlmacenC1?: number;
  faltaAlmacenC2?: number;
  values: string[][];
  backgrounds: string[][];
  fontColors: string[][];
  fontWeights: string[][];
  merged: { row: number; col: number; numRows: number; numCols: number }[];
}

interface SupervisorSubRowF {
  id: string;
  lineKey?: LineaCuadreF;
  supervisorName: string;
  moduleLabel: string;
  isSubMetric?: boolean;
  isSubTotal?: boolean;
  isGrandTotal?: boolean;
  dayPairs: { sup: number; ns: number }[];
  meta: number;
  prodTotalSup: number;
  prodTotalNs: number;
  diferencia: number;
  faltaAlmacen: number;
  extraSVal?: string;
}

interface ParsedSupervisorOrderRowF {
  id: string;
  orderNo: string;
  shippingPo: string;
  shippingQty: string;
  shippingStyle: string;
  shippingColor: string;
  contrato: string;
  reportado: string;
  ed: string;
  pcRaw: string;
  pcNum: number;
  isPcZero: boolean;
}

interface ParsedSupervisorViewF {
  isDualC1C2: boolean;
  title: string;
  subtitle: string;
  semana: string;
  dayHeaders: { day: string; date: string }[];
  totalPlusRevHeaderTop: string;
  totalPlusRevHeaderValue: string;
  summaryRows: SupervisorSubRowF[];
  singleOrders: ParsedSupervisorOrderRowF[];
  c1Title: string;
  c1Orders: ParsedSupervisorOrderRowF[];
  c2Title: string;
  c2Orders: ParsedSupervisorOrderRowF[];
}

interface MatchCapturedItemF {
  id: string;
  ts: string;
  po: string;
  estilo: string;
  color: string;
  capturado: string;
  status: 'MATCHED' | 'ONLY_CAPTURED';
  category: Exclude<MatchCategoryFilter, 'ALL'>;
}

interface MatchReportedItemF {
  id: string;
  po: string;
  estilo: string;
  color: string;
  qty: string;
  status: 'MATCHED' | 'ONLY_REPORTED';
  category: Exclude<MatchCategoryFilter, 'ALL'>;
}

interface MatchBlockF {
  title: string;
  totalCapturado: string;
  personalizadas: string;
  stock: string;
  meta: string;
  falta: string;
  percent: string;
  capturedRows: MatchCapturedItemF[];
  reportedRows: MatchReportedItemF[];
}

interface ScreenshotItem {
  id: string;
  label: string;
  dataUrl: string;
}

interface ModoCuadreOccurrenceF {
  day: DiaSemana;
  line: LineaCuadreF;
  rowNumber: number;
  rowRef: CuadreFLineRow;
  reportado: number;
  capturado: number;
  pide: number;
  capturadoEn: string;
  comentario: string;
  estilo: string;
  color: string;
}

interface ModoCuadreConsolidatedOrderF {
  key: string;
  module: LineaCuadreF;
  orden: string;
  estilo: string;
  color: string;
  primaryDay: DiaSemana | 'HOJA_SUPERVISOR';
  reportedDays: DiaSemana[];
  occurrences: ModoCuadreOccurrenceF[];
  reportCount: number;
  totalReportado: number;
  totalCapturado: number;
  maxPide: number;
  supervisorPc: number;
  supervisorEd: number;
  faltaPorCapturar: number;
  sourceType: 'CAPTURA' | 'SUPERVISOR' | 'AMBAS';
  capturadoEnList: string[];
  combinedComentarios: string;
}

interface ModoCuadreDayGroupF {
  dayKey: DiaSemana | 'HOJA_SUPERVISOR';
  dayLabel: string;
  orders: ModoCuadreConsolidatedOrderF[];
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

interface ModoCuadreModuleGroupF {
  module: LineaCuadreF;
  dayGroups: ModoCuadreDayGroupF[];
  totalOrders: number;
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

interface CuadreFViewProps {
  authenticatedUser?: string | null;
}

const SCREENSHOT_STORAGE_PREFIX_F = 'boombah_cuadref_sup_screenshots_v2_';
const ALMACEN_STORAGE_PREFIX_F = 'boombah_cuadref_falta_almacen_v1_';

function roundCleanF(num: number): number {
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function classifyBgColorF(hex: string): 'GREEN' | 'YELLOW' | 'WHITE' {
  const c = String(hex || '').trim().toLowerCase();
  if (!c || c === '#ffffff' || c === '#f3f3f3' || c === '#f8f9fa' || c === 'white') {
    return 'WHITE';
  }
  if (
    c === '#00ff00' ||
    c === '#34a853' ||
    c === '#6aa84f' ||
    c === '#93c47d' ||
    c === '#b6d7a8' ||
    c === '#d9ead3' ||
    c === '#b7e1cd' ||
    c === '#d4edda' ||
    c === '#00b050'
  ) {
    return 'GREEN';
  }
  if (
    c === '#ffff00' ||
    c === '#fff2cc' ||
    c === '#fce5cd' ||
    c === '#ffe599' ||
    c === '#ffd966' ||
    c === '#f1c232' ||
    c === '#fff3cd'
  ) {
    return 'YELLOW';
  }
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (m) {
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    if (g > r + 25 && g > b + 25) return 'GREEN';
    if (r > 200 && g > 180 && b < 190) return 'YELLOW';
  }
  return 'WHITE';
}

function classifyOrderCategoryF(
  colorRaw: string,
  tsRaw: string,
  poRaw = '',
  estiloRaw = ''
): Exclude<MatchCategoryFilter, 'ALL'> {
  const colorUp = String(colorRaw || '').trim().toUpperCase();
  const tsUp = String(tsRaw || '').trim().toUpperCase();
  const combined = `${poRaw} ${estiloRaw} ${colorRaw} ${tsRaw}`.toUpperCase();

  if (
    tsUp === 'TS' ||
    /\bTS\b/.test(tsUp) ||
    /\bTEAM\s*SPIRIT\b/.test(combined) ||
    /\bTS\b/.test(colorUp)
  ) {
    return 'TS';
  }
  if (colorUp.includes('SIZING PACK') || colorUp.includes('SIZING')) {
    return 'SIZING_PACK';
  }
  if (colorUp === 'CTM' || /\bCTM\b/.test(colorUp) || colorUp.includes('CUSTOM')) {
    return 'CUSTOM';
  }
  return 'STOCK';
}

function detectsTeamSpiritF(orden: string, comentario: string, estilo: string): boolean {
  const combined = `${orden} ${comentario} ${estilo}`.toLowerCase();
  return /\bteam\s*spirit\b/.test(combined) || /\bts\b/.test(combined);
}

function detectsSharedCommentF(comentario: string): boolean {
  const clean = String(comentario || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\bpo\s*compartido\b/.test(clean) || /\bcompartido\b/.test(clean);
}

// Detecta si en el comentario dice "SEMANA XX" o "CAPTURADO EL DD/MM/YYYY" (capturado en semana anterior)
function parsePriorWeekCaptureF(comentario: string): { isPrior: boolean; badgeText: string } {
  const raw = String(comentario || '').trim();
  if (!raw) return { isPrior: false, badgeText: '' };

  const semMatch = raw.match(/\bSEMANA\s*(\d+)\b/i);
  const dateMatch = raw.match(/\b(\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)\b/);
  const capDiaMatch = raw.match(/\bCAPTURADO\s*(?:EL\s*)?(?:D[IÍ]A\s*)?([A-Z0-9\/\-]+)/i);

  if (!semMatch && !capDiaMatch) {
    return { isPrior: false, badgeText: '' };
  }

  const parts: string[] = [];
  if (semMatch) parts.push(`Semana ${semMatch[1]}`);
  if (dateMatch) {
    parts.push(dateMatch[1]);
  } else if (capDiaMatch && capDiaMatch[1] && !/^EL$/i.test(capDiaMatch[1])) {
    parts.push(capDiaMatch[1].toUpperCase());
  }

  return {
    isPrior: true,
    badgeText: parts.length > 0 ? `Capturado: ${parts.join(' • ')}` : 'Semana Anterior',
  };
}

function normalizeModuleCodeF(val: string): string {
  const clean = val.trim().toUpperCase();
  if (clean === 'C1' || clean === 'CELDA 1' || clean === 'CELDA1') return 'CELDA 1';
  if (clean === 'C2' || clean === 'CELDA 2' || clean === 'CELDA2') return 'CELDA 2';
  if (clean === 'CELDA 3' || clean === 'CELDA3' || clean === 'C3') return 'C3';
  if (clean === 'CELDA 4' || clean === 'CELDA4' || clean === 'C4') return 'C4';
  if (clean === 'PANTS 1' || clean === 'PANTS1' || clean === 'P1') return 'P1';
  if (clean === 'PANTS 2' || clean === 'PANTS2' || clean === 'P2') return 'P2';
  if (clean === 'HATS' || clean === 'H') return 'H';
  return clean;
}

function escapeHtmlF(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function callCuadreFGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${CUADRE_F_APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // Fallback JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_cuadref_cb_' + Math.round(100000 * Math.random());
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
      reject(new Error('No se pudo conectar con Google Apps Script de Cuadre F (6.1).'));
    };
    document.body.appendChild(script);
  });
}

export const CuadreFView: React.FC<CuadreFViewProps> = ({ authenticatedUser }) => {
  const [activeView, setActiveView] = useState<VistaCuadreF>('DIAS_LINEAS');
  const [selectedDay, setSelectedDay] = useState<DiaSemana>('LUNES');
  const [selectedLine, setSelectedLine] = useState<LineaCuadreF>('CELDA 1');
  const [moduleSubMode, setModuleSubMode] = useState<SubModoModuloF>('CAPTURA');

  // Filtros y estado del Modo Cuadre (Vista Clara tipo Google Sheets + Borde LED)
  const [modoCuadreModuleFilter, setModoCuadreModuleFilter] = useState<'ALL' | LineaCuadreF>('ALL');
  const [modoCuadreSearchTerm, setModoCuadreSearchTerm] = useState<string>('');
  const [loadingAllSupervisors, setLoadingAllSupervisors] = useState<boolean>(false);
  const [supervisorCacheVersion, setSupervisorCacheVersion] = useState<number>(0);

  // Filtros de Auditoría / Match
  const [matchFilter, setMatchFilter] = useState<MatchFilterState>('ALL');
  const [matchCategoryFilter, setMatchCategoryFilter] = useState<MatchCategoryFilter>('ALL');
  const [matchSelectedStyles, setMatchSelectedStyles] = useState<string[]>([]);
  const [matchSearchTerm, setMatchSearchTerm] = useState<string>('');

  const [showEmptyRows, setShowEmptyRows] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Archivo activo (Semana actual vs Backups históricos cerrados)
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [activeFileName, setActiveFileName] = useState<string>('6.1 CUADRE F - SEMANA ACTUAL');
  const [activeFileUrl, setActiveFileUrl] = useState<string>(MASTER_CUADRE_F_SHEET_URL);
  const [isReadOnlyBackup, setIsReadOnlyBackup] = useState<boolean>(false);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);

  // Datos de toda la semana
  const [weekData, setWeekData] = useState<
    Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>
  >({});
  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  // Hoja del Supervisor + Caché en memoria (0ms al cambiar de módulo)
  const [supervisorSheet, setSupervisorSheet] = useState<SupervisorSheetDataF | null>(null);
  const supervisorCacheRef = useRef<Record<string, SupervisorSheetDataF>>({});
  const [loadingSupervisor, setLoadingSupervisor] = useState<boolean>(false);
  const [hideZeroPcRows, setHideZeroPcRows] = useState<boolean>(false);
  const [hiddenOrderIds, setHiddenOrderIds] = useState<Record<string, boolean>>({});
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [pastedScreenshotsMap, setPastedScreenshotsMap] = useState<
    Record<string, ScreenshotItem[]>
  >({});
  const [faltaAlmacenByLine, setFaltaAlmacenByLine] = useState<Record<string, string>>({});

  // Pestañas de resumen
  const [summaryRows, setSummaryRows] = useState<string[][]>([]);
  const [summaryBg, setSummaryBg] = useState<string[][]>([]);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);
  const [summarySearchTerm, setSummarySearchTerm] = useState<string>('');

  // Gestión de filas
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('above');
  const [insertAnchorRow, setInsertAnchorRow] = useState<number>(2);
  const [isRowActionLoading, setIsRowActionLoading] = useState<boolean>(false);
  const [confirmClearAllArmed, setConfirmClearAllArmed] = useState<boolean>(false);

  // Borradores + Cola de guardado
  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutationF[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Modales de acción
  const [isRestartModalOpen, setIsRestartModalOpen] = useState<boolean>(false);
  const [restartingWeek, setRestartingWeek] = useState<boolean>(false);
  const [deletingClosed, setDeletingClosed] = useState<boolean>(false);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const linesData = useMemo(() => weekData[selectedDay] || {}, [weekData, selectedDay]);

  const supervisorTabName = SUPERVISOR_TAB_BY_LINE_F[selectedLine];
  const screenshotKey = useMemo(
    () => `${SCREENSHOT_STORAGE_PREFIX_F}${selectedFileId || 'active'}_${supervisorTabName}`,
    [selectedFileId, supervisorTabName]
  );

  const getAlmacenKeyForLine = useCallback(
    (line: LineaCuadreF) => `${ALMACEN_STORAGE_PREFIX_F}${selectedFileId || 'active'}_${line}`,
    [selectedFileId]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(screenshotKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setPastedScreenshotsMap((prev) => ({ ...prev, [screenshotKey]: parsed }));
        }
      }
      const nextAlmacen: Record<string, string> = {};
      LINEAS_CUADRE_F.forEach((l) => {
        const k = getAlmacenKeyForLine(l);
        const v = localStorage.getItem(k);
        if (v !== null) nextAlmacen[k] = v;
      });
      if (Object.keys(nextAlmacen).length > 0) {
        setFaltaAlmacenByLine((prev) => ({ ...prev, ...nextAlmacen }));
      }
    } catch {
      // Ignorar
    }
  }, [screenshotKey, getAlmacenKeyForLine]);

  const commitFaltaAlmacenForLine = useCallback(
    async (targetLine: LineaCuadreF, rawVal: string) => {
      const clean = rawVal.trim();
      const k = getAlmacenKeyForLine(targetLine);
      setFaltaAlmacenByLine((prev) => ({ ...prev, [k]: clean }));
      try {
        localStorage.setItem(k, clean);
      } catch {
        // Ignorar
      }
      if (isReadOnlyBackup) return;
      try {
        await callCuadreFGAS({
          action: 'UPDATE_SUPERVISOR_ALMACEN',
          fileId: selectedFileId,
          line: targetLine,
          value: clean === '' ? '0' : clean,
        });
      } catch {
        // Silencioso
      }
    },
    [getAlmacenKeyForLine, isReadOnlyBackup, selectedFileId]
  );

  const addScreenshotItem = useCallback(
    (dataUrl: string, customLabel?: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const defaultLabel =
          customLabel ||
          (supervisorTabName === 'C1 y C2'
            ? currentList.length === 0
              ? 'CELDA 1'
              : currentList.length === 1
              ? 'CELDA 2'
              : `${selectedLine} #${currentList.length + 1}`
            : `${supervisorTabName} #${currentList.length + 1}`);

        const nextList: ScreenshotItem[] = [
          ...currentList,
          {
            id: `img_${Date.now()}_${Math.round(Math.random() * 10000)}`,
            label: defaultLabel,
            dataUrl,
          },
        ];

        try {
          localStorage.setItem(screenshotKey, JSON.stringify(nextList));
        } catch {
          setNotification({
            type: 'error',
            text: 'Las imágenes superan el límite de caché local, pero se muestran y se imprimen correctamente.',
          });
        }

        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey, supervisorTabName, selectedLine]
  );

  const updateScreenshotLabel = useCallback(
    (itemId: string, newLabel: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const nextList = currentList.map((it) =>
          it.id === itemId ? { ...it, label: newLabel } : it
        );
        try {
          localStorage.setItem(screenshotKey, JSON.stringify(nextList));
        } catch {
          // Ignorar
        }
        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey]
  );

  const removeSingleScreenshot = useCallback(
    (itemId: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const nextList = currentList.filter((it) => it.id !== itemId);
        try {
          if (nextList.length === 0) {
            localStorage.removeItem(screenshotKey);
          } else {
            localStorage.setItem(screenshotKey, JSON.stringify(nextList));
          }
        } catch {
          // Ignorar
        }
        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey]
  );

  const handleClearAllScreenshots = () => {
    setPastedScreenshotsMap((prev) => {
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
    let pastedAny = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (!file) continue;
        pastedAny = true;
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === 'string') {
            addScreenshotItem(ev.target.result);
            setNotification({
              type: 'success',
              text: `Captura agregada en la Hoja del Supervisor (${supervisorTabName}).`,
            });
          }
        };
        reader.readAsDataURL(file);
      }
    }
    if (pastedAny) e.preventDefault();
  };

  const handleFileUploadScreenshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (typeof ev.target?.result === 'string') {
          addScreenshotItem(ev.target.result);
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const loadBootstrap = useCallback(async (targetFileId = '') => {
    try {
      const res = await callCuadreFGAS({
        action: 'GET_BOOTSTRAP',
        fileId: targetFileId,
      });
      if (res && res.success) {
        setActiveFileName(res.activeFileName || '6.1 CUADRE F');
        setActiveFileUrl(res.activeFileUrl || MASTER_CUADRE_F_SHEET_URL);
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
      const res = await callCuadreFGAS({
        action: 'GET_WEEK_DATA',
        fileId,
      });
      if (res && res.success && res.weekLines) {
        setWeekData(res.weekLines);
        if (!silent) {
          setDraftCells({});
          setSelectedRowNumbers([]);
        }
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

  const loadSupervisorSheet = useCallback(
    async (line: LineaCuadreF, fileId: string, silent = false) => {
      const tabName = SUPERVISOR_TAB_BY_LINE_F[line];
      const cacheKey = `${fileId || 'active'}_${tabName}`;
      const cached = supervisorCacheRef.current[cacheKey];

      if (cached) {
        setSupervisorSheet(cached);
        setLoadingSupervisor(false);
      } else if (!silent) {
        setLoadingSupervisor(true);
      }

      try {
        const res = await callCuadreFGAS({
          action: 'GET_SUPERVISOR_SHEET',
          line,
          fileId,
        });
        if (res && res.success) {
          const parsedData: SupervisorSheetDataF = {
            sheetName: res.sheetName || tabName,
            faltaAlmacen: Number(res.faltaAlmacen) || 0,
            faltaAlmacenC1: Number(res.faltaAlmacenC1) || 0,
            faltaAlmacenC2: Number(res.faltaAlmacenC2) || 0,
            values: res.values || [],
            backgrounds: res.backgrounds || [],
            fontColors: res.fontColors || [],
            fontWeights: res.fontWeights || [],
            merged: res.merged || [],
          };
          supervisorCacheRef.current[cacheKey] = parsedData;
          setSupervisorCacheVersion((v) => v + 1);
          setSupervisorSheet(parsedData);

          setFaltaAlmacenByLine((prev) => {
            const next = { ...prev };
            if (res.faltaAlmacenC1 !== undefined) {
              const k1 = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_CELDA 1`;
              if (!next[k1]) next[k1] = res.faltaAlmacenC1 ? String(res.faltaAlmacenC1) : '';
            }
            if (res.faltaAlmacenC2 !== undefined) {
              const k2 = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_CELDA 2`;
              if (!next[k2]) next[k2] = res.faltaAlmacenC2 ? String(res.faltaAlmacenC2) : '';
            }
            if (res.faltaAlmacen !== undefined) {
              const k = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_${line}`;
              if (!next[k]) next[k] = res.faltaAlmacen ? String(res.faltaAlmacen) : '';
            }
            return next;
          });

          if (!silent && !cached) setHiddenOrderIds({});
        } else if (!silent && !cached) {
          setSupervisorSheet(null);
        }
      } catch {
        if (!silent && !cached) setSupervisorSheet(null);
      } finally {
        setLoadingSupervisor(false);
      }
    },
    []
  );

  // Carga todas las hojas de supervisor de todos los módulos para consolidar el Modo Cuadre
  const loadAllSupervisorSheetsForCuadre = useCallback(
    async (fileId: string, forceRefresh = false) => {
      const representativeLines: LineaCuadreF[] = ['CELDA 1', 'C3', 'C4', 'P1', 'P2', 'H'];
      setLoadingAllSupervisors(true);
      try {
        await Promise.all(
          representativeLines.map(async (lineKey) => {
            const tabName = SUPERVISOR_TAB_BY_LINE_F[lineKey];
            const cacheKey = `${fileId || 'active'}_${tabName}`;
            if (!forceRefresh && supervisorCacheRef.current[cacheKey]) return;

            try {
              const res = await callCuadreFGAS({
                action: 'GET_SUPERVISOR_SHEET',
                line: lineKey,
                fileId,
              });
              if (res && res.success) {
                supervisorCacheRef.current[cacheKey] = {
                  sheetName: res.sheetName || tabName,
                  faltaAlmacen: Number(res.faltaAlmacen) || 0,
                  faltaAlmacenC1: Number(res.faltaAlmacenC1) || 0,
                  faltaAlmacenC2: Number(res.faltaAlmacenC2) || 0,
                  values: res.values || [],
                  backgrounds: res.backgrounds || [],
                  fontColors: res.fontColors || [],
                  fontWeights: res.fontWeights || [],
                  merged: res.merged || [],
                };
              }
            } catch {
              // Ignorar fallo individual de pestaña
            }
          })
        );
        setSupervisorCacheVersion((v) => v + 1);
      } finally {
        setLoadingAllSupervisors(false);
      }
    },
    []
  );

  const loadSummaryTab = useCallback(async (sheetName: string, fileId: string) => {
    setLoadingSummary(true);
    setSummarySearchTerm('');
    try {
      const res = await callCuadreFGAS({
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
    } else if (activeView === 'MODO_CUADRE') {
      if (Object.keys(weekData).length === 0) {
        loadWeekData(selectedFileId, false);
      }
      loadAllSupervisorSheetsForCuadre(selectedFileId, false);
    } else {
      loadSummaryTab(activeView, selectedFileId);
    }
  }, [
    activeView,
    selectedFileId,
    loadWeekData,
    loadSummaryTab,
    loadAllSupervisorSheetsForCuadre,
    weekData,
  ]);

  useEffect(() => {
    if (activeView === 'DIAS_LINEAS') {
      loadSupervisorSheet(selectedLine, selectedFileId, false);
    }
  }, [activeView, selectedLine, selectedFileId, loadSupervisorSheet]);

  // Sincronización automática silenciosa cada 15 segundos para ver cambios de otras PC
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.hidden) return;
      if (pendingSyncCount > 0 || isRowActionLoading) return;
      if (Object.keys(draftCells).length > 0) return;

      if (activeView === 'DIAS_LINEAS') {
        loadWeekData(selectedFileId, true);
        loadSupervisorSheet(selectedLine, selectedFileId, true);
      } else if (activeView === 'MODO_CUADRE') {
        loadWeekData(selectedFileId, true);
        loadAllSupervisorSheetsForCuadre(selectedFileId, true);
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [
    activeView,
    selectedFileId,
    selectedLine,
    pendingSyncCount,
    isRowActionLoading,
    draftCells,
    loadWeekData,
    loadSupervisorSheet,
    loadAllSupervisorSheetsForCuadre,
  ]);

  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
    setMatchSelectedStyles([]);
  }, [selectedDay, selectedLine]);

  useEffect(() => {
    if (!confirmClearAllArmed) return;
    const timer = setTimeout(() => setConfirmClearAllArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClearAllArmed]);

  const processMutationQueue = useCallback(async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;

    while (mutationQueueRef.current.length > 0) {
      const task = mutationQueueRef.current.shift();
      setPendingSyncCount(mutationQueueRef.current.length + 1);
      if (!task) continue;

      try {
        const res = await callCuadreFGAS({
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
            const sumReportado = roundCleanF(
              nextRows.reduce((acc, r) => {
                if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
                return acc + (Number(r.reportado) || 0);
              }, 0)
            );
            const sumPide = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
            );
            const sumCapturado = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
            );
            const sumRev = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
            );
            const sumFbRev = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
            );
            const sumFalditas = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
            );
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
                  sumRev,
                  sumFbRev,
                  sumFalditas,
                },
              },
            };
          });
          setLastSync(new Date().toLocaleTimeString());
          loadSupervisorSheet(task.line, task.fileId, true);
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

  const commitCellChange = useCallback(
    (
      row: CuadreFLineRow,
      field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario',
      rawInputValue: string,
      targetLine: LineaCuadreF = selectedLine,
      targetDay: DiaSemana = selectedDay
    ) => {
      if (isReadOnlyBackup) return;

      const cleanVal =
        field === 'orden' ? rawInputValue.trim().toUpperCase() : rawInputValue.trim();

      if (field === 'orden' && cleanVal === row.orden) return;
      if (field === 'comentario' && cleanVal === row.comentario) return;
      if (
        field === 'reportado' ||
        field === 'rev' ||
        field === 'fbRev' ||
        field === 'falditas'
      ) {
        const numNew = cleanVal === '' ? 0 : parseFloat(cleanVal) || 0;
        const prevVal = Number(row[field]) || 0;
        if (numNew === prevVal && !(cleanVal === '' && prevVal !== 0)) return;
      }

      setWeekData((prev) => {
        const dayBlocks = prev[targetDay] || {};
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
          const updatedRev =
            field === 'rev'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.rev;
          const updatedFbRev =
            field === 'fbRev'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.fbRev;
          const updatedFalditas =
            field === 'falditas'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.falditas;
          const updatedCom = field === 'comentario' ? cleanVal : r.comentario;

          return {
            ...r,
            orden: updatedOrden,
            reportado: updatedRep,
            rev: updatedRev,
            fbRev: updatedFbRev,
            falditas: updatedFalditas,
            comentario: updatedCom,
            isEmpty:
              updatedOrden === '' &&
              updatedRep === 0 &&
              r.pide === 0 &&
              r.capturado === 0 &&
              updatedRev === 0 &&
              updatedFbRev === 0 &&
              updatedFalditas === 0 &&
              updatedCom === '',
          };
        });

        const sumReportado = roundCleanF(
          nextRows.reduce((acc, r) => {
            if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
            return acc + (Number(r.reportado) || 0);
          }, 0)
        );
        const sumPide = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
        );
        const sumCapturado = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
        );
        const sumRev = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
        );
        const sumFbRev = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
        );
        const sumFalditas = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
        );

        return {
          ...prev,
          [targetDay]: {
            ...dayBlocks,
            [targetLine]: {
              ...currentBlock,
              rows: nextRows,
              sumReportado,
              sumPide,
              sumCapturado,
              sumRev,
              sumFbRev,
              sumFalditas,
            },
          },
        };
      });

      mutationQueueRef.current = mutationQueueRef.current.filter(
        (m) =>
          !(
            m.day === targetDay &&
            m.line === targetLine &&
            m.rowNumber === row.rowNumber &&
            m.field === field
          )
      );
      mutationQueueRef.current.push({
        fileId: selectedFileId,
        day: targetDay,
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

  const focusNextField = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario',
    visibleRows: (CuadreFLineRow & { moduleKey: LineaCuadreF })[]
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
      const res = await callCuadreFGAS({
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
        setShowEmptyRows(true);
        setLastSync(new Date().toLocaleTimeString());
        loadSupervisorSheet(selectedLine, selectedFileId, true);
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

  const handleDeleteRows = async (rowsToRemove: number[]) => {
    if (isReadOnlyBackup || isRowActionLoading || rowsToRemove.length === 0) return;
    setIsRowActionLoading(true);
    setNotification(null);

    try {
      const res = await callCuadreFGAS({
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
        loadSupervisorSheet(selectedLine, selectedFileId, true);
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

  const handleRestartWeek = async () => {
    setRestartingWeek(true);
    setNotification(null);
    try {
      const res = await callCuadreFGAS({ action: 'RESTART_WEEK' });
      if (res && res.success) {
        setIsRestartModalOpen(false);
        supervisorCacheRef.current = {};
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

  const handleDeleteClosedContracts = async () => {
    if (isReadOnlyBackup) return;
    setDeletingClosed(true);
    setNotification(null);
    try {
      const res = await callCuadreFGAS({ action: 'DELETE_CLOSED_CONTRACTS' });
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

  // =========================================================================
  // PARSEO NATIVO DE LA HOJA DEL SUPERVISOR (REP. SUP EN VIVO + REP. N/S POR DÍA + S7:S16)
  // =========================================================================
  const parsedSupervisor = useMemo<ParsedSupervisorViewF | null>(() => {
    if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 18) {
      return null;
    }
    const vals = supervisorSheet.values;
    const isDualC1C2 = selectedLine === 'CELDA 1' || selectedLine === 'CELDA 2';
    const title = isDualC1C2
      ? 'CELDA 1 / CELDA 2'
      : (vals[1]?.[0] || supervisorSheet.sheetName || selectedLine).trim();
    const subtitle = (vals[3]?.[0] || 'REPORTE POR SEMANA DE PRODUCCIÓN').trim();
    const semana = (vals[4]?.[0] || '').trim();

    const dayColStarts = [2, 4, 6, 8, 10, 12];
    const dayLabels = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
    const dayHeaders = dayColStarts.map((colIdx, idx) => ({
      day: (vals[5]?.[colIdx] || dayLabels[idx]).trim(),
      date: (vals[6]?.[colIdx] || '').trim(),
    }));

    const liveReportedByContract = new Map<string, number>();
    const calcLineMetrics = (targetL: LineaCuadreF) => {
      return DIAS_SEMANA.map((dayKey) => {
        const blk = weekData[dayKey]?.[targetL];
        if (!blk) {
          return { sup: 0, rev: 0, fbRev: 0, falditas: 0, hasData: false };
        }
        let supSum = 0;
        let revSum = 0;
        let fbRevSum = 0;
        let falditasSum = 0;

        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${targetL}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${targetL}_${r.rowNumber}_reportado`;
          const revKey = `${dayKey}_${targetL}_${r.rowNumber}_rev`;
          const fbRevKey = `${dayKey}_${targetL}_${r.rowNumber}_fbRev`;
          const falditasKey = `${dayKey}_${targetL}_${r.rowNumber}_falditas`;
          const comKey = `${dayKey}_${targetL}_${r.rowNumber}_comentario`;

          const effOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effRev =
            draftCells[revKey] !== undefined
              ? parseFloat(draftCells[revKey]) || 0
              : Number(r.rev) || 0;
          const effFbRev =
            draftCells[fbRevKey] !== undefined
              ? parseFloat(draftCells[fbRevKey]) || 0
              : Number(r.fbRev) || 0;
          const effFalditas =
            draftCells[falditasKey] !== undefined
              ? parseFloat(draftCells[falditasKey]) || 0
              : Number(r.falditas) || 0;
          const effCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (!parsePriorWeekCaptureF(effCom).isPrior) {
            supSum += effRep;
          }
          revSum += effRev;
          fbRevSum += effFbRev;
          falditasSum += effFalditas;

          if (effOrden) {
            liveReportedByContract.set(
              effOrden,
              roundCleanF((liveReportedByContract.get(effOrden) || 0) + effRep)
            );
          }
        }
        return {
          sup: roundCleanF(supSum),
          rev: roundCleanF(revSum),
          fbRev: roundCleanF(fbRevSum),
          falditas: roundCleanF(falditasSum),
          hasData: true,
        };
      });
    };

    const summaryRowsList: SupervisorSubRowF[] = [];
    const totalPlusRevHeaderTop = (vals[6]?.[18] || 'TOTAL + REVERSIBLES').trim();
    const sheetS8Raw = (vals[7]?.[18] || '').trim();
    let totalPlusRevHeaderValue = sheetS8Raw !== '' ? sheetS8Raw : '0';

    if (isDualC1C2) {
      const c1Days = calcLineMetrics('CELDA 1');
      const c2Days = calcLineMetrics('CELDA 2');

      const almacenC1 = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 1')] || '0') || 0
      );
      const almacenC2 = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 2')] || '0') || 0
      );

      const r9 = vals[8] || [];
      const r10 = vals[9] || [];
      const r11 = vals[10] || [];
      const r13 = vals[12] || [];
      const r14 = vals[13] || [];
      const r15 = vals[14] || [];
      const r16 = vals[15] || [];

      const supNameC1 = (r9[0] || 'ELVIS').trim();
      const supNameC2 = (r13[0] || supNameC1).trim();

      const metaC1 = roundCleanF(parseFloat(String(r9[14] || '1705').replace(/,/g, '')) || 0);
      const metaC2 = roundCleanF(parseFloat(String(r13[14] || '780').replace(/,/g, '')) || 0);

      const c1Pairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData ? live.sup : parseFloat(String(r9[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(r9[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const c1TotSup = roundCleanF(c1Pairs.reduce((a, b) => a + b.sup, 0));
      const c1TotNs = roundCleanF(c1Pairs.reduce((a, b) => a + b.ns, 0) + almacenC1);

      const revPairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData ? live.rev : parseFloat(String(r10[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(r10[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const revTotSup = roundCleanF(revPairs.reduce((a, b) => a + b.sup, 0));

      const fbRevPairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.fbRev
              : parseFloat(String(r11[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(r11[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const fbRevTotSup = roundCleanF(fbRevPairs.reduce((a, b) => a + b.sup, 0));

      const c2Pairs = dayColStarts.map((colIdx, idx) => {
        const live = c2Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.sup
              : parseFloat(String(r13[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(r13[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const c2TotSup = roundCleanF(c2Pairs.reduce((a, b) => a + b.sup, 0));
      const c2TotNs = roundCleanF(c2Pairs.reduce((a, b) => a + b.ns, 0) + almacenC2);

      const faldPairs = dayColStarts.map((colIdx, idx) => {
        const live = c2Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.falditas
              : parseFloat(String(r14[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(r14[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const faldTotSup = roundCleanF(faldPairs.reduce((a, b) => a + b.sup, 0));

      const totalRevCelda1 = roundCleanF(revTotSup + fbRevTotSup);
      const totalPlusRevC1 = roundCleanF(c1TotNs + totalRevCelda1);
      totalPlusRevHeaderValue = String(totalPlusRevC1);

      const s9Val = (r9[18] || '').trim();
      const s10Val = String(revTotSup);
      const s11Val = String(fbRevTotSup);
      const s12Val = String(totalRevCelda1);
      const s13Val = (r13[18] || '').trim() || 'REVERSIBLES C2';
      const s14Val = String(faldTotSup);
      const s15Val = (r15[18] || '').trim();
      const s16Val = (r16[18] || '').trim() || '0';

      summaryRowsList.push({
        id: 'c1_main',
        lineKey: 'CELDA 1',
        supervisorName: supNameC1,
        moduleLabel: (r9[1] || 'CELDA 1 - APPAREL').trim(),
        dayPairs: c1Pairs,
        meta: metaC1,
        prodTotalSup: c1TotSup,
        prodTotalNs: c1TotNs,
        diferencia: roundCleanF(c1TotNs - c1TotSup),
        faltaAlmacen: almacenC1,
        extraSVal: s9Val,
      });

      summaryRowsList.push({
        id: 'c1_rev',
        supervisorName: '',
        moduleLabel: 'REVERSIBLE',
        isSubMetric: true,
        dayPairs: revPairs,
        meta: 0,
        prodTotalSup: revTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s10Val,
      });

      summaryRowsList.push({
        id: 'c1_fbrev',
        supervisorName: '',
        moduleLabel: 'FB. REV.',
        isSubMetric: true,
        dayPairs: fbRevPairs,
        meta: 0,
        prodTotalSup: fbRevTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s11Val,
      });

      summaryRowsList.push({
        id: 'c1_subtotal',
        supervisorName: '',
        moduleLabel: 'TOTAL CELDA 1',
        isSubTotal: true,
        dayPairs: c1Pairs,
        meta: metaC1,
        prodTotalSup: c1TotSup,
        prodTotalNs: c1TotNs,
        diferencia: roundCleanF(c1TotNs - c1TotSup),
        faltaAlmacen: almacenC1,
        extraSVal: s12Val,
      });

      summaryRowsList.push({
        id: 'c2_main',
        lineKey: 'CELDA 2',
        supervisorName: supNameC2,
        moduleLabel: (r13[1] || 'CELDA 2 - APPAREL').trim(),
        dayPairs: c2Pairs,
        meta: metaC2,
        prodTotalSup: c2TotSup,
        prodTotalNs: c2TotNs,
        diferencia: roundCleanF(c2TotNs - c2TotSup),
        faltaAlmacen: almacenC2,
        extraSVal: s13Val,
      });

      summaryRowsList.push({
        id: 'c2_falditas',
        supervisorName: '',
        moduleLabel: 'FALDITAS',
        isSubMetric: true,
        dayPairs: faldPairs,
        meta: 0,
        prodTotalSup: faldTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s14Val,
      });

      summaryRowsList.push({
        id: 'c2_subtotal',
        supervisorName: '',
        moduleLabel: 'TOTAL CELDA 2',
        isSubTotal: true,
        dayPairs: c2Pairs,
        meta: metaC2,
        prodTotalSup: c2TotSup,
        prodTotalNs: c2TotNs,
        diferencia: roundCleanF(c2TotNs - c2TotSup),
        faltaAlmacen: almacenC2,
        extraSVal: s15Val,
      });

      const grandPairs = dayColStarts.map((_, idx) => ({
        sup: roundCleanF(c1Pairs[idx].sup + c2Pairs[idx].sup),
        ns: roundCleanF(c1Pairs[idx].ns + c2Pairs[idx].ns),
      }));
      const grandSup = roundCleanF(c1TotSup + c2TotSup);
      const grandNs = roundCleanF(c1TotNs + c2TotNs);
      summaryRowsList.push({
        id: 'c1c2_grand_total',
        supervisorName: 'TOTAL',
        moduleLabel: 'C1 + C2',
        isGrandTotal: true,
        dayPairs: grandPairs,
        meta: roundCleanF(metaC1 + metaC2),
        prodTotalSup: grandSup,
        prodTotalNs: grandNs,
        diferencia: roundCleanF(grandNs - grandSup),
        faltaAlmacen: roundCleanF(almacenC1 + almacenC2),
        extraSVal: s16Val,
      });
    } else {
      const lineDays = calcLineMetrics(selectedLine);
      const almacenSingle = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine(selectedLine)] || '0') || 0
      );
      const supRow = vals[9] || [];
      const supName = (supRow[0] || '').trim();
      const modNum = (supRow[1] || selectedLine).trim();
      const metaVal = roundCleanF(parseFloat(String(supRow[14] || '0').replace(/,/g, '')) || 0);

      const pairs = dayColStarts.map((colIdx, idx) => {
        const live = lineDays[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.sup
              : parseFloat(String(supRow[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(parseFloat(String(supRow[colIdx + 1] || '0').replace(/,/g, '')) || 0),
        };
      });
      const totSup = roundCleanF(pairs.reduce((a, b) => a + b.sup, 0));
      const totNs = roundCleanF(pairs.reduce((a, b) => a + b.ns, 0) + almacenSingle);

      summaryRowsList.push({
        id: 'single_main',
        lineKey: selectedLine,
        supervisorName: supName,
        moduleLabel: modNum,
        dayPairs: pairs,
        meta: metaVal,
        prodTotalSup: totSup,
        prodTotalNs: totNs,
        diferencia: roundCleanF(totNs - totSup),
        faltaAlmacen: almacenSingle,
      });

      summaryRowsList.push({
        id: 'single_total',
        supervisorName: 'TOTAL',
        moduleLabel: modNum,
        isGrandTotal: true,
        dayPairs: pairs,
        meta: metaVal,
        prodTotalSup: totSup,
        prodTotalNs: totNs,
        diferencia: roundCleanF(totNs - totSup),
        faltaAlmacen: almacenSingle,
      });
    }

    const c1OrdersList: ParsedSupervisorOrderRowF[] = [];
    const c2OrdersList: ParsedSupervisorOrderRowF[] = [];
    const singleOrdersList: ParsedSupervisorOrderRowF[] = [];
    const hasWeekLoaded = Object.keys(weekData).length > 0;

    if (isDualC1C2) {
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];

        const c1Ord = (row[0] || '').trim();
        const c1Cont = (row[1] || '').trim();
        const c1RepSheet = (row[2] || '').trim();
        const c1Ed = (row[3] || '').trim();
        const c1PcSheet = (row[4] || '').trim();

        if (c1Cont && c1Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = liveReportedByContract.get(c1Cont.toUpperCase()) || 0;
          const repStr = hasWeekLoaded ? String(liveRep) : c1RepSheet || '0';
          const pcNum = parseFloat(c1PcSheet.replace(/,/g, ''));
          const isZero = c1PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
          c1OrdersList.push({
            id: `c1_${r}_${c1Cont}`,
            orderNo: c1Ord,
            shippingPo: '',
            shippingQty: '',
            shippingStyle: '',
            shippingColor: '',
            contrato: c1Cont,
            reportado: repStr,
            ed: c1Ed,
            pcRaw: c1PcSheet,
            pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
            isPcZero: isZero,
          });
        }

        const c2Ord = (row[6] || '').trim();
        const c2Cont = (row[7] || '').trim();
        const c2RepSheet = (row[8] || '').trim();
        const c2Ed = (row[9] || '').trim();
        const c2PcSheet = (row[10] || '').trim();

        if (c2Cont && c2Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = liveReportedByContract.get(c2Cont.toUpperCase()) || 0;
          const repStr = hasWeekLoaded ? String(liveRep) : c2RepSheet || '0';
          const pcNum = parseFloat(c2PcSheet.replace(/,/g, ''));
          const isZero = c2PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
          c2OrdersList.push({
            id: `c2_${r}_${c2Cont}`,
            orderNo: c2Ord,
            shippingPo: '',
            shippingQty: '',
            shippingStyle: '',
            shippingColor: '',
            contrato: c2Cont,
            reportado: repStr,
            ed: c2Ed,
            pcRaw: c2PcSheet,
            pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
            isPcZero: isZero,
          });
        }
      }
    } else {
      for (let r = 16; r < vals.length; r++) {
        const row = vals[r] || [];
        const orderNo = (row[0] || '').trim();
        const shippingPo = (row[1] || '').trim();
        const shippingQty = (row[2] || '').trim();
        const shippingStyle = (row[3] || '').trim();
        const shippingColor = (row[4] || '').trim();
        const contrato = (row[6] || '').trim();
        const reportadoSheet = (row[7] || '').trim();
        const ed = (row[8] || '').trim();
        const pcRawSheet = (row[9] || '').trim();

        if (!shippingPo && !contrato && !shippingStyle) continue;
        if (contrato.toUpperCase() === 'CONTRATO.') continue;

        const contractUpper = contrato.toUpperCase();
        const qtyNum = parseFloat(shippingQty.replace(/,/g, '')) || 0;
        const edNum = parseFloat(ed.replace(/,/g, '')) || 0;
        const liveRepNum = liveReportedByContract.get(contractUpper) || 0;
        const effectiveRepStr = hasWeekLoaded ? String(liveRepNum) : reportadoSheet || '0';

        let effectivePcNum = parseFloat(pcRawSheet.replace(/,/g, ''));
        if (hasWeekLoaded && qtyNum > 0) {
          effectivePcNum = Math.max(0, roundCleanF(qtyNum - liveRepNum - edNum));
        }
        const effectivePcStr = Number.isNaN(effectivePcNum)
          ? pcRawSheet
          : String(effectivePcNum);
        const isPcZero =
          effectivePcStr !== '' && !Number.isNaN(effectivePcNum) && effectivePcNum === 0;

        singleOrdersList.push({
          id: `s_${r}_${shippingPo}_${contrato}`,
          orderNo,
          shippingPo,
          shippingQty,
          shippingStyle,
          shippingColor,
          contrato,
          reportado: effectiveRepStr,
          ed,
          pcRaw: effectivePcStr,
          pcNum: Number.isNaN(effectivePcNum) ? 0 : effectivePcNum,
          isPcZero,
        });
      }
    }

    return {
      isDualC1C2,
      title,
      subtitle,
      semana,
      dayHeaders,
      totalPlusRevHeaderTop,
      totalPlusRevHeaderValue,
      summaryRows: summaryRowsList,
      singleOrders: singleOrdersList,
      c1Title: (vals[17]?.[1] || 'FULL DYE CELDA 1').trim(),
      c1Orders: c1OrdersList,
      c2Title: (vals[17]?.[7] || 'FULL DYE CELDA 2').trim(),
      c2Orders: c2OrdersList,
    };
  }, [supervisorSheet, selectedLine, weekData, draftCells, faltaAlmacenByLine, getAlmacenKeyForLine]);

  // =========================================================================
  // CONSOLIDACIÓN SEMANAL PARA "MODO CUADRE" (UNIÓN DE CAPTURA + SUPERVISOR)
  // =========================================================================
  const modoCuadreData = useMemo(() => {
    const orderMap = new Map<string, ModoCuadreConsolidatedOrderF>();

    // 1. Recorrer los 6 días de la semana (LUNES a SABADO) en todos los módulos
    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;

      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dayBlocks[lineKey];
        if (!blk) continue;

        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

          const effOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          if (!effOrden) continue;

          const effRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effCap = Number(r.capturado) || 0;
          const effPide = Number(r.pide) || 0;
          const effCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effCom).isPrior) continue;

          const mapKey = `${lineKey}::${effOrden}`;
          if (!orderMap.has(mapKey)) {
            orderMap.set(mapKey, {
              key: mapKey,
              module: lineKey,
              orden: effOrden,
              estilo: (r.estilo || '').trim(),
              color: (r.color || '').trim(),
              primaryDay: dayKey,
              reportedDays: [],
              occurrences: [],
              reportCount: 0,
              totalReportado: 0,
              totalCapturado: 0,
              maxPide: 0,
              supervisorPc: 0,
              supervisorEd: 0,
              faltaPorCapturar: 0,
              sourceType: 'CAPTURA',
              capturadoEnList: [],
              combinedComentarios: '',
            });
          }

          const entry = orderMap.get(mapKey)!;
          if (!entry.estilo && r.estilo) entry.estilo = r.estilo.trim();
          if (!entry.color && r.color) entry.color = r.color.trim();
          if (!entry.reportedDays.includes(dayKey)) {
            entry.reportedDays.push(dayKey);
          }
          if (effRep > 0 || entry.occurrences.length === 0) {
            entry.reportCount += 1;
          }
          entry.totalReportado = roundCleanF(entry.totalReportado + effRep);
          entry.totalCapturado = roundCleanF(entry.totalCapturado + effCap);
          if (effPide > entry.maxPide) entry.maxPide = effPide;

          const capEnClean = (r.capturadoEn || '').trim();
          if (capEnClean && !entry.capturadoEnList.includes(capEnClean)) {
            entry.capturadoEnList.push(capEnClean);
          }

          if (effCom.trim()) {
            const parts = entry.combinedComentarios
              ? entry.combinedComentarios.split(' | ')
              : [];
            if (!parts.includes(effCom.trim())) {
              parts.push(effCom.trim());
              entry.combinedComentarios = parts.join(' | ');
            }
          }

          entry.occurrences.push({
            day: dayKey,
            line: lineKey,
            rowNumber: r.rowNumber,
            rowRef: r,
            reportado: effRep,
            capturado: effCap,
            pide: effPide,
            capturadoEn: capEnClean,
            comentario: effCom,
            estilo: (r.estilo || '').trim(),
            color: (r.color || '').trim(),
          });
        }
      }
    }

    // 2. Unir con las órdenes pendientes de la Hoja del Supervisor (tablas inferiores)
    const mergeSupervisorOrder = (
      targetLine: LineaCuadreF,
      contratoRaw: string,
      repSheetRaw: string,
      edSheetRaw: string,
      pcSheetRaw: string,
      estiloRaw = '',
      colorRaw = ''
    ) => {
      const ordenUp = contratoRaw.trim().toUpperCase();
      if (!ordenUp || ordenUp === 'CONTRATO.') return;

      const pcNum = parseFloat(String(pcSheetRaw || '').replace(/,/g, ''));
      const edNum = parseFloat(String(edSheetRaw || '').replace(/,/g, '')) || 0;
      const repSheetNum = parseFloat(String(repSheetRaw || '').replace(/,/g, '')) || 0;
      const hasPendingPc = !Number.isNaN(pcNum) && pcNum > 0;

      const mapKey = `${targetLine}::${ordenUp}`;
      const existing = orderMap.get(mapKey);

      if (existing) {
        existing.sourceType = 'AMBAS';
        if (!existing.estilo && estiloRaw) existing.estilo = estiloRaw.trim();
        if (!existing.color && colorRaw) existing.color = colorRaw.trim();
        if (hasPendingPc) existing.supervisorPc = roundCleanF(pcNum);
        if (edNum > 0) existing.supervisorEd = roundCleanF(edNum);
        if (existing.totalReportado === 0 && repSheetNum > 0) {
          existing.totalReportado = roundCleanF(repSheetNum);
        }
      } else if (hasPendingPc) {
        orderMap.set(mapKey, {
          key: mapKey,
          module: targetLine,
          orden: ordenUp,
          estilo: estiloRaw.trim(),
          color: colorRaw.trim(),
          primaryDay: 'HOJA_SUPERVISOR',
          reportedDays: [],
          occurrences: [],
          reportCount: repSheetNum > 0 ? 1 : 0,
          totalReportado: roundCleanF(repSheetNum),
          totalCapturado: 0,
          maxPide: roundCleanF(repSheetNum + pcNum + edNum),
          supervisorPc: roundCleanF(pcNum),
          supervisorEd: roundCleanF(edNum),
          faltaPorCapturar: roundCleanF(pcNum),
          sourceType: 'SUPERVISOR',
          capturadoEnList: [],
          combinedComentarios: '',
        });
      }
    };

    const prefix = `${selectedFileId || 'active'}_`;
    const c1c2Sheet = supervisorCacheRef.current[`${prefix}C1 y C2`];
    if (c1c2Sheet && Array.isArray(c1c2Sheet.values)) {
      const vals = c1c2Sheet.values;
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];
        if (row[1]) {
          mergeSupervisorOrder('CELDA 1', row[1], row[2] || '', row[3] || '', row[4] || '');
        }
        if (row[7]) {
          mergeSupervisorOrder('CELDA 2', row[7], row[8] || '', row[9] || '', row[10] || '');
        }
      }
    }

    (['C3', 'C4', 'P1', 'P2', 'H'] as LineaCuadreF[]).forEach((lineKey) => {
      const supData = supervisorCacheRef.current[`${prefix}${lineKey}`];
      if (!supData || !Array.isArray(supData.values)) return;
      const vals = supData.values;
      for (let r = 16; r < vals.length; r++) {
        const row = vals[r] || [];
        const contrato = (row[6] || row[1] || '').trim();
        if (!contrato) continue;
        mergeSupervisorOrder(
          lineKey,
          contrato,
          row[7] || '',
          row[8] || '',
          row[9] || '',
          row[3] || '',
          row[4] || ''
        );
      }
    });

    // 3. Filtrar exclusivamente las órdenes que aún faltan por capturar
    const pendingOrders: ModoCuadreConsolidatedOrderF[] = [];
    orderMap.forEach((entry) => {
      const gapFromCapture = roundCleanF(entry.totalReportado - entry.totalCapturado);
      const hasUnmatchedCapture =
        entry.occurrences.length > 0 &&
        entry.totalCapturado === 0 &&
        entry.capturadoEnList.length === 0;
      const hasPendingSupervisor = entry.supervisorPc > 0;

      if (gapFromCapture > 0 || hasUnmatchedCapture || hasPendingSupervisor) {
        entry.faltaPorCapturar =
          gapFromCapture > 0
            ? gapFromCapture
            : entry.supervisorPc > 0
            ? entry.supervisorPc
            : entry.totalReportado;
        pendingOrders.push(entry);
      }
    });

    // 4. Agrupar por Módulo (Nivel 1) y dividir por Día Reportado (Nivel 2)
    const moduleGroups: ModoCuadreModuleGroupF[] = [];
    let grandTotalOrders = 0;
    let grandTotalReportado = 0;
    let grandTotalCapturado = 0;
    let grandTotalFalta = 0;

    for (const lineKey of LINEAS_CUADRE_F) {
      const modOrders = pendingOrders.filter((o) => o.module === lineKey);
      if (modOrders.length === 0) continue;

      const dayOrderKeys: (DiaSemana | 'HOJA_SUPERVISOR')[] = [
        ...DIAS_SEMANA,
        'HOJA_SUPERVISOR',
      ];
      const dayGroups: ModoCuadreDayGroupF[] = [];

      for (const dKey of dayOrderKeys) {
        const dOrders = modOrders
          .filter((o) => o.primaryDay === dKey)
          .sort((a, b) => a.orden.localeCompare(b.orden));
        if (dOrders.length === 0) continue;

        const dRep = roundCleanF(dOrders.reduce((acc, o) => acc + o.totalReportado, 0));
        const dCap = roundCleanF(dOrders.reduce((acc, o) => acc + o.totalCapturado, 0));
        const dFalta = roundCleanF(dOrders.reduce((acc, o) => acc + o.faltaPorCapturar, 0));

        dayGroups.push({
          dayKey: dKey,
          dayLabel:
            dKey === 'HOJA_SUPERVISOR'
              ? 'PENDIENTES EN HOJA DEL SUPERVISOR (SIN DÍA EN CAPTURA)'
              : `REPORTADO EL ${dKey}`,
          orders: dOrders,
          totalReportado: dRep,
          totalCapturado: dCap,
          totalFalta: dFalta,
        });
      }

      const modRep = roundCleanF(modOrders.reduce((acc, o) => acc + o.totalReportado, 0));
      const modCap = roundCleanF(modOrders.reduce((acc, o) => acc + o.totalCapturado, 0));
      const modFalta = roundCleanF(modOrders.reduce((acc, o) => acc + o.faltaPorCapturar, 0));

      grandTotalOrders += modOrders.length;
      grandTotalReportado = roundCleanF(grandTotalReportado + modRep);
      grandTotalCapturado = roundCleanF(grandTotalCapturado + modCap);
      grandTotalFalta = roundCleanF(grandTotalFalta + modFalta);

      moduleGroups.push({
        module: lineKey,
        dayGroups,
        totalOrders: modOrders.length,
        totalReportado: modRep,
        totalCapturado: modCap,
        totalFalta: modFalta,
      });
    }

    return {
      moduleGroups,
      grandTotalOrders,
      grandTotalReportado,
      grandTotalCapturado,
      grandTotalFalta,
    };
  }, [weekData, draftCells, selectedFileId, supervisorCacheVersion]);

  const filteredModoCuadreModules = useMemo(() => {
    const q = modoCuadreSearchTerm.trim().toLowerCase();
    return modoCuadreData.moduleGroups
      .filter((mg) => modoCuadreModuleFilter === 'ALL' || mg.module === modoCuadreModuleFilter)
      .map((mg) => {
        if (!q) return mg;
        const filteredDays = mg.dayGroups
          .map((dg) => ({
            ...dg,
            orders: dg.orders.filter(
              (o) =>
                o.orden.toLowerCase().includes(q) ||
                o.estilo.toLowerCase().includes(q) ||
                o.color.toLowerCase().includes(q) ||
                o.combinedComentarios.toLowerCase().includes(q) ||
                o.reportedDays.some((d) => d.toLowerCase().includes(q))
            ),
          }))
          .filter((dg) => dg.orders.length > 0);

        return {
          ...mg,
          dayGroups: filteredDays,
          totalOrders: filteredDays.reduce((acc, d) => acc + d.orders.length, 0),
          totalReportado: roundCleanF(
            filteredDays.reduce(
              (acc, d) => acc + d.orders.reduce((s, o) => s + o.totalReportado, 0),
              0
            )
          ),
          totalCapturado: roundCleanF(
            filteredDays.reduce(
              (acc, d) => acc + d.orders.reduce((s, o) => s + o.totalCapturado, 0),
              0
            )
          ),
          totalFalta: roundCleanF(
            filteredDays.reduce(
              (acc, d) => acc + d.orders.reduce((s, o) => s + o.faltaPorCapturar, 0),
              0
            )
          ),
        };
      })
      .filter((mg) => mg.dayGroups.length > 0);
  }, [modoCuadreData, modoCuadreModuleFilter, modoCuadreSearchTerm]);

  const executeNativePrintModoCuadre = () => {
    if (filteredModoCuadreModules.length === 0) return;

    const nowFormatted = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const modulesHtml = filteredModoCuadreModules
      .map((mg) => {
        const daySectionsHtml = mg.dayGroups
          .map((dg) => {
            const rowsHtml = dg.orders
              .map(
                (o, idx) => `<tr>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${idx + 1}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:900;">${escapeHtmlF(
                    o.orden
                  )}${o.reportCount > 1 ? ` (x${o.reportCount})` : ''}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(
                    o.estilo || '—'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(
                    o.color || '—'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;font-weight:800;">${
                    o.totalReportado
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;">${
                    o.totalCapturado
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;font-weight:900;background:#fee2e2;color:#991b1b;">${
                    o.faltaPorCapturar
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-size:9px;">${escapeHtmlF(
                    o.reportedDays.join(', ') || 'HOJA SUP.'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:left;font-size:9.5px;">${escapeHtmlF(
                    o.combinedComentarios
                  )}</td>
                </tr>`
              )
              .join('');

            return `<tr>
              <td colspan="9" style="background:#e2e8f0;color:#0f172a;font-weight:900;padding:5px 8px;border:1px solid #64748b;text-align:left;font-size:10px;">
                📅 ${escapeHtmlF(dg.dayLabel)} — ${dg.orders.length} orden(es) | Reportado: ${
              dg.totalReportado
            } | Falta: ${dg.totalFalta}
              </td>
            </tr>${rowsHtml}`;
          })
          .join('');

        return `<div style="margin-bottom:14px;page-break-inside:avoid;">
          <div style="background:#0f172a;color:#fff;padding:5px 8px;font-weight:900;font-size:11px;display:flex;justify-content:space-between;">
            <span>MÓDULO: ${escapeHtmlF(mg.module)}</span>
            <span>Órdenes: ${mg.totalOrders} | Total Reportado: ${mg.totalReportado} | Capturado: ${
          mg.totalCapturado
        } | Falta: ${mg.totalFalta}</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:10px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #94a3b8;padding:4px;">#</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ORDEN / CONTRATO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ESTILO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">COLOR</th>
                <th style="border:1px solid #94a3b8;padding:4px;">TOTAL REPORTADO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">CAPTURADO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">FALTA</th>
                <th style="border:1px solid #94a3b8;padding:4px;">DÍAS REPORTADOS</th>
                <th style="border:1px solid #94a3b8;padding:4px;">COMENTARIO / SEGUIMIENTO</th>
              </tr>
            </thead>
            <tbody>${daySectionsHtml}</tbody>
          </table>
        </div>`;
      })
      .join('');

    const printWin = window.open('', '_blank', 'width=1200,height=850');
    if (!printWin) return;

    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Modo Cuadre Semanal - Cuadre F (6.1)</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:10px;">
    <div>
      <div style="font-size:15px;font-weight:900;">BOOMBAH WORKSPACE • MODO CUADRE SEMANAL (CUADRE F 6.1)</div>
      <div style="font-size:10px;color:#475569;">Impreso por: ${escapeHtmlF(
        authenticatedUser || 'OPERADOR'
      )} • ${escapeHtmlF(nowFormatted)} • Órdenes faltantes por capturar (Lunes a Sábado)</div>
    </div>
    <div style="font-size:10px;font-weight:800;text-align:right;">
      <div>Archivo: ${escapeHtmlF(activeFileName)}</div>
      <div>Total Órdenes: ${modoCuadreData.grandTotalOrders} • Total Falta: ${
      modoCuadreData.grandTotalFalta
    }</div>
    </div>
  </div>
  ${modulesHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.focus(); window.print(); }, 250);
    };
  </script>
</body>
</html>`);
    printWin.document.close();
  };

  // =========================================================================
  // PARSEO DINÁMICO DE AUDITORÍA / MATCH (CAPTURADO EN NEWSOFT VS REPORTADO)
  // =========================================================================
  const matchBlocks = useMemo<MatchBlockF[]>(() => {
    if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 8) {
      return [];
    }
    const vals = supervisorSheet.values;
    const bgs = supervisorSheet.backgrounds || [];

    // Mapa auxiliar PO -> Color / TS desde la captura semanal para clasificar órdenes reportadas
    const poInfoFromWeek = new Map<string, { color: string; isTS: boolean }>();
    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;
      for (const lKey of LINEAS_CUADRE_F) {
        const blk = dayBlocks[lKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const poUp = (r.orden || '').trim().toUpperCase();
          if (!poUp) continue;
          const isTs = detectsTeamSpiritF(r.orden, r.comentario, r.estilo);
          const prev = poInfoFromWeek.get(poUp);
          poInfoFromWeek.set(poUp, {
            color: (r.color || prev?.color || '').trim(),
            isTS: isTs || Boolean(prev?.isTS),
          });
        }
      }
    }

    const parseBlock = (
      titleLabel: string,
      tsCol: number,
      capStartCol: number,
      repStartCol: number,
      kpiTotCol: number,
      kpiPersCol: number,
      kpiStockCol: number,
      kpiMetaCol: number,
      kpiFaltaCol: number
    ): MatchBlockF => {
      const capturedRows: MatchCapturedItemF[] = [];
      const reportedRows: MatchReportedItemF[] = [];
      const capMetaByPo = new Map<string, { color: string; ts: string }>();

      // Empieza en Fila 8 (índice 7) para incluir la primera fila de órdenes capturadas
      for (let r = 7; r < vals.length; r++) {
        const row = vals[r] || [];
        const bgRow = bgs[r] || [];

        const tsVal = (row[tsCol] || '').trim();
        const capPo = (row[capStartCol] || '').trim();
        const capStyle = (row[capStartCol + 1] || '').trim();
        const capColor = (row[capStartCol + 2] || '').trim();
        const capQty = (row[capStartCol + 3] || '').trim();

        if (capPo && !capPo.toUpperCase().startsWith('PO ')) {
          const bgType = classifyBgColorF(bgRow[capStartCol] || '');
          const cat = classifyOrderCategoryF(capColor, tsVal, capPo, capStyle);
          capMetaByPo.set(capPo.toUpperCase(), { color: capColor, ts: tsVal });
          capturedRows.push({
            id: `${titleLabel}_cap_${r}_${capPo}`,
            ts: tsVal,
            po: capPo,
            estilo: capStyle,
            color: capColor,
            capturado: capQty,
            status: bgType === 'GREEN' ? 'MATCHED' : 'ONLY_CAPTURED',
            category: cat,
          });
        }
      }

      // Empieza en Fila 8 (índice 7); ignora automáticamente el subtítulo "CELDA X PO LUNES"
      for (let r = 7; r < vals.length; r++) {
        const row = vals[r] || [];
        const bgRow = bgs[r] || [];

        const repPo = (row[repStartCol] || '').trim();
        const repStyle = (row[repStartCol + 1] || '').trim();
        const repQty = (row[repStartCol + 2] || '').trim();

        if (
          repPo &&
          !repPo.toUpperCase().includes('PO ') &&
          !repPo.toUpperCase().startsWith('CELDA')
        ) {
          const bgType = classifyBgColorF(bgRow[repStartCol] || '');
          const poUp = repPo.toUpperCase();
          const fromCap = capMetaByPo.get(poUp);
          const fromWeek = poInfoFromWeek.get(poUp);
          const effColor = fromCap?.color || fromWeek?.color || '';
          const effTs = fromCap?.ts || (fromWeek?.isTS ? 'TS' : '');
          const cat = classifyOrderCategoryF(effColor, effTs, repPo, repStyle);

          reportedRows.push({
            id: `${titleLabel}_rep_${r}_${repPo}`,
            po: repPo,
            estilo: repStyle,
            color: effColor,
            qty: repQty,
            status: bgType === 'GREEN' ? 'MATCHED' : 'ONLY_REPORTED',
            category: cat,
          });
        }
      }

      return {
        title: titleLabel,
        totalCapturado: (vals[4]?.[kpiTotCol] || '0').trim(),
        personalizadas: (vals[4]?.[kpiPersCol] || '0').trim(),
        stock: (vals[4]?.[kpiStockCol] || '0').trim(),
        meta: (vals[5]?.[kpiMetaCol] || '0').trim(),
        falta: (vals[5]?.[kpiFaltaCol] || '0').trim(),
        percent: (vals[6]?.[kpiFaltaCol] || '0%').trim(),
        capturedRows,
        reportedRows,
      };
    };

    const isDualC1C2 = selectedLine === 'CELDA 1' || selectedLine === 'CELDA 2';
    if (isDualC1C2) {
      return [
        parseBlock('CELDA 1', 19, 20, 24, 24, 26, 27, 28, 29),
        parseBlock('CELDA 2', 30, 31, 35, 35, 37, 38, 39, 40),
      ];
    }

    return [parseBlock(selectedLine, 17, 18, 22, 22, 24, 25, 26, 27)];
  }, [supervisorSheet, selectedLine, weekData]);

  // Lista única de estilos disponibles en los bloques de Match para el filtro multi-selección
  const availableMatchStyles = useMemo(() => {
    const stylesSet = new Set<string>();
    matchBlocks.forEach((blk) => {
      blk.capturedRows.forEach((c) => {
        if (c.estilo) stylesSet.add(c.estilo.toUpperCase());
      });
      blk.reportedRows.forEach((r) => {
        if (r.estilo) stylesSet.add(r.estilo.toUpperCase());
      });
    });
    return Array.from(stylesSet).sort();
  }, [matchBlocks]);

  const toggleMatchStyle = (styleUpper: string) => {
    setMatchSelectedStyles((prev) =>
      prev.includes(styleUpper)
        ? prev.filter((s) => s !== styleUpper)
        : [...prev, styleUpper]
    );
  };

  // =========================================================================
  // IMPRESIÓN NATIVA DE AUDITORÍA / MATCH (CAPTURADO EN NEWSOFT VS REPORTADO)
  // =========================================================================
  const executeNativePrintMatch = () => {
    if (matchBlocks.length === 0) return;

    const nowFormatted = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const filterLabelMap: Record<MatchFilterState, string> = {
      ALL: 'Todos los estados',
      MATCHED: 'Reportado y Capturado (Verde)',
      ONLY_CAPTURED: 'Solo Capturado (Amarillo)',
      ONLY_REPORTED: 'Falta por Capturar (Blanco)',
    };

    const catLabelMap: Record<MatchCategoryFilter, string> = {
      ALL: 'Todas las categorías',
      CUSTOM: 'Personalizadas (CTM)',
      SIZING_PACK: 'Sizing Packs',
      STOCK: 'Stock',
      TS: 'TS (Team Spirit)',
    };

    const q = matchSearchTerm.trim().toLowerCase();

    const blocksHtml = matchBlocks
      .map((blk) => {
        const filteredCap = blk.capturedRows.filter((item) => {
          if (
            q &&
            !item.po.toLowerCase().includes(q) &&
            !item.estilo.toLowerCase().includes(q) &&
            !item.color.toLowerCase().includes(q)
          ) {
            return false;
          }
          if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
          if (matchFilter === 'ONLY_CAPTURED' && item.status !== 'ONLY_CAPTURED') return false;
          if (matchFilter === 'ONLY_REPORTED') return false;
          if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) {
            return false;
          }
          if (
            matchSelectedStyles.length > 0 &&
            !matchSelectedStyles.includes(item.estilo.toUpperCase())
          ) {
            return false;
          }
          return true;
        });

        const filteredRep = blk.reportedRows.filter((item) => {
          if (
            q &&
            !item.po.toLowerCase().includes(q) &&
            !item.estilo.toLowerCase().includes(q)
          ) {
            return false;
          }
          if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
          if (matchFilter === 'ONLY_REPORTED' && item.status !== 'ONLY_REPORTED') return false;
          if (matchFilter === 'ONLY_CAPTURED') return false;
          if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) {
            return false;
          }
          if (
            matchSelectedStyles.length > 0 &&
            !matchSelectedStyles.includes(item.estilo.toUpperCase())
          ) {
            return false;
          }
          return true;
        });

        const capRowsHtml =
          filteredCap.length === 0
            ? `<tr><td colspan="5" style="border:1px solid #94a3b8;padding:8px;text-align:center;color:#64748b;">Sin registros con el filtro seleccionado</td></tr>`
            : filteredCap
                .map(
                  (c) => `<tr>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;">${escapeHtmlF(c.ts)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                      c.status === 'MATCHED' ? 'background:#bbf7d0;' : 'background:#fef08a;'
                    }">${escapeHtmlF(c.po)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(c.estilo)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(c.color)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtmlF(c.capturado)}</td>
                  </tr>`
                )
                .join('');

        const repRowsHtml =
          filteredRep.length === 0
            ? `<tr><td colspan="3" style="border:1px solid #94a3b8;padding:8px;text-align:center;color:#64748b;">Sin registros con el filtro seleccionado</td></tr>`
            : filteredRep
                .map(
                  (r) => `<tr>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                      r.status === 'MATCHED' ? 'background:#bbf7d0;' : 'background:#ffffff;'
                    }">${escapeHtmlF(r.po)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.estilo)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtmlF(r.qty)}</td>
                  </tr>`
                )
                .join('');

        return `<div style="margin-bottom:16px;page-break-inside:avoid;">
          <div style="background:#1e3a8a;color:#fff;padding:5px 8px;font-weight:900;font-size:11px;display:flex;justify-content:space-between;border:1px solid #0f172a;">
            <span>MÓDULO: ${escapeHtmlF(blk.title)}</span>
            <span>Total Cap: ${escapeHtmlF(blk.totalCapturado)} | Pers: ${escapeHtmlF(blk.personalizadas)} (${escapeHtmlF(blk.percent)}) | Stock: ${escapeHtmlF(blk.stock)} | Meta: ${escapeHtmlF(blk.meta)} | Falta: ${escapeHtmlF(blk.falta)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-top:6px;">
            <table style="width:58%;border-collapse:collapse;font-size:10px;">
              <thead>
                <tr><th colspan="5" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">CAPTURADO EN NEWSOFT (${filteredCap.length})</th></tr>
                <tr>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">TS</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PO CAPTURADO</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ESTILO</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">COLOR</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;"># CAPTURADO</th>
                </tr>
              </thead>
              <tbody>${capRowsHtml}</tbody>
            </table>
            <table style="width:40%;border-collapse:collapse;font-size:10px;">
              <thead>
                <tr><th colspan="3" style="background:#4338ca;color:#fff;padding:4px;border:1px solid #1e293b;">REPORTADO POR SUPERVISOR (${filteredRep.length})</th></tr>
                <tr>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PO REPORTADO</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ESTILO</th>
                  <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">QTY REPORTADA</th>
                </tr>
              </thead>
              <tbody>${repRowsHtml}</tbody>
            </table>
          </div>
        </div>`;
      })
      .join('');

    const printWin = window.open('', '_blank', 'width=1250,height=850');
    if (!printWin) {
      setNotification({
        type: 'error',
        text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes.',
      });
      return;
    }

    const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Auditoría Match Cuadre F - ${escapeHtmlF(supervisorTabName)}</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 8px; }
    .title-main { font-size: 15px; font-weight: 900; }
    .sub-info { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 3px 9px; border-radius: 6px; text-align: right; font-size: 9.5px; font-weight: 800; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • AUDITORÍA / MATCH CUADRE F (${escapeHtmlF(supervisorTabName)})</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Estado: ${escapeHtmlF(filterLabelMap[matchFilter])} • Categoría: ${escapeHtmlF(catLabelMap[matchCategoryFilter])}${matchSelectedStyles.length > 0 ? ` • Estilos: ${escapeHtmlF(matchSelectedStyles.join(', '))}` : ''}${q ? ` • Búsqueda: "${escapeHtmlF(q)}"` : ''}</div>
    </div>
    <div class="badge-box">
      <div>CAPTURADO EN NEWSOFT VS REPORTADO</div>
      <div style="font-size:8.5px;color:#334155;">Verde: Match | Amarillo: Solo Capturado | Blanco: Falta Capturar</div>
    </div>
  </div>
  ${blocksHtml}
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(htmlDoc);
    printWin.document.close();
  };

  const visibleC1Orders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.c1Orders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const visibleC2Orders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.c2Orders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const visibleSingleOrders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.singleOrders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const totalOrdersCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? parsedSupervisor.c1Orders.length + parsedSupervisor.c2Orders.length
      : parsedSupervisor.singleOrders.length
    : 0;

  const visibleOrdersCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? visibleC1Orders.length + visibleC2Orders.length
      : visibleSingleOrders.length
    : 0;

  const zeroPcCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? parsedSupervisor.c1Orders.filter((r) => r.isPcZero).length +
        parsedSupervisor.c2Orders.filter((r) => r.isPcZero).length
      : parsedSupervisor.singleOrders.filter((r) => r.isPcZero).length
    : 0;

  const activeScreenshotsList = pastedScreenshotsMap[screenshotKey] || [];

  // =========================================================================
  // IMPRESIÓN NATIVA DIRECTA (INCLUYE CELDA 1, CELDA 2, S7:S16 Y CAPTURAS)
  // =========================================================================
  const executeNativePrintSupervisor = (mode: 'filtered' | 'all') => {
    setIsPrintModalOpen(false);
    if (!parsedSupervisor) return;

    const nowFormatted = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const printWin = window.open('', '_blank', 'width=1250,height=850');
    if (!printWin) {
      setNotification({
        type: 'error',
        text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio.',
      });
      return;
    }

    const dayHeadersHtml = parsedSupervisor.dayHeaders
      .map(
        (dh) =>
          `<th colspan="2" style="background:#1e3a8a;color:#fff;padding:4px 5px;border:1px solid #1e293b;font-size:9.5px;">
            <div>${escapeHtmlF(dh.day)}</div>
            <div style="font-size:8.5px;font-weight:normal;color:#dbeafe;">${escapeHtmlF(dh.date)}</div>
          </th>`
      )
      .join('');

    const daySubHeadersHtml = parsedSupervisor.dayHeaders
      .map(
        () =>
          `<th style="background:#2563eb;color:#fff;padding:2px 4px;border:1px solid #1e293b;font-size:8px;">REP. SUP</th>
           <th style="background:#2563eb;color:#fff;padding:2px 4px;border:1px solid #1e293b;font-size:8px;">REP. N/S</th>`
      )
      .join('');

    const extraColHeaderHtml = parsedSupervisor.isDualC1C2
      ? `<th rowspan="2" style="background:#4338ca;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">
           <div>${escapeHtmlF(parsedSupervisor.totalPlusRevHeaderTop)}</div>
           <div style="font-size:10px;color:#fef08a;margin-top:2px;">${escapeHtmlF(parsedSupervisor.totalPlusRevHeaderValue)}</div>
         </th>`
      : '';

    const summaryBodyHtml = parsedSupervisor.summaryRows
      .map((sr) => {
        const bg = sr.isGrandTotal
          ? 'background:#dbeafe;font-weight:900;'
          : sr.isSubTotal
          ? 'background:#f1f5f9;font-weight:800;'
          : sr.isSubMetric
          ? 'background:#f8fafc;color:#475569;font-size:9px;'
          : 'font-weight:700;';

        const pairsHtml = sr.dayPairs
          .map(
            (p) =>
              `<td style="padding:3px 4px;border:1px solid #94a3b8;text-align:center;${bg}">${p.sup}</td>
               <td style="padding:3px 4px;border:1px solid #94a3b8;text-align:center;${bg}">${
                 sr.isSubMetric ? '' : p.ns
               }</td>`
          )
          .join('');

        const extraCellHtml = parsedSupervisor.isDualC1C2
          ? `<td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;font-weight:800;background:#eef2ff;color:#1e1b4b;font-size:9px;">${escapeHtmlF(
              sr.extraSVal || ''
            )}</td>`
          : '';

        return `<tr>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${escapeHtmlF(sr.supervisorName)}</td>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${escapeHtmlF(sr.moduleLabel)}</td>
          ${pairsHtml}
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${sr.meta || ''}</td>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${sr.prodTotalSup}</td>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${
            sr.isSubMetric ? '' : sr.prodTotalNs
          }</td>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${
            sr.isSubMetric ? '' : sr.diferencia
          }</td>
          <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#fef3c7;color:#92400e;">${
            sr.isSubMetric ? '' : sr.faltaAlmacen
          }</td>
          ${extraCellHtml}
        </tr>`;
      })
      .join('');

    let ordersSectionHtml = '';

    if (parsedSupervisor.isDualC1C2) {
      const c1List = mode === 'filtered' ? visibleC1Orders : parsedSupervisor.c1Orders;
      const c2List = mode === 'filtered' ? visibleC2Orders : parsedSupervisor.c2Orders;

      const renderMiniOrderTable = (blockTitle: string, list: ParsedSupervisorOrderRowF[]) => {
        const rowsHtml =
          list.length === 0
            ? `<tr><td colspan="5" style="border:1px solid #94a3b8;padding:6px;text-align:center;color:#64748b;">Sin órdenes pendientes</td></tr>`
            : list
                .map(
                  (r, i) => `<tr>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:700;">${escapeHtmlF(r.orderNo || String(i + 1))}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;">${escapeHtmlF(r.contrato)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.reportado)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.ed)}</td>
                    <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                      r.isPcZero ? 'background:#bbf7d0;color:#14532d;' : ''
                    }">${escapeHtmlF(r.pcRaw)}</td>
                  </tr>`
                )
                .join('');

        return `<table style="width:48.5%;border-collapse:collapse;font-size:10px;">
          <thead>
            <tr>
              <th style="background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e293b;">Orders (${list.length})</th>
              <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">${escapeHtmlF(blockTitle)}</th>
            </tr>
            <tr>
              <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">#</th>
              <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">CONTRATO</th>
              <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">REPORTADO</th>
              <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ED</th>
              <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PC</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
      };

      ordersSectionHtml = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
        ${renderMiniOrderTable(parsedSupervisor.c1Title, c1List)}
        ${renderMiniOrderTable(parsedSupervisor.c2Title, c2List)}
      </div>`;
    } else {
      const sList = mode === 'filtered' ? visibleSingleOrders : parsedSupervisor.singleOrders;
      const rowsHtml = sList
        .map(
          (r, idx) => `<tr>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtmlF(r.orderNo || String(idx + 1))}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtmlF(r.shippingPo)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.shippingQty)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtmlF(r.shippingStyle)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.shippingColor)}</td>
            <td style="border:none;width:14px;"></td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtmlF(r.contrato)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.reportado)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.ed)}</td>
            <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;${
              r.isPcZero ? 'background:#bbf7d0;color:#14532d;' : ''
            }">${escapeHtmlF(r.pcRaw)}</td>
          </tr>`
        )
        .join('');

      ordersSectionHtml = `<table>
        <thead>
          <tr>
            <th style="background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e293b;">ORDERS</th>
            <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">DATOS QUE VAN PARA EL SHIPPING</th>
            <th style="border:none;width:14px;"></th>
            <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">${escapeHtmlF(parsedSupervisor.title)}</th>
          </tr>
          <tr>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">#</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">PO</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">QTY</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">STYLE</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">COLOR</th>
            <th style="border:none;width:14px;"></th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">CONTRATO</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">REPORTADO</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">ED</th>
            <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">PC</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
    }

    const screenshotsHtml =
      activeScreenshotsList.length > 0
        ? `<div style="margin-top:14px;display:grid;grid-template-columns:${
            activeScreenshotsList.length > 1 ? '1fr 1fr' : '1fr'
          };gap:12px;page-break-inside:avoid;">
            ${activeScreenshotsList
              .map(
                (item) => `
              <div style="border:1px solid #cbd5e1;padding:6px;text-align:center;border-radius:4px;">
                <div style="font-size:10px;font-weight:900;color:#1e3a8a;margin-bottom:4px;text-transform:uppercase;">${escapeHtmlF(item.label)}</div>
                <img src="${item.dataUrl}" style="max-width:100%;max-height:240px;object-fit:contain;" />
              </div>`
              )
              .join('')}
           </div>`
        : '';

    const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Cuadre F - ${escapeHtmlF(supervisorTabName)} (${escapeHtmlF(selectedDay)})</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 8px; }
    .title-main { font-size: 15px; font-weight: 900; }
    .sub-info { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 3px 9px; border-radius: 6px; text-align: right; font-size: 9.5px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    .banner-blue { background: #1d4ed8; color: #fff; font-weight: 900; text-align: center; padding: 4px; font-size: 11px; border: 1px solid #1e293b; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • CUADRE F HOJA DEL SUPERVISOR (${escapeHtmlF(supervisorTabName)})</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Semana: ${escapeHtmlF(parsedSupervisor.semana || 'Actual')}</div>
    </div>
    <div class="badge-box">
      <div>PESTAÑA: ${escapeHtmlF(supervisorTabName)} (${escapeHtmlF(selectedDay)})</div>
      <div style="font-size:8.5px;color:#334155;">Órdenes impresas: ${visibleOrdersCount} de ${totalOrdersCount}</div>
    </div>
  </div>

  <div class="banner-blue">${escapeHtmlF(parsedSupervisor.subtitle)} — ${escapeHtmlF(parsedSupervisor.title)}</div>
  <table style="margin-bottom:10px;">
    <thead>
      <tr>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:9px;">SUPERVISOR</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:9px;">NO. MÓDULO</th>
        ${dayHeadersHtml}
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">META</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">PROD. TOTAL SUP.</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">PROD. DIGITADA N/S</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">DIFERENCIA</th>
        <th rowspan="2" style="background:#b45309;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">FALTA POR ALMACÉN</th>
        ${extraColHeaderHtml}
      </tr>
      <tr>
        ${daySubHeadersHtml}
      </tr>
    </thead>
    <tbody>
      ${summaryBodyHtml}
    </tbody>
  </table>

  ${ordersSectionHtml}
  ${screenshotsHtml}

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(htmlDoc);
    printWin.document.close();
  };

  const executeNativePrintSummaryTab = () => {
    const nonEmptyRows = filteredSummaryRows.filter((r) =>
      r.some((cell) => String(cell || '').trim() !== '')
    );
    if (nonEmptyRows.length === 0) return;

    const nowFormatted = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    let maxUsedCol = 0;
    nonEmptyRows.forEach((r) => {
      for (let c = r.length - 1; c >= 0; c--) {
        if (String(r[c] || '').trim() !== '') {
          if (c > maxUsedCol) maxUsedCol = c;
          break;
        }
      }
    });

    const tableRowsHtml = nonEmptyRows
      .map((rowVals, rIdx) => {
        const isHeaderRow = rIdx < 2;
        const cellsHtml = rowVals
          .slice(0, maxUsedCol + 1)
          .map((cellVal) => {
            const txt = String(cellVal || '').trim();
            const isTotal = txt.toUpperCase().includes('TOTAL');
            return `<td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;${
              isHeaderRow
                ? 'background:#1e3a8a;color:#fff;font-weight:900;font-size:9.5px;'
                : isTotal
                ? 'background:#f1f5f9;font-weight:900;'
                : 'font-weight:600;'
            }">${escapeHtmlF(txt)}</td>`;
          })
          .join('');
        return `<tr>${cellsHtml}</tr>`;
      })
      .join('');

    const printWin = window.open('', '_blank', 'width=1200,height=850');
    if (!printWin) {
      setNotification({
        type: 'error',
        text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes.',
      });
      return;
    }

    const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Cuadre F ${escapeHtmlF(activeView)} - Boombah Workspace</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 12px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
    .title-main { font-size: 16px; font-weight: 900; }
    .sub-info { font-size: 10px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 4px 10px; border-radius: 6px; text-align: right; font-size: 10px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • CUADRE F • ${escapeHtmlF(activeView)}</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Archivo: ${escapeHtmlF(activeFileName)}</div>
    </div>
    <div class="badge-box">
      <div>PESTAÑA: ${escapeHtmlF(activeView)}</div>
      <div style="font-size:9px;color:#334155;">Filas impresas: ${nonEmptyRows.length}</div>
    </div>
  </div>
  <table>
    <tbody>
      ${tableRowsHtml}
    </tbody>
  </table>
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(htmlDoc);
    printWin.document.close();
  };

  // =========================================================================
  // VALIDACIÓN SEMANAL DE PO REPETIDOS + PO COMPARTIDO + DESGLOSE POR MÓDULO
  // =========================================================================
  const weeklyValidation = useMemo(() => {
    const poMap = new Map<
      string,
      {
        po: string;
        totalReportadoWeek: number;
        maxPide: number;
        isTeamSpirit: boolean;
        isSharedPO: boolean;
        occurrences: POOccurrenceDetailF[];
      }
    >();

    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;

      for (const lineKey of LINEAS_CUADRE_F) {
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
          const effectiveCap = Number(r.capturado) || 0;
          const effectivePide = Number(r.pide) || 0;
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;

          const rowIsTS = detectsTeamSpiritF(effectiveOrden, effectiveCom, r.estilo);
          const rowIsShared = detectsSharedCommentF(effectiveCom);

          if (!poMap.has(effectiveOrden)) {
            poMap.set(effectiveOrden, {
              po: effectiveOrden,
              totalReportadoWeek: 0,
              maxPide: 0,
              isTeamSpirit: rowIsTS,
              isSharedPO: rowIsShared,
              occurrences: [],
            });
          }

          const entry = poMap.get(effectiveOrden)!;
          entry.totalReportadoWeek = roundCleanF(entry.totalReportadoWeek + effectiveRep);
          if (rowIsTS) entry.isTeamSpirit = true;
          if (rowIsShared) entry.isSharedPO = true;
          if (effectivePide > entry.maxPide) {
            entry.maxPide = effectivePide;
          }
          entry.occurrences.push({
            day: dayKey,
            line: lineKey,
            rowNumber: r.rowNumber,
            reportado: effectiveRep,
            capturado: effectiveCap,
            capturadoEn: (r.capturadoEn || '').trim(),
            pide: effectivePide,
            isTeamSpirit: rowIsTS,
          });
        }
      }
    }

    const statusByPO = new Map<string, POValidationStatusF>();
    const activeDayAlerts: POValidationStatusF[] = [];

    poMap.forEach((entry, po) => {
      const countByDay = new Map<DiaSemana, number>();
      for (const occ of entry.occurrences) {
        countByDay.set(occ.day, (countByDay.get(occ.day) || 0) + 1);
      }

      const sameDayDuplicateDays: DiaSemana[] = [];
      countByDay.forEach((cnt, d) => {
        if (cnt > 1) sameDayDuplicateDays.push(d);
      });

      const isSameDayDuplicateInActiveDay =
        !entry.isSharedPO && !entry.isTeamSpirit && (countByDay.get(selectedDay) || 0) > 1;

      const isOverPide =
        !entry.isTeamSpirit && entry.maxPide > 0 && entry.totalReportadoWeek > entry.maxPide;
      const excessAmount = isOverPide
        ? roundCleanF(entry.totalReportadoWeek - entry.maxPide)
        : 0;

      const isMultiDayValidPartial =
        !entry.isTeamSpirit &&
        !entry.isSharedPO &&
        entry.occurrences.length > 1 &&
        sameDayDuplicateDays.length === 0 &&
        !isOverPide;

      const capByModule = new Map<string, number>();
      const activeDayOccs = entry.occurrences.filter((o) => o.day === selectedDay);
      for (const occ of activeDayOccs) {
        capByModule.set(
          occ.line,
          roundCleanF((capByModule.get(occ.line) || 0) + occ.capturado)
        );
        if (occ.capturadoEn) {
          const normCap = normalizeModuleCodeF(occ.capturadoEn);
          if (normCap && normCap !== occ.line && !capByModule.has(normCap)) {
            capByModule.set(normCap, 0);
          }
        }
      }
      const activeDayCapturedBreakdown: { label: string; qty: number }[] = [];
      capByModule.forEach((qty, label) => {
        activeDayCapturedBreakdown.push({ label, qty });
      });

      const status: POValidationStatusF = {
        po,
        totalReportadoWeek: entry.totalReportadoWeek,
        maxPide: entry.maxPide,
        occurrences: entry.occurrences,
        activeDayCapturedBreakdown,
        sameDayDuplicateDays,
        isSameDayDuplicateInActiveDay,
        isTeamSpirit: entry.isTeamSpirit,
        isSharedPO: entry.isSharedPO,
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

    const moduleMismatchAlerts: ModuleMismatchAlertF[] = [];
    const alertCountByLine: Record<string, number> = {};

    for (const lineKey of LINEAS_CUADRE_F) {
      let count = 0;
      const blk = linesData[lineKey];
      if (blk) {
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${selectedDay}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;

          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effectiveRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;

          const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
          const hasDupOrExcess = Boolean(
            st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
          );

          const rowIsSharedComment =
            detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
          const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
          const hasModuleMismatch = Boolean(
            !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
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

  const effectiveSumReportadoByLine = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = linesData[lineKey];
      if (!blk) {
        sums[lineKey] = 0;
        continue;
      }
      let total = 0;
      for (const r of blk.rows) {
        const repKey = `${selectedDay}_${lineKey}_${r.rowNumber}_reportado`;
        const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;
        const effRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;
        if (!parsePriorWeekCaptureF(effCom).isPrior) {
          total += effRep;
        }
      }
      sums[lineKey] = roundCleanF(total);
    }
    return sums;
  }, [linesData, draftCells, selectedDay]);

  const dayTotals = useMemo(() => {
    let reportado = 0;
    let pide = 0;
    let capturado = 0;
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = linesData[lineKey];
      if (!blk) continue;
      reportado += effectiveSumReportadoByLine[lineKey] || 0;
      pide += Number(blk.sumPide) || 0;
      capturado += blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);
    }
    const cleanRep = roundCleanF(reportado);
    const cleanPide = roundCleanF(pide);
    const cleanCap = roundCleanF(capturado);
    return {
      reportado: cleanRep,
      pide: cleanPide,
      capturado: cleanCap,
      diferencia: roundCleanF(cleanCap - cleanRep),
    };
  }, [linesData, effectiveSumReportadoByLine]);

  const currentLineBlock = linesData[selectedLine];
  const isGlobalSearchActive = searchTerm.trim().length > 0;

  const visibleLineRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    if (q) {
      const matches: (CuadreFLineRow & { moduleKey: LineaCuadreF })[] = [];
      for (const lineKey of LINEAS_CUADRE_F) {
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

  const hiddenCountTotal = totalOrdersCount - visibleOrdersCount;

  const filteredSummaryRows = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    if (!q) return summaryRows;
    return summaryRows.filter((rowVals, rIdx) => {
      if (rIdx < 2) return true;
      return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
    });
  }, [summaryRows, summarySearchTerm]);

  const showRevColumns = !isGlobalSearchActive && selectedLine === 'CELDA 1';
  const showFalditasColumn = !isGlobalSearchActive && selectedLine === 'CELDA 2';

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
    <div className="space-y-4 pb-12">
      <style>{`
        @keyframes cuadreLedFrameCycle {
          0%, 100% {
            border-color: #ef4444;
            box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.35), 0 0 28px rgba(239, 68, 68, 0.55);
          }
          25% {
            border-color: #22c55e;
            box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.35), 0 0 28px rgba(34, 197, 94, 0.55);
          }
          50% {
            border-color: #eab308;
            box-shadow: 0 0 0 3px rgba(234, 179, 8, 0.35), 0 0 28px rgba(234, 179, 8, 0.55);
          }
          75% {
            border-color: #f97316;
            box-shadow: 0 0 0 3px rgba(249, 115, 22, 0.35), 0 0 28px rgba(249, 115, 22, 0.55);
          }
        }
        .cuadre-led-frame {
          border-width: 4px;
          border-style: solid;
          animation: cuadreLedFrameCycle 4.8s linear infinite;
        }
      `}</style>

      {/* Encabezado Principal + Herramientas de Control de Producción */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#ff007f]/15 border border-[#ff007f]/40 text-[#ff007f]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>CUADRE F (6.1) • CONTROL DE PRODUCCIÓN</span>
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

          <div className="flex flex-wrap items-center gap-2">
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
                  loadSupervisorSheet(selectedLine, selectedFileId, false);
                } else if (activeView === 'MODO_CUADRE') {
                  loadWeekData(selectedFileId, false);
                  loadAllSupervisorSheetsForCuadre(selectedFileId, true);
                } else {
                  loadSummaryTab(activeView, selectedFileId);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingDay || loadingSummary || loadingSupervisor || loadingAllSupervisors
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

      {/* Selector de Módulo / Pestaña Principal del Libro + Botón Modo Cuadre */}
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
          <span>Captura Diaria (7 Módulos)</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveView((prev) => (prev === 'MODO_CUADRE' ? 'DIAS_LINEAS' : 'MODO_CUADRE'))
          }
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer ${
            activeView === 'MODO_CUADRE'
              ? 'bg-white text-slate-950 border-2 border-emerald-500 shadow-[0_0_18px_rgba(34,197,94,0.45)]'
              : 'bg-gradient-to-r from-rose-500/20 via-amber-500/20 to-emerald-500/20 text-white border border-amber-400/50 hover:border-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
          <span>Modo Cuadre</span>
          {modoCuadreData.grandTotalOrders > 0 && (
            <span
              className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-black ${
                activeView === 'MODO_CUADRE'
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {modoCuadreData.grandTotalOrders}
            </span>
          )}
        </button>

        {VISTAS_RESUMEN_F.map((vista) => (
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

      {/* VISTA ESPECIAL: MODO CUADRE (MODO CLARO GOOGLE SHEETS + BORDE LED ANIMADO) */}
      {activeView === 'MODO_CUADRE' && (
        <div className="cuadre-led-frame rounded-2xl bg-white text-slate-950 p-4 md:p-6 space-y-5 transition-all">
          {/* Encabezado Modo Cuadre estilo Google Sheets */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-300 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-600 text-white shadow-sm">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-black uppercase tracking-tight text-slate-950">
                    MODO CUADRE SEMANAL • SEGUIMIENTO DE ÓRDENES FALTANTES
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-900 text-white font-mono text-[11px] font-black">
                    LUNES A SÁBADO
                  </span>
                  {(loadingDay || loadingAllSupervisors) && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-400 text-[11px] font-bold">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      Sincronizando módulos...
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700 font-medium mt-0.5">
                  Unión automática de Captura Diaria y Hoja del Supervisor • Agrupado por{' '}
                  <strong className="text-slate-950">Módulo</strong> y dividido por{' '}
                  <strong className="text-slate-950">Día Reportado</strong> • Edición sincronizada en
                  vivo
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  loadWeekData(selectedFileId, false);
                  loadAllSupervisorSheetsForCuadre(selectedFileId, true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-black text-xs transition-all cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingDay || loadingAllSupervisors ? 'animate-spin text-emerald-700' : ''
                  }`}
                />
                <span>Sincronizar Todo</span>
              </button>

              <button
                type="button"
                onClick={executeNativePrintModoCuadre}
                disabled={filteredModoCuadreModules.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs transition-all cursor-pointer disabled:opacity-40"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Modo Cuadre</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('DIAS_LINEAS')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs transition-all cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Salir de Modo Cuadre</span>
              </button>
            </div>
          </div>

          {/* KPIs Resumen Semanal en Alto Contraste */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5">
              <div className="text-[11px] font-black uppercase text-slate-600">
                Órdenes Faltantes (Semana)
              </div>
              <div className="text-2xl font-black font-mono text-slate-950 mt-1">
                {modoCuadreData.grandTotalOrders.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5">
              <div className="text-[11px] font-black uppercase text-slate-600">
                Total Reportado Acumulado
              </div>
              <div className="text-2xl font-black font-mono text-blue-800 mt-1">
                {modoCuadreData.grandTotalReportado.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5">
              <div className="text-[11px] font-black uppercase text-slate-600">
                Ya Capturado en estas Órdenes
              </div>
              <div className="text-2xl font-black font-mono text-emerald-800 mt-1">
                {modoCuadreData.grandTotalCapturado.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5">
              <div className="text-[11px] font-black uppercase text-rose-800">
                Total Piezas Faltantes por Capturar
              </div>
              <div className="text-2xl font-black font-mono text-rose-700 mt-1">
                {modoCuadreData.grandTotalFalta.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Filtros por Módulo + Buscador Rápido */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 p-3 rounded-xl border border-slate-300">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-black uppercase text-slate-700 mr-1">
                Módulo:
              </span>
              <button
                type="button"
                onClick={() => setModoCuadreModuleFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                  modoCuadreModuleFilter === 'ALL'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-200'
                }`}
              >
                Todos ({modoCuadreData.grandTotalOrders})
              </button>
              {LINEAS_CUADRE_F.map((modKey) => {
                const mg = modoCuadreData.moduleGroups.find((m) => m.module === modKey);
                const count = mg ? mg.totalOrders : 0;
                return (
                  <button
                    key={modKey}
                    type="button"
                    onClick={() => setModoCuadreModuleFilter(modKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                      modoCuadreModuleFilter === modKey
                        ? 'bg-emerald-700 text-white border-emerald-800'
                        : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    <span>{modKey}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                        modoCuadreModuleFilter === modKey
                          ? 'bg-white text-emerald-900'
                          : count > 0
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar orden, estilo, día o nota..."
                value={modoCuadreSearchTerm}
                onChange={(e) => setModoCuadreSearchTerm(e.target.value)}
                className="pl-8 pr-7 py-1.5 rounded-lg bg-white border border-slate-400 focus:border-emerald-700 text-xs font-bold text-slate-950 placeholder-slate-500 outline-none w-64"
              />
              {modoCuadreSearchTerm && (
                <button
                  type="button"
                  onClick={() => setModoCuadreSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Tablas tipo Google Sheets Organizadas por Módulo y Divididas por Día Reportado */}
          {filteredModoCuadreModules.length === 0 ? (
            <div className="py-16 text-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 space-y-1">
              <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
              <div className="text-sm font-black text-slate-900">
                ¡Todo cuadrado o sin órdenes pendientes con el filtro actual!
              </div>
              <p className="text-xs text-slate-600">
                No hay órdenes faltantes por capturar en este criterio.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {filteredModoCuadreModules.map((mg) => (
                <div
                  key={mg.module}
                  className="rounded-xl border-2 border-slate-400 overflow-hidden shadow-sm bg-white"
                >
                  {/* Barra de Encabezado del Módulo */}
                  <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="px-3 py-1 rounded-md bg-emerald-500 text-slate-950 font-black text-xs uppercase tracking-wider">
                        MÓDULO: {mg.module}
                      </span>
                      <span className="text-xs font-bold text-slate-200">
                        {mg.totalOrders} orden(es) faltante(s) en la semana
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                      <span>
                        Reportado: <strong className="text-sky-300">{mg.totalReportado}</strong>
                      </span>
                      <span>
                        Capturado: <strong className="text-emerald-300">{mg.totalCapturado}</strong>
                      </span>
                      <span className="px-2.5 py-0.5 rounded bg-rose-600 text-white font-black">
                        Falta: {mg.totalFalta}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedLine(mg.module);
                          setActiveView('DIAS_LINEAS');
                        }}
                        className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-sans font-bold text-[11px] cursor-pointer"
                      >
                        Ir a {mg.module} →
                      </button>
                    </div>
                  </div>

                  {/* Tabla Cuadrícula Estilo Google Sheets */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse font-mono">
                      <thead>
                        <tr className="bg-slate-200 text-slate-900 border-b-2 border-slate-400 font-sans font-black uppercase text-[10px]">
                          <th className="py-2.5 px-2.5 border-r border-slate-300 text-center w-10">
                            #
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300">
                            Orden / Contrato
                          </th>
                          <th className="py-2.5 px-2.5 border-r border-slate-300 text-center">
                            Origen
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300">Estilo</th>
                          <th className="py-2.5 px-2.5 border-r border-slate-300">Color</th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-right bg-blue-100/80 text-blue-950">
                            Total Reportado (Editable)
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-right">
                            Capturado
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300 text-right bg-rose-100/80 text-rose-950">
                            Falta por Capturar
                          </th>
                          <th className="py-2.5 px-3 border-r border-slate-300">
                            Días Reportados / Fila
                          </th>
                          <th className="py-2.5 px-3">Comentario / Seguimiento (Editable)</th>
                        </tr>
                      </thead>

                      <tbody>
                        {mg.dayGroups.map((dg) => (
                          <React.Fragment key={dg.dayKey}>
                            {/* División por Día Reportado */}
                            <tr className="bg-amber-100 border-y-2 border-amber-400">
                              <td colSpan={10} className="py-2 px-3.5 font-sans">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <Calendar className="w-3.5 h-3.5 text-amber-800" />
                                    <span className="font-black text-xs uppercase text-slate-950 tracking-wide">
                                      {dg.dayLabel}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                                      {dg.orders.length} orden(es)
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-3 font-mono text-[11px] font-black text-slate-900">
                                    <span>Reportado Día: {dg.totalReportado}</span>
                                    <span className="text-rose-800">
                                      Falta Día: {dg.totalFalta}
                                    </span>
                                  </div>
                                </div>
                              </td>
                            </tr>

                            {/* Filas de Órdenes Faltantes de ese Día */}
                            {dg.orders.map((orderItem, idx) => {
                              const primaryOcc = orderItem.occurrences[0];
                              const hasSingleOcc = orderItem.occurrences.length === 1;

                              const singleRepKey = primaryOcc
                                ? `${primaryOcc.day}_${primaryOcc.line}_${primaryOcc.rowNumber}_reportado`
                                : '';
                              const singleComKey = primaryOcc
                                ? `${primaryOcc.day}_${primaryOcc.line}_${primaryOcc.rowNumber}_comentario`
                                : '';

                              const singleRepVal =
                                primaryOcc && draftCells[singleRepKey] !== undefined
                                  ? draftCells[singleRepKey]
                                  : primaryOcc
                                  ? String(primaryOcc.reportado)
                                  : String(orderItem.totalReportado);

                              const singleComVal =
                                primaryOcc && draftCells[singleComKey] !== undefined
                                  ? draftCells[singleComKey]
                                  : primaryOcc
                                  ? primaryOcc.comentario
                                  : orderItem.combinedComentarios;

                              return (
                                <tr
                                  key={orderItem.key}
                                  className="border-b border-slate-300 hover:bg-emerald-50/70 transition-colors bg-white text-slate-950"
                                >
                                  <td className="py-2 px-2.5 border-r border-slate-300 text-center font-bold text-slate-600">
                                    {idx + 1}
                                  </td>

                                  <td className="py-2 px-3 border-r border-slate-300">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-black text-sm text-slate-950">
                                        {orderItem.orden}
                                      </span>
                                      {orderItem.reportCount > 1 && (
                                        <span
                                          title={`Reportado ${orderItem.reportCount} veces en la semana — Suma total: ${orderItem.totalReportado}`}
                                          className="px-1.5 py-0.5 rounded bg-blue-700 text-white font-sans font-black text-[10px]"
                                        >
                                          x{orderItem.reportCount} SUMA
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-2 px-2.5 border-r border-slate-300 text-center font-sans">
                                    {orderItem.sourceType === 'AMBAS' ? (
                                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-950 border border-emerald-400 font-black text-[10px]">
                                        Captura + Sup.
                                      </span>
                                    ) : orderItem.sourceType === 'SUPERVISOR' ? (
                                      <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-950 border border-purple-400 font-black text-[10px]">
                                        Hoja Sup.
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-300 font-bold text-[10px]">
                                        Captura
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-2 px-3 border-r border-slate-300 font-bold text-slate-900">
                                    {orderItem.estilo || '—'}
                                  </td>

                                  <td className="py-2 px-2.5 border-r border-slate-300 text-slate-800 font-semibold">
                                    {orderItem.color || '—'}
                                  </td>

                                  {/* Columna Total Reportado (Editable y Sincronizada) */}
                                  <td className="py-2 px-3 border-r border-slate-300 text-right bg-blue-50/60">
                                    {hasSingleOcc && primaryOcc && !isReadOnlyBackup ? (
                                      <input
                                        type="number"
                                        value={singleRepVal}
                                        onChange={(e) =>
                                          setDraftCells((prev) => ({
                                            ...prev,
                                            [singleRepKey]: e.target.value,
                                          }))
                                        }
                                        onBlur={(e) => {
                                          const val = e.target.value;
                                          setDraftCells((prev) => {
                                            const next = { ...prev };
                                            delete next[singleRepKey];
                                            return next;
                                          });
                                          commitCellChange(
                                            primaryOcc.rowRef,
                                            'reportado',
                                            val,
                                            primaryOcc.line,
                                            primaryOcc.day
                                          );
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            (e.target as HTMLInputElement).blur();
                                          }
                                        }}
                                        className="w-20 px-2 py-1 text-right rounded border border-blue-400 focus:border-blue-700 bg-white text-blue-950 font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      />
                                    ) : orderItem.occurrences.length > 1 ? (
                                      <div className="space-y-1">
                                        <div className="font-black text-sm text-blue-900">
                                          {orderItem.totalReportado.toLocaleString()}
                                        </div>
                                        {!isReadOnlyBackup && (
                                          <div className="flex flex-col items-end gap-1">
                                            {orderItem.occurrences.map((occ) => {
                                              const occRepKey = `${occ.day}_${occ.line}_${occ.rowNumber}_reportado`;
                                              const occVal =
                                                draftCells[occRepKey] !== undefined
                                                  ? draftCells[occRepKey]
                                                  : String(occ.reportado);
                                              return (
                                                <div
                                                  key={occRepKey}
                                                  className="inline-flex items-center gap-1 text-[10px]"
                                                >
                                                  <span className="text-slate-600 font-bold">
                                                    {occ.day.slice(0, 3)} #{occ.rowNumber}:
                                                  </span>
                                                  <input
                                                    type="number"
                                                    value={occVal}
                                                    onChange={(e) =>
                                                      setDraftCells((prev) => ({
                                                        ...prev,
                                                        [occRepKey]: e.target.value,
                                                      }))
                                                    }
                                                    onBlur={(e) => {
                                                      const val = e.target.value;
                                                      setDraftCells((prev) => {
                                                        const next = { ...prev };
                                                        delete next[occRepKey];
                                                        return next;
                                                      });
                                                      commitCellChange(
                                                        occ.rowRef,
                                                        'reportado',
                                                        val,
                                                        occ.line,
                                                        occ.day
                                                      );
                                                    }}
                                                    onKeyDown={(e) => {
                                                      if (e.key === 'Enter') {
                                                        (e.target as HTMLInputElement).blur();
                                                      }
                                                    }}
                                                    className="w-14 px-1.5 py-0.5 text-right rounded border border-slate-400 bg-white text-slate-950 font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                  />
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="font-black text-blue-950">
                                        {orderItem.totalReportado.toLocaleString()}
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-2 px-3 border-r border-slate-300 text-right font-bold text-emerald-800">
                                    {orderItem.totalCapturado.toLocaleString()}
                                  </td>

                                  <td className="py-2 px-3 border-r border-slate-300 text-right bg-rose-50/70">
                                    <span className="inline-block px-2 py-0.5 rounded bg-rose-600 text-white font-black">
                                      {orderItem.faltaPorCapturar.toLocaleString()}
                                    </span>
                                  </td>

                                  {/* Días Reportados + Acceso rápido a la fila */}
                                  <td className="py-2 px-3 border-r border-slate-300 font-sans">
                                    {orderItem.occurrences.length > 0 ? (
                                      <div className="flex flex-wrap items-center gap-1">
                                        {orderItem.occurrences.map((occ) => (
                                          <button
                                            key={`${occ.day}_${occ.rowNumber}`}
                                            type="button"
                                            onClick={() => {
                                              setSelectedDay(occ.day);
                                              setSelectedLine(occ.line);
                                              setModuleSubMode('CAPTURA');
                                              setActiveView('DIAS_LINEAS');
                                            }}
                                            title={`Ir a ${occ.day} • ${occ.line} Fila #${occ.rowNumber}`}
                                            className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-900 text-slate-900 hover:text-white border border-slate-300 font-mono font-bold text-[10px] transition-colors cursor-pointer"
                                          >
                                            {occ.day.slice(0, 3)} #{occ.rowNumber} ({occ.reportado})
                                          </button>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-[11px] font-bold text-purple-900">
                                        Hoja {SUPERVISOR_TAB_BY_LINE_F[orderItem.module]} (PC:{' '}
                                        {orderItem.supervisorPc})
                                      </span>
                                    )}
                                  </td>

                                  {/* Comentario / Seguimiento (Editable y Sincronizado) */}
                                  <td className="py-2 px-3 font-sans">
                                    {primaryOcc && !isReadOnlyBackup ? (
                                      <input
                                        type="text"
                                        value={singleComVal}
                                        placeholder="Escribir nota de seguimiento..."
                                        onChange={(e) =>
                                          setDraftCells((prev) => ({
                                            ...prev,
                                            [singleComKey]: e.target.value,
                                          }))
                                        }
                                        onBlur={(e) => {
                                          const val = e.target.value;
                                          setDraftCells((prev) => {
                                            const next = { ...prev };
                                            delete next[singleComKey];
                                            return next;
                                          });
                                          commitCellChange(
                                            primaryOcc.rowRef,
                                            'comentario',
                                            val,
                                            primaryOcc.line,
                                            primaryOcc.day
                                          );
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            (e.target as HTMLInputElement).blur();
                                          }
                                        }}
                                        className="w-full min-w-[180px] px-2.5 py-1 rounded border border-slate-400 focus:border-emerald-700 bg-white text-slate-950 font-semibold text-xs placeholder-slate-400 outline-none"
                                      />
                                    ) : (
                                      <span className="text-xs text-slate-800 font-semibold">
                                        {orderItem.combinedComentarios || '—'}
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VISTA 1: CAPTURA DIARIA POR DÍA Y LÍNEA */}
      {activeView === 'DIAS_LINEAS' && (
        <div className="space-y-4">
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
                          Excede cantidad pedida{alert.isSharedPO ? ' (PO Compartido)' : ''}:
                          Reportado{' '}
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

          {/* KPIs Consolidados del Día */}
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

          {/* Selector de Día + Buscador Global + Tabla de Captura / Auditoría Match */}
          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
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

              <div className="flex flex-wrap items-center gap-2">
                {!isGlobalSearchActive && moduleSubMode === 'CAPTURA' && (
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
                  onClick={() => setIsPrintModalOpen(true)}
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

            {/* Pestañas de los 7 Módulos + Sub-pestaña Captura vs Auditoría Match */}
            {!isGlobalSearchActive ? (
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
                      <Layers className="w-3.5 h-3.5 text-[#39ff14]" />
                      <span>Módulo:</span>
                    </div>

                    {LINEAS_CUADRE_F.map((lineKey) => {
                      const blk = linesData[lineKey];
                      const totalCap = blk
                        ? roundCleanF(
                            blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
                          )
                        : 0;
                      const totalRep = effectiveSumReportadoByLine[lineKey] || 0;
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
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[9px] font-black">
                              {lineAlertCount} REV
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Barra de Gestión de Filas (solo visible en modo Captura) */}
                  {!isReadOnlyBackup && moduleSubMode === 'CAPTURA' && (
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

                {/* Sub-pestaña debajo de Módulo para alternar entre Captura y Auditoría/Match */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1017] p-1.5 rounded-xl border border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setModuleSubMode('CAPTURA')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'CAPTURA'
                          ? 'bg-[#00f2fe] text-[#0b0e14]'
                          : 'text-gray-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Captura Diaria ({selectedLine})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModuleSubMode('MATCH')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'MATCH'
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
                    Módulo activo: <strong className="text-[#00f2fe]">{selectedLine}</strong> (Hoja{' '}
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
              </div>
            )}

            {/* SUB-VISTA A: TABLA RÁPIDA DE CAPTURA DIARIA */}
            {(isGlobalSearchActive || moduleSubMode === 'CAPTURA') && (
              <div className="overflow-x-auto max-h-[52vh] custom-scrollbar border border-white/10 rounded-xl">
                {loadingDay ? (
                  <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                    <span>Cargando datos de Cuadre F...</span>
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
                            />
                          </th>
                        )}
                        <th className="py-3 px-2.5 text-center w-14">Fila</th>
                        <th className="py-3 px-3">Reportado En</th>
                        <th className="py-3 px-3 text-amber-300">Capturado En (PO_NS)</th>
                        <th className="py-3 px-3 text-[#00f2fe]">Orden</th>
                        <th className="py-3 px-3">Estilo</th>
                        <th className="py-3 px-3">Color</th>
                        <th className="py-3 px-3 text-right text-emerald-400">Reportado</th>
                        <th className="py-3 px-3 text-right">Pide</th>
                        <th className="py-3 px-3 text-right">Capturado</th>
                        {showRevColumns && (
                          <>
                            <th className="py-3 px-2.5 text-right text-cyan-300">REV</th>
                            <th className="py-3 px-2.5 text-right text-cyan-300">FB. REV.</th>
                          </>
                        )}
                        {showFalditasColumn && (
                          <th className="py-3 px-2.5 text-right text-pink-300">FALDITAS</th>
                        )}
                        <th className="py-3 px-3 text-purple-300">Comentario</th>
                        {!isGlobalSearchActive && !isReadOnlyBackup && (
                          <th className="py-3 px-2 text-center w-28">Insertar / Borrar</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {visibleLineRows.length === 0 ? (
                        <tr>
                          <td colSpan={15} className="py-12 text-center text-xs text-gray-500">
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
                          const revKey = `${selectedDay}_${rowModule}_${row.rowNumber}_rev`;
                          const fbRevKey = `${selectedDay}_${rowModule}_${row.rowNumber}_fbRev`;
                          const falditasKey = `${selectedDay}_${rowModule}_${row.rowNumber}_falditas`;
                          const comKey = `${selectedDay}_${rowModule}_${row.rowNumber}_comentario`;

                          const ordenDisplay =
                            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                          const repDisplay =
                            draftCells[repKey] !== undefined
                              ? draftCells[repKey]
                              : row.reportado === 0 && row.orden === ''
                              ? ''
                              : String(row.reportado);
                          const revDisplay =
                            draftCells[revKey] !== undefined
                              ? draftCells[revKey]
                              : row.rev === 0
                              ? ''
                              : String(row.rev);
                          const fbRevDisplay =
                            draftCells[fbRevKey] !== undefined
                              ? draftCells[fbRevKey]
                              : row.fbRev === 0
                              ? ''
                              : String(row.fbRev);
                          const falditasDisplay =
                            draftCells[falditasKey] !== undefined
                              ? draftCells[falditasKey]
                              : row.falditas === 0
                              ? ''
                              : String(row.falditas);
                          const comDisplay =
                            draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                          const priorWeekInfo = parsePriorWeekCaptureF(comDisplay);
                          const normalizedOrden = ordenDisplay.trim().toUpperCase();
                          const poStatus = normalizedOrden
                            ? weeklyValidation.statusByPO.get(normalizedOrden)
                            : undefined;

                          const isRowTS = Boolean(
                            poStatus?.isTeamSpirit ||
                              detectsTeamSpiritF(ordenDisplay, comDisplay, row.estilo)
                          );
                          const isRowSharedPO = Boolean(
                            detectsSharedCommentF(comDisplay) || poStatus?.isSharedPO
                          );

                          const missingInContractsDb = Boolean(
                            normalizedOrden &&
                              !priorWeekInfo.isPrior &&
                              !isRowTS &&
                              Number(row.pide) === 0
                          );

                          const capturedNorm = row.capturadoEn
                            ? normalizeModuleCodeF(row.capturadoEn)
                            : '';
                          const hasModuleMismatch = Boolean(
                            !priorWeekInfo.isPrior &&
                              !isRowSharedPO &&
                              normalizedOrden &&
                              capturedNorm &&
                              capturedNorm !== rowModule
                          );

                          const hasRedAlert = Boolean(
                            !priorWeekInfo.isPrior &&
                              poStatus &&
                              (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                          );
                          const isValidMultiDayPartial = Boolean(
                            !priorWeekInfo.isPrior &&
                              poStatus &&
                              !hasRedAlert &&
                              !isRowTS &&
                              !isRowSharedPO &&
                              poStatus.isMultiDayValidPartial
                          );

                          const cuadraOk =
                            !priorWeekInfo.isPrior &&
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
                                priorWeekInfo.isPrior
                                  ? 'bg-purple-500/10 hover:bg-purple-500/15 border-l-4 border-l-purple-400'
                                  : hasRedAlert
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
                                  priorWeekInfo.isPrior
                                    ? 'text-purple-300 font-black'
                                    : hasRedAlert
                                    ? 'text-rose-300 font-black'
                                    : hasModuleMismatch
                                    ? 'text-amber-300 font-black'
                                    : 'text-gray-500'
                                }`}
                              >
                                #{row.rowNumber}
                              </td>

                              <td className="py-1.5 px-3 font-mono font-black">
                                <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/35 text-[#00f2fe] text-[10px]">
                                  {rowModule}
                                </span>
                              </td>

                              <td className="py-1.5 px-3 font-mono font-bold">
                                {priorWeekInfo.isPrior ? (
                                  <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/50 text-purple-200 text-[10px] font-black whitespace-nowrap">
                                    Semana Anterior
                                  </span>
                                ) : isRowSharedPO &&
                                  poStatus &&
                                  poStatus.activeDayCapturedBreakdown.length > 0 ? (
                                  <div className="inline-flex flex-wrap items-center gap-1">
                                    {poStatus.activeDayCapturedBreakdown.map((item) => (
                                      <span
                                        key={item.label}
                                        className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[10px] font-black whitespace-nowrap"
                                      >
                                        {item.label}: {item.qty}
                                      </span>
                                    ))}
                                  </div>
                                ) : row.capturadoEn ? (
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
                                      <span className="text-[9px] font-black uppercase text-amber-300 whitespace-nowrap">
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
                                      priorWeekInfo.isPrior
                                        ? 'bg-purple-950/60 border-purple-400/60 text-purple-200'
                                        : hasRedAlert
                                        ? 'bg-rose-950/80 border-rose-500 text-rose-200 focus:border-rose-400'
                                        : hasModuleMismatch
                                        ? 'bg-amber-950/60 border-amber-400 text-amber-200'
                                        : 'bg-[#0d1017]/80 border-white/10 focus:border-[#00f2fe] text-[#00f2fe]'
                                    }`}
                                  />

                                  {priorWeekInfo.isPrior && (
                                    <span
                                      title="No se suma al total de esta semana porque fue capturado en una semana anterior"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/25 border border-purple-400/60 text-purple-200 text-[9px] font-black uppercase shrink-0 whitespace-nowrap"
                                    >
                                      <span>{priorWeekInfo.badgeText}</span>
                                    </span>
                                  )}

                                  {hasRedAlert && poStatus && (
                                    <span
                                      title={poStatus.occurrences
                                        .map((o) => `${o.day} (${o.line} #${o.rowNumber}: ${o.reportado})`)
                                        .join(' + ')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase shrink-0"
                                    >
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>
                                        {poStatus.isOverPide
                                          ? `Exceso (${poStatus.totalReportadoWeek}/${poStatus.maxPide})`
                                          : `Repetido en ${selectedDay}`}
                                      </span>
                                    </span>
                                  )}

                                  {!priorWeekInfo.isPrior && !hasRedAlert && isRowTS && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/50 text-sky-300 text-[9px] font-black uppercase shrink-0">
                                      <span>Team Spirit</span>
                                    </span>
                                  )}

                                  {!priorWeekInfo.isPrior &&
                                    !hasRedAlert &&
                                    !isRowTS &&
                                    isRowSharedPO && (
                                      <span
                                        title={
                                          poStatus
                                            ? `PO Compartido (${poStatus.occurrences
                                                .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado}]`)
                                                .join(' + ')}) = ${poStatus.totalReportadoWeek}/${poStatus.maxPide}`
                                            : 'PO Compartido'
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/50 text-indigo-300 text-[9px] font-black uppercase shrink-0"
                                      >
                                        <span>
                                          PO Compartido
                                          {poStatus && poStatus.maxPide > 0
                                            ? ` (${poStatus.totalReportadoWeek}/${poStatus.maxPide})`
                                            : ''}
                                        </span>
                                      </span>
                                    )}

                                  {isValidMultiDayPartial && poStatus && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-black uppercase shrink-0">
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
                                  title={
                                    priorWeekInfo.isPrior
                                      ? 'Excluido de la suma de esta semana (capturado en semana anterior)'
                                      : undefined
                                  }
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
                                  className={`w-20 px-2 py-1 text-right rounded-lg border font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                    priorWeekInfo.isPrior
                                      ? 'bg-purple-950/40 border-purple-400/50 text-purple-300 line-through opacity-75'
                                      : 'bg-[#0d1017]/80 border-white/10 focus:border-emerald-400 text-emerald-300'
                                  }`}
                                />
                              </td>

                              <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                                {missingInContractsDb ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase whitespace-nowrap">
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

                              {showRevColumns && (
                                <>
                                  <td className="py-1.5 px-2.5 text-right font-mono">
                                    <input
                                      type="number"
                                      disabled={isReadOnlyBackup}
                                      value={revDisplay}
                                      placeholder="0"
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [revKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[revKey];
                                          return next;
                                        });
                                        commitCellChange(row, 'rev', val, rowModule);
                                      }}
                                      className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-cyan-400 text-cyan-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">
                                    <input
                                      type="number"
                                      disabled={isReadOnlyBackup}
                                      value={fbRevDisplay}
                                      placeholder="0"
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [fbRevKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[fbRevKey];
                                          return next;
                                        });
                                        commitCellChange(row, 'fbRev', val, rowModule);
                                      }}
                                      className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-cyan-400 text-cyan-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </td>
                                </>
                              )}

                              {showFalditasColumn && (
                                <td className="py-1.5 px-2.5 text-right font-mono">
                                  <input
                                    type="number"
                                    disabled={isReadOnlyBackup}
                                    value={falditasDisplay}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setDraftCells((prev) => ({
                                        ...prev,
                                        [falditasKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={(e) => {
                                      const val = e.target.value;
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[falditasKey];
                                        return next;
                                      });
                                      commitCellChange(row, 'falditas', val, rowModule);
                                    }}
                                    className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-pink-400 text-pink-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                              )}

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
                                  className="w-36 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-purple-400 text-gray-200 text-[11px] placeholder-gray-600 outline-none"
                                />
                              </td>

                              {!isGlobalSearchActive && !isReadOnlyBackup && (
                                <td className="py-1.5 px-2 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleInsertRows(row.rowNumber, 'above', 1)}
                                      title={`Insertar 1 fila ARRIBA de #${row.rowNumber}`}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-[#00f2fe]/20 text-gray-400 hover:text-[#00f2fe] text-[9px] font-black cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <ArrowUp className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleInsertRows(row.rowNumber, 'below', 1)}
                                      title={`Insertar 1 fila ABAJO de #${row.rowNumber}`}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-emerald-500/20 text-gray-400 hover:text-emerald-300 text-[9px] font-black cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <ArrowDown className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleDeleteRows([row.rowNumber])}
                                      title={`Eliminar fila #${row.rowNumber}`}
                                      className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 cursor-pointer"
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
            )}

            {/* SUB-VISTA B: AUDITORÍA / MATCH (CAPTURADO EN NEWSOFT VS REPORTADO) */}
            {!isGlobalSearchActive && moduleSubMode === 'MATCH' && (
              <div className="space-y-4">
                {/* Panel de Filtros por Estado + Categoría + Selección Múltiple de Estilos + Imprimir */}
                <div className="bg-[#0d1017] p-3 rounded-xl border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {/* Filtros por Estado de Match */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMatchFilter('ALL')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          matchFilter === 'ALL'
                            ? 'bg-[#00f2fe] text-[#0b0e14]'
                            : 'bg-white/5 text-gray-300 hover:text-white'
                        }`}
                      >
                        Todos
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchFilter('MATCHED')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          matchFilter === 'MATCHED'
                            ? 'bg-emerald-500 text-black'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                        }`}
                      >
                        🟢 Reportado y Capturado
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchFilter('ONLY_CAPTURED')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          matchFilter === 'ONLY_CAPTURED'
                            ? 'bg-amber-400 text-black'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25'
                        }`}
                      >
                        🟡 Solo Capturado
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchFilter('ONLY_REPORTED')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                          matchFilter === 'ONLY_REPORTED'
                            ? 'bg-slate-200 text-black'
                            : 'bg-white/10 text-gray-200 border border-white/20 hover:bg-white/15'
                        }`}
                      >
                        ⚪ Falta por Capturar
                      </button>
                    </div>

                    {/* Buscador + Botón Imprimir Match */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Filtrar PO o Estilo en Match..."
                          value={matchSearchTerm}
                          onChange={(e) => setMatchSearchTerm(e.target.value)}
                          className="pl-8 pr-7 py-1.5 rounded-lg bg-[#12161f] border border-white/15 focus:border-[#00f2fe] text-xs text-white placeholder-gray-500 outline-none w-52"
                        />
                        {matchSearchTerm && (
                          <button
                            type="button"
                            onClick={() => setMatchSearchTerm('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={executeNativePrintMatch}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir Match</span>
                      </button>
                    </div>
                  </div>

                  {/* Fila 2: Filtros por Categoría (Personalizadas CTM, Sizing Packs, Stock, TS) */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-gray-400 mr-1">
                      <Filter className="w-3 h-3 text-[#00f2fe]" />
                      <span>Categoría:</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMatchCategoryFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        matchCategoryFilter === 'ALL'
                          ? 'bg-white text-black'
                          : 'bg-white/5 text-gray-300 hover:text-white'
                      }`}
                    >
                      Todas
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCategoryFilter('CUSTOM')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        matchCategoryFilter === 'CUSTOM'
                          ? 'bg-emerald-400 text-black'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                      }`}
                    >
                      Personalizadas (CTM)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCategoryFilter('SIZING_PACK')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        matchCategoryFilter === 'SIZING_PACK'
                          ? 'bg-purple-400 text-black'
                          : 'bg-purple-500/15 text-purple-300 border border-purple-500/35 hover:bg-purple-500/25'
                      }`}
                    >
                      Sizing Packs
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCategoryFilter('STOCK')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        matchCategoryFilter === 'STOCK'
                          ? 'bg-indigo-400 text-black'
                          : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/35 hover:bg-indigo-500/25'
                      }`}
                    >
                      Stock
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchCategoryFilter('TS')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                        matchCategoryFilter === 'TS'
                          ? 'bg-sky-400 text-black'
                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25'
                      }`}
                    >
                      TS (Team Spirit)
                    </button>
                  </div>

                  {/* Fila 3: Filtro Multi-Selección por Estilo */}
                  {availableMatchStyles.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
                      <span className="text-[10px] font-black uppercase text-gray-400 mr-1">
                        Estilos ({matchSelectedStyles.length > 0 ? `${matchSelectedStyles.length} sel.` : 'Todos'}):
                      </span>
                      {matchSelectedStyles.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMatchSelectedStyles([])}
                          className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-black cursor-pointer"
                        >
                          Limpiar ({matchSelectedStyles.length})
                        </button>
                      )}
                      {availableMatchStyles.map((st) => {
                        const active = matchSelectedStyles.includes(st);
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => toggleMatchStyle(st)}
                            className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-bold transition-all cursor-pointer border ${
                              active
                                ? 'bg-[#00f2fe] text-[#0b0e14] border-[#00f2fe] font-black'
                                : 'bg-[#12161f] text-gray-300 border-white/10 hover:border-white/30'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {loadingSupervisor ? (
                  <div className="py-12 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                    <span>Cargando tabla de Auditoría / Match de {supervisorTabName}...</span>
                  </div>
                ) : matchBlocks.length > 0 ? (
                  <div className="space-y-5">
                    {matchBlocks.map((blk) => {
                      const q = matchSearchTerm.trim().toLowerCase();

                      const filteredCap = blk.capturedRows.filter((item) => {
                        if (
                          q &&
                          !item.po.toLowerCase().includes(q) &&
                          !item.estilo.toLowerCase().includes(q) &&
                          !item.color.toLowerCase().includes(q)
                        ) {
                          return false;
                        }
                        if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
                        if (matchFilter === 'ONLY_CAPTURED' && item.status !== 'ONLY_CAPTURED') {
                          return false;
                        }
                        if (matchFilter === 'ONLY_REPORTED') return false;
                        if (
                          matchCategoryFilter !== 'ALL' &&
                          item.category !== matchCategoryFilter
                        ) {
                          return false;
                        }
                        if (
                          matchSelectedStyles.length > 0 &&
                          !matchSelectedStyles.includes(item.estilo.toUpperCase())
                        ) {
                          return false;
                        }
                        return true;
                      });

                      const filteredRep = blk.reportedRows.filter((item) => {
                        if (
                          q &&
                          !item.po.toLowerCase().includes(q) &&
                          !item.estilo.toLowerCase().includes(q)
                        ) {
                          return false;
                        }
                        if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
                        if (matchFilter === 'ONLY_REPORTED' && item.status !== 'ONLY_REPORTED') {
                          return false;
                        }
                        if (matchFilter === 'ONLY_CAPTURED') return false;
                        if (
                          matchCategoryFilter !== 'ALL' &&
                          item.category !== matchCategoryFilter
                        ) {
                          return false;
                        }
                        if (
                          matchSelectedStyles.length > 0 &&
                          !matchSelectedStyles.includes(item.estilo.toUpperCase())
                        ) {
                          return false;
                        }
                        return true;
                      });

                      return (
                        <div
                          key={blk.title}
                          className="rounded-2xl border border-white/15 bg-[#0d1017] p-4 space-y-3"
                        >
                          {/* Encabezado y KPIs del Bloque */}
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
                            <div className="flex items-center gap-2">
                              <span className="px-3 py-1 rounded-lg bg-blue-600/30 border border-blue-400/40 text-blue-200 font-black text-xs uppercase">
                                {blk.title}
                              </span>
                              <span className="text-[11px] font-mono text-gray-400">
                                Capturados: <strong className="text-white">{blk.capturedRows.length}</strong> • Reportados:{' '}
                                <strong className="text-white">{blk.reportedRows.length}</strong>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                              <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-gray-300">
                                Total Cap: <strong className="text-emerald-300">{blk.totalCapturado}</strong>
                              </span>
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                                Pers: <strong>{blk.personalizadas}</strong> ({blk.percent})
                              </span>
                              <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                                Stock: <strong>{blk.stock}</strong>
                              </span>
                              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                                Meta: <strong>{blk.meta}</strong> • Falta: <strong>{blk.falta}</strong>
                              </span>
                            </div>
                          </div>

                          {/* Dos Tablas Paralelas: CAPTURADO EN NEWSOFT vs REPORTADO */}
                          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                            {/* Tabla Izquierda: CAPTURADO EN NEWSOFT (7 cols) */}
                            <div className="xl:col-span-7 overflow-auto max-h-[50vh] custom-scrollbar rounded-xl border border-white/10">
                              <div className="bg-blue-800/60 text-white font-black uppercase text-[11px] px-3 py-1.5 text-center tracking-wider">
                                CAPTURADO EN NEWSOFT ({filteredCap.length})
                              </div>
                              <table className="w-full text-center text-xs font-mono border-collapse">
                                <thead className="sticky top-0 bg-[#161c28] text-[10px] text-gray-300 uppercase">
                                  <tr className="border-b border-white/10">
                                    <th className="py-2 px-2 w-12">TS</th>
                                    <th className="py-2 px-2.5">PO CAPTURADO</th>
                                    <th className="py-2 px-2.5">ESTILO</th>
                                    <th className="py-2 px-2.5">COLOR</th>
                                    <th className="py-2 px-2.5 text-right"># CAPTURADO</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                  {filteredCap.length === 0 ? (
                                    <tr>
                                      <td colSpan={5} className="py-8 text-gray-500 text-xs">
                                        Sin registros con el filtro seleccionado.
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredCap.map((c) => {
                                      const isMatched = c.status === 'MATCHED';
                                      return (
                                        <tr
                                          key={c.id}
                                          className={
                                            isMatched
                                              ? 'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/25'
                                              : 'bg-amber-500/20 text-amber-100 hover:bg-amber-500/25'
                                          }
                                        >
                                          <td className="py-1.5 px-2 font-black">
                                            {c.ts ? (
                                              <span className="px-1.5 py-0.5 rounded bg-sky-500 text-black text-[9px]">
                                                {c.ts}
                                              </span>
                                            ) : (
                                              ''
                                            )}
                                          </td>
                                          <td className="py-1.5 px-2.5 font-black">{c.po}</td>
                                          <td className="py-1.5 px-2.5 font-bold">{c.estilo}</td>
                                          <td className="py-1.5 px-2.5">{c.color}</td>
                                          <td className="py-1.5 px-2.5 text-right font-black">
                                            {c.capturado}
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>

                            {/* Tabla Derecha: REPORTADO (5 cols) */}
                            <div className="xl:col-span-5 overflow-auto max-h-[50vh] custom-scrollbar rounded-xl border border-white/10">
                              <div className="bg-indigo-800/60 text-white font-black uppercase text-[11px] px-3 py-1.5 text-center tracking-wider">
                                REPORTADO POR SUPERVISOR ({filteredRep.length})
                              </div>
                              <table className="w-full text-center text-xs font-mono border-collapse">
                                <thead className="sticky top-0 bg-[#161c28] text-[10px] text-gray-300 uppercase">
                                  <tr className="border-b border-white/10">
                                    <th className="py-2 px-2.5">PO REPORTADO</th>
                                    <th className="py-2 px-2.5">ESTILO</th>
                                    <th className="py-2 px-2.5 text-right">QTY REPORTADA</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/5">
                                  {filteredRep.length === 0 ? (
                                    <tr>
                                      <td colSpan={3} className="py-8 text-gray-500 text-xs">
                                        Sin registros con el filtro seleccionado.
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredRep.map((r) => {
                                      const isMatched = r.status === 'MATCHED';
                                      return (
                                        <tr
                                          key={r.id}
                                          className={
                                            isMatched
                                              ? 'bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/25'
                                              : 'bg-white/[0.04] text-gray-100 hover:bg-white/10'
                                          }
                                        >
                                          <td className="py-1.5 px-2.5 font-black">{r.po}</td>
                                          <td className="py-1.5 px-2.5 font-bold">{r.estilo}</td>
                                          <td className="py-1.5 px-2.5 text-right font-black">
                                            {r.qty}
                                          </td>
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-10 text-center text-xs text-gray-500">
                    No se encontraron datos de Match en {supervisorTabName}.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ================================================================= */}
          {/* VISTA NATIVA DE LA HOJA DEL SUPERVISOR (INCLUYE C1 y C2 PARALELO) */}
          {/* ================================================================= */}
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
                  onClick={() => setIsPrintModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir Hoja</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadSupervisorSheet(selectedLine, selectedFileId, false)}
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
                {/* 1. Resumen Semanal del Supervisor (Incluye S7:S16 TOTAL + REVERSIBLES) */}
                <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#0d1017]">
                  <div className="bg-blue-700/80 text-white text-center font-black uppercase text-xs py-1.5 tracking-wider border-b border-white/15">
                    {parsedSupervisor.subtitle} • {parsedSupervisor.title}
                    {parsedSupervisor.semana ? ` (Semana ${parsedSupervisor.semana})` : ''}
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

                        const lineAlmacenKey = sr.lineKey
                          ? getAlmacenKeyForLine(sr.lineKey)
                          : '';
                        const lineAlmacenVal = lineAlmacenKey
                          ? faltaAlmacenByLine[lineAlmacenKey] ?? ''
                          : '';

                        return (
                          <tr key={sr.id} className={rowCls}>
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

                {/* 2. Tablas Comparativas de Órdenes (Dos en paralelo para C1 y C2) */}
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

            {/* 3. Galería de Capturas de Pantalla Múltiples (Ctrl + V) */}
            <div
              tabIndex={0}
              onPaste={handlePasteScreenshot}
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
                    onChange={handleFileUploadScreenshot}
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
                      onClick={handleClearAllScreenshots}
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
                          onChange={(e) => updateScreenshotLabel(item.id, e.target.value)}
                          placeholder="Etiqueta (ej. CELDA 1, CELDA 2)..."
                          className="px-2.5 py-1 rounded-lg bg-[#0d1017] border border-white/15 focus:border-[#00f2fe] text-xs font-black uppercase text-[#00f2fe] outline-none flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => removeSingleScreenshot(item.id)}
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
          </div>
        </div>
      )}

      {/* VISTA 2: PESTAÑAS DE RESUMEN (RG, RG/DIA, VALIDACIÓN, ETC.) */}
      {activeView !== 'DIAS_LINEAS' && activeView !== 'MODO_CUADRE' && (
        <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 md:p-5 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide">
                  {activeView}
                </h3>
                <p className="text-[11px] text-gray-400">
                  {filteredSummaryRows.filter((r) => r.some((c) => String(c || '').trim() !== '')).length}{' '}
                  filas visibles • Vista nativa lista para impresión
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
                onClick={executeNativePrintSummaryTab}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir {activeView}</span>
              </button>

              <button
                type="button"
                onClick={() => loadSummaryTab(activeView, selectedFileId)}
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
            ) : filteredSummaryRows.length > 0 ? (
              <table className="w-full text-center text-xs border-collapse font-mono">
                <tbody>
                  {filteredSummaryRows.map((rowVals, rIdx) => {
                    const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
                    if (!hasContent) return null;
                    const isTotalRow = rowVals.some((cell) =>
                      String(cell || '').toUpperCase().includes('TOTAL')
                    );
                    return (
                      <tr
                        key={rIdx}
                        className={`border-b border-white/10 ${
                          isTotalRow ? 'bg-white/[0.05] font-black' : 'hover:bg-white/5'
                        }`}
                      >
                        {rowVals.map((cellVal, cIdx) => {
                          const bg = (summaryBg[rIdx]?.[cIdx] || '').toLowerCase();
                          const isGreen = bg === '#00ff00' || bg === '#d4edda' || bg === '#b7e1cd';
                          const isRed = bg === '#ff0000' || bg === '#f8d7da' || bg === '#f4cccc';
                          const isBlueHeader = bg === '#1155cc' || bg === '#1c4587' || rIdx < 2;

                          return (
                            <td
                              key={cIdx}
                              className={`py-2 px-2.5 border-r border-white/5 whitespace-nowrap ${
                                isBlueHeader
                                  ? 'bg-[#161c28] text-[#00f2fe] font-black uppercase text-[10px]'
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

      {/* MODAL DE IMPRESIÓN ESTILO INVENTARIO */}
      {isPrintModalOpen && parsedSupervisor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Printer className="w-4 h-4" /> IMPRIMIR HOJA SUPERVISOR: {supervisorTabName}
              </span>
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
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
                onClick={() => executeNativePrintSupervisor('filtered')}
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
                onClick={() => executeNativePrintSupervisor('all')}
                className="w-full p-3.5 rounded-xl bg-[#0d1017] hover:bg-white/5 border border-white/15 text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-white">
                    Todas las Órdenes de {supervisorTabName}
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
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cancelar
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
                <RotateCcw className="w-4 h-4" /> Confirmar Reinicio de Semana (Cuadre F)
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
              Google Drive, luego se restaurarán los días de <strong>Lunes a Sábado</strong> desde{' '}
              <strong>FORMATO 7.1</strong> y se vaciarán <strong>CAPTURA</strong> y{' '}
              <strong>PO_NS</strong>.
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
