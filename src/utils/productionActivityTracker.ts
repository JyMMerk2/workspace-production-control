import { supabase } from '../data/supabaseClient';
import {
  ProductionActivityLog,
  ProductionKpiModule,
  ProductionUserPresence,
} from '../types';

export const PROD_ACTIVITY_GLOBAL_ID = 'global_production_kpi_activity_v1';
export const PROD_PRESENCE_PREFIX = 'prod_presence_';
export const PROD_ACTIVITY_LOCAL_CACHE = 'boombah_prod_kpi_activity_cache_v1';
export const PROD_PRESENCE_LOCAL_CACHE = 'boombah_prod_kpi_presence_cache_v1';
export const PROD_BROADCAST_CHANNEL = 'boombah_prod_realtime_channel_v1';

const FULL_NAME_MAP: Record<string, string> = {
  JMERCADO: 'JUAN MERCADO',
  MCAPELLAN: 'MAYELIN CAPELLAN',
  NMARTINEZ: 'NICOLE MARTINEZ',
  JHILARIO: 'JAVIER HILARIO',
  JMAYOR: 'JOSUE MAYOR',
  JCONSTANZA: 'JCONSTANZA',
  CROSA: 'CROSA',
  NMERCADO: 'NATHAN MERCADO',
};

export function normalizeProdUser(raw?: string | null): string {
  const clean = (raw || 'OPERADOR').trim().toUpperCase().replace(/\s+/g, ' ');
  if (clean.includes('MAYELIN') || clean === 'MCAPELLAN') return 'MCAPELLAN';
  if (clean.includes('NICOLE') || clean === 'NMARTINEZ') return 'NMARTINEZ';
  if (clean.includes('JUAN') || clean === 'JMERCADO' || clean === 'USUARIO NO DEFINIDO') {
    return 'JMERCADO';
  }
  if (clean.includes('JAVIER') || clean === 'JHILARIO') return 'JHILARIO';
  if (clean.includes('JOSUE') || clean === 'JMAYOR') return 'JMAYOR';
  if (clean.includes('NATHAN') || clean === 'NMERCADO') return 'NMERCADO';
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length >= 2) return `${parts[0].charAt(0)}${parts[parts.length - 1]}`;
  return clean;
}

export function getProdUserFullName(userId: string): string {
  const norm = normalizeProdUser(userId);
  return FULL_NAME_MAP[norm] || norm;
}

export async function publishProductionPresence(
  rawUser: string | null | undefined,
  module: 'CUADRE_M' | 'CUADRE_F',
  day: string,
  line: string,
  rowNumber?: number,
  field?: string
): Promise<void> {
  if (!rawUser) return;
  const user = normalizeProdUser(rawUser);
  const payload: ProductionUserPresence = {
    user,
    module,
    day,
    line,
    rowNumber,
    field,
    updatedAt: Date.now(),
  };

  try {
    const rawCache = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
    const map = rawCache ? JSON.parse(rawCache) : {};
    map[user] = payload;
    localStorage.setItem(PROD_PRESENCE_LOCAL_CACHE, JSON.stringify(map));
  } catch {}

  try {
    const bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
    bc.postMessage({ type: 'PRESENCE_PING', presence: payload });
    bc.close();
  } catch {}

  try {
    if (supabase) {
      await supabase.from('boombah_announcements').upsert({
        id: `${PROD_PRESENCE_PREFIX}${user}`,
        message: JSON.stringify(payload),
        active: true,
        priority: 'AVISO',
        updated_by: user,
        updated_at: new Date().toISOString(),
      });
    }
  } catch {}
}

export async function logProductionActivity(params: {
  user?: string | null;
  module: ProductionKpiModule;
  action: ProductionActivityLog['action'];
  day?: string;
  line?: string;
  rowNumber?: number;
  po?: string;
  pieces?: number;
  details?: string;
}): Promise<void> {
  const user = normalizeProdUser(params.user);
  const now = new Date();
  const dateStr = now.toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const entry: ProductionActivityLog = {
    id: `prod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.getTime(),
    dateStr,
    hour: now.getHours(),
    user,
    module: params.module,
    action: params.action,
    day: params.day,
    line: params.line,
    rowNumber: params.rowNumber,
    po: params.po,
    pieces: Number(params.pieces) || 0,
    details: params.details,
  };

  let currentList: ProductionActivityLog[] = [];
  try {
    const saved = localStorage.getItem(PROD_ACTIVITY_LOCAL_CACHE);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) currentList = parsed;
    }
  } catch {}

  const nextList = [entry, ...currentList].slice(0, 2500);
  try {
    localStorage.setItem(PROD_ACTIVITY_LOCAL_CACHE, JSON.stringify(nextList));
  } catch {}

  try {
    const bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
    bc.postMessage({ type: 'PROD_ACTIVITY_ADDED', event: entry });
    bc.close();
  } catch {}

  try {
    if (supabase) {
      const { data } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', PROD_ACTIVITY_GLOBAL_ID)
        .maybeSingle();

      let remoteList: ProductionActivityLog[] = [];
      if (data?.message) {
        try {
          const parsed = JSON.parse(data.message);
          if (Array.isArray(parsed)) remoteList = parsed;
        } catch {}
      }

      const mergedMap = new Map<string, ProductionActivityLog>();
      for (const item of [entry, ...remoteList, ...nextList]) {
        if (item?.id) mergedMap.set(item.id, item);
      }

      const finalSorted = Array.from(mergedMap.values())
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
        .slice(0, 2500);

      await supabase.from('boombah_announcements').upsert({
        id: PROD_ACTIVITY_GLOBAL_ID,
        message: JSON.stringify(finalSorted),
        active: true,
        priority: 'AVISO',
        updated_by: user,
        updated_at: new Date().toISOString(),
      });
    }
  } catch {}
}
