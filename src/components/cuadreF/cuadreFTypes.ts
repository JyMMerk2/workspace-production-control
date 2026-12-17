export const CUADRE_F_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwv25duzkoZzhFv1jFXm3IvWxvCCHp2Rien6ELGGh-phzWDXVOJon37SRQ2itdGPGLnew/exec';

export const MASTER_DB_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzIN0kQZWVPQbi8vq9vTJ5lLq9VLBq6ArC_daYSqMiDvQClFHdX4Qc5AslB3A-ghdlXqQ/exec';

export const MASTER_DB_LOCAL_CACHE_KEY = 'boombah_master_db_catalog_v1';

export const MASTER_CUADRE_F_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1pmkNCpBGeLZEgM2gq6XwLqQHrr0nb5QpA2gnFoArCAg/edit?gid=344777990#gid=344777990';

export const DIAS_SEMANA = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'] as const;
export type DiaSemana = (typeof DIAS_SEMANA)[number];

export const LINEAS_CUADRE_F = ['CELDA 1', 'CELDA 2', 'C3', 'C4', 'P1', 'P2', 'H'] as const;
export type LineaCuadreF = (typeof LINEAS_CUADRE_F)[number];

export const SUPERVISOR_TAB_BY_LINE_F: Record<LineaCuadreF, string> = {
  'CELDA 1': 'C1 y C2',
  'CELDA 2': 'C1 y C2',
  C3: 'C3',
  C4: 'C4',
  P1: 'P1',
  P2: 'P2',
  H: 'H',
};

export const VISTAS_RESUMEN_F = [
  'VALIDACIÓN DE REPORTE SUPERVISOR',
  'RG/DIA',
  'RG',
  'IMPORTE DE META',
  'VERIFICACION CAPTURA LINEA',
] as const;

export type VistaCuadreF =
  | 'DIAS_LINEAS'
  | 'MODO_CUADRE'
  | 'VALIDACIÓN DE REPORTE SUPERVISOR'
  | 'RG/DIA'
  | 'RG'
  | 'IMPORTE DE META'
  | 'VERIFICACION CAPTURA LINEA';

export type SubModoModuloF = 'CAPTURA' | 'MATCH';
export type MatchFilterState = 'ALL' | 'MATCHED' | 'ONLY_CAPTURED' | 'ONLY_REPORTED';
export type MatchCategoryFilter = 'ALL' | 'CUSTOM' | 'SIZING_PACK' | 'STOCK' | 'TS';

export interface MasterCatalogPayload {
  updatedAt?: number;
  contracts: Record<string, [string, string, number]>;
  poNsF: Record<string, number[]>;
  poNsM: Record<string, number[]>;
}

export interface CuadreFLineRow {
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

export interface CuadreFLineBlock {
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

export interface BackupFileItem {
  id: string;
  name: string;
  shortLabel: string;
  url: string;
  updatedAt: string;
  timestamp: number;
}

export interface PendingCellMutationF {
  fileId: string;
  day: DiaSemana;
  line: LineaCuadreF;
  rowNumber: number;
  field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario';
  value: string;
}

export interface POOccurrenceDetailF {
  day: DiaSemana;
  line: LineaCuadreF;
  rowNumber: number;
  reportado: number;
  capturado: number;
  capturadoEn: string;
  pide: number;
  isTeamSpirit: boolean;
}

export interface POValidationStatusF {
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

export interface ModuleMismatchAlertF {
  po: string;
  rowNumber: number;
  reportedIn: LineaCuadreF;
  capturedIn: string;
  reportado: number;
}

export interface SupervisorSheetDataF {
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

export interface SupervisorSubRowF {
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

export interface ParsedSupervisorOrderRowF {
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

export interface ParsedSupervisorViewF {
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

export interface MatchCapturedItemF {
  id: string;
  ts: string;
  po: string;
  estilo: string;
  color: string;
  capturado: string;
  status: 'MATCHED' | 'ONLY_CAPTURED';
  category: Exclude<MatchCategoryFilter, 'ALL'>;
}

export interface MatchReportedItemF {
  id: string;
  po: string;
  estilo: string;
  color: string;
  qty: string;
  status: 'MATCHED' | 'ONLY_REPORTED';
  category: Exclude<MatchCategoryFilter, 'ALL'>;
}

export interface MatchBlockF {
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

export interface ScreenshotItem {
  id: string;
  label: string;
  dataUrl: string;
}

export interface ModoCuadreOccurrenceF {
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

export interface ModoCuadreConsolidatedOrderF {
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
  sourceType: 'REPORTE' | 'WIP' | 'REPORTE_WIP';
  capturadoEnList: string[];
  combinedComentarios: string;
  isTeamSpirit: boolean;
}

export interface ModoCuadreDayGroupF {
  dayKey: DiaSemana | 'HOJA_SUPERVISOR';
  dayLabel: string;
  orders: ModoCuadreConsolidatedOrderF[];
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

export interface ModoCuadreModuleGroupF {
  module: LineaCuadreF;
  dayGroups: ModoCuadreDayGroupF[];
  totalOrders: number;
  totalReportado: number;
  totalCapturado: number;
  totalFalta: number;
}

export const SCREENSHOT_STORAGE_PREFIX_F = 'boombah_cuadref_sup_screenshots_v2_';
export const ALMACEN_STORAGE_PREFIX_F = 'boombah_cuadref_falta_almacen_v1_';
export const MODO_CUADRE_READY_PREFIX_F = 'boombah_cuadref_modo_ready_v1_';
export const MODO_CUADRE_EXCLUDED_PREFIX_F = 'boombah_cuadref_modo_excluded_v1_';

export const PO_NS_F_COL_IDX_BY_LINE: Record<LineaCuadreF, number> = {
  'CELDA 1': 0, // Col J
  'CELDA 2': 1, // Col K
  C3: 2, // Col L
  C4: 3, // Col M
  H: 4, // Col N
  P1: 5, // Col O
  P2: 6, // Col P
};

export function evaluateMasterPoNsF(
  ordenUpper: string,
  lineKey: LineaCuadreF,
  comentario: string,
  catalog: MasterCatalogPayload | null
): { capturadoEn: string; capturado: number; capturadoRealPoNs: number } {
  const comClean = String(comentario || '').trim().replace(/,/g, '');
  const extraComNum =
    comClean !== '' && !Number.isNaN(Number(comClean)) ? Number(comClean) : 0;

  if (!ordenUpper || !catalog || !catalog.poNsF) {
    return { capturadoEn: '', capturado: extraComNum, capturadoRealPoNs: 0 };
  }
  const arr = catalog.poNsF[ordenUpper];
  if (!arr) {
    return { capturadoEn: '', capturado: extraComNum, capturadoRealPoNs: 0 };
  }

  // Prioridad exacta IFS: L(2)->CELDA 3, M(3)->CELDA 4, P(6)->PANTS 2, J(0)->CELDA 1, K(1)->CELDA 2, N(4)->HATS, O(5)->PANTS 1
  let capEn = '';
  if ((arr[2] || 0) > 0) capEn = 'CELDA 3';
  else if ((arr[3] || 0) > 0) capEn = 'CELDA 4';
  else if ((arr[6] || 0) > 0) capEn = 'PANTS 2';
  else if ((arr[0] || 0) > 0) capEn = 'CELDA 1';
  else if ((arr[1] || 0) > 0) capEn = 'CELDA 2';
  else if ((arr[4] || 0) > 0) capEn = 'HATS';
  else if ((arr[5] || 0) > 0) capEn = 'PANTS 1';

  const idx = PO_NS_F_COL_IDX_BY_LINE[lineKey] ?? 0;
  const valLinea = Number(arr[idx] || 0);
  return {
    capturadoEn: capEn,
    capturado: roundCleanF(valLinea + extraComNum),
    capturadoRealPoNs: roundCleanF(valLinea),
  };
}

export function buildModoCuadreOrderKeyF(moduleKey: LineaCuadreF, orden: string): string {
  return `${moduleKey}::${orden.trim().toUpperCase()}`;
}

export function roundCleanF(num: number): number {
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function classifyBgColorF(hex: string): 'GREEN' | 'YELLOW' | 'WHITE' {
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

export function classifyOrderCategoryF(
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

export function detectsTeamSpiritF(orden: string, comentario: string, estilo: string): boolean {
  const combined = `${orden} ${comentario} ${estilo}`.toLowerCase();
  return /\bteam\s*spirit\b/.test(combined) || /\bts\b/.test(combined);
}

export function detectsSharedCommentF(comentario: string): boolean {
  const clean = String(comentario || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\bcompartid[oa]s?\b/.test(clean) || /\bshared\b/.test(clean);
}

export function parsePriorWeekCaptureF(comentario: string): { isPrior: boolean; badgeText: string } {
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

export function normalizeModuleCodeF(val: string): string {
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

export function escapeHtmlF(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function callMasterDbGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${MASTER_DB_APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // Fallback JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_masterdb_cb_' + Math.round(100000 * Math.random());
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

export async function callCuadreFGAS(params: Record<string, string>): Promise<any> {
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
