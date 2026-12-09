export const CUADRE_M_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxEat8pLxn28Jlkq9gHIbw4ilGtXk51St54JuxThXOtA7ZmQ2501rsaQ0LO3vFyWsmI/exec';

export const MASTER_DB_APPS_SCRIPT_URL_M =
  'https://script.google.com/macros/s/AKfycbzIN0kQZWVPQbi8vq9vTJ5lLq9VLBq6ArC_daYSqMiDvQClFHdX4Qc5AslB3A-ghdlXqQ/exec';

export const MASTER_DB_LOCAL_CACHE_KEY_M = 'boombah_master_db_catalog_m_v1';

export const MASTER_CUADRE_M_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1R1-Cc4moIA6TSBDKP_vjONmO6fA51pNN5eQUSWgsNfo/edit?gid=460242429#gid=460242429';

export const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number];

export const LINEAS_PRODUCCION = ['CUSTOM', 'SP1', 'SP2', 'BB1', 'BB2', 'UBL3', 'UBL4'] as const;
export type LineaProduccion = (typeof LINEAS_PRODUCCION)[number];

export const SUPERVISOR_TAB_BY_LINE: Record<LineaProduccion, string> = {
  CUSTOM: 'CTM',
  SP1: 'SP1',
  SP2: 'SP2',
  BB1: 'BB1',
  BB2: 'BB2',
  UBL3: 'UBL3',
  UBL4: 'UBL4',
};

export const VISTAS_RESUMEN = [
  'VALIDACIÓN DE REPORTE SUPERVISOR',
  'RG/DIA',
  'RG',
  'IMPORTE DE META',
  'TABLAS REVISION CAPTURADO POR M',
  'VERIFICACION CAPTURA LINEA',
] as const;

export type VistaCuadreM =
  | 'DIAS_LINEAS'
  | 'MODO_CUADRE'
  | 'VALIDACIÓN DE REPORTE SUPERVISOR'
  | 'RG/DIA'
  | 'RG'
  | 'IMPORTE DE META'
  | 'TABLAS REVISION CAPTURADO POR M'
  | 'VERIFICACION CAPTURA LINEA';

export type SubModoLineaM = 'CAPTURA' | 'MATCH';
export type MatchFilterStateM = 'ALL' | 'MATCHED' | 'ONLY_CAPTURED' | 'ONLY_REPORTED';
export type MatchCategoryFilterM = 'ALL' | 'CUSTOM' | 'SIZING_PACK' | 'STOCK' | 'TS';

export interface MasterCatalogPayloadM {
  updatedAt?: number;
  contracts: Record<string, [string, string, number]>;
  poNsF?: Record<string, number[]>;
  poNsM: Record<string, number[]>;
}

export interface CuadreLineRow {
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

export interface CuadreLineBlock {
  key: LineaProduccion;
  label: string;
  isLegacyUbl4?: boolean;
  totalHeader: string;
  sumReportado: number;
  sumPide: number;
  sumCapturado: number;
  rows: CuadreLineRow[];
}

export interface BackupFileItem {
  id: string;
  name: string;
  shortLabel: string;
  url: string;
  updatedAt: string;
  timestamp: number;
}

export interface PendingCellMutation {
  fileId: string;
  day: DiaSemana;
  line: LineaProduccion;
  rowNumber: number;
  field: 'orden' | 'reportado' | 'comentario';
  value: string;
}

export interface POOccurrenceDetail {
  day: DiaSemana;
  line: LineaProduccion;
  rowNumber: number;
  reportado: number;
  capturado: number;
  capturadoEn: string;
  pide: number;
  isTeamSpirit: boolean;
}

export interface POValidationStatus {
  po: string;
  totalReportadoWeek: number;
  maxPide: number;
  occurrences: POOccurrenceDetail[];
  activeDayCapturedBreakdown: { label: string; qty: number }[];
  sameDayDuplicateDays: DiaSemana[];
  isSameDayDuplicateInActiveDay: boolean;
  isTeamSpirit: boolean;
  isSharedPO: boolean;
  isOverPide: boolean;
  isMultiDayValidPartial: boolean;
  excessAmount: number;
}

export interface ModuleMismatchAlert {
  po: string;
  rowNumber: number;
  reportedIn: LineaProduccion;
  capturedIn: string;
  reportado: number;
}

export interface SupervisorSheetData {
  sheetName: string;
  faltaAlmacen?: number;
  values: string[][];
  backgrounds: string[][];
  fontColors: string[][];
  fontWeights: string[][];
  merged: { row: number; col: number; numRows: number; numCols: number }[];
}

export interface ParsedSupervisorOrderRow {
  id: string;
  sheetRowIndex: number;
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

export interface ParsedSupervisorView {
  title: string;
  subtitle: string;
  semana: string;
  dayHeaders: { day: string; date: string }[];
  supervisorName: string;
  moduleNumber: string;
  supervisorDayPairs: { sup: number; ns: number }[];
  totalsRow: { sup: number; ns: number }[];
  prodTotalSup: number;
  prodTotalNs: number;
  diferencia: number;
  kpiBanner: string;
  orderRows: ParsedSupervisorOrderRow[];
}

export interface MatchCapturedItemM {
  id: string;
  ts: string;
  po: string;
  estilo: string;
  color: string;
  capturado: string;
  status: 'MATCHED' | 'ONLY_CAPTURED';
  category: Exclude<MatchCategoryFilterM, 'ALL'>;
}

export interface MatchReportedItemM {
  id: string;
  po: string;
  estilo: string;
  color: string;
  qty: string;
  status: 'MATCHED' | 'ONLY_REPORTED';
  category: Exclude<MatchCategoryFilterM, 'ALL'>;
}

export interface MatchBlockM {
  title: string;
  hasReportedStyleCol: boolean;
  totalCapturado: string;
  personalizadas: string;
  stock: string;
  meta: string;
  falta: string;
  percent: string;
  capturedRows: MatchCapturedItemM[];
  reportedRows: MatchReportedItemM[];
}

export interface ScreenshotItem {
  id: string;
  label: string;
  dataUrl: string;
}

export interface ModoCuadreOccurrenceM {
  day: DiaSemana;
  line: LineaProduccion;
  rowNumber: number;
  rowRef: CuadreLineRow;
  reportado: number;
  capturado: number;
  pide: number;
  capturadoEn: string;
  comentario: string;
  estilo: string;
  color: string;
}

export interface ModoCuadreConsolidatedOrderM {
  key: string;
  module: LineaProduccion;
  orden: string;
  estilo: string;
  color: string;
  primaryDay: DiaSemana | 'HOJA_SUPERVISOR';
  reportedDays: DiaSemana[];
  occurrences: ModoCuadreOccurrenceM[];
  reportCount: number;
  totalReportado: number;
  totalCapturado: number;
  maxPide: number;
  supervisorPc: number;
  supervisorEd: number;
  faltaPorCapturar: number;
  sourceType: 'REPORTE' | 'WIP' | 'REPORTE_WIP';
  capturadoEnList: string[];
  combinedComentarios: string;
  isTeamSpirit: boolean;
}

export interface ModoCuadreDayGroupM {
  dayKey: DiaSemana | 'HOJA_SUPERVISOR';
  dayLabel: string;
  orders: ModoCuadreConsolidatedOrderM[];
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

export interface ModoCuadreModuleGroupM {
  module: LineaProduccion;
  dayGroups: ModoCuadreDayGroupM[];
  totalOrders: number;
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

export const SCREENSHOT_STORAGE_PREFIX = 'boombah_cuadrem_sup_screenshots_v2_';
export const ALMACEN_STORAGE_PREFIX = 'boombah_cuadrem_falta_almacen_v1_';
export const MODO_CUADRE_READY_PREFIX_M = 'boombah_cuadrem_modo_ready_v1_';
export const MODO_CUADRE_EXCLUDED_PREFIX_M = 'boombah_cuadrem_modo_excluded_v1_';

export const PO_NS_M_COL_IDX_BY_LINE: Record<LineaProduccion, number> = {
  BB1: 0,    // Col J
  BB2: 1,    // Col K
  CUSTOM: 2, // Col L
  SP1: 3,    // Col M
  SP2: 4,    // Col N
  UBL3: 5,   // Col O
  UBL4: 6,   // Col P
};

export function evaluateMasterPoNsM(
  ordenUpper: string,
  lineKey: LineaProduccion,
  comentario: string,
  catalog: MasterCatalogPayloadM | null
): { capturadoEn: string; capturado: number; capturadoRealPoNs: number } {
  const comClean = String(comentario || '').trim().replace(/,/g, '');
  const extraComNum =
    comClean !== '' && !Number.isNaN(Number(comClean)) ? Number(comClean) : 0;

  if (!ordenUpper || !catalog || !catalog.poNsM) {
    return { capturadoEn: '', capturado: extraComNum, capturadoRealPoNs: 0 };
  }
  const arr = catalog.poNsM[ordenUpper];
  if (!arr) {
    return { capturadoEn: '', capturado: extraComNum, capturadoRealPoNs: 0 };
  }

  // Prioridad exacta IFS Cuadre M:
  // L(2)->CUSTOM, M(3)->SP1, N(4)->SP2, J(0)->BB1, K(1)->BB2, O(5)->UBL3, P(6)->UBL4
  let capEn = '';
  if ((arr[2] || 0) > 0) capEn = 'CUSTOM';
  else if ((arr[3] || 0) > 0) capEn = 'SP1';
  else if ((arr[4] || 0) > 0) capEn = 'SP2';
  else if ((arr[0] || 0) > 0) capEn = 'BB1';
  else if ((arr[1] || 0) > 0) capEn = 'BB2';
  else if ((arr[5] || 0) > 0) capEn = 'UBL3';
  else if ((arr[6] || 0) > 0) capEn = 'UBL4';

  const idx = PO_NS_M_COL_IDX_BY_LINE[lineKey] ?? 0;
  const valLinea = Number(arr[idx] || 0);
  return {
    capturadoEn: capEn,
    capturado: roundCleanM(valLinea + extraComNum),
    capturadoRealPoNs: roundCleanM(valLinea),
  };
}

export function buildModoCuadreOrderKeyM(moduleKey: LineaProduccion, orden: string): string {
  return `${moduleKey}::${orden.trim().toUpperCase()}`;
}

export function roundCleanM(num: number): number {
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function classifyBgColorM(hex: string): 'GREEN' | 'YELLOW' | 'WHITE' {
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

export function classifyOrderCategoryM(
  colorRaw: string,
  tsRaw: string,
  poRaw = '',
  estiloRaw = ''
): Exclude<MatchCategoryFilterM, 'ALL'> {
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

export function detectsTeamSpirit(orden: string, comentario: string, estilo: string): boolean {
  const combined = `${orden} ${comentario} ${estilo}`.toLowerCase();
  return /\bteam\s*spirit\b/.test(combined) || /\bts\b/.test(combined);
}

export function detectsSharedComment(comentario: string): boolean {
  const clean = String(comentario || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\bpo\s*compartido\b/.test(clean) || /\bcompartido\b/.test(clean);
}

export function parsePriorWeekCapture(comentario: string): { isPrior: boolean; badgeText: string } {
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

export function normalizeModuleCode(val: string): string {
  const clean = val.trim().toUpperCase();
  if (clean === 'CTM' || clean === 'CUSTOM') return 'CUSTOM';
  if (clean === 'SPUT 1' || clean === 'SPUT1' || clean === 'SP1') return 'SP1';
  if (clean === 'SPUT 2' || clean === 'SPUT2' || clean === 'SP2') return 'SP2';
  return clean;
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function callMasterDbWebAppM(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${MASTER_DB_APPS_SCRIPT_URL_M}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // Fallback JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_masterdb_m_cb_' + Math.round(100000 * Math.random());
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
      reject(new Error('No se pudo conectar con BOOMBAH_DB_MAESTRA_PRODUCCION.'));
    };
    document.body.appendChild(script);
  });
}

export async function callCuadreMGAS(params: Record<string, string>): Promise<any> {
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
