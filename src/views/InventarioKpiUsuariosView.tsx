import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  BarChart3,
  Users,
  CheckCircle2,
  Lock,
  MonitorCheck,
  Search,
  RefreshCw,
  Calendar,
  Award,
  Layers,
  Edit3,
  Send,
  Radio,
  Settings,
  KeyRound,
  X,
  UserMinus,
  UserCheck,
  Activity,
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  Trash2,
  RotateCcw,
  PauseCircle,
  Clock,
  ExternalLink,
  Monitor,
} from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import { PaseActiveSession } from './PaseInventarioView';
import {
  renderAvatarContent,
  GLOBAL_USER_AVATARS_DOC_ID,
  openCollaboratorProfile,
} from '../components/Header';
import {
  getStoredUserProfile,
  USER_PROFILES_LOCAL_CACHE,
  PROD_PRESENCE_LOCAL_CACHE,
  ExtendedProductionPresence,
} from '../utils/productionActivityTracker';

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
    | 'SLACK'
    | 'CREACION'
    | 'ELIMINADO'
    | 'RESTAURADO';
  codigo: string;
  item: string;
  ubicacion: string;
  cantidad: number;
  fecha: string;
  timestamp: number;
}

interface LoteActivo {
  id: string;
  usuario: string;
  lote: string;
  hora: string;
  timestamp: number;
}

interface SheetSummaryStats {
  totalItems: number;
  validados: number;
  cerrados: number;
  digitados: number;
  pendientes: number;
  unidadesTotales: number;
}

interface InventarioKpiUsuariosViewProps {
  authenticatedUser?: string | null;
  onNavigateToOperatorLocation?: (target: 'PASE' | 'DESGLOSE', detail?: string) => void;
}

type DateRangeFilter = 'SEASON' | 'TODAY' | 'YESTERDAY' | 'WEEK' | 'CUSTOM_DAY';
type KpiTabKey = 'LIVE_RENDIMIENTO' | 'RESUMEN_GRAFICAS' | 'DETALLE_ARTICULOS';

const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwEDMJffjkXLYTPnYpQA3jC51KmyDb8TtNG3haEGv5lYvbzZAMjaAI3Xmy3BF5SQCkL/exec';
const CSV_URL =
  'https://docs.google.com/spreadsheets/d/1g5SoP8q1u7n05v0tABvwf2e6UPClSMM8b2ah_1-9A3M/export?format=csv&gid=1178501683';
const MASTER_PIN = '030621';
const LEAD_ADMIN_USER_ID = 'JMERCADO';
const ACTIVITY_LOG_CACHE_KEY = 'nave6_season_activity_v1';
const KNOWN_OPERATORS_CACHE_KEY = 'nave6_known_operators_v1';
const HIDDEN_OPERATORS_CACHE_KEY = 'nave6_hidden_operators_v1';
const LOTES_CACHE_KEY = 'nave6_lotes_activos_cache_v1';
const PASE_SESSIONS_CACHE_KEY = 'nave6_pase_active_sessions_v1';
const BROADCAST_CHANNEL_NAME = 'nave6_realtime_sync_channel';
const PAGE_SIZE = 50;

// Si pasan más de 10 minutos sin ninguna acción registrada, pasa de EN VIVO a EN PAUSA
const INACTIVITY_THRESHOLD_MS = 10 * 60 * 1000;

// Retener sesiones de Pase hasta 25 minutos sin ping para mostrarlas como EN PAUSA en vez de desaparecer a los 35s
const PASE_SESSION_RETENTION_MS = 25 * 60 * 1000;

// Inicio oficial de la temporada de inventario: 13 de noviembre de 2026
const SEASON_START_TIMESTAMP = new Date('2026-11-13T00:00:00').getTime();

const FULL_NAME_BY_USER_ID: Record<string, string> = {
  JMERCADO: 'JUAN MERCADO',
  MCAPELLAN: 'MAYELIN CAPELLAN',
  NMARTINEZ: 'NICOLE MARTINEZ',
  JHILARIO: 'JAVIER HILARIO',
  JMAYOR: 'JOSUE MAYOR',
  JCONSTANZA: 'JCONSTANZA',
  CROSA: 'CROSA',
  NMERCADO: 'NATHAN MERCADO',
};

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatCustomDateLabel(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-DO', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

// Normaliza el usuario al estándar: Primera letra del nombre + Apellido (ej. JMERCADO, NMARTINEZ, MCAPELLAN)
function normalizeOperatorName(raw: string): string {
  const clean = (raw || 'OPERADOR').trim().toUpperCase().replace(/\s+/g, ' ');
  if (clean === 'MAYELIN CAPELLAN' || clean === 'M CAPELLAN' || clean === 'MCAPELLAN') {
    return 'MCAPELLAN';
  }
  if (clean === 'NICOLE MARTINEZ' || clean === 'N MARTINEZ' || clean === 'NMARTINEZ') {
    return 'NMARTINEZ';
  }
  if (
    clean === 'USUARIO NO DEFINIDO' ||
    clean === 'JUAN MERCADO' ||
    clean === 'J MERCADO' ||
    clean === 'JMERCADO'
  ) {
    return LEAD_ADMIN_USER_ID;
  }
  if (clean === 'JAVIER HILARIO' || clean === 'J HILARIO' || clean === 'JHILARIO') {
    return 'JHILARIO';
  }
  if (clean === 'JOSUE MAYOR' || clean === 'J MAYOR' || clean === 'JMAYOR') {
    return 'JMAYOR';
  }
  if (clean === 'NATHAN MERCADO' || clean === 'N MERCADO' || clean === 'NMERCADO') {
    return 'NMERCADO';
  }

  const parts = clean.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1]}`;
  }
  return clean;
}

function getOperatorFullName(userId: string): string {
  const norm = normalizeOperatorName(userId);
  return FULL_NAME_BY_USER_ID[norm] || norm;
}

function formatElapsedCompact(elapsedMs: number): string {
  const totalMin = Math.max(1, Math.floor(elapsedMs / 60000));
  if (totalMin < 60) return `hace ${totalMin}m`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `hace ${hrs}h ${mins}m` : `hace ${hrs}h`;
}

function formatTimeShort(ts: number, fallbackHora = ''): string {
  if (ts > 0) {
    return new Date(ts).toLocaleTimeString('es-DO', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return fallbackHora;
}

async function fetchGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {
    // Fallback a JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_kpi_cb_' + Math.round(100000 * Math.random());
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
      reject(new Error('No se pudo conectar con Google Apps Script.'));
    };
    document.body.appendChild(script);
  });
}

function parseCSVExact(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"' && inQuotes && nextChar === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      row.push(current.trim());
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += char;
    }
  }
  if (current !== '' || row.length > 0) {
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

export const InventarioKpiUsuariosView: React.FC<InventarioKpiUsuariosViewProps> = ({
  authenticatedUser,
  onNavigateToOperatorLocation,
}) => {
  const [activeTab, setActiveTab] = useState<KpiTabKey>('LIVE_RENDIMIENTO');
  const [avatarVersion, setAvatarVersion] = useState<number>(0);

  useEffect(() => {
    const onAvatarsUpdated = () => setAvatarVersion((v) => v + 1);
    window.addEventListener('boombah_avatars_updated', onAvatarsUpdated);
    return () => window.removeEventListener('boombah_avatars_updated', onAvatarsUpdated);
  }, []);

  const getOperatorAvatar = useCallback(
    (userId: string) => {
      void avatarVersion;
      return getStoredUserProfile(userId)?.picture;
    },
    [avatarVersion]
  );

  const handleOpenOperatorProfileModal = useCallback((userId: string, locationText?: string) => {
    const norm = normalizeOperatorName(userId);
    const fullName = getOperatorFullName(norm);
    const stored = getStoredUserProfile(norm);
    openCollaboratorProfile({
      fullName,
      userId: norm,
      picture: stored.picture,
      email: stored.email,
      phone: stored.phone,
      location: locationText || 'Inventario Nave 6',
    });
  }, []);

  const [events, setEvents] = useState<Nave6ActivityEvent[]>(() => {
    try {
      const saved = localStorage.getItem(ACTIVITY_LOG_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [knownOperators, setKnownOperators] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(KNOWN_OPERATORS_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(normalizeOperatorName).filter(Boolean)));
        }
      }
    } catch {}
    return [];
  });

  const [hiddenOperators, setHiddenOperators] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(HIDDEN_OPERATORS_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(normalizeOperatorName).filter(Boolean)));
        }
      }
    } catch {}
    return [];
  });

  const [isConfigPinModalOpen, setIsConfigPinModalOpen] = useState(false);
  const [configPinInput, setConfigPinInput] = useState('');
  const [configPinError, setConfigPinError] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [savingHiddenOps, setSavingHiddenOps] = useState(false);

  const [lotesActivos, setLotesActivos] = useState<LoteActivo[]>(() => {
    try {
      const saved = localStorage.getItem(LOTES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [paseSessions, setPaseSessions] = useState<PaseActiveSession[]>(() => {
    try {
      const saved = localStorage.getItem(PASE_SESSIONS_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const now = Date.now();
          return Object.values(parsed as Record<string, PaseActiveSession>)
            .filter((s) => s && now - (s.timestamp || 0) <= PASE_SESSION_RETENTION_MS)
            .sort((a, b) => a.usuario.localeCompare(b.usuario));
        }
      }
    } catch {}
    return [];
  });

  const [sheetStats, setSheetStats] = useState<SheetSummaryStats>({
    totalItems: 0,
    validados: 0,
    cerrados: 0,
    digitados: 0,
    pendientes: 0,
    unidadesTotales: 0,
  });

  const [loading, setLoading] = useState<boolean>(false);
  const [dateRangeFilter, setDateRangeFilter] = useState<DateRangeFilter>('TODAY');
  const [customDateIso, setCustomDateIso] = useState<string>(() => toLocalIsoDate(new Date()));
  const [selectedUserFilter, setSelectedUserFilter] = useState<string>('ALL');
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [detailPage, setDetailPage] = useState<number>(1);
  const [clockNow, setClockNow] = useState<number>(() => Date.now());

  const itemInfoByRowRef = useRef<
    Map<number, { codigo: string; item: string; ubicacion: string; cantidad: number }>
  >(new Map());
  const itemInfoByCodigoRef = useRef<
    Map<string, { codigo: string; item: string; ubicacion: string; cantidad: number }>
  >(new Map());
  const isFastSyncingRef = useRef(false);
  const isSheetSyncingRef = useRef(false);
  const lastPaseSignatureRef = useRef<string>('');
  const lastEventsSignatureRef = useRef<string>('');

  useEffect(() => {
    const t = setInterval(() => setClockNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    setDetailPage(1);
  }, [selectedUserFilter, actionFilter, searchTerm, dateRangeFilter, customDateIso]);

  const hiddenOperatorsSet = useMemo(
    () => new Set(hiddenOperators.map(normalizeOperatorName)),
    [hiddenOperators]
  );

  // Enriquecer eventos (especialmente DIGITADO) con cantidad, nombre y ubicación reales del CSV
  const enrichEventWithSheetInfo = useCallback((ev: Nave6ActivityEvent): Nave6ActivityEvent => {
    if (!ev) return ev;
    const currentQty = Number(ev.cantidad) || 0;
    const needsQty = currentQty === 0;
    const needsItem = !ev.item || ev.item === 'Artículo Inventario Nave 6';
    const needsUbic = !ev.ubicacion || ev.ubicacion === '-';

    if (!needsQty && !needsItem && !needsUbic) return ev;

    let info: { codigo: string; item: string; ubicacion: string; cantidad: number } | undefined;

    if (ev.id && ev.id.startsWith('dig_')) {
      const parts = ev.id.split('_');
      const rowNum = parseInt(parts[1], 10);
      if (!isNaN(rowNum)) {
        info = itemInfoByRowRef.current.get(rowNum);
      }
    }

    if (!info && ev.codigo) {
      info = itemInfoByCodigoRef.current.get(ev.codigo.trim().toUpperCase());
    }

    if (!info) return ev;

    const nextQty = needsQty && info.cantidad !== 0 ? info.cantidad : currentQty;
    const nextItem = needsItem && info.item ? info.item : ev.item;
    const nextUbic = needsUbic && info.ubicacion ? info.ubicacion : ev.ubicacion;

    if (nextQty === currentQty && nextItem === ev.item && nextUbic === ev.ubicacion) {
      return ev;
    }

    return {
      ...ev,
      cantidad: nextQty,
      item: nextItem,
      ubicacion: nextUbic,
    };
  }, []);

  const persistHiddenOperators = useCallback(
    async (nextHiddenList: string[]) => {
      const uniqueSorted = Array.from(
        new Set(nextHiddenList.map(normalizeOperatorName).filter(Boolean))
      ).sort();

      setHiddenOperators(uniqueSorted);
      try {
        localStorage.setItem(HIDDEN_OPERATORS_CACHE_KEY, JSON.stringify(uniqueSorted));
      } catch {}

      try {
        const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        bc.postMessage({ type: 'HIDDEN_OPERATORS_UPDATED', hidden: uniqueSorted });
        bc.close();
      } catch {}

      setSavingHiddenOps(true);
      try {
        if (supabase) {
          await supabase.from('boombah_announcements').upsert({
            id: 'global_nave6_hidden_operators',
            message: JSON.stringify(uniqueSorted),
            active: true,
            priority: 'AVISO',
            updated_by: authenticatedUser || LEAD_ADMIN_USER_ID,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {} finally {
        setSavingHiddenOps(false);
      }
    },
    [authenticatedUser]
  );

  const handleOpenConfigButton = () => {
    setConfigPinInput('');
    setConfigPinError(false);
    setIsConfigPinModalOpen(true);
  };

  const handleVerifyConfigPin = () => {
    if (configPinInput.trim() === MASTER_PIN) {
      setIsConfigPinModalOpen(false);
      setConfigPinInput('');
      setConfigPinError(false);
      setIsConfigModalOpen(true);
    } else {
      setConfigPinError(true);
    }
  };

  const handleToggleHideOperator = (rawUser: string) => {
    const norm = normalizeOperatorName(rawUser);
    const isCurrentlyHidden = hiddenOperatorsSet.has(norm);
    const nextList = isCurrentlyHidden
      ? hiddenOperators.filter((u) => normalizeOperatorName(u) !== norm)
      : [...hiddenOperators, norm];

    if (!isCurrentlyHidden && selectedUserFilter === norm) {
      setSelectedUserFilter('ALL');
    }

    persistHiddenOperators(nextList);
  };

  const persistKnownOperators = useCallback(async (operatorsList: string[]) => {
    const uniqueSorted = Array.from(
      new Set(operatorsList.map(normalizeOperatorName).filter(Boolean))
    ).sort();

    setKnownOperators(uniqueSorted);
    try {
      localStorage.setItem(KNOWN_OPERATORS_CACHE_KEY, JSON.stringify(uniqueSorted));
    } catch {}

    try {
      if (supabase && uniqueSorted.length > 0) {
        await supabase.from('boombah_announcements').upsert({
          id: 'global_nave6_season_operators',
          message: JSON.stringify(uniqueSorted),
          active: true,
          priority: 'AVISO',
          updated_by: 'SYSTEM',
          updated_at: new Date().toISOString(),
        });
      }
    } catch {}
  }, []);

  const syncRealtimeActivityAndLotes = useCallback(async () => {
    if (isFastSyncingRef.current) return;
    isFastSyncingRef.current = true;

    try {
      const now = Date.now();
      const discoveredOperators = new Set<string>(knownOperators.map(normalizeOperatorName));
      discoveredOperators.add(LEAD_ADMIN_USER_ID);
      if (authenticatedUser) {
        discoveredOperators.add(normalizeOperatorName(authenticatedUser));
      }

      const mergedMap = new Map<string, Nave6ActivityEvent>();

      try {
        const saved = localStorage.getItem(ACTIVITY_LOG_CACHE_KEY);
        if (saved) {
          const localEvents = JSON.parse(saved);
          if (Array.isArray(localEvents)) {
            for (const ev of localEvents) {
              if (ev && ev.id && (ev.timestamp || 0) >= SEASON_START_TIMESTAMP) {
                mergedMap.set(ev.id, enrichEventWithSheetInfo(ev));
                discoveredOperators.add(normalizeOperatorName(ev.usuario));
              }
            }
          }
        }
      } catch {}

      // 1. Consulta independiente y prioritaria a nave6_kpi_activity (no depende de Google Apps Script)
      if (supabase) {
        try {
          const { data: kpiRows, error: kpiError } = await supabase
            .from('nave6_kpi_activity')
            .select('id, usuario, accion, codigo, item, ubicacion, cantidad, fecha, timestamp')
            .gte('timestamp', SEASON_START_TIMESTAMP)
            .order('timestamp', { ascending: false });

          if (kpiError) {
            console.warn('[KPI] Error leyendo nave6_kpi_activity:', kpiError);
          } else if (Array.isArray(kpiRows)) {
            for (const row of kpiRows) {
              if (!row || !row.id) continue;
              const ev: Nave6ActivityEvent = {
                id: String(row.id),
                usuario: String(row.usuario || LEAD_ADMIN_USER_ID),
                accion: row.accion as Nave6ActivityEvent['accion'],
                codigo: String(row.codigo || ''),
                item: String(row.item || ''),
                ubicacion: String(row.ubicacion || '-'),
                cantidad: Number(row.cantidad) || 0,
                fecha: String(row.fecha || ''),
                timestamp: Number(row.timestamp) || 0,
              };
              if (ev.timestamp >= SEASON_START_TIMESTAMP) {
                mergedMap.set(ev.id, enrichEventWithSheetInfo(ev));
                discoveredOperators.add(normalizeOperatorName(ev.usuario));
              }
            }
          }
        } catch (err) {
          console.warn('[KPI] Excepción consultando nave6_kpi_activity:', err);
        }
      }

      // 2. Consulta a boombah_announcements en paralelo (sin bloquearse por GET_LOTES)
      const supabaseRes = supabase
        ? await Promise.all([
            supabase
              .from('boombah_announcements')
              .select('message')
              .eq('id', 'global_nave6_season_activity')
              .maybeSingle(),
            supabase
              .from('boombah_announcements')
              .select('message')
              .eq('id', 'global_nave6_digitado_meta')
              .maybeSingle(),
            supabase
              .from('boombah_announcements')
              .select('message')
              .eq('id', 'global_nave6_season_operators')
              .maybeSingle(),
            supabase
              .from('boombah_announcements')
              .select('id, message, active, updated_at')
              .like('id', 'pase_session_%')
              .eq('active', true),
            supabase
              .from('boombah_announcements')
              .select('message')
              .eq('id', 'global_nave6_hidden_operators')
              .maybeSingle(),
            supabase
              .from('boombah_announcements')
              .select('message')
              .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
              .maybeSingle(),
          ]).catch((err) => {
            console.warn('[KPI] Error leyendo boombah_announcements:', err);
            return null;
          })
        : null;

      if (supabaseRes) {
        const [
          { data },
          { data: digData },
          { data: opsData },
          { data: paseData },
          { data: hiddenData },
          { data: avatarsData },
        ] = supabaseRes;

        if (avatarsData?.message) {
          try {
            const cloudAvatars = JSON.parse(avatarsData.message);
            const rawLocal = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
            const localProfiles = rawLocal ? JSON.parse(rawLocal) : {};
            let changed = false;
            Object.entries(cloudAvatars).forEach(([uid, info]: [string, any]) => {
              if (info?.picture && localProfiles[uid]?.picture !== info.picture) {
                localProfiles[uid] = {
                  ...(localProfiles[uid] || {}),
                  name: getOperatorFullName(uid),
                  email: info.email || localProfiles[uid]?.email || '',
                  phone: info.phone || localProfiles[uid]?.phone || '',
                  picture: info.picture,
                  updatedAt: Date.now(),
                };
                changed = true;
              }
            });
            if (changed) {
              localStorage.setItem(USER_PROFILES_LOCAL_CACHE, JSON.stringify(localProfiles));
              setAvatarVersion((v) => v + 1);
            }
          } catch {}
        }

        if (hiddenData?.message) {
          try {
            const parsedHidden = JSON.parse(hiddenData.message);
            if (Array.isArray(parsedHidden)) {
              const normHidden = Array.from(
                new Set(parsedHidden.map(normalizeOperatorName).filter(Boolean))
              ).sort();
              setHiddenOperators(normHidden);
              localStorage.setItem(HIDDEN_OPERATORS_CACHE_KEY, JSON.stringify(normHidden));
            }
          } catch {}
        }

        if (Array.isArray(paseData)) {
          const activeRemote: PaseActiveSession[] = [];
          const nextLocalCache: Record<string, PaseActiveSession> = {};

          for (const row of paseData) {
            try {
              const parsed = JSON.parse(row.message) as PaseActiveSession;
              const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : parsed.timestamp;
              if (parsed && now - updatedMs <= PASE_SESSION_RETENTION_MS) {
                const sessionWithUpdatedTime = { ...parsed, timestamp: updatedMs };
                activeRemote.push(sessionWithUpdatedTime);
                nextLocalCache[normalizeOperatorName(parsed.usuario)] = sessionWithUpdatedTime;
                discoveredOperators.add(normalizeOperatorName(parsed.usuario));
              }
            } catch {}
          }

          activeRemote.sort((a, b) => a.usuario.localeCompare(b.usuario));
          const signature = activeRemote
            .map((s) => `${s.usuario}|${s.ubicacionActiva || ''}|${s.codigoActivo || ''}`)
            .join(';');

          if (signature !== lastPaseSignatureRef.current) {
            lastPaseSignatureRef.current = signature;
            setPaseSessions(activeRemote);
          }

          try {
            localStorage.setItem(PASE_SESSIONS_CACHE_KEY, JSON.stringify(nextLocalCache));
          } catch {}
        }

        if (opsData?.message) {
          try {
            const parsedOps = JSON.parse(opsData.message);
            if (Array.isArray(parsedOps)) {
              parsedOps.forEach((op) => discoveredOperators.add(normalizeOperatorName(op)));
            }
          } catch {}
        }

        if (data?.message) {
          try {
            const parsed = JSON.parse(data.message);
            if (Array.isArray(parsed)) {
              for (const ev of parsed) {
                if (ev && ev.id && (ev.timestamp || 0) >= SEASON_START_TIMESTAMP) {
                  mergedMap.set(ev.id, enrichEventWithSheetInfo(ev));
                  discoveredOperators.add(normalizeOperatorName(ev.usuario));
                }
              }
            }
          } catch {}
        }

        if (digData?.message) {
          try {
            const parsedDig = JSON.parse(digData.message);
            if (parsedDig && typeof parsedDig === 'object') {
              Object.entries(parsedDig).forEach(([key, meta]: [string, any]) => {
                if (!meta || (meta.timestamp || 0) < SEASON_START_TIMESTAMP) return;
                const opNorm = normalizeOperatorName(meta.usuario || LEAD_ADMIN_USER_ID);
                discoveredOperators.add(opNorm);

                const synId = `dig_${key}_${meta.timestamp}`;
                const rowNum = parseInt(key.split('_')[0], 10);
                const codeFromKey = key.split('_').slice(1).join('_');
                const rowInfo =
                  itemInfoByRowRef.current.get(rowNum) ||
                  itemInfoByCodigoRef.current.get(codeFromKey.trim().toUpperCase());

                mergedMap.set(synId, {
                  id: synId,
                  usuario: opNorm,
                  accion: 'DIGITADO',
                  codigo: rowInfo?.codigo || codeFromKey,
                  item: rowInfo?.item || 'Artículo Inventario Nave 6',
                  ubicacion: rowInfo?.ubicacion || '-',
                  cantidad: rowInfo?.cantidad || 0,
                  fecha: meta.fechaHora || 'Temporada Nov 2026',
                  timestamp: meta.timestamp || Date.now(),
                });
              });
            }
          } catch {}
        }
      }

      // Actualizar inmediatamente los eventos sin esperar a Google Apps Script
      const sortedEvents = Array.from(mergedMap.values()).sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );
      const totalQtySum = sortedEvents.reduce((acc, e) => acc + (Number(e.cantidad) || 0), 0);
      const eventsSig = `${sortedEvents.length}_${sortedEvents[0]?.id || ''}_${sortedEvents[0]?.timestamp || 0}_${totalQtySum}`;
      if (eventsSig !== lastEventsSignatureRef.current) {
        lastEventsSignatureRef.current = eventsSig;
        setEvents(sortedEvents);
        try {
          localStorage.setItem(ACTIVITY_LOG_CACHE_KEY, JSON.stringify(sortedEvents));
        } catch {}
      }

      const uniqueDiscovered = Array.from(discoveredOperators);
      if (uniqueDiscovered.length !== knownOperators.length) {
        persistKnownOperators(uniqueDiscovered);
      }

      // 3. Lotes desde Google Apps Script en segundo plano (con caché local)
      let localLotes: LoteActivo[] = [];
      try {
        const cachedLotes = localStorage.getItem(LOTES_CACHE_KEY);
        if (cachedLotes) {
          const parsed = JSON.parse(cachedLotes);
          if (Array.isArray(parsed)) {
            localLotes = parsed;
            parsed.forEach((l) => {
              if (l?.usuario) discoveredOperators.add(normalizeOperatorName(l.usuario));
            });
          }
        }
      } catch {}

      const lotesRes = await fetchGAS({ action: 'GET_LOTES' }).catch(() => null);
      if (lotesRes && lotesRes.success && Array.isArray(lotesRes.lotes)) {
        setLotesActivos(lotesRes.lotes);
        try {
          localStorage.setItem(LOTES_CACHE_KEY, JSON.stringify(lotesRes.lotes));
        } catch {}
        for (const l of lotesRes.lotes) {
          if (l?.usuario) discoveredOperators.add(normalizeOperatorName(l.usuario));
        }
      } else if (localLotes.length > 0) {
        setLotesActivos(localLotes);
      }
    } finally {
      isFastSyncingRef.current = false;
    }
  }, [authenticatedUser, knownOperators, persistKnownOperators, enrichEventWithSheetInfo]);

  const syncSheetSummaryStats = useCallback(
    async (silent = false) => {
      if (isSheetSyncingRef.current) return;
      isSheetSyncingRef.current = true;
      if (!silent) setLoading(true);

      try {
        const res = await fetch(`${CSV_URL}&t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;

        const csvText = await res.text();
        if (!csvText || csvText.trim().startsWith('<')) return;

        const allRows = parseCSVExact(csvText);

        let totalItems = 0;
        let validados = 0;
        let cerrados = 0;
        let digitados = 0;
        let pendientes = 0;
        let unidadesTotales = 0;

        const nextRowMap = new Map<
          number,
          { codigo: string; item: string; ubicacion: string; cantidad: number }
        >();
        const nextCodeMap = new Map<
          string,
          { codigo: string; item: string; ubicacion: string; cantidad: number }
        >();

        for (let i = 3; i < allRows.length; i++) {
          const cols = allRows[i];
          if (!cols || cols.length < 3) continue;

          const codigo = String(cols[1] || '').trim();
          const itemDesc = String(cols[2] || '').trim();
          if (!codigo && !itemDesc) continue;
          if (codigo.toUpperCase() === 'COMENTARIO' || itemDesc.toUpperCase() === 'COMENTARIO') continue;

          const rawA = (cols[0] || '').toUpperCase();
          const rawI = (cols[8] || '').toUpperCase();
          const rawO = (cols[14] || '').toUpperCase();

          const isColA = rawA === 'TRUE' || rawA === 'VERDADERO' || rawA === 'OK' || rawA === '1';
          const isColI = rawI === 'TRUE' || rawI === 'VERDADERO' || rawI === 'OK' || rawI === '1';
          const isColO = rawO === 'TRUE' || rawO === 'VERDADERO' || rawO === 'OK' || rawO === '1';

          const almacenE = parseFloat(cols[4]?.replace(/[^0-9.-]+/g, '')) || 0;
          const salidaG = parseFloat(cols[6]?.replace(/[^0-9.-]+/g, '')) || 0;
          const nave7N = parseFloat(cols[13]?.replace(/[^0-9.-]+/g, '')) || 0;
          const newsoftK = parseFloat(cols[10]?.replace(/[^0-9.-]+/g, ''));
          const finalNewsoft = !isNaN(newsoftK) ? newsoftK : almacenE - salidaG + nave7N;

          totalItems++;
          unidadesTotales += finalNewsoft;
          if (isColA) validados++;
          if (isColA && isColI) cerrados++;
          if (isColO) digitados++;
          if (!isColA && !isColI) pendientes++;

          const infoObj = {
            codigo,
            item: itemDesc,
            ubicacion: String(cols[7] || '-').trim(),
            cantidad: finalNewsoft,
          };
          nextRowMap.set(i + 1, infoObj);
          if (codigo) {
            nextCodeMap.set(codigo.toUpperCase(), infoObj);
          }
        }

        if (totalItems > 0) {
          itemInfoByRowRef.current = nextRowMap;
          itemInfoByCodigoRef.current = nextCodeMap;
          setSheetStats({
            totalItems,
            validados,
            cerrados,
            digitados,
            pendientes,
            unidadesTotales,
          });

          setEvents((prev) => {
            let changed = false;
            const enriched = prev.map((ev) => {
              const nextEv = enrichEventWithSheetInfo(ev);
              if (nextEv !== ev) changed = true;
              return nextEv;
            });
            if (changed) {
              try {
                localStorage.setItem(ACTIVITY_LOG_CACHE_KEY, JSON.stringify(enriched));
              } catch {}
              return enriched;
            }
            return prev;
          });
        }
      } catch {} finally {
        isSheetSyncingRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [enrichEventWithSheetInfo]
  );

  const loadAllKpiData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      await syncSheetSummaryStats(true);
      await syncRealtimeActivityAndLotes();
      if (!silent) setLoading(false);
    },
    [syncRealtimeActivityAndLotes, syncSheetSummaryStats]
  );

  useEffect(() => {
    syncSheetSummaryStats(true).then(() => {
      syncRealtimeActivityAndLotes();
    });
    syncRealtimeActivityAndLotes();

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (msg) => {
        if (msg?.data?.type === 'LOTES_UPDATED' && Array.isArray(msg.data.lotes)) {
          setLotesActivos(msg.data.lotes);
        }
        if (msg?.data?.type === 'HIDDEN_OPERATORS_UPDATED' && Array.isArray(msg.data.hidden)) {
          setHiddenOperators(msg.data.hidden.map(normalizeOperatorName));
        }
        if (msg?.data?.type === 'PASE_PRESENCE_UPDATED' && Array.isArray(msg.data.sessions)) {
          const sorted = [...msg.data.sessions].sort((a: PaseActiveSession, b: PaseActiveSession) =>
            a.usuario.localeCompare(b.usuario)
          );
          setPaseSessions(sorted);
        }
        if (msg?.data?.type === 'ACTIVITY_UPDATED' && msg.data.event) {
          const ev: Nave6ActivityEvent = enrichEventWithSheetInfo(msg.data.event);
          setEvents((prev) => {
            if (prev.some((p) => p.id === ev.id)) return prev;
            return [ev, ...prev];
          });
        }
      };
    } catch {}

    const fastInterval = setInterval(() => {
      syncRealtimeActivityAndLotes();
    }, 4500);

    const sheetInterval = setInterval(() => {
      if (!document.hidden) syncSheetSummaryStats(true);
    }, 25000);

    const onFocus = () => syncRealtimeActivityAndLotes();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      clearInterval(fastInterval);
      clearInterval(sheetInterval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
      if (bc) bc.close();
    };
  }, [syncRealtimeActivityAndLotes, syncSheetSummaryStats, enrichEventWithSheetInfo]);

  // Navega al detalle de artículos con filtro opcional por acción específica
  const handleOpenOperatorDetail = useCallback(
    (userId: string, specificAction: string = 'ALL') => {
      setSelectedUserFilter(userId);
      setActionFilter(specificAction);
      setDetailPage(1);
      setActiveTab('DETALLE_ARTICULOS');
    },
    []
  );

  // Último timestamp real de actividad por cada operador
  const lastGlobalActionByOperator = useMemo(() => {
    const map = new Map<string, { timestamp: number; fecha: string }>();
    for (const ev of events) {
      if (!ev?.usuario) continue;
      const op = normalizeOperatorName(ev.usuario);
      const ts = ev.timestamp || 0;
      const prev = map.get(op);
      if (!prev || ts > prev.timestamp) {
        map.set(op, { timestamp: ts, fecha: ev.fecha });
      }
    }
    return map;
  }, [events]);

  // Etiquetas de dispositivos conectados por cada operador (desde presencia global)
  const deviceLabelsByOperator = useMemo(() => {
    const map = new Map<string, string[]>();
    try {
      const raw = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, ExtendedProductionPresence>;
        Object.values(parsed).forEach((p) => {
          if (!p?.user || !p.deviceLabel) return;
          if (clockNow - p.updatedAt > PASE_SESSION_RETENTION_MS) return;
          const op = normalizeOperatorName(p.user);
          const list = map.get(op) || [];
          if (!list.includes(p.deviceLabel)) list.push(p.deviceLabel);
          map.set(op, list);
        });
      }
    } catch {}
    return map;
  }, [clockNow]);

  // Clasifica operadores con sesión/lote abierto o presencia global en En Vivo (<= 10 min) o En Pausa (> 10 min)
  const { activeLiveOperators, pausedOperators } = useMemo(() => {
    const now = clockNow;
    const map = new Map<
      string,
      {
        usuario: string;
        fullName: string;
        lotes: string[];
        paseDetalle?: string;
        paseTimestamp: number;
        horaInicio: string;
        sessionTimestamp: number;
      }
    >();

    // 1. Lotes reclamados en Desglose Operativo
    for (const l of lotesActivos) {
      if (!l?.usuario) continue;
      const op = normalizeOperatorName(l.usuario);
      if (hiddenOperatorsSet.has(op)) continue;
      if (!map.has(op)) {
        map.set(op, {
          usuario: op,
          fullName: getOperatorFullName(op),
          lotes: [],
          paseTimestamp: 0,
          horaInicio: l.hora || '',
          sessionTimestamp: Number(l.timestamp) || 0,
        });
      }
      const entry = map.get(op)!;
      if (l.lote && !entry.lotes.includes(l.lote)) {
        entry.lotes.push(l.lote);
      }
      if ((Number(l.timestamp) || 0) > entry.sessionTimestamp) {
        entry.sessionTimestamp = Number(l.timestamp) || 0;
        if (l.hora) entry.horaInicio = l.hora;
      }
    }

    // 2. Sesiones activas en Pase de Inventario
    for (const s of paseSessions) {
      if (!s?.usuario) continue;
      const pTs = Number(s.timestamp) || 0;
      if (now - pTs > PASE_SESSION_RETENTION_MS) continue;
      const op = normalizeOperatorName(s.usuario);
      if (hiddenOperatorsSet.has(op)) continue;
      if (!map.has(op)) {
        map.set(op, {
          usuario: op,
          fullName: getOperatorFullName(op),
          lotes: [],
          paseTimestamp: pTs,
          horaInicio: s.hora || '',
          sessionTimestamp: pTs,
        });
      }
      const entry = map.get(op)!;
      entry.paseDetalle = s.ubicacionActiva
        ? `Toma/Pase (${s.ubicacionActiva})`
        : s.codigoActivo
        ? `Toma/Pase (${s.codigoActivo})`
        : 'En Toma y Pase Inv.';
      entry.paseTimestamp = Math.max(entry.paseTimestamp, pTs);
      if (s.hora) entry.horaInicio = s.hora;
    }

    // 3. Presencia global en la app (para ver a todos los que están conectados aunque aún no tengan lote ni acción en 10 min)
    try {
      const rawPresence = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
      if (rawPresence) {
        const parsedPresence = JSON.parse(rawPresence) as Record<string, ExtendedProductionPresence>;
        Object.values(parsedPresence).forEach((p) => {
          if (!p?.user) return;
          const pTs = Number(p.updatedAt) || 0;
          if (now - pTs > PASE_SESSION_RETENTION_MS) return;
          const op = normalizeOperatorName(p.user);
          if (hiddenOperatorsSet.has(op)) return;
          if (!map.has(op)) {
            map.set(op, {
              usuario: op,
              fullName: getOperatorFullName(op),
              lotes: [],
              paseDetalle: 'En línea (App)',
              paseTimestamp: pTs,
              horaInicio: formatTimeShort(pTs),
              sessionTimestamp: pTs,
            });
          } else {
            const entry = map.get(op)!;
            entry.paseTimestamp = Math.max(entry.paseTimestamp, pTs);
            if (!entry.paseDetalle && entry.lotes.length === 0) {
              entry.paseDetalle = 'En línea (App)';
            }
          }
        });
      }
    } catch {}

    // 4. Acciones recientes en nave6_kpi_activity / global_nave6_season_activity
    for (const ev of events) {
      if (!ev?.usuario) continue;
      if (now - (ev.timestamp || 0) <= INACTIVITY_THRESHOLD_MS) {
        const op = normalizeOperatorName(ev.usuario);
        if (hiddenOperatorsSet.has(op)) continue;
        if (!map.has(op)) {
          map.set(op, {
            usuario: op,
            fullName: getOperatorFullName(op),
            lotes: [],
            paseDetalle:
              ev.ubicacion && ev.ubicacion !== '-'
                ? `Contando (${ev.ubicacion})`
                : 'Contando en vivo',
            paseTimestamp: 0,
            horaInicio: ev.fecha.split(',').pop()?.trim() || '',
            sessionTimestamp: ev.timestamp || 0,
          });
        } else {
          const entry = map.get(op)!;
          if (!entry.paseDetalle && entry.lotes.length === 0) {
            entry.paseDetalle =
              ev.ubicacion && ev.ubicacion !== '-'
                ? `Contando (${ev.ubicacion})`
                : 'Contando en vivo';
          }
        }
      }
    }

    const liveList: {
      usuario: string;
      fullName: string;
      lotes: string[];
      paseDetalle?: string;
      hora: string;
      devices: string[];
    }[] = [];

    const pausedList: {
      usuario: string;
      fullName: string;
      lotes: string[];
      paseDetalle?: string;
      pausedSinceTime: string;
      elapsedLabel: string;
      devices: string[];
    }[] = [];

    map.forEach((entry) => {
      const lastAction = lastGlobalActionByOperator.get(entry.usuario);
      const lastActionTs = lastAction?.timestamp || 0;
      const effectiveLatestTs = Math.max(lastActionTs, entry.paseTimestamp);
      const devices = deviceLabelsByOperator.get(entry.usuario) || [];

      const hasRecentAction =
        effectiveLatestTs > 0 && now - effectiveLatestTs <= INACTIVITY_THRESHOLD_MS;
      const justOpenedLote =
        entry.sessionTimestamp > 0 && now - entry.sessionTimestamp <= INACTIVITY_THRESHOLD_MS;

      if (hasRecentAction || justOpenedLote) {
        liveList.push({
          usuario: entry.usuario,
          fullName: entry.fullName,
          lotes: entry.lotes,
          paseDetalle: entry.paseDetalle,
          hora: formatTimeShort(lastActionTs, entry.horaInicio),
          devices,
        });
      } else if (entry.lotes.length > 0 || entry.paseDetalle) {
        const refTs = effectiveLatestTs || entry.sessionTimestamp;
        pausedList.push({
          usuario: entry.usuario,
          fullName: entry.fullName,
          lotes: entry.lotes,
          paseDetalle: entry.paseDetalle,
          pausedSinceTime: formatTimeShort(refTs, entry.horaInicio),
          elapsedLabel: refTs > 0 ? formatElapsedCompact(now - refTs) : '',
          devices,
        });
      }
    });

    liveList.sort((a, b) => a.fullName.localeCompare(b.fullName));
    pausedList.sort((a, b) => a.fullName.localeCompare(b.fullName));

    return { activeLiveOperators: liveList, pausedOperators: pausedList };
  }, [
    lotesActivos,
    paseSessions,
    events,
    hiddenOperatorsSet,
    lastGlobalActionByOperator,
    deviceLabelsByOperator,
    clockNow,
  ]);

  const handleJumpToOperatorWork = useCallback(
    (userId: string) => {
      if (!onNavigateToOperatorLocation) {
        handleOpenOperatorDetail(userId, 'ALL');
        return;
      }
      const liveInfo = activeLiveOperators.find((op) => op.usuario === userId);
      const pausedInfo = pausedOperators.find((op) => op.usuario === userId);
      const detailText =
        liveInfo?.paseDetalle ||
        pausedInfo?.paseDetalle ||
        (liveInfo?.lotes || pausedInfo?.lotes || []).join(', ');
      const isPase = Boolean(
        (liveInfo?.paseDetalle || pausedInfo?.paseDetalle || '')
          .toUpperCase()
          .includes('PASE')
      );
      onNavigateToOperatorLocation(isPase ? 'PASE' : 'DESGLOSE', detailText);
    },
    [onNavigateToOperatorLocation, handleOpenOperatorDetail, activeLiveOperators, pausedOperators]
  );

  const eventsByDateRange = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfWeek = startOfToday - diffToMonday * 24 * 60 * 60 * 1000;

    let customStart = 0;
    let customEnd = 0;
    if (dateRangeFilter === 'CUSTOM_DAY' && /^\d{4}-\d{2}-\d{2}$/.test(customDateIso)) {
      const [cy, cm, cd] = customDateIso.split('-').map(Number);
      customStart = new Date(cy, cm - 1, cd, 0, 0, 0, 0).getTime();
      customEnd = customStart + 24 * 60 * 60 * 1000;
    }

    return events.filter((ev) => {
      const ts = ev.timestamp || 0;
      if (dateRangeFilter === 'TODAY') return ts >= startOfToday;
      if (dateRangeFilter === 'YESTERDAY') return ts >= startOfYesterday && ts < startOfToday;
      if (dateRangeFilter === 'WEEK') return ts >= startOfWeek;
      if (dateRangeFilter === 'CUSTOM_DAY' && customStart > 0) {
        return ts >= customStart && ts < customEnd;
      }
      return ts >= SEASON_START_TIMESTAMP;
    });
  }, [events, dateRangeFilter, customDateIso]);

  // Registros iniciales / directos en Google Sheet pertenecientes a JMERCADO (JUAN MERCADO)
  const leadAdminDirectSheetAdjustments = useMemo(() => {
    let trackedValidados = 0;
    let trackedCerrados = 0;
    let trackedDigitados = 0;
    const trackedSkus = new Set<string>();

    for (const ev of events) {
      if (ev.codigo) trackedSkus.add(ev.codigo);
      if (ev.accion === 'VALIDADO') trackedValidados++;
      else if (ev.accion === 'CERRADO') trackedCerrados++;
      else if (ev.accion === 'DIGITADO') trackedDigitados++;
    }

    const diffValidados = Math.max(0, sheetStats.validados - trackedValidados);
    const diffCerrados = Math.max(0, sheetStats.cerrados - trackedCerrados);
    const diffDigitados = Math.max(0, sheetStats.digitados - trackedDigitados);
    const totalDirectSheet = diffValidados + diffCerrados + diffDigitados;
    const skusDirectSheet = Math.max(
      0,
      Math.max(sheetStats.validados, sheetStats.digitados) - trackedSkus.size
    );

    return {
      totalAcciones: totalDirectSheet,
      validados: diffValidados,
      cerrados: diffCerrados,
      digitados: diffDigitados,
      codigosUnicosCount: skusDirectSheet,
    };
  }, [events, sheetStats]);

  const periodSummary = useMemo(() => {
    let totalAcciones = 0;
    let digitados = 0;
    let cerrados = 0;
    let validados = 0;
    let ediciones = 0;
    let actualizados = 0;
    let revisados = 0;
    let creados = 0;
    let eliminados = 0;
    let restaurados = 0;
    let unidadesMovidas = 0;
    const skusUnicos = new Set<string>();

    for (const ev of eventsByDateRange) {
      const opNorm = normalizeOperatorName(ev.usuario);
      if (hiddenOperatorsSet.has(opNorm)) continue;

      totalAcciones++;
      if (ev.codigo) skusUnicos.add(ev.codigo);
      unidadesMovidas += Number(ev.cantidad) || 0;

      if (ev.accion === 'DIGITADO') digitados++;
      else if (ev.accion === 'CERRADO') cerrados++;
      else if (ev.accion === 'VALIDADO') validados++;
      else if (ev.accion === 'EDICION') ediciones++;
      else if (ev.accion === 'ACTUALIZADO') actualizados++;
      else if (ev.accion === 'REVISADO') revisados++;
      else if (ev.accion === 'CREACION') creados++;
      else if (ev.accion === 'ELIMINADO') eliminados++;
      else if (ev.accion === 'RESTAURADO') restaurados++;
    }

    if (
      dateRangeFilter === 'SEASON' &&
      !hiddenOperatorsSet.has(LEAD_ADMIN_USER_ID) &&
      leadAdminDirectSheetAdjustments.totalAcciones > 0
    ) {
      totalAcciones += leadAdminDirectSheetAdjustments.totalAcciones;
      digitados += leadAdminDirectSheetAdjustments.digitados;
      cerrados += leadAdminDirectSheetAdjustments.cerrados;
      validados += leadAdminDirectSheetAdjustments.validados;
    }

    const label =
      dateRangeFilter === 'TODAY'
        ? 'Hoy'
        : dateRangeFilter === 'YESTERDAY'
        ? 'Ayer'
        : dateRangeFilter === 'WEEK'
        ? 'Esta Semana'
        : dateRangeFilter === 'CUSTOM_DAY'
        ? formatCustomDateLabel(customDateIso)
        : 'Temporada (desde 13 Nov)';

    return {
      label,
      totalAcciones,
      skusUnicos:
        dateRangeFilter === 'SEASON' && !hiddenOperatorsSet.has(LEAD_ADMIN_USER_ID)
          ? skusUnicos.size + leadAdminDirectSheetAdjustments.codigosUnicosCount
          : skusUnicos.size,
      digitados,
      cerrados,
      validados,
      ediciones,
      actualizados,
      revisados,
      creados,
      eliminados,
      restaurados,
      unidadesMovidas,
    };
  }, [
    eventsByDateRange,
    hiddenOperatorsSet,
    dateRangeFilter,
    customDateIso,
    leadAdminDirectSheetAdjustments,
  ]);

  const allOperatorSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        usuario: string;
        fullName: string;
        totalAcciones: number;
        validados: number;
        cerrados: number;
        digitados: number;
        ediciones: number;
        actualizados: number;
        revisados: number;
        creados: number;
        eliminados: number;
        restaurados: number;
        alertasSlack: number;
        unidadesProcesadas: number;
        codigosUnicosCount: number;
        ultimaActividad: string;
        ultimoTimestamp: number;
        estaActivoAhora: boolean;
        pausedInfo?: {
          lotes: string[];
          paseDetalle?: string;
          pausedSinceTime: string;
          elapsedLabel: string;
        };
      }
    >();

    const codigosPorUsuario = new Map<string, Set<string>>();
    const activeSet = new Set(activeLiveOperators.map((a) => a.usuario));
    const pausedMap = new Map(pausedOperators.map((p) => [p.usuario, p]));

    const ensureUser = (rawName: string) => {
      const user = normalizeOperatorName(rawName);
      if (!map.has(user)) {
        codigosPorUsuario.set(user, new Set<string>());
        const globalLast = lastGlobalActionByOperator.get(user);
        map.set(user, {
          usuario: user,
          fullName: getOperatorFullName(user),
          totalAcciones: 0,
          validados: 0,
          cerrados: 0,
          digitados: 0,
          ediciones: 0,
          actualizados: 0,
          revisados: 0,
          creados: 0,
          eliminados: 0,
          restaurados: 0,
          alertasSlack: 0,
          unidadesProcesadas: 0,
          codigosUnicosCount: 0,
          ultimaActividad: globalLast?.fecha || 'Sin acciones en este período',
          ultimoTimestamp: 0,
          estaActivoAhora: activeSet.has(user),
          pausedInfo: pausedMap.get(user),
        });
      }
      return map.get(user)!;
    };

    ensureUser(LEAD_ADMIN_USER_ID);
    for (const op of knownOperators) ensureUser(op);
    for (const op of activeSet) ensureUser(op);
    for (const p of pausedOperators) ensureUser(p.usuario);

    for (const ev of eventsByDateRange) {
      const stat = ensureUser(ev.usuario);
      const userCodes = codigosPorUsuario.get(stat.usuario)!;
      stat.totalAcciones++;
      if (ev.codigo) userCodes.add(ev.codigo);
      stat.codigosUnicosCount = userCodes.size;
      stat.unidadesProcesadas += Number(ev.cantidad) || 0;

      if (ev.accion === 'VALIDADO') stat.validados++;
      else if (ev.accion === 'CERRADO') stat.cerrados++;
      else if (ev.accion === 'DIGITADO') stat.digitados++;
      else if (ev.accion === 'EDICION') stat.ediciones++;
      else if (ev.accion === 'ACTUALIZADO') stat.actualizados++;
      else if (ev.accion === 'REVISADO') stat.revisados++;
      else if (ev.accion === 'CREACION') stat.creados++;
      else if (ev.accion === 'ELIMINADO') stat.eliminados++;
      else if (ev.accion === 'RESTAURADO') stat.restaurados++;
      else if (ev.accion === 'SLACK') stat.alertasSlack++;

      if ((ev.timestamp || 0) > stat.ultimoTimestamp) {
        stat.ultimoTimestamp = ev.timestamp || 0;
        stat.ultimaActividad = ev.fecha;
      }
    }

    if (dateRangeFilter === 'SEASON' && leadAdminDirectSheetAdjustments.totalAcciones > 0) {
      const adminStat = ensureUser(LEAD_ADMIN_USER_ID);
      adminStat.totalAcciones += leadAdminDirectSheetAdjustments.totalAcciones;
      adminStat.validados += leadAdminDirectSheetAdjustments.validados;
      adminStat.cerrados += leadAdminDirectSheetAdjustments.cerrados;
      adminStat.digitados += leadAdminDirectSheetAdjustments.digitados;
      adminStat.codigosUnicosCount += leadAdminDirectSheetAdjustments.codigosUnicosCount;
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.totalAcciones !== a.totalAcciones) return b.totalAcciones - a.totalAcciones;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [
    knownOperators,
    activeLiveOperators,
    pausedOperators,
    lastGlobalActionByOperator,
    eventsByDateRange,
    leadAdminDirectSheetAdjustments,
    dateRangeFilter,
  ]);

  const permanentUserSummaries = useMemo(
    () => allOperatorSummaries.filter((u) => !hiddenOperatorsSet.has(u.usuario)),
    [allOperatorSummaries, hiddenOperatorsSet]
  );

  // Datos para gráficas en vivo de la Pestaña 1 (Ritmo por Hora del período + Ranking)
  const liveChartsData = useMemo(() => {
    if (activeTab !== 'LIVE_RENDIMIENTO') {
      return { hours: [], maxHourActions: 1, maxUserActions: 1, maxUserUnits: 1 };
    }

    const hourSlots = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
    const hourMap = new Map<number, { acciones: number; unidades: number }>();
    hourSlots.forEach((h) => hourMap.set(h, { acciones: 0, unidades: 0 }));

    for (const ev of eventsByDateRange) {
      const op = normalizeOperatorName(ev.usuario);
      if (hiddenOperatorsSet.has(op)) continue;
      const d = new Date(ev.timestamp || 0);
      const hr = d.getHours();
      if (hourMap.has(hr)) {
        const slot = hourMap.get(hr)!;
        slot.acciones++;
        slot.unidades += Number(ev.cantidad) || 0;
      }
    }

    const hours = hourSlots.map((h) => {
      const slot = hourMap.get(h)!;
      const label = h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`;
      return { hour: h, label, acciones: slot.acciones, unidades: slot.unidades };
    });

    const maxHourActions = Math.max(1, ...hours.map((x) => x.acciones));
    const maxUserActions = Math.max(1, ...permanentUserSummaries.map((u) => u.totalAcciones));
    const maxUserUnits = Math.max(1, ...permanentUserSummaries.map((u) => u.unidadesProcesadas));

    return { hours, maxHourActions, maxUserActions, maxUserUnits };
  }, [activeTab, eventsByDateRange, hiddenOperatorsSet, permanentUserSummaries]);

  // Datos para las gráficas semanales de la Pestaña 2 (incluye isoDate para hacer clic por día)
  const weeklyChartsData = useMemo(() => {
    if (activeTab !== 'RESUMEN_GRAFICAS') {
      return { days: [], maxDayActions: 1, maxUserActions: 1, maxUserUnits: 1 };
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayOfWeek = now.getDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfMonday = startOfToday - diffToMonday * 24 * 60 * 60 * 1000;
    const dayNames = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

    const days = dayNames.map((name, idx) => {
      const dayStart = startOfMonday + idx * 24 * 60 * 60 * 1000;
      const dayEnd = dayStart + 24 * 60 * 60 * 1000;
      const isoDate = toLocalIsoDate(new Date(dayStart));
      let acciones = 0;
      let unidades = 0;
      for (const ev of events) {
        const ts = ev.timestamp || 0;
        if (ts >= dayStart && ts < dayEnd) {
          const op = normalizeOperatorName(ev.usuario);
          if (hiddenOperatorsSet.has(op)) continue;
          acciones++;
          unidades += Number(ev.cantidad) || 0;
        }
      }
      return { name, isoDate, acciones, unidades };
    });

    const maxDayActions = Math.max(1, ...days.map((d) => d.acciones));
    const maxUserActions = Math.max(1, ...permanentUserSummaries.map((u) => u.totalAcciones));
    const maxUserUnits = Math.max(1, ...permanentUserSummaries.map((u) => u.unidadesProcesadas));

    return { days, maxDayActions, maxUserActions, maxUserUnits };
  }, [activeTab, events, hiddenOperatorsSet, permanentUserSummaries]);

  const filteredEvents = useMemo(() => {
    if (activeTab !== 'DETALLE_ARTICULOS') return [];
    const q = searchTerm.trim().toLowerCase();
    return eventsByDateRange.filter((ev) => {
      const opNorm = normalizeOperatorName(ev.usuario);
      if (hiddenOperatorsSet.has(opNorm)) return false;
      if (selectedUserFilter !== 'ALL' && opNorm !== selectedUserFilter) return false;
      if (actionFilter !== 'ALL' && ev.accion !== actionFilter) return false;
      if (q) {
        const fullName = getOperatorFullName(opNorm).toLowerCase();
        return (
          ev.codigo.toLowerCase().includes(q) ||
          ev.item.toLowerCase().includes(q) ||
          ev.ubicacion.toLowerCase().includes(q) ||
          opNorm.toLowerCase().includes(q) ||
          fullName.includes(q)
        );
      }
      return true;
    });
  }, [activeTab, eventsByDateRange, selectedUserFilter, actionFilter, searchTerm, hiddenOperatorsSet]);

  const totalDetailPages = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));
  const paginatedEvents = useMemo(() => {
    const safePage = Math.min(detailPage, totalDetailPages);
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEvents.slice(start, start + PAGE_SIZE);
  }, [filteredEvents, detailPage, totalDetailPages]);

  const getActionBadge = (accion: Nave6ActivityEvent['accion']) => {
    switch (accion) {
      case 'DIGITADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-[10px] font-black">
            <MonitorCheck className="w-3 h-3" /> DIGITADO NEWSOFT
          </span>
        );
      case 'CERRADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 border border-rose-400/40 text-rose-300 text-[10px] font-black">
            <Lock className="w-3 h-3" /> CERRADO CANDADO
          </span>
        );
      case 'VALIDADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-black">
            <CheckCircle2 className="w-3 h-3" /> VALIDADO CONTEO
          </span>
        );
      case 'ACTUALIZADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-300/40 text-cyan-200 text-[10px] font-black">
            <RefreshCw className="w-3 h-3" /> ACTUALIZADO
          </span>
        );
      case 'REVISADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-orange-500/15 border border-orange-400/40 text-orange-300 text-[10px] font-black">
            <CheckCircle2 className="w-3 h-3" /> REVISADO
          </span>
        );
      case 'CREACION':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 border border-sky-400/40 text-sky-300 text-[10px] font-black">
            <PlusCircle className="w-3 h-3" /> CREACIÓN ARTÍCULO
          </span>
        );
      case 'ELIMINADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-400/40 text-red-300 text-[10px] font-black">
            <Trash2 className="w-3 h-3" /> ELIMINADO
          </span>
        );
      case 'RESTAURADO':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/15 border border-teal-400/40 text-teal-300 text-[10px] font-black">
            <RotateCcw className="w-3 h-3" /> RESTAURADO
          </span>
        );
      case 'SLACK':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/15 border border-purple-400/40 text-purple-300 text-[10px] font-black">
            <Send className="w-3 h-3" /> ALERTA SLACK
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-black">
            <Edit3 className="w-3 h-3" /> EDICIÓN CANTIDAD/UBI
          </span>
        );
    }
  };

  return (
    <div className="space-y-4 pb-12 max-w-[1700px] mx-auto">
      {/* Cabecera Principal */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#12161f] p-4 rounded-2xl border border-white/10 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#00f2fe]/15 border border-[#00f2fe]/40 text-[#00f2fe]">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black uppercase text-white tracking-wide flex flex-wrap items-center gap-2">
              <span>KPI de Productividad por Usuario • Inventario Nave 6</span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-400/40">
                <Calendar className="w-3 h-3" />
                Temporada desde 13 Nov 2026
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                En Vivo
              </span>
            </h1>
            <p className="text-xs text-gray-400">
              Medición permanente de efectividad por operador y detección automática de pausa por inactividad (&gt;10 min)
              {authenticatedUser
                ? ` • Sesión: ${getOperatorFullName(authenticatedUser)} (${normalizeOperatorName(authenticatedUser)})`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Período + Día Específico */}
          <div className="flex flex-wrap items-center bg-[#0d1017] rounded-xl border border-white/10 p-1 text-xs gap-1">
            <button
              type="button"
              onClick={() => setDateRangeFilter('TODAY')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                dateRangeFilter === 'TODAY'
                  ? 'bg-[#00f2fe] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => setDateRangeFilter('YESTERDAY')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                dateRangeFilter === 'YESTERDAY'
                  ? 'bg-[#00f2fe] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Ayer
            </button>
            <button
              type="button"
              onClick={() => setDateRangeFilter('WEEK')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                dateRangeFilter === 'WEEK'
                  ? 'bg-[#00f2fe] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Esta Semana
            </button>
            <button
              type="button"
              onClick={() => setDateRangeFilter('SEASON')}
              className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                dateRangeFilter === 'SEASON'
                  ? 'bg-[#00f2fe] text-black'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Temporada (13 Nov)
            </button>

            {/* Selector de Fecha Específica */}
            <label
              title="Seleccionar un día específico"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                dateRangeFilter === 'CUSTOM_DAY'
                  ? 'bg-amber-400 text-black'
                  : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <input
                type="date"
                min="2026-11-13"
                max={toLocalIsoDate(new Date())}
                value={customDateIso}
                onChange={(e) => {
                  if (e.target.value) {
                    setCustomDateIso(e.target.value);
                    setDateRangeFilter('CUSTOM_DAY');
                  }
                }}
                onClick={() => setDateRangeFilter('CUSTOM_DAY')}
                className="bg-transparent text-xs font-mono font-black outline-none cursor-pointer [color-scheme:dark]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => loadAllKpiData(false)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 font-bold text-xs border border-white/10 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00f2fe]' : ''}`} />
            <span>{loading ? 'Actualizando...' : 'Actualizar KPI'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenConfigButton}
            title="Configurar y retirar usuarios (requiere clave maestra)"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black font-black text-xs border border-amber-500/40 transition-all cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Config.</span>
            {hiddenOperators.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500/30 text-rose-100 font-mono text-[10px]">
                -{hiddenOperators.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* BARRA DE 3 PESTAÑAS MODULARES DEBAJO DEL TÍTULO */}
      <div className="flex flex-wrap items-center gap-2 bg-[#12161f] p-2 rounded-2xl border border-white/10">
        <button
          type="button"
          onClick={() => setActiveTab('LIVE_RENDIMIENTO')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer ${
            activeTab === 'LIVE_RENDIMIENTO'
              ? 'bg-emerald-500 text-black shadow-[0_0_16px_rgba(16,185,129,0.3)]'
              : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>1. En Vivo y Rendimiento</span>
          <span
            className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
              activeTab === 'LIVE_RENDIMIENTO'
                ? 'bg-black/25 text-black'
                : 'bg-emerald-500/20 text-emerald-300'
            }`}
          >
            {activeLiveOperators.length} activos
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('RESUMEN_GRAFICAS');
            if (dateRangeFilter === 'TODAY') setDateRangeFilter('WEEK');
          }}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer ${
            activeTab === 'RESUMEN_GRAFICAS'
              ? 'bg-[#00f2fe] text-black shadow-[0_0_16px_rgba(0,242,254,0.3)]'
              : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>2. Resumen Semanal y Gráficas</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DETALLE_ARTICULOS')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer ${
            activeTab === 'DETALLE_ARTICULOS'
              ? 'bg-amber-400 text-black shadow-[0_0_16px_rgba(251,191,36,0.3)]'
              : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>3. Detalles de Artículos Procesados</span>
          <span
            className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
              activeTab === 'DETALLE_ARTICULOS'
                ? 'bg-black/25 text-black'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {eventsByDateRange.length.toLocaleString()}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* PESTAÑA 1: OPERADORES ACTIVOS EN VIVO / EN PAUSA, GRÁFICAS Y TARJETAS */}
      {/* ===================================================================== */}
      {activeTab === 'LIVE_RENDIMIENTO' && (
        <div className="space-y-4">
          {/* Operadores Activos en Vivo y Lotes en Pausa */}
          <div className="bg-[#12161f] border border-emerald-500/25 rounded-2xl p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
                <h2 className="text-xs font-black uppercase tracking-wider text-white">
                  Operadores Activos en Vivo ({activeLiveOperators.length})
                </h2>
                {pausedOperators.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-bold">
                    {pausedOperators.length} en pausa
                  </span>
                )}
              </div>
              <span className="text-[10px] text-gray-400 font-mono">
                Clic en la foto para abrir ficha completa • Clic en el nombre para ir a su módulo
              </span>
            </div>

            {activeLiveOperators.length > 0 || pausedOperators.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {activeLiveOperators.map((op) => {
                  const isSelected = selectedUserFilter === op.usuario;
                  const locText =
                    op.paseDetalle || (op.lotes.length > 0 ? `Lote: ${op.lotes.join(', ')}` : 'Inventario Nave 6');
                  return (
                    <div
                      key={op.usuario}
                      onClick={() => handleJumpToOperatorWork(op.usuario)}
                      title="Clic en el nombre para ir adonde está trabajando este operador"
                      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#00f2fe]/20 border-[#00f2fe] text-white'
                          : 'bg-[#0d1017] border-emerald-500/35 hover:border-[#00f2fe] text-gray-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenOperatorProfileModal(op.usuario, locText);
                        }}
                        title="Ver ficha completa, contacto y galería"
                        className="relative rounded-full hover:scale-110 transition-transform cursor-pointer"
                      >
                        {renderAvatarContent(getOperatorAvatar(op.usuario), op.fullName, 'w-6 h-6 text-[10px]')}
                        <span className="w-2 h-2 rounded-full bg-emerald-400 border border-[#0d1017] absolute -bottom-0.5 -right-0.5" />
                      </button>
                      <span className="font-black text-white hover:text-[#00f2fe] inline-flex items-center gap-1">
                        <span>{op.fullName}</span>
                        <ExternalLink className="w-3 h-3 text-[#00f2fe]" />
                      </span>
                      <span className="text-[10px] font-mono text-gray-400">({op.usuario})</span>
                      {op.lotes.length > 0 && (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-mono font-bold text-emerald-300">
                          Lote: {op.lotes.join(', ')}
                        </span>
                      )}
                      {op.paseDetalle && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[10px] font-mono font-bold text-amber-300">
                          {op.paseDetalle}
                        </span>
                      )}
                      {op.devices.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/15 text-[9px] font-mono text-sky-300 inline-flex items-center gap-1">
                          <Monitor className="w-2.5 h-2.5" />
                          {op.devices.join(' + ')}
                        </span>
                      )}
                      {op.hora && (
                        <span className="text-[10px] font-mono text-gray-400">({op.hora})</span>
                      )}
                    </div>
                  );
                })}

                {pausedOperators.map((p) => (
                  <div
                    key={`paused_${p.usuario}`}
                    onClick={() => handleJumpToOperatorWork(p.usuario)}
                    title={`En pausa desde ${p.pausedSinceTime || '—'} • Clic para abrir su sección`}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-xs text-amber-200 transition-colors cursor-pointer"
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenOperatorProfileModal(
                          p.usuario,
                          p.paseDetalle || `En pausa • Lote: ${p.lotes.join(', ')}`
                        );
                      }}
                      title="Ver ficha completa, contacto y galería"
                      className="rounded-full hover:scale-110 transition-transform cursor-pointer"
                    >
                      {renderAvatarContent(getOperatorAvatar(p.usuario), p.fullName, 'w-6 h-6 text-[10px]')}
                    </button>
                    <PauseCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="font-black text-white inline-flex items-center gap-1">
                      <span>{p.fullName}</span>
                      <ExternalLink className="w-3 h-3 text-amber-300" />
                    </span>
                    <span className="text-[10px] font-mono text-gray-400">({p.usuario})</span>
                    {p.lotes.length > 0 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300">
                        Lote: {p.lotes.join(', ')}
                      </span>
                    )}
                    {p.paseDetalle && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300">
                        {p.paseDetalle}
                      </span>
                    )}
                    {p.devices.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/15 text-[9px] font-mono text-sky-300 inline-flex items-center gap-1">
                        <Monitor className="w-2.5 h-2.5" />
                        {p.devices.join(' + ')}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-amber-200/90">
                      • En pausa desde <strong>{p.pausedSinceTime || '—'}</strong>{' '}
                      {p.elapsedLabel ? `(${p.elapsedLabel})` : ''}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-gray-500 py-1">
                Ningún operador tiene una sesión o lote activo en este instante.
              </div>
            )}
          </div>

          {/* Resumen rápido del período activo */}
          <div className="bg-[#12161f] border border-[#00f2fe]/30 rounded-2xl p-4 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#00f2fe]" />
                <h2 className="text-xs font-black uppercase tracking-wider text-white">
                  Resumen de Actividad • <span className="text-[#00f2fe]">{periodSummary.label}</span>
                </h2>
              </div>
              <span className="text-[11px] text-gray-400">
                Haz clic en una métrica de la tarjeta para filtrarla, o en el nombre para ir a su módulo
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2">
              <div className="p-3 rounded-xl bg-[#0d1017] border border-[#00f2fe]/40">
                <div className="text-[10px] font-black uppercase text-[#00f2fe]">
                  Total {periodSummary.label}
                </div>
                <div className="text-lg font-black text-white mt-0.5">
                  {periodSummary.totalAcciones.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Acciones</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-white/10">
                <div className="text-[10px] font-black uppercase text-gray-300">SKUs Únicos</div>
                <div className="text-lg font-black text-white mt-0.5">
                  {periodSummary.skusUnicos.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Distintos</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-cyan-500/25">
                <div className="text-[10px] font-black uppercase text-cyan-300">Digitados</div>
                <div className="text-lg font-black text-[#00f2fe] mt-0.5">
                  {periodSummary.digitados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Newsoft (Col O)</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-rose-500/25">
                <div className="text-[10px] font-black uppercase text-rose-300">Cerrados</div>
                <div className="text-lg font-black text-rose-400 mt-0.5">
                  {periodSummary.cerrados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Candado (Col I)</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-emerald-500/25">
                <div className="text-[10px] font-black uppercase text-emerald-300">Validados</div>
                <div className="text-lg font-black text-emerald-400 mt-0.5">
                  {periodSummary.validados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Conteo (Col A)</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-amber-500/25">
                <div className="text-[10px] font-black uppercase text-amber-300">Ediciones</div>
                <div className="text-lg font-black text-amber-300 mt-0.5">
                  {periodSummary.ediciones.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Cant. / Ubi.</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-cyan-300/25">
                <div className="text-[10px] font-black uppercase text-cyan-200">Actualizados</div>
                <div className="text-lg font-black text-cyan-200 mt-0.5">
                  {periodSummary.actualizados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Cant. Actualizada</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-orange-500/25">
                <div className="text-[10px] font-black uppercase text-orange-300">Revisados</div>
                <div className="text-lg font-black text-orange-300 mt-0.5">
                  {periodSummary.revisados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Sin revisión</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-sky-500/25">
                <div className="text-[10px] font-black uppercase text-sky-300">Creación</div>
                <div className="text-lg font-black text-sky-300 mt-0.5">
                  {periodSummary.creados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Nuevos ítems</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-red-500/25">
                <div className="text-[10px] font-black uppercase text-red-300">Eliminados</div>
                <div className="text-lg font-black text-red-400 mt-0.5">
                  {periodSummary.eliminados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Bajas</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-teal-500/25">
                <div className="text-[10px] font-black uppercase text-teal-300">Restaurados</div>
                <div className="text-lg font-black text-teal-300 mt-0.5">
                  {periodSummary.restaurados.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Recuperados</div>
              </div>

              <div className="p-3 rounded-xl bg-[#0d1017] border border-emerald-500/25">
                <div className="text-[10px] font-black uppercase text-emerald-300">Unidades</div>
                <div className="text-lg font-black text-emerald-300 mt-0.5">
                  {periodSummary.unidadesMovidas.toLocaleString()}
                </div>
                <div className="text-[9px] text-gray-400">Piezas movidas</div>
              </div>
            </div>
          </div>

          {/* Gráficas en Vivo del Período Activo (Ritmo por Hora + Ranking en Vivo) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#00f2fe]" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Ritmo por Hora • {periodSummary.label} (7 AM – 6 PM)
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-gray-400">Acciones / Piezas</span>
              </div>

              <div className="grid grid-cols-12 gap-1 items-end h-52 pt-4 px-2 bg-[#0d1017] rounded-xl border border-white/5">
                {liveChartsData.hours.map((h) => {
                  const pct = Math.max(
                    6,
                    Math.round((h.acciones / liveChartsData.maxHourActions) * 100)
                  );
                  return (
                    <div
                      key={h.hour}
                      className="flex flex-col items-center gap-1 h-full justify-end pb-2"
                    >
                      <span className="text-[9px] font-mono font-black text-[#00f2fe]">
                        {h.acciones > 0 ? h.acciones : ''}
                      </span>
                      <div className="w-full max-w-[18px] h-32 bg-white/5 rounded-md flex items-end overflow-hidden p-0.5">
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full rounded-sm bg-gradient-to-t from-[#00f2fe] to-emerald-400 transition-all duration-500"
                        />
                      </div>
                      <span className="text-[9px] font-black text-gray-300 uppercase">
                        {h.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Ranking en Vivo por Operador • {periodSummary.label}
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-gray-400">
                  Acciones Totales vs Unidades Movidas
                </span>
              </div>

              <div className="space-y-3 bg-[#0d1017] p-3.5 rounded-xl border border-white/5">
                {permanentUserSummaries.map((u, idx) => {
                  const actionPct = Math.max(
                    4,
                    Math.round((u.totalAcciones / liveChartsData.maxUserActions) * 100)
                  );
                  const unitPct = Math.max(
                    4,
                    Math.round((u.unidadesProcesadas / liveChartsData.maxUserUnits) * 100)
                  );
                  return (
                    <div key={u.usuario} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-black text-amber-400">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenOperatorProfileModal(u.usuario)}
                            title="Ver ficha completa"
                            className="rounded-full hover:scale-110 transition-transform cursor-pointer"
                          >
                            {renderAvatarContent(getOperatorAvatar(u.usuario), u.fullName, 'w-5 h-5 text-[9px]')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJumpToOperatorWork(u.usuario)}
                            className="font-black text-white hover:text-[#00f2fe] uppercase cursor-pointer"
                          >
                            {u.fullName}
                          </button>
                          <span className="text-[10px] font-mono text-gray-400">({u.usuario})</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span className="text-[#00f2fe] font-bold">
                            {u.totalAcciones.toLocaleString()} acc.
                          </span>
                          <span className="text-emerald-300 font-bold">
                            {u.unidadesProcesadas.toLocaleString()} pcs
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${actionPct}%` }}
                            className="h-full bg-[#00f2fe] rounded-full transition-all duration-500"
                          />
                        </div>
                        <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${unitPct}%` }}
                            className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tarjetas de Rendimiento por Operador */}
          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#00f2fe]" />
                <h2 className="text-xs font-black uppercase tracking-wider text-white">
                  Rendimiento por Operador • {periodSummary.label}
                </h2>
              </div>
              {dateRangeFilter !== 'SEASON' && leadAdminDirectSheetAdjustments.totalAcciones > 0 && (
                <button
                  type="button"
                  onClick={() => setDateRangeFilter('SEASON')}
                  className="text-[11px] font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  Ver acumulado completo de Temporada (incluye carga inicial de JUAN MERCADO)
                </button>
              )}
            </div>

            {permanentUserSummaries.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {permanentUserSummaries.map((u, idx) => {
                  const isPaused = Boolean(!u.estaActivoAhora && u.pausedInfo);

                  return (
                    <div
                      key={u.usuario}
                      onClick={() => handleOpenOperatorDetail(u.usuario, 'ALL')}
                      title="Clic en la tarjeta para ver todos los movimientos del operador"
                      className={`p-4 rounded-2xl border transition-colors space-y-3 cursor-pointer ${
                        isPaused
                          ? 'bg-[#0d1017] border-amber-500/40 hover:border-amber-400'
                          : 'bg-[#0d1017] border-white/10 hover:border-[#00f2fe]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full border font-black text-xs flex items-center justify-center bg-amber-500/20 border-amber-400/40 text-amber-300 shrink-0">
                            {idx === 0 && u.totalAcciones > 0 ? (
                              <Award className="w-3.5 h-3.5" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenOperatorProfileModal(u.usuario);
                            }}
                            title="Ver ficha completa, contacto y galería"
                            className="rounded-full hover:scale-110 transition-transform cursor-pointer shrink-0"
                          >
                            {renderAvatarContent(getOperatorAvatar(u.usuario), u.fullName, 'w-8 h-8 text-xs')}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white uppercase flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleJumpToOperatorWork(u.usuario);
                                }}
                                title="Clic para ir adonde está trabajando este operador"
                                className="hover:text-[#00f2fe] underline decoration-white/20 hover:decoration-[#00f2fe] inline-flex items-center gap-1 cursor-pointer text-left truncate"
                              >
                                <span className="truncate">{u.fullName}</span>
                                <ExternalLink className="w-3 h-3 text-[#00f2fe] shrink-0" />
                              </button>
                              <span className="text-[10px] font-mono text-gray-400">
                                ({u.usuario})
                              </span>
                              {u.estaActivoAhora ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[9px] font-mono text-emerald-300">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                                  EN VIVO
                                </span>
                              ) : isPaused && u.pausedInfo ? (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[9px] font-mono text-amber-300">
                                  <PauseCircle className="w-2.5 h-2.5" />
                                  EN PAUSA
                                  {u.pausedInfo.lotes.length > 0
                                    ? ` • LOTE ${u.pausedInfo.lotes.join(', ')}`
                                    : u.pausedInfo.paseDetalle
                                    ? ` • ${u.pausedInfo.paseDetalle}`
                                    : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[9px] font-mono text-gray-400">
                                  HISTÓRICO
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-gray-400 truncate">
                              {isPaused && u.pausedInfo
                                ? `En pausa desde ${u.pausedInfo.pausedSinceTime || '—'} (${u.pausedInfo.elapsedLabel})`
                                : `Última actividad: ${u.ultimaActividad}`}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-base font-black text-[#00f2fe]">
                            {u.totalAcciones.toLocaleString()}
                          </div>
                          <div className="text-[9px] uppercase font-bold text-gray-400">
                            Acciones Totales
                          </div>
                        </div>
                      </div>

                      {/* Indicadores clicables individualmente */}
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 text-center pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'DIGITADO');
                          }}
                          title="Filtrar solo Digitados en Newsoft"
                          className="p-2 rounded-lg bg-[#12161f] border border-cyan-500/20 hover:border-cyan-400 hover:bg-cyan-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Digitados</div>
                          <div className="text-sm font-black text-[#00f2fe] mt-0.5">
                            {u.digitados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'CERRADO');
                          }}
                          title="Filtrar solo Cerrados con Candado"
                          className="p-2 rounded-lg bg-[#12161f] border border-rose-500/20 hover:border-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Cerrados</div>
                          <div className="text-sm font-black text-rose-400 mt-0.5">
                            {u.cerrados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'VALIDADO');
                          }}
                          title="Filtrar solo Validados"
                          className="p-2 rounded-lg bg-[#12161f] border border-emerald-500/20 hover:border-emerald-400 hover:bg-emerald-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Validados</div>
                          <div className="text-sm font-black text-emerald-400 mt-0.5">
                            {u.validados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'EDICION');
                          }}
                          title="Filtrar solo Ediciones de Cantidad / Ubicación"
                          className="p-2 rounded-lg bg-[#12161f] border border-amber-500/20 hover:border-amber-400 hover:bg-amber-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Ediciones</div>
                          <div className="text-sm font-black text-amber-300 mt-0.5">
                            {u.ediciones.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'ACTUALIZADO');
                          }}
                          title="Filtrar solo Actualizados"
                          className="p-2 rounded-lg bg-[#12161f] border border-cyan-300/20 hover:border-cyan-300 hover:bg-cyan-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Actualizados</div>
                          <div className="text-sm font-black text-cyan-200 mt-0.5">
                            {u.actualizados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'REVISADO');
                          }}
                          title="Filtrar solo Revisados"
                          className="p-2 rounded-lg bg-[#12161f] border border-orange-500/20 hover:border-orange-400 hover:bg-orange-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Revisados</div>
                          <div className="text-sm font-black text-orange-300 mt-0.5">
                            {u.revisados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'CREACION');
                          }}
                          title="Filtrar solo Artículos Creados"
                          className="p-2 rounded-lg bg-[#12161f] border border-sky-500/20 hover:border-sky-400 hover:bg-sky-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Creación</div>
                          <div className="text-sm font-black text-sky-300 mt-0.5">
                            {u.creados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'ELIMINADO');
                          }}
                          title="Filtrar solo Artículos Eliminados"
                          className="p-2 rounded-lg bg-[#12161f] border border-red-500/20 hover:border-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Eliminados</div>
                          <div className="text-sm font-black text-red-400 mt-0.5">
                            {u.eliminados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'RESTAURADO');
                          }}
                          title="Filtrar solo Artículos Restaurados"
                          className="p-2 rounded-lg bg-[#12161f] border border-teal-500/20 hover:border-teal-400 hover:bg-teal-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Restaurados</div>
                          <div className="text-sm font-black text-teal-300 mt-0.5">
                            {u.restaurados.toLocaleString()}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenOperatorDetail(u.usuario, 'SLACK');
                          }}
                          title="Filtrar solo Alertas enviadas a Slack"
                          className="p-2 rounded-lg bg-[#12161f] border border-purple-500/20 hover:border-purple-400 hover:bg-purple-500/15 transition-colors cursor-pointer"
                        >
                          <div className="text-[10px] text-gray-400 font-bold">Slack</div>
                          <div className="text-sm font-black text-purple-300 mt-0.5">
                            {u.alertasSlack.toLocaleString()}
                          </div>
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-gray-400 pt-1">
                        <span>
                          SKUs distintos:{' '}
                          <strong className="text-white">
                            {u.codigosUnicosCount.toLocaleString()}
                          </strong>
                        </span>
                        <span>
                          Unidades movidas:{' '}
                          <strong className="text-emerald-300">
                            {u.unidadesProcesadas.toLocaleString()}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-gray-400 bg-[#0d1017] rounded-xl border border-white/5">
                No hay operadores activos visibles. Usa <strong>Config.</strong> si deseas restaurar algún usuario retirado.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 2: RESUMEN SEMANAL Y GRÁFICAS POR USUARIO                     */}
      {/* ===================================================================== */}
      {activeTab === 'RESUMEN_GRAFICAS' && (
        <div className="space-y-4">
          {/* Tarjetas Globales de la Hoja PROGRESO */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-gray-400">Total Artículos</div>
              <div className="text-2xl font-black text-white mt-1">
                {sheetStats.totalItems.toLocaleString()}
              </div>
              <div className="text-[10px] text-gray-500 mt-0.5">Base Nave 6 (Acumulado)</div>
            </div>

            <div className="bg-[#12161f] border border-emerald-500/30 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-emerald-400">
                Validados (Col A)
              </div>
              <div className="text-2xl font-black text-emerald-400 mt-1">
                {sheetStats.validados.toLocaleString()}
              </div>
              <div className="text-[10px] text-emerald-300/70 mt-0.5">
                {sheetStats.totalItems > 0
                  ? `${((sheetStats.validados / sheetStats.totalItems) * 100).toFixed(1)}% total hoja`
                  : '0%'}
              </div>
            </div>

            <div className="bg-[#12161f] border border-rose-500/30 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-rose-400">Cerrados Candado</div>
              <div className="text-2xl font-black text-rose-400 mt-1">
                {sheetStats.cerrados.toLocaleString()}
              </div>
              <div className="text-[10px] text-rose-300/70 mt-0.5">Col A + Col I (Total)</div>
            </div>

            <div className="bg-[#12161f] border border-cyan-500/30 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-[#00f2fe]">Digitado Newsoft</div>
              <div className="text-2xl font-black text-[#00f2fe] mt-1">
                {sheetStats.digitados.toLocaleString()}
              </div>
              <div className="text-[10px] text-cyan-300/70 mt-0.5">Columna O (Total)</div>
            </div>

            <div className="bg-[#12161f] border border-amber-500/30 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-amber-400">Pendientes</div>
              <div className="text-2xl font-black text-amber-400 mt-1">
                {sheetStats.pendientes.toLocaleString()}
              </div>
              <div className="text-[10px] text-amber-300/70 mt-0.5">Por contar/validar</div>
            </div>

            <div className="bg-[#12161f] border border-purple-500/30 rounded-2xl p-3.5">
              <div className="text-[10px] font-black uppercase text-purple-300">
                Operadores Temporada
              </div>
              <div className="text-2xl font-black text-purple-300 mt-1">
                {permanentUserSummaries.length}
              </div>
              <div className="text-[10px] text-purple-300/70 mt-0.5">
                {activeLiveOperators.length} activo(s) ahora
              </div>
            </div>
          </div>

          {/* Gráficas Comparativas */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#00f2fe]" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Actividad Semanal por Día (Lun – Sáb)
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-gray-400">Clic en un día para filtrar</span>
              </div>

              <div className="grid grid-cols-6 gap-2 items-end h-52 pt-4 px-2 bg-[#0d1017] rounded-xl border border-white/5">
                {weeklyChartsData.days.map((d) => {
                  const pct = Math.max(
                    6,
                    Math.round((d.acciones / weeklyChartsData.maxDayActions) * 100)
                  );
                  const isDaySelected =
                    dateRangeFilter === 'CUSTOM_DAY' && customDateIso === d.isoDate;
                  return (
                    <button
                      key={d.name}
                      type="button"
                      onClick={() => {
                        setCustomDateIso(d.isoDate);
                        setDateRangeFilter('CUSTOM_DAY');
                      }}
                      title={`Ver productividad del ${d.name} (${d.isoDate})`}
                      className={`flex flex-col items-center gap-1.5 h-full justify-end pb-2 rounded-lg transition-colors cursor-pointer ${
                        isDaySelected ? 'bg-amber-400/15 ring-1 ring-amber-400/60' : 'hover:bg-white/5'
                      }`}
                    >
                      <span className="text-[10px] font-mono font-black text-[#00f2fe]">
                        {d.acciones}
                      </span>
                      <div className="w-full max-w-[34px] h-32 bg-white/5 rounded-lg flex items-end overflow-hidden p-0.5">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-md transition-all duration-500 ${
                            isDaySelected
                              ? 'bg-gradient-to-t from-amber-400 to-yellow-300'
                              : 'bg-gradient-to-t from-[#00f2fe] to-emerald-400'
                          }`}
                        />
                      </div>
                      <span
                        className={`text-[10px] font-black uppercase ${
                          isDaySelected ? 'text-amber-300' : 'text-gray-300'
                        }`}
                      >
                        {d.name.slice(0, 3)}
                      </span>
                      <span className="text-[9px] font-mono text-gray-500">
                        {d.unidades.toLocaleString()}u
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-black uppercase text-white tracking-wider">
                    Ranking y Comparativa por Usuario • {periodSummary.label}
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-gray-400">
                  Acciones Totales vs Unidades Movidas
                </span>
              </div>

              <div className="space-y-3 bg-[#0d1017] p-3.5 rounded-xl border border-white/5">
                {permanentUserSummaries.map((u, idx) => {
                  const actionPct = Math.max(
                    4,
                    Math.round((u.totalAcciones / weeklyChartsData.maxUserActions) * 100)
                  );
                  const unitPct = Math.max(
                    4,
                    Math.round((u.unidadesProcesadas / weeklyChartsData.maxUserUnits) * 100)
                  );
                  return (
                    <div key={u.usuario} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-black text-amber-400">
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleOpenOperatorProfileModal(u.usuario)}
                            title="Ver ficha completa"
                            className="rounded-full hover:scale-110 transition-transform cursor-pointer"
                          >
                            {renderAvatarContent(getOperatorAvatar(u.usuario), u.fullName, 'w-5 h-5 text-[9px]')}
                          </button>
                          <span className="font-black text-white uppercase">{u.fullName}</span>
                          <span className="text-[10px] font-mono text-gray-400">({u.usuario})</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[11px]">
                          <span className="text-[#00f2fe] font-bold">
                            {u.totalAcciones.toLocaleString()} acc.
                          </span>
                          <span className="text-emerald-300 font-bold">
                            {u.unidadesProcesadas.toLocaleString()} pcs
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full h-2 bg-white/5 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${actionPct}%` }}
                            className="h-full bg-[#00f2fe] rounded-full transition-all duration-500"
                          />
                        </div>
                        <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${unitPct}%` }}
                            className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PESTAÑA 3: DETALLES DE ARTÍCULOS PROCESADOS (PAGINADO RÁPIDO)         */}
      {/* ===================================================================== */}
      {activeTab === 'DETALLE_ARTICULOS' && (
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-black uppercase tracking-wider text-white">
                Detalle de Artículos Procesados ({filteredEvents.length.toLocaleString()}) •{' '}
                <span className="text-[#00f2fe]">{periodSummary.label}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedUserFilter}
                onChange={(e) => setSelectedUserFilter(e.target.value)}
                className="bg-[#0d1017] border border-white/15 text-xs text-white rounded-xl px-3 py-1.5 outline-none font-bold cursor-pointer"
              >
                <option value="ALL">Todos los Usuarios</option>
                {permanentUserSummaries.map((u) => (
                  <option key={u.usuario} value={u.usuario}>
                    {u.fullName} ({u.usuario} • {u.totalAcciones})
                  </option>
                ))}
              </select>

              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="bg-[#0d1017] border border-white/15 text-xs text-white rounded-xl px-3 py-1.5 outline-none font-bold cursor-pointer"
              >
                <option value="ALL">Todas las Acciones</option>
                <option value="DIGITADO">Digitado Newsoft (Col O)</option>
                <option value="CERRADO">Cerrado con Candado (Col I)</option>
                <option value="VALIDADO">Validado Conteo (Col A)</option>
                <option value="ACTUALIZADO">Actualizados (Marca Quitada)</option>
                <option value="REVISADO">Revisados (Sin etiqueta Revisión)</option>
                <option value="CREACION">Creación de Artículo</option>
                <option value="ELIMINADO">Eliminado</option>
                <option value="RESTAURADO">Restaurado</option>
                <option value="EDICION">Edición Cantidad / Ubicación</option>
                <option value="SLACK">Alerta Slack</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar código, ítem o rack..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none w-52"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto custom-scrollbar border border-white/5 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#0d1017] z-10">
                <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                  <th className="py-2.5 px-3">Usuario / Nombre</th>
                  <th className="py-2.5 px-3">Qué Hizo</th>
                  <th className="py-2.5 px-3">Código</th>
                  <th className="py-2.5 px-3">Artículo</th>
                  <th className="py-2.5 px-3">Ubicación</th>
                  <th className="py-2.5 px-3 text-right">Cantidad</th>
                  <th className="py-2.5 px-3 text-right">Fecha y Hora</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paginatedEvents.length > 0 ? (
                  paginatedEvents.map((ev) => {
                    const userId = normalizeOperatorName(ev.usuario);
                    const fullName = getOperatorFullName(userId);
                    return (
                      <tr key={ev.id} className="hover:bg-white/5">
                        <td className="py-2 px-3 uppercase">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenOperatorProfileModal(userId)}
                              title="Ver ficha completa"
                              className="rounded-full hover:scale-110 transition-transform cursor-pointer"
                            >
                              {renderAvatarContent(getOperatorAvatar(userId), fullName, 'w-6 h-6 text-[10px]')}
                            </button>
                            <div>
                              <div className="font-black text-white">{fullName}</div>
                              <div className="text-[10px] font-mono text-gray-400">{userId}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 px-3">{getActionBadge(ev.accion)}</td>
                        <td className="py-2 px-3 font-mono font-bold text-amber-400">{ev.codigo}</td>
                        <td className="py-2 px-3 text-gray-200 max-w-[260px] truncate">{ev.item}</td>
                        <td className="py-2 px-3 font-mono text-gray-300">{ev.ubicacion || '-'}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-[#00f2fe]">
                          {(Number(ev.cantidad) || 0).toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[11px] text-gray-400">
                          {ev.fecha}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-gray-500 text-xs">
                      No hay registros que coincidan con los filtros seleccionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredEvents.length > PAGE_SIZE && (
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span className="text-gray-400 font-mono">
                Mostrando {((detailPage - 1) * PAGE_SIZE + 1).toLocaleString()}–
                {Math.min(detailPage * PAGE_SIZE, filteredEvents.length).toLocaleString()} de{' '}
                {filteredEvents.length.toLocaleString()}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={detailPage <= 1}
                  onClick={() => setDetailPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Anterior</span>
                </button>
                <span className="font-mono font-black text-[#00f2fe]">
                  Página {detailPage} / {totalDetailPages}
                </span>
                <button
                  type="button"
                  disabled={detailPage >= totalDetailPages}
                  onClick={() => setDetailPage((p) => Math.min(totalDetailPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal PIN Maestro para entrar a Config. */}
      {isConfigPinModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-sm p-6 shadow-[0_0_35px_rgba(245,158,11,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <KeyRound className="w-4 h-4" /> Acceso a Config. de Operadores
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsConfigPinModalOpen(false);
                  setConfigPinInput('');
                  setConfigPinError(false);
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 text-center">
              Ingresa la clave maestra para administrar y retirar usuarios del panel de KPI:
            </p>

            <input
              type="password"
              maxLength={6}
              value={configPinInput}
              onChange={(e) => {
                setConfigPinInput(e.target.value);
                setConfigPinError(false);
              }}
              placeholder="••••••"
              className="w-full text-center text-xl tracking-[0.4em] py-2.5 rounded-xl bg-[#0d1017] border border-amber-500/40 text-white focus:border-amber-400 outline-none font-mono"
              onKeyDown={(e) => e.key === 'Enter' && handleVerifyConfigPin()}
              autoFocus
            />

            {configPinError && (
              <p className="text-xs text-rose-400 font-bold text-center">
                Clave incorrecta. Inténtalo de nuevo.
              </p>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsConfigPinModalOpen(false);
                  setConfigPinInput('');
                  setConfigPinError(false);
                }}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleVerifyConfigPin}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-black rounded-xl text-xs cursor-pointer"
              >
                Entrar a Config.
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Config.: Retirar / Restaurar Operadores */}
      {isConfigModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col p-5 shadow-[0_0_40px_rgba(0,242,254,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase text-white tracking-wide flex items-center gap-2">
                    <span>Config. • Gestión de Operadores KPI</span>
                    {savingHiddenOps && (
                      <span className="text-[10px] font-mono text-[#00f2fe]">Guardando...</span>
                    )}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    Retira usuarios del tablero y filtros o vuelve a habilitarlos cuando quieras
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsConfigModalOpen(false)}
                className="p-1.5 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 custom-scrollbar space-y-2 pr-1">
              {allOperatorSummaries.length > 0 ? (
                allOperatorSummaries.map((op) => {
                  const isHidden = hiddenOperatorsSet.has(op.usuario);
                  return (
                    <div
                      key={op.usuario}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs transition-colors ${
                        isHidden
                          ? 'bg-rose-500/10 border-rose-500/30 opacity-80'
                          : 'bg-[#0d1017] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {renderAvatarContent(getOperatorAvatar(op.usuario), op.fullName, 'w-8 h-8 text-xs')}
                        <div className="space-y-0.5">
                          <div className="font-black text-white uppercase flex items-center gap-2">
                            <span>{op.fullName}</span>
                            <span className="text-[10px] font-mono text-gray-400">({op.usuario})</span>
                            {isHidden ? (
                              <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-mono text-rose-300">
                                RETIRADO
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-mono text-emerald-300">
                                VISIBLE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Acciones en período:{' '}
                            <strong className="text-gray-200">
                              {op.totalAcciones.toLocaleString()}
                            </strong>{' '}
                            • {op.ultimaActividad}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleHideOperator(op.usuario)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                          isHidden
                            ? 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border-emerald-500/40'
                            : 'bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border-rose-500/40'
                        }`}
                      >
                        {isHidden ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Restaurar</span>
                          </>
                        ) : (
                          <>
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>Retirar</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-10 text-center text-xs text-gray-400">
                  No hay usuarios registrados todavía.
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(false)}
                className="px-5 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-black font-black text-xs cursor-pointer"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
