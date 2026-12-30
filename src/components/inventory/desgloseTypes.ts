export interface SheetRowItem {
  rowNumber: number;
  validado: boolean;
  candado: boolean;
  digitado: boolean;
  enRevision: boolean;
  cantidadActualizada: boolean;
  soloEnNetSuite?: boolean;
  soloEnProgreso?: boolean;
  codigo: string;
  item: string;
  ns: number;
  almacen: number;
  salida: number;
  nave7: number;
  newsoft: number;
  dif: string | number;
  ubicacion: string;
  comentario: string;
}

export interface ArchivedZeroItem {
  trashRowNumber: number;
  filaOriginal: number;
  codigo: string;
  item: string;
  ns: number;
  almacen: number;
  ubicacion: string;
  comentario: string;
  eliminadoPor: string;
  fechaEliminacion: string;
}

export interface DigitadoMeta {
  usuario: string;
  fechaHora: string;
  timestamp: number;
}

export interface Nave6ActivityEvent {
  id: string;
  usuario: string;
  accion:
    | 'VALIDADO'
    | 'CERRADO'
    | 'DIGITADO'
    | 'EDICION'
    | 'ACTUALIZADO'
    | 'REVISADO'
    | 'CREACION'
    | 'ELIMINADO'
    | 'RESTAURADO'
    | 'SLACK';
  codigo: string;
  item: string;
  ubicacion: string;
  cantidad: number;
  fecha: string;
  timestamp: number;
}

export interface InventoryDesgloseViewProps {
  authenticatedUser?: string | null;
}

export interface LoteActivo {
  id: string;
  usuario: string;
  lote: string;
  hora: string;
  timestamp: number;
}

export interface UserColorTheme {
  chipBg: string;
  chipBorder: string;
  chipText: string;
  dotBg: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}

export interface OverrideCacheEntry {
  item: SheetRowItem;
  expiresAt: number;
}

export type OverridesCacheMap = Map<string, OverrideCacheEntry>;
export type DeletedCodesCacheMap = Map<string, number>;

export type DesgloseFilterTab =
  | 'ALL'
  | 'PENDIENTE'
  | 'OK'
  | 'REVISION'
  | 'ACTUALIZADA'
  | 'CERRADO'
  | 'NAVE7'
  | 'ENCERO'
  | 'SOLO_NETSUITE'
  | 'SOLO_PROGRESO'
  | 'DUPLICADOS';

export const USER_COLOR_PALETTE: UserColorTheme[] = [
  {
    chipBg: 'bg-cyan-500/15',
    chipBorder: 'border-cyan-400/50',
    chipText: 'text-cyan-300',
    dotBg: 'bg-cyan-400',
    badgeBg: 'bg-cyan-500/20',
    badgeBorder: 'border-cyan-400/60',
    badgeText: 'text-cyan-200',
  },
  {
    chipBg: 'bg-pink-500/15',
    chipBorder: 'border-pink-400/50',
    chipText: 'text-pink-300',
    dotBg: 'bg-pink-400',
    badgeBg: 'bg-pink-500/20',
    badgeBorder: 'border-pink-400/60',
    badgeText: 'text-pink-200',
  },
  {
    chipBg: 'bg-amber-500/15',
    chipBorder: 'border-amber-400/50',
    chipText: 'text-amber-300',
    dotBg: 'bg-amber-400',
    badgeBg: 'bg-amber-500/20',
    badgeBorder: 'border-amber-400/60',
    badgeText: 'text-amber-200',
  },
  {
    chipBg: 'bg-purple-500/15',
    chipBorder: 'border-purple-400/50',
    chipText: 'text-purple-300',
    dotBg: 'bg-purple-400',
    badgeBg: 'bg-purple-500/20',
    badgeBorder: 'border-purple-400/60',
    badgeText: 'text-purple-200',
  },
  {
    chipBg: 'bg-emerald-500/15',
    chipBorder: 'border-emerald-400/50',
    chipText: 'text-emerald-300',
    dotBg: 'bg-emerald-400',
    badgeBg: 'bg-emerald-500/20',
    badgeBorder: 'border-emerald-400/60',
    badgeText: 'text-emerald-200',
  },
  {
    chipBg: 'bg-orange-500/15',
    chipBorder: 'border-orange-400/50',
    chipText: 'text-orange-300',
    dotBg: 'bg-orange-400',
    badgeBg: 'bg-orange-500/20',
    badgeBorder: 'border-orange-400/60',
    badgeText: 'text-orange-200',
  },
  {
    chipBg: 'bg-sky-500/15',
    chipBorder: 'border-sky-400/50',
    chipText: 'text-sky-300',
    dotBg: 'bg-sky-400',
    badgeBg: 'bg-sky-500/20',
    badgeBorder: 'border-sky-400/60',
    badgeText: 'text-sky-200',
  },
  {
    chipBg: 'bg-lime-500/15',
    chipBorder: 'border-lime-400/50',
    chipText: 'text-lime-300',
    dotBg: 'bg-lime-400',
    badgeBg: 'bg-lime-500/20',
    badgeBorder: 'border-lime-400/60',
    badgeText: 'text-lime-200',
  },
  {
    chipBg: 'bg-rose-500/15',
    chipBorder: 'border-rose-400/50',
    chipText: 'text-rose-300',
    dotBg: 'bg-rose-400',
    badgeBg: 'bg-rose-500/20',
    badgeBorder: 'border-rose-400/60',
    badgeText: 'text-rose-200',
  },
  {
    chipBg: 'bg-indigo-500/15',
    chipBorder: 'border-indigo-400/50',
    chipText: 'text-indigo-300',
    dotBg: 'bg-indigo-400',
    badgeBg: 'bg-indigo-500/20',
    badgeBorder: 'border-indigo-400/60',
    badgeText: 'text-indigo-200',
  },
];

export const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwEDMJffjkXLYTPnYpQA3jC51KmyDb8TtNG3haEGv5lYvbzZAMjaAI3Xmy3BF5SQCkL/exec';
export const PAPELERA_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1O50UJ3-W1JZmY0jPSOjAnC5SXpBxcvqISgJbtDQ-52c/edit?usp=sharing';
export const GOOGLE_SHEETS_URL =
  'https://docs.google.com/spreadsheets/d/1g5SoP8q1u7n05v0tABvwf2e6UPClSMM8b2ah_1-9A3M/edit?gid=1178501683#gid=1178501683';
export const CSV_URL =
  'https://docs.google.com/spreadsheets/d/1g5SoP8q1u7n05v0tABvwf2e6UPClSMM8b2ah_1-9A3M/export?format=csv&gid=1178501683';
export const MASTER_PIN = '030621';
export const MAX_ARCHIVE_BATCH = 50;
export const MAX_NEWSOFT_CSV_BATCH = 100;
export const NEWSOFT_CLOSED_BATCHES_CACHE_KEY = 'nave6_newsoft_csv_closed_batches_v1';
export const DIGITADO_META_CACHE_KEY = 'nave6_digitado_meta_v1';
export const ACTIVITY_LOG_CACHE_KEY = 'nave6_season_activity_v1';
export const LOTES_CACHE_KEY = 'nave6_lotes_activos_cache_v1';
export const LOTES_BAR_POS_KEY = 'nave6_lotes_bar_position_v1';
export const BROADCAST_CHANNEL_NAME = 'nave6_realtime_sync_channel';
export const NETSUITE_SYNC_LOCK_ID = 'global_nave6_netsuite_sync_lock';
