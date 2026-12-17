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
export const USER_PROFILES_LOCAL_CACHE = 'boombah_user_profiles_v1';
export const GLOBAL_USER_AVATARS_DOC_ID = 'boombah_global_user_avatars_v1';

// Carpeta compartida de Google Drive para la galería visual de perfiles (solo lectura para colaboradores)
export const SHARED_DRIVE_GALLERY_FOLDER_ID = '1n5Kd0h5jAyoEsNRnoGp8GwENa_Bgi9K4';

// Igual que en KPIs de Inventario: tras 10 minutos sin interacción real pasa de EN VIVO a EN PAUSA
export const PROD_INACTIVITY_THRESHOLD_MS = 10 * 60 * 1000;

// Mantener visible la sesión en el tablero hasta 25 min sin ping (muestra EN PAUSA en vez de desaparecer a los 35s)
export const PROD_PRESENCE_RETENTION_MS = 25 * 60 * 1000;

const TAB_ID_SESSION_KEY = 'boombah_prod_tab_id_v1';
const DEVICE_ID_LOCAL_KEY = 'boombah_prod_device_id_v1';
const DEVICE_LABEL_LOCAL_KEY = 'boombah_prod_device_label_v1';
const LAST_INTERACTION_KEY = 'boombah_prod_last_interaction_v1';
const GITHUB_SYNC_CACHE_KEY = 'boombah_prod_github_sync_ts_v1';
const AVATARS_SYNC_CACHE_KEY = 'boombah_avatars_last_sync_v1';
const SHARED_SYNC_LOCK_PREFIX = 'boombah_shared_sync_lock_v1_';
const GITHUB_COMMITS_URL =
  'https://api.github.com/repos/JyMMerk2/workspace-production-control/commits?per_page=40';

const FULL_NAME_MAP: Record<string, string> = {
  JMERCADO: 'JUAN MERCADO',
  JRMERCADO: 'JUAN RAFAEL MERCADO ROSA',
  MCAPELLAN: 'MAYELIN CAPELLAN',
  NMARTINEZ: 'NICOLE MARTINEZ',
  JHILARIO: 'JAVIER HILARIO',
  JMAYOR: 'JOSUE MAYOR',
  JCONSTANZA: 'JCONSTANZA',
  CROSA: 'CROSA',
  NMERCADO: 'NATHAN MERCADO',
};

export const USER_EMAIL_MAP: Record<string, string> = {
  JMERCADO: 'juan.mercado@dr.boombah.com',
  JRMERCADO: 'juan.rafael.mercado@dr.boombah.com',
  MCAPELLAN: 'mayelin.capellan@dr.boombah.com',
  NMARTINEZ: 'nicole.martinez@dr.boombah.com',
  JHILARIO: 'javier.hilario@dr.boombah.com',
  JMAYOR: 'josue.mayor@dr.boombah.com',
  NMERCADO: 'nathan.mercado@dr.boombah.com',
};

export interface ExtendedProductionPresence extends ProductionUserPresence {
  tabId?: string;
  deviceId?: string;
  deviceLabel?: string;
  isFocused?: boolean;
  lastInteractionAt?: number;
  email?: string;
  picture?: string;
  phone?: string;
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

/**
 * Programa ejecuciones alineadas al reloj global (ej. en :00 y :30 de cada minuto para intervalMs = 30000)
 * para que todas las pestañas y usuarios se sincronicen en el mismo corte horario.
 */
export function subscribeAlignedSyncTick(
  intervalMs: number,
  callback: (slotTimestamp: number) => void
): () => void {
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;

  const scheduleNext = () => {
    if (cancelled) return;
    const now = Date.now();
    const nextSlot = Math.floor(now / intervalMs) * intervalMs + intervalMs;
    const delay = Math.max(250, nextSlot - now);

    timerId = setTimeout(() => {
      if (cancelled) return;
      callback(nextSlot);
      scheduleNext();
    }, delay);
  };

  scheduleNext();

  return () => {
    cancelled = true;
    if (timerId !== null) clearTimeout(timerId);
  };
}

/**
 * Candado maestro entre pestañas del mismo navegador:
 * Garantiza que en un mismo corte horario solo 1 pestaña ejecute la petición de red
 * para ese canal (`channelKey`), mientras las demás consumen el caché local actualizado.
 */
export function claimSharedSyncSlot(
  channelKey: string,
  slotTimestamp: number,
  ttlMs = 20000
): boolean {
  if (typeof document !== 'undefined' && document.hidden) {
    return false;
  }
  const tabId = getCurrentProdTabId();
  const storageKey = `${SHARED_SYNC_LOCK_PREFIX}${channelKey}`;
  const now = Date.now();

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        tabId?: string;
        slot?: number;
        claimedAt?: number;
      };
      if (
        parsed &&
        parsed.slot === slotTimestamp &&
        parsed.tabId !== tabId &&
        now - (parsed.claimedAt || 0) < ttlMs
      ) {
        return false;
      }
    }
    localStorage.setItem(
      storageKey,
      JSON.stringify({ tabId, slot: slotTimestamp, claimedAt: now })
    );
    const verify = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return verify.tabId === tabId;
  } catch {
    return true;
  }
}

/**
 * Notifica al resto de pestañas abiertas que un canal ya guardó datos frescos en localStorage.
 */
export function notifySharedDataUpdated(channelKey: string, fileId = ''): void {
  try {
    const bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
    bc.postMessage({
      type: 'SHARED_DATA_SYNCED',
      channelKey,
      fileId,
      fromTabId: getCurrentProdTabId(),
      updatedAt: Date.now(),
    });
    bc.close();
  } catch {}
}

export function getCurrentProdDeviceInfo(): { deviceId: string; deviceLabel: string } {
  try {
    let deviceId = localStorage.getItem(DEVICE_ID_LOCAL_KEY);
    if (!deviceId) {
      deviceId = `dev_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      localStorage.setItem(DEVICE_ID_LOCAL_KEY, deviceId);
    }

    let deviceLabel = localStorage.getItem(DEVICE_LABEL_LOCAL_KEY);
    if (!deviceLabel) {
      const tag = deviceId.replace('dev_', '');
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
      const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
      const isTouchLaptop =
        !isMobile &&
        typeof navigator !== 'undefined' &&
        (navigator.maxTouchPoints || 0) > 0 &&
        typeof window !== 'undefined' &&
        window.screen.width <= 1600;
      const baseType = isMobile ? 'Móvil' : isTouchLaptop ? 'Laptop' : 'PC';
      deviceLabel = `${baseType} #${tag}`;
      localStorage.setItem(DEVICE_LABEL_LOCAL_KEY, deviceLabel);
    }

    return { deviceId, deviceLabel };
  } catch {
    return { deviceId: 'dev_default', deviceLabel: 'Equipo' };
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

function resolveAuthenticatedUserFallback(raw?: string | null): string | null {
  const direct = String(raw || '').trim();
  if (direct && direct.toUpperCase() !== 'OPERADOR') {
    return direct;
  }
  try {
    const fromStorage =
      sessionStorage.getItem('authenticated_user') ||
      localStorage.getItem('authenticated_user') ||
      '';
    if (fromStorage.trim() && fromStorage.trim().toUpperCase() !== 'OPERADOR') {
      return fromStorage.trim();
    }
  } catch {}
  return null;
}

export function normalizeProdUser(raw?: string | null): string {
  const clean = (raw || 'OPERADOR')
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

  if (
    clean.includes('RAFAEL') ||
    (clean.includes('JUAN') && clean.includes('ROSA')) ||
    clean === 'JRMERCADO'
  ) {
    return 'JRMERCADO';
  }

  if (clean.includes('MAYELIN') || clean === 'M CAPELLAN' || clean === 'MCAPELLAN') {
    return 'MCAPELLAN';
  }
  if (clean.includes('NICOLE') || clean === 'N MARTINEZ' || clean === 'NMARTINEZ') {
    return 'NMARTINEZ';
  }
  if (clean.includes('NATHAN') || clean === 'N MERCADO' || clean === 'NMERCADO') {
    return 'NMERCADO';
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

export function getStoredUserProfile(userId: string): {
  email?: string;
  picture?: string;
  phone?: string;
  driveFolderId?: string;
} {
  const norm = normalizeProdUser(userId);
  const fullName = getProdUserFullName(norm);
  let sessionEmail = '';
  let sessionPhone = '';
  try {
    const currentNorm = normalizeProdUser(
      sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user')
    );
    if (currentNorm === norm) {
      sessionEmail =
        sessionStorage.getItem('authenticated_email') ||
        localStorage.getItem('authenticated_email') ||
        '';
      sessionPhone =
        sessionStorage.getItem('authenticated_phone') ||
        localStorage.getItem('authenticated_phone') ||
        '';
    }
  } catch {}

  try {
    const rawMap = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
    if (rawMap) {
      const profiles = JSON.parse(rawMap);
      const entry = profiles[norm] || profiles[fullName];
      if (entry) {
        return {
          email: sessionEmail || entry.email || USER_EMAIL_MAP[norm],
          picture: entry.picture || undefined,
          phone: sessionPhone || entry.phone || '',
          driveFolderId: SHARED_DRIVE_GALLERY_FOLDER_ID,
        };
      }
    }
  } catch {}
  return {
    email: sessionEmail || USER_EMAIL_MAP[norm],
    picture: undefined,
    phone: sessionPhone || '',
    driveFolderId: SHARED_DRIVE_GALLERY_FOLDER_ID,
  };
}

export async function syncGlobalUserAvatars(force = false): Promise<void> {
  try {
    const lastSync = Number(localStorage.getItem(AVATARS_SYNC_CACHE_KEY) || '0');
    if (!force && Date.now() - lastSync < 20000) return;
    if (!supabase) return;

    localStorage.setItem(AVATARS_SYNC_CACHE_KEY, String(Date.now()));
    const { data } = await supabase
      .from('boombah_announcements')
      .select('message')
      .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
      .maybeSingle();

    if (!data?.message) return;
    const cloudMap = JSON.parse(data.message) as Record<
      string,
      { picture?: string; email?: string; fullName?: string; phone?: string }
    >;

    const rawLocal = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
    const localProfiles = rawLocal ? JSON.parse(rawLocal) : {};
    let changed = false;

    Object.entries(cloudMap).forEach(([uid, info]) => {
      const norm = normalizeProdUser(uid);
      if (info) {
        const nextPic = info.picture !== undefined ? info.picture : localProfiles[norm]?.picture || '';
        const nextPhone = info.phone !== undefined ? info.phone : localProfiles[norm]?.phone || '';
        const nextEmail = info.email || localProfiles[norm]?.email || USER_EMAIL_MAP[norm] || '';
        if (
          localProfiles[norm]?.picture !== nextPic ||
          localProfiles[norm]?.phone !== nextPhone ||
          localProfiles[norm]?.email !== nextEmail
        ) {
          localProfiles[norm] = {
            ...(localProfiles[norm] || {}),
            name: info.fullName || getProdUserFullName(norm),
            email: nextEmail,
            picture: nextPic,
            phone: nextPhone,
            driveFolderId: SHARED_DRIVE_GALLERY_FOLDER_ID,
            updatedAt: Date.now(),
          };
          changed = true;
        }
      }
    });

    if (changed) {
      localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(localProfiles));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('boombah_avatars_updated'));
      }
    }
  } catch {}
}

export async function publishProductionPresence(
  rawUser: string | null | undefined,
  module: string,
  day: string,
  line: string,
  rowNumberOrMeta?: number | { email?: string; picture?: string; phone?: string },
  field?: string
): Promise<void> {
  const effectiveRawUser = resolveAuthenticatedUserFallback(rawUser);
  if (!effectiveRawUser) return;

  const user = normalizeProdUser(effectiveRawUser);
  if (user === 'OPERADOR') return;

  const tabId = getCurrentProdTabId();
  const { deviceId, deviceLabel } = getCurrentProdDeviceInfo();
  const isFocused = typeof document !== 'undefined' ? document.hasFocus() && !document.hidden : true;
  if (isFocused) markTabInteraction();

  syncGlobalUserAvatars(false);

  const lastInteractionAt = getLastTabInteraction();
  const presenceKey = `${user}__${tabId}`;

  const rowNumber = typeof rowNumberOrMeta === 'number' ? rowNumberOrMeta : undefined;
  const metaObj = typeof rowNumberOrMeta === 'object' && rowNumberOrMeta !== null ? rowNumberOrMeta : {};

  let sessionEmail = metaObj.email;
  let sessionPicture = metaObj.picture;
  let sessionPhone = metaObj.phone;
  try {
    const currentNorm = normalizeProdUser(
      sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user')
    );
    if (currentNorm === user) {
      if (!sessionEmail) {
        sessionEmail =
          sessionStorage.getItem('authenticated_email') ||
          localStorage.getItem('authenticated_email') ||
          undefined;
      }
      if (!sessionPicture) {
        sessionPicture =
          sessionStorage.getItem('authenticated_picture') ||
          localStorage.getItem('authenticated_picture') ||
          undefined;
      }
      if (!sessionPhone) {
        sessionPhone =
          sessionStorage.getItem('authenticated_phone') ||
          localStorage.getItem('authenticated_phone') ||
          undefined;
      }
    }
  } catch {}

  const storedProfile = getStoredUserProfile(user);
  const resolvedEmail = sessionEmail || storedProfile.email;
  const resolvedPicture = storedProfile.picture || sessionPicture;
  const resolvedPhone = sessionPhone || storedProfile.phone;

  if (resolvedEmail || resolvedPicture || resolvedPhone) {
    try {
      const rawProfiles = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
      const profiles = rawProfiles ? JSON.parse(rawProfiles) : {};
      profiles[user] = {
        ...(profiles[user] || {}),
        name: getProdUserFullName(user),
        email: resolvedEmail || profiles[user]?.email || '',
        picture: resolvedPicture || profiles[user]?.picture || '',
        phone: resolvedPhone || profiles[user]?.phone || '',
        driveFolderId: SHARED_DRIVE_GALLERY_FOLDER_ID,
        updatedAt: Date.now(),
      };
      localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(profiles));
    } catch {}
  }

  const payload: ExtendedProductionPresence = {
    user,
    tabId,
    deviceId,
    deviceLabel,
    module: module as any,
    day,
    line,
    rowNumber,
    field,
    isFocused,
    lastInteractionAt,
    email: resolvedEmail,
    picture: resolvedPicture,
    phone: resolvedPhone,
    updatedAt: Date.now(),
  };

  try {
    const rawCache = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
    const map = rawCache ? JSON.parse(rawCache) : {};
    map[presenceKey] = payload;
    const now = Date.now();
    Object.keys(map).forEach((k) => {
      if (!map[k] || now - (map[k].updatedAt || 0) > PROD_PRESENCE_RETENTION_MS) {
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
  module: ProductionKpiModule | 'WIP' | 'INCOMPLETOS' | 'REEMPLAZOS' | string;
  action: ProductionActivityLog['action'] | string;
  day?: string;
  line?: string;
  rowNumber?: number;
  po?: string;
  pieces?: number;
  details?: string;
  customId?: string;
  customTimestamp?: number;
}): Promise<void> {
  markTabInteraction();
  const effectiveRawUser = resolveAuthenticatedUserFallback(params.user);
  const user = normalizeProdUser(effectiveRawUser || 'JMERCADO');
  const ts = params.customTimestamp || Date.now();
  const now = new Date(ts);
  const dateStr = now.toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const entry: ProductionActivityLog = {
    id: params.customId || `prod_${ts}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: ts,
    dateStr,
    hour: now.getHours(),
    user,
    module: params.module as ProductionKpiModule,
    action: params.action as ProductionActivityLog['action'],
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

  const dedupMap = new Map<string, ProductionActivityLog>();
  for (const item of [entry, ...currentList]) {
    if (item?.id) dedupMap.set(item.id, item);
  }
  const nextList = Array.from(dedupMap.values())
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 3000);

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
        .slice(0, 3000);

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

export async function syncAppImprovementsForLead(force = false): Promise<number> {
  try {
    const lastSync = Number(localStorage.getItem(GITHUB_SYNC_CACHE_KEY) || '0');
    if (!force && Date.now() - lastSync < 3 * 60 * 1000) return 0;

    const res = await fetch(GITHUB_COMMITS_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!res.ok) return 0;

    const commits = await res.json();
    if (!Array.isArray(commits) || commits.length === 0) return 0;

    localStorage.setItem(GITHUB_SYNC_CACHE_KEY, String(Date.now()));

    let existingList: ProductionActivityLog[] = [];
    try {
      const raw = localStorage.getItem(PROD_ACTIVITY_LOCAL_CACHE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existingList = parsed;
      }
    } catch {}

    const existingIds = new Set(existingList.map((e) => e.id));
    const newEntries: ProductionActivityLog[] = [];

    for (const c of commits) {
      const sha = String(c?.sha || '').trim();
      if (!sha) continue;
      const customId = `gh_commit_${sha.slice(0, 12)}`;
      if (existingIds.has(customId)) continue;

      const msg = String(c?.commit?.message || '')
        .split('\n')[0]
        .trim();
      if (!msg) continue;

      const isoDate = c?.commit?.committer?.date || c?.commit?.author?.date;
      const ts = isoDate ? new Date(isoDate).getTime() : Date.now();
      const dt = new Date(ts);
      const dateStr = dt.toLocaleString('es-DO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      newEntries.push({
        id: customId,
        timestamp: ts,
        dateStr,
        hour: dt.getHours(),
        user: 'JMERCADO',
        module: 'APP_MEJORA' as ProductionKpiModule,
        action: 'MEJORA_APP' as ProductionActivityLog['action'],
        details: `Mejora / Actualización App: ${msg}`,
        pieces: 0,
      });
    }

    if (newEntries.length === 0) return 0;

    const mergedMap = new Map<string, ProductionActivityLog>();
    for (const item of [...newEntries, ...existingList]) {
      if (item?.id) mergedMap.set(item.id, item);
    }

    const sortedLocal = Array.from(mergedMap.values())
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, 3000);

    try {
      localStorage.setItem(PROD_ACTIVITY_LOCAL_CACHE, JSON.stringify(sortedLocal));
    } catch {}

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

      const remoteMerged = new Map<string, ProductionActivityLog>();
      for (const item of [...newEntries, ...remoteList, ...sortedLocal]) {
        if (item?.id) remoteMerged.set(item.id, item);
      }

      const finalRemote = Array.from(remoteMerged.values())
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
        .slice(0, 3000);

      await supabase.from('boombah_announcements').upsert({
        id: PROD_ACTIVITY_GLOBAL_ID,
        message: JSON.stringify(finalRemote),
        active: true,
        priority: 'AVISO',
        updated_by: 'JMERCADO',
        updated_at: new Date().toISOString(),
      });
    }

    return newEntries.length;
  } catch {
    return 0;
  }
}

/**
 * Registra en los KPIs globales (Producción + Inventario Nave 6)
 * la carga masiva de nuevos ítems a PROGRESO.
 */
export async function logInventoryBulkUploadActivity(params: {
  user?: string | null;
  addedCount: number;
  totalPieces: number;
  initialStatus: 'UNCHECKED' | 'VALIDATED';
  sampleCodes?: string[];
  failedCount?: number;
}): Promise<void> {
  if (!params.addedCount || params.addedCount <= 0) return;

  const effectiveRawUser = resolveAuthenticatedUserFallback(params.user);
  const user = normalizeProdUser(effectiveRawUser || 'JMERCADO');
  const now = new Date();
  const ts = Date.now();
  const dateStr = now.toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const sampleText =
    Array.isArray(params.sampleCodes) && params.sampleCodes.length > 0
      ? ` • Ej: ${params.sampleCodes.slice(0, 5).join(', ')}`
      : '';
  const statusLabel =
    params.initialStatus === 'VALIDATED'
      ? 'VALIDADO marcado (TRUE)'
      : '3 casillas por marcar (FALSE)';
  const failText =
    params.failedCount && params.failedCount > 0
      ? ` • Omitidos/Error: ${params.failedCount}`
      : '';
  const detailsText = `Carga CSV PROGRESO: +${params.addedCount} ítems nuevos (${statusLabel})${failText}${sampleText}`;

  // 1) Registrar en KPIs de Producción
  await logProductionActivity({
    user,
    module: 'INVENTARIO',
    action: 'CREACION',
    pieces: Number(params.totalPieces) || 0,
    details: detailsText,
  });

  // 2) Registrar TAMBIÉN en el canal que lee "KPI por Usuario" (Inventario Nave 6)
  const nave6Event = {
    id: `${ts}_${user}_${Math.random().toString(36).slice(2, 7)}`,
    usuario: user,
    accion: 'CREACION',
    codigo:
      Array.isArray(params.sampleCodes) && params.sampleCodes.length > 0
        ? params.sampleCodes[0]
        : 'CSV-BULK',
    item: detailsText,
    ubicacion: 'PROGRESO',
    cantidad: Number(params.totalPieces) || 0,
    fecha: dateStr,
    timestamp: ts,
  };

  try {
    const cacheKey = 'nave6_season_activity_v1';
    let localList: any[] = [];
    const saved = localStorage.getItem(cacheKey);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) localList = parsed;
    }

    const updatedLocal = [nave6Event, ...localList].slice(0, 300);
    localStorage.setItem(cacheKey, JSON.stringify(updatedLocal));

    // Notificar en vivo a la vista de KPIs de Inventario
    try {
      const bc = new BroadcastChannel('nave6_realtime_sync_channel');
      bc.postMessage({ type: 'ACTIVITY_UPDATED', event: nave6Event });
      bc.close();
    } catch {}

    // Persistir en Supabase para que todos los usuarios lo vean
    if (supabase) {
      const { data } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', 'global_nave6_season_activity')
        .maybeSingle();

      let remoteList: any[] = [];
      if (data?.message) {
        const parsedRemote = JSON.parse(data.message);
        if (Array.isArray(parsedRemote)) remoteList = parsedRemote;
      }

      const dedup = new Map<string, any>();
      for (const ev of [nave6Event, ...remoteList, ...localList]) {
        if (ev?.id) dedup.set(ev.id, ev);
      }

      const merged = Array.from(dedup.values())
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
        .slice(0, 300);

      await supabase.from('boombah_announcements').upsert({
        id: 'global_nave6_season_activity',
        message: JSON.stringify(merged),
        active: true,
        priority: 'AVISO',
        updated_by: user,
        updated_at: new Date().toISOString(),
      });
    }
  } catch {}
}
