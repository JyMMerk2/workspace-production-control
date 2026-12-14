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

// Igual que en KPIs de Inventario: tras 10 minutos sin interacción real pasa de EN VIVO a EN PAUSA
export const PROD_INACTIVITY_THRESHOLD_MS = 10 * 60 * 1000;

const TAB_ID_SESSION_KEY = 'boombah_prod_tab_id_v1';
const LAST_INTERACTION_KEY = 'boombah_prod_last_interaction_v1';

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

export interface ExtendedProductionPresence extends ProductionUserPresence {
  tabId?: string;
  isFocused?: boolean;
  lastInteractionAt?: number;
}

export function getCurrentProdTabId(): string {
  try {
    let tid = sessionStorage.getItem(TAB_ID_SESSION_KEY);
    if (!tid) {
      tid = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      sessionStorage.setItem(TAB_ID_SESSION_KEY, tid);
    }
    return tid;
  } catch {
    return 'tab_default';
  }
}

function getLastTabInteraction(): number {
  try {
    const raw = sessionStorage.getItem(LAST_INTERACTION_KEY);
    const num = Number(raw);
    if (!Number.isNaN(num) && num > 0) return num;
  } catch {}
  return Date.now();
}

function markTabInteraction(): void {
  try {
    sessionStorage.setItem(LAST_INTERACTION_KEY, String(Date.now()));
  } catch {}
}

// Registrar actividad real del usuario (teclado, clic o foco) en esta pestaña
if (typeof window !== 'undefined') {
  markTabInteraction();
  ['pointerdown', 'keydown', 'input', 'focus'].forEach((evt) => {
    window.addEventListener(evt, markTabInteraction, { passive: true });
  });
}

export function normalizeProdUser(raw?: string | null): string {
  const clean = (raw || 'OPERADOR')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

  if (clean.includes('MAYELIN') || clean === 'M CAPELLAN' || clean === 'MCAPELLAN') {
    return 'MCAPELLAN';
  }
  if (clean.includes('NICOLE') || clean === 'N MARTINEZ' || clean === 'NMARTINEZ') {
    return 'NMARTINEZ';
  }
  if (
    clean.includes('JUAN') ||
    clean === 'J MERCADO' ||
    clean === 'JMERCADO' ||
    clean === 'USUARIO NO DEFINIDO'
  ) {
    return 'JMERCADO';
  }
  if (clean.includes('JAVIER') || clean === 'J HILARIO' || clean === 'JHILARIO') {
    return 'JHILARIO';
  }
  if (clean.includes('JOSUE') || clean === 'J MAYOR' || clean === 'JMAYOR') {
    return 'JMAYOR';
  }
  if (clean.includes('NATHAN') || clean === 'N MERCADO' || clean === 'NMERCADO') {
    return 'NMERCADO';
  }
  if (clean.includes('CONSTANZA') || clean === 'JCONSTANZA') {
    return 'JCONSTANZA';
  }
  if (clean.includes('ROSA') || clean === 'CROSA') {
    return 'CROSA';
  }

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
  module: string,
  day: string,
  line: string,
  rowNumber?: number,
  field?: string
): Promise<void> {
  if (!rawUser) return;
  const user = normalizeProdUser(rawUser);
  const tabId = getCurrentProdTabId();
  const isFocused = typeof document !== 'undefined' ? document.hasFocus() && !document.hidden : true;
  if (isFocused) markTabInteraction();

  const lastInteractionAt = getLastTabInteraction();
  const presenceKey = `${user}__${tabId}`;

  const payload: ExtendedProductionPresence = {
    user,
    tabId,
    module: module as any,
    day,
    line,
    rowNumber,
    field,
    isFocused,
    lastInteractionAt,
    updatedAt: Date.now(),
  };

  try {
    const rawCache = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
    const map = rawCache ? JSON.parse(rawCache) : {};
    map[presenceKey] = payload;
    // Limpiar entradas antiguas (> 45s) del caché local
    const now = Date.now();
    Object.keys(map).forEach((k) => {
      if (!map[k] || now - (map[k].updatedAt || 0) > 45000) {
        delete map[k];
      }
    });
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
        id: `${PROD_PRESENCE_PREFIX}${presenceKey}`,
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
  markTabInteraction();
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
