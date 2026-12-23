import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  BarChart3,
  Users,
  Radio,
  RefreshCw,
  Calendar,
  Award,
  Layers,
  Search,
  Activity,
  Clock,
  ChevronLeft,
  ChevronRight,
  Upload,
  Send,
  Keyboard,
  ArrowUpRight,
  PauseCircle,
  Mail,
  MessageSquare,
  Wrench,
  PlusCircle,
  X,
  CheckCircle2,
  ExternalLink,
  Settings,
  KeyRound,
  UserMinus,
  UserCheck,
  Monitor,
} from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import { ProductionActivityLog, ProductionKpiModule } from '../types';
import {
  PROD_ACTIVITY_GLOBAL_ID,
  PROD_KPI_TABLE,
  PROD_PRESENCE_PREFIX,
  PROD_ACTIVITY_LOCAL_CACHE,
  PROD_PRESENCE_LOCAL_CACHE,
  PROD_BROADCAST_CHANNEL,
  PROD_INACTIVITY_THRESHOLD_MS,
  PROD_PRESENCE_RETENTION_MS,
  USER_PROFILES_LOCAL_CACHE,
  ExtendedProductionPresence,
  normalizeProdUser,
  getProdUserFullName,
  getStoredUserProfile,
  syncAppImprovementsForLead,
  logProductionActivity,
} from '../utils/productionActivityTracker';
import {
  renderAvatarContent,
  GLOBAL_USER_AVATARS_DOC_ID,
  openCollaboratorProfile,
} from '../components/Header';

interface ProductionKpiViewProps {
  authenticatedUser?: string | null;
  onNavigateToUserLocation?: (moduleName: string, sectionText?: string) => void;
}

type DateFilter = 'TODAY' | 'YESTERDAY' | 'WEEK' | 'ALL' | 'CUSTOM';
type TabKey = 'LIVE_KPI' | 'HISTORIAL';

const PAGE_SIZE = 50;
const MASTER_PIN = '030621';
const PROD_HIDDEN_USERS_DOC_ID = 'global_prod_hidden_operators';
const PROD_HIDDEN_USERS_CACHE_KEY = 'boombah_prod_hidden_operators_v1';

const TEAM_MEMBERS_LIST = [
  'JMERCADO',
  'JRMERCADO',
  'MCAPELLAN',
  'NMARTINEZ',
  'JHILARIO',
  'JMAYOR',
  'NMERCADO',
];

function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatModuleBadge(mod: string): { label: string; className: string } {
  const m = String(mod || '').toUpperCase().trim();
  if (m === 'CUADRE_M') {
    return {
      label: 'CUADRE M',
      className: 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40',
    };
  }
  if (m === 'CUADRE_F') {
    return {
      label: 'CUADRE F',
      className: 'bg-pink-500/20 text-pink-300 border border-pink-400/40',
    };
  }
  if (m === 'WIP' || m === 'INCOMPLETOS' || m === 'REEMPLAZOS') {
    return {
      label: m,
      className: 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/40',
    };
  }
  if (m === 'MASTER_DB') {
    return {
      label: 'BASE MAESTRA',
      className: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40',
    };
  }
  if (m === 'GOOGLE_SHEET') {
    return {
      label: 'GOOGLE SHEET',
      className: 'bg-amber-500/20 text-amber-300 border border-amber-400/40',
    };
  }
  if (m === 'GMAIL') {
    return {
      label: 'CORREO GMAIL',
      className: 'bg-blue-500/20 text-blue-300 border border-blue-400/40',
    };
  }
  if (m === 'SLACK') {
    return {
      label: 'SLACK',
      className: 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/40',
    };
  }
  if (m === 'APP_MEJORA') {
    return {
      label: 'MEJORA APP',
      className: 'bg-amber-500/20 text-amber-300 border border-amber-400/40',
    };
  }
  return {
    label: 'WORKSPACE',
    className: 'bg-purple-500/20 text-purple-300 border border-purple-400/40',
  };
}

function formatLocationText(p: ExtendedProductionPresence): string {
  const dayClean = String(p.day || '').trim();
  const lineClean = String(p.line || '').trim();
  if (dayClean === 'INICIO' || dayClean === 'EN_LINEA') {
    return lineClean || 'En línea';
  }
  const rowPart = p.rowNumber ? ` (Fila #${p.rowNumber})` : '';
  return `${dayClean} • ${lineClean}${rowPart}`;
}

function formatElapsedCompact(elapsedMs: number): string {
  const totalMin = Math.max(1, Math.floor(elapsedMs / 60000));
  if (totalMin < 60) return `hace ${totalMin}m`;
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `hace ${hrs}h ${mins}m` : `hace ${hrs}h`;
}

export const ProductionKpiView: React.FC<ProductionKpiViewProps> = ({
  authenticatedUser,
  onNavigateToUserLocation,
}) => {
  const [activeTab, setActiveTab] = useState<TabKey>('LIVE_KPI');
  const [dateFilter, setDateFilter] = useState<DateFilter>('TODAY');
  const [customDate, setCustomDate] = useState<string>(() => toLocalIsoDate(new Date()));
  const [userFilter, setUserFilter] = useState<string>('ALL');
  const [moduleFilter, setModuleFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [loading, setLoading] = useState<boolean>(false);
  const [nowTs, setNowTs] = useState<number>(() => Date.now());
  const [avatarVersion, setAvatarVersion] = useState<number>(0);

  // Gestión de usuarios ocultos / retirados (igual que Inventario Nave 6)
  const [hiddenUsers, setHiddenUsers] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(PROD_HIDDEN_USERS_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.map(normalizeProdUser).filter(Boolean)));
        }
      }
    } catch {}
    return [];
  });
  const [isConfigPinModalOpen, setIsConfigPinModalOpen] = useState<boolean>(false);
  const [configPinInput, setConfigPinInput] = useState<string>('');
  const [configPinError, setConfigPinError] = useState<boolean>(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState<boolean>(false);
  const [savingHiddenUsers, setSavingHiddenUsers] = useState<boolean>(false);

  // Modal rápido para registrar acción de supervisión / correo / Slack / mejora
  const [isSupervisionModalOpen, setIsSupervisionModalOpen] = useState<boolean>(false);
  const [supTargetUser, setSupTargetUser] = useState<string>('MCAPELLAN');
  const [supCategory, setSupCategory] = useState<string>('SUPERVISION');
  const [supPo, setSupPo] = useState<string>('');
  const [supDetail, setSupDetail] = useState<string>('');
  const [savingSup, setSavingSup] = useState<boolean>(false);

  const [logs, setLogs] = useState<ProductionActivityLog[]>(() => {
    try {
      const saved = localStorage.getItem(PROD_ACTIVITY_LOCAL_CACHE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  const [activePresence, setActivePresence] = useState<ExtendedProductionPresence[]>(() => {
    try {
      const saved = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, ExtendedProductionPresence>;
        const now = Date.now();
        return Object.values(parsed).filter(
          (p) => p && now - p.updatedAt <= PROD_PRESENCE_RETENTION_MS
        );
      }
    } catch {}
    return [];
  });

  const syncingRef = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNowTs(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onAvatarsUpdated = () => setAvatarVersion((v) => v + 1);
    window.addEventListener('boombah_avatars_updated', onAvatarsUpdated);
    return () => window.removeEventListener('boombah_avatars_updated', onAvatarsUpdated);
  }, []);

  const getUserAvatar = useCallback(
    (userId: string, fallbackPicture?: string) => {
      void avatarVersion;
      return getStoredUserProfile(userId)?.picture || fallbackPicture;
    },
    [avatarVersion]
  );

  const handleOpenCollaboratorProfileModal = useCallback(
    (userId: string, fallback?: { picture?: string; email?: string; location?: string }) => {
      const norm = normalizeProdUser(userId);
      const fullName = getProdUserFullName(norm);
      const stored = getStoredUserProfile(norm);
      openCollaboratorProfile({
        fullName,
        userId: norm,
        picture: stored.picture || fallback?.picture,
        email: stored.email || fallback?.email,
        phone: stored.phone,
        location: fallback?.location || 'Control de Producción',
      });
    },
    []
  );

  useEffect(() => {
    setPage(1);
  }, [dateFilter, customDate, userFilter, moduleFilter, searchTerm]);

  const hiddenUsersSet = useMemo(
    () => new Set(hiddenUsers.map(normalizeProdUser)),
    [hiddenUsers]
  );

  const persistHiddenUsers = useCallback(
    async (nextHiddenList: string[]) => {
      const uniqueSorted = Array.from(
        new Set(nextHiddenList.map(normalizeProdUser).filter(Boolean))
      ).sort();

      setHiddenUsers(uniqueSorted);
      try {
        localStorage.setItem(PROD_HIDDEN_USERS_CACHE_KEY, JSON.stringify(uniqueSorted));
      } catch {}

      try {
        const bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
        bc.postMessage({ type: 'PROD_HIDDEN_USERS_UPDATED', hidden: uniqueSorted });
        bc.close();
      } catch {}

      setSavingHiddenUsers(true);
      try {
        if (supabase) {
          await supabase.from('boombah_announcements').upsert({
            id: PROD_HIDDEN_USERS_DOC_ID,
            message: JSON.stringify(uniqueSorted),
            active: true,
            priority: 'AVISO',
            updated_by: normalizeProdUser(authenticatedUser || 'JMERCADO'),
            updated_at: new Date().toISOString(),
          });
        }
      } catch {} finally {
        setSavingHiddenUsers(false);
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

  const handleToggleHideUser = (rawUser: string) => {
    const norm = normalizeProdUser(rawUser);
    const isCurrentlyHidden = hiddenUsersSet.has(norm);
    const nextList = isCurrentlyHidden
      ? hiddenUsers.filter((u) => normalizeProdUser(u) !== norm)
      : [...hiddenUsers, norm];

    if (!isCurrentlyHidden && userFilter === norm) {
      setUserFilter('ALL');
    }

    persistHiddenUsers(nextList);
  };

  const syncFromCloud = useCallback(async (silent = true, forceGithub = false) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    if (!silent) setLoading(true);

    try {
      await syncAppImprovementsForLead(forceGithub);

      const now = Date.now();
      if (supabase) {
        const [
          { data: actRow },
          { data: presRows },
          { data: hiddenRow },
          { data: avatarsRow },
          kpiTableRes,
        ] = await Promise.all([
          supabase
            .from('boombah_announcements')
            .select('message')
            .eq('id', PROD_ACTIVITY_GLOBAL_ID)
            .maybeSingle(),
          supabase
            .from('boombah_announcements')
            .select('id, message, updated_at')
            .like('id', `${PROD_PRESENCE_PREFIX}%`)
            .eq('active', true),
          supabase
            .from('boombah_announcements')
            .select('message')
            .eq('id', PROD_HIDDEN_USERS_DOC_ID)
            .maybeSingle(),
          supabase
            .from('boombah_announcements')
            .select('message')
            .eq('id', GLOBAL_USER_AVATARS_DOC_ID)
            .maybeSingle(),
          supabase
            .from(PROD_KPI_TABLE)
            .select('id, usuario, accion, modulo, orden, detalle, cantidad, fecha, timestamp')
            .order('timestamp', { ascending: false })
            .catch(() => null),
        ]);

        if (avatarsRow?.message) {
          try {
            const cloudAvatars = JSON.parse(avatarsRow.message);
            const rawLocal = localStorage.getItem(USER_PROFILES_LOCAL_CACHE);
            const localProfiles = rawLocal ? JSON.parse(rawLocal) : {};
            let changed = false;
            Object.entries(cloudAvatars).forEach(([uid, info]: [string, any]) => {
              if (info?.picture && localProfiles[uid]?.picture !== info.picture) {
                localProfiles[uid] = {
                  ...(localProfiles[uid] || {}),
                  name: getProdUserFullName(uid),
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

        if (hiddenRow?.message) {
          try {
            const parsedHidden = JSON.parse(hiddenRow.message);
            if (Array.isArray(parsedHidden)) {
              const normHidden = Array.from(
                new Set(parsedHidden.map(normalizeProdUser).filter(Boolean))
              ).sort();
              setHiddenUsers(normHidden);
              localStorage.setItem(PROD_HIDDEN_USERS_CACHE_KEY, JSON.stringify(normHidden));
            }
          } catch {}
        }

        const remoteFromTable: ProductionActivityLog[] = [];
        if (kpiTableRes && Array.isArray(kpiTableRes.data)) {
          for (const row of kpiTableRes.data) {
            if (!row || !row.id) continue;
            const ts = Number(row.timestamp) || 0;
            const dt = new Date(ts);
            remoteFromTable.push({
              id: String(row.id),
              timestamp: ts,
              dateStr: String(row.fecha || ''),
              hour: ts > 0 ? dt.getHours() : 0,
              user: String(row.usuario || 'JMERCADO'),
              module: String(row.modulo || 'WORKSPACE') as ProductionKpiModule,
              action: String(row.accion || 'EDICION') as ProductionActivityLog['action'],
              po: row.orden ? String(row.orden) : undefined,
              pieces: Number(row.cantidad) || 0,
              details: row.detalle ? String(row.detalle) : undefined,
            });
          }
        }

        let remoteLegacy: ProductionActivityLog[] = [];
        if (actRow?.message) {
          try {
            const parsed = JSON.parse(actRow.message);
            if (Array.isArray(parsed)) remoteLegacy = parsed;
          } catch {}
        }

        if (remoteFromTable.length > 0 || remoteLegacy.length > 0) {
          setLogs((prev) => {
            const map = new Map<string, ProductionActivityLog>();
            for (const item of [...remoteFromTable, ...remoteLegacy, ...prev]) {
              if (item?.id) map.set(item.id, item);
            }
            const sorted = Array.from(map.values()).sort(
              (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
            );
            try {
              localStorage.setItem(PROD_ACTIVITY_LOCAL_CACHE, JSON.stringify(sorted));
            } catch {}
            return sorted;
          });
        }

        if (Array.isArray(presRows)) {
          const liveList: ExtendedProductionPresence[] = [];
          const cacheObj: Record<string, ExtendedProductionPresence> = {};
          for (const row of presRows) {
            try {
              const parsed = JSON.parse(row.message) as ExtendedProductionPresence;
              const updatedMs = row.updated_at
                ? new Date(row.updated_at).getTime()
                : parsed.updatedAt;
              if (parsed && now - updatedMs <= PROD_PRESENCE_RETENTION_MS) {
                const normU = normalizeProdUser(parsed.user);
                if (normU === 'OPERADOR') continue;
                const key = `${normU}__${parsed.tabId || 'default'}`;
                const item: ExtendedProductionPresence = {
                  ...parsed,
                  user: normU,
                  updatedAt: updatedMs,
                };
                liveList.push(item);
                cacheObj[key] = item;
              }
            } catch {}
          }
          setActivePresence(liveList);
          try {
            localStorage.setItem(PROD_PRESENCE_LOCAL_CACHE, JSON.stringify(cacheObj));
          } catch {}
        }
      }
    } finally {
      syncingRef.current = false;
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    syncFromCloud(false, false);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.type === 'PROD_ACTIVITY_ADDED' && ev.data.event) {
          setLogs((prev) => {
            if (prev.some((x) => x.id === ev.data.event.id)) return prev;
            return [ev.data.event, ...prev];
          });
        }
        if (ev?.data?.type === 'PROD_HIDDEN_USERS_UPDATED' && Array.isArray(ev.data.hidden)) {
          setHiddenUsers(ev.data.hidden.map(normalizeProdUser));
        }
        if (ev?.data?.type === 'PRESENCE_PING' && ev.data.presence) {
          const p = ev.data.presence as ExtendedProductionPresence;
          const normU = normalizeProdUser(p.user);
          if (normU === 'OPERADOR') return;
          const pKey = `${normU}__${p.tabId || 'default'}`;
          setActivePresence((prev) => {
            const others = prev.filter(
              (x) => `${normalizeProdUser(x.user)}__${x.tabId || 'default'}` !== pKey
            );
            return [...others, { ...p, user: normU }];
          });
        }
      };
    } catch {}

    const iv = setInterval(() => {
      syncFromCloud(true, false);
    }, 4500);

    return () => {
      clearInterval(iv);
      if (bc) bc.close();
    };
  }, [syncFromCloud]);

  // Agrupar todas las pestañas abiertas por usuario (filtrando los usuarios retirados en Config.)
  const groupedCollaboratorSessions = useMemo(() => {
    const byUser = new Map<
      string,
      {
        user: string;
        fullName: string;
        email?: string;
        picture?: string;
        primaryTab: ExtendedProductionPresence;
        allTabs: ExtendedProductionPresence[];
        deviceCount: number;
        isPaused: boolean;
        lastActivityTs: number;
      }
    >();

    const lastLogTsByUser = new Map<string, number>();
    for (const ev of logs) {
      const u = normalizeProdUser(ev.user);
      const ts = ev.timestamp || 0;
      if (ts > (lastLogTsByUser.get(u) || 0)) {
        lastLogTsByUser.set(u, ts);
      }
    }

    const aliveTabs = activePresence.filter((p) => {
      if (nowTs - p.updatedAt > PROD_PRESENCE_RETENTION_MS) return false;
      const u = normalizeProdUser(p.user);
      if (u === 'OPERADOR') return false;
      return !hiddenUsersSet.has(u);
    });

    for (const tab of aliveTabs) {
      const u = normalizeProdUser(tab.user);
      const stored = getStoredUserProfile(u);
      if (!byUser.has(u)) {
        byUser.set(u, {
          user: u,
          fullName: getProdUserFullName(u),
          email: tab.email || stored.email,
          picture: stored.picture || tab.picture,
          primaryTab: tab,
          allTabs: [tab],
          deviceCount: 1,
          isPaused: false,
          lastActivityTs: tab.lastInteractionAt || tab.updatedAt,
        });
      } else {
        const entry = byUser.get(u)!;
        entry.allTabs.push(tab);
        if (!entry.email && (tab.email || stored.email)) entry.email = tab.email || stored.email;
        if (stored.picture || (!entry.picture && tab.picture)) {
          entry.picture = stored.picture || tab.picture;
        }
        const curScore =
          (entry.primaryTab.isFocused ? 10000000000000 : 0) +
          (entry.primaryTab.lastInteractionAt || entry.primaryTab.updatedAt);
        const newScore =
          (tab.isFocused ? 10000000000000 : 0) + (tab.lastInteractionAt || tab.updatedAt);
        if (newScore > curScore) {
          entry.primaryTab = tab;
        }
        entry.lastActivityTs = Math.max(
          entry.lastActivityTs,
          tab.lastInteractionAt || 0,
          lastLogTsByUser.get(u) || 0
        );
      }
    }

    const result = Array.from(byUser.values()).map((entry) => {
      const sortedTabs = [...entry.allTabs].sort((a, b) => {
        const scoreA = (a.isFocused ? 10000000000000 : 0) + (a.lastInteractionAt || a.updatedAt);
        const scoreB = (b.isFocused ? 10000000000000 : 0) + (b.lastInteractionAt || b.updatedAt);
        return scoreB - scoreA;
      });

      const uniqueDevices = new Set(
        sortedTabs.map((t) => t.deviceId || t.deviceLabel || 'dev_default')
      );

      const latestRealAction = Math.max(
        entry.lastActivityTs,
        lastLogTsByUser.get(entry.user) || 0
      );
      const isPaused =
        latestRealAction > 0 && nowTs - latestRealAction > PROD_INACTIVITY_THRESHOLD_MS;

      return {
        ...entry,
        allTabs: sortedTabs,
        deviceCount: Math.max(1, uniqueDevices.size),
        isPaused,
        lastActivityTs: latestRealAction,
      };
    });

    return result.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [activePresence, logs, nowTs, hiddenUsersSet]);

  const activeDigitandoList = useMemo(
    () => groupedCollaboratorSessions.filter((s) => !s.isPaused),
    [groupedCollaboratorSessions]
  );

  const pausedSessionsList = useMemo(
    () => groupedCollaboratorSessions.filter((s) => s.isPaused),
    [groupedCollaboratorSessions]
  );

  const filteredByDate = useMemo(() => {
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startYesterday = startToday - 86400000;
    const dow = now.getDay();
    const diffMon = dow === 0 ? 6 : dow - 1;
    const startWeek = startToday - diffMon * 86400000;

    let cStart = 0;
    let cEnd = 0;
    if (dateFilter === 'CUSTOM' && /^\d{4}-\d{2}-\d{2}$/.test(customDate)) {
      const [y, m, d] = customDate.split('-').map(Number);
      cStart = new Date(y, m - 1, d).getTime();
      cEnd = cStart + 86400000;
    }

    return logs.filter((ev) => {
      const ts = ev.timestamp || 0;
      if (dateFilter === 'TODAY') return ts >= startToday;
      if (dateFilter === 'YESTERDAY') return ts >= startYesterday && ts < startToday;
      if (dateFilter === 'WEEK') return ts >= startWeek;
      if (dateFilter === 'CUSTOM' && cStart > 0) return ts >= cStart && ts < cEnd;
      return true;
    });
  }, [logs, dateFilter, customDate]);

  const summary = useMemo(() => {
    let totalActions = 0;
    let cuadreMCount = 0;
    let cuadreFCount = 0;
    let wipIncompCount = 0;
    let reemplazosCount = 0;
    let gmailCount = 0;
    let slackCount = 0;
    let mejorasAppCount = 0;
    let supervisionCount = 0;
    let totalPieces = 0;
    const uniquePOs = new Set<string>();

    for (const ev of filteredByDate) {
      const uNorm = normalizeProdUser(ev.user);
      if (hiddenUsersSet.has(uNorm)) continue;

      totalActions++;
      totalPieces += Number(ev.pieces) || 0;
      if (ev.po) uniquePOs.add(ev.po);
      const mod = String(ev.module || '').toUpperCase();
      const act = String(ev.action || '').toUpperCase();

      if (mod === 'CUADRE_M') cuadreMCount++;
      else if (mod === 'CUADRE_F') cuadreFCount++;

      if (
        mod === 'WIP' ||
        mod === 'INCOMPLETOS' ||
        act === 'ENVIO_WIP' ||
        act === 'CSV_UPLOAD'
      ) {
        wipIncompCount++;
      }
      if (mod === 'REEMPLAZOS' || act.includes('REEMPLAZO')) {
        reemplazosCount++;
      }
      if (mod === 'GMAIL' || act.includes('CORREO')) {
        gmailCount++;
      }
      if (mod === 'SLACK' || act.includes('SLACK')) {
        slackCount++;
      }
      if (act === 'SUPERVISION') {
        supervisionCount++;
      } else if (mod === 'APP_MEJORA' || act === 'MEJORA_APP') {
        mejorasAppCount++;
      }
    }

    return {
      totalActions,
      cuadreMCount,
      cuadreFCount,
      wipIncompCount,
      reemplazosCount,
      gmailCount,
      slackCount,
      mejorasAppCount,
      supervisionCount,
      totalPieces,
      uniquePOs: uniquePOs.size,
    };
  }, [filteredByDate, hiddenUsersSet]);

  // Lista completa de colaboradores (incluyendo los retirados, para administrarlos en Config.)
  const allUserRankings = useMemo(() => {
    const map = new Map<
      string,
      {
        user: string;
        fullName: string;
        email?: string;
        picture?: string;
        total: number;
        cuadreM: number;
        cuadreF: number;
        wipIncomp: number;
        reemplazos: number;
        gmail: number;
        slack: number;
        mejorasApp: number;
        supervision: number;
        pieces: number;
        uniquePOs: Set<string>;
        lastSeen: string;
        lastTs: number;
        sessionState?: 'LIVE' | 'PAUSED';
        primaryTab?: ExtendedProductionPresence;
        activeTabs: ExtendedProductionPresence[];
        deviceCount: number;
      }
    >();

    const sessionMap = new Map(groupedCollaboratorSessions.map((s) => [s.user, s]));

    const ensure = (rawUser: string) => {
      const u = normalizeProdUser(rawUser);
      if (!map.has(u)) {
        const sess = sessionMap.get(u);
        const stored = getStoredUserProfile(u);
        map.set(u, {
          user: u,
          fullName: getProdUserFullName(u),
          email: sess?.email || stored.email,
          picture: stored.picture || sess?.picture,
          total: 0,
          cuadreM: 0,
          cuadreF: 0,
          wipIncomp: 0,
          reemplazos: 0,
          gmail: 0,
          slack: 0,
          mejorasApp: 0,
          supervision: 0,
          pieces: 0,
          uniquePOs: new Set<string>(),
          lastSeen: '—',
          lastTs: 0,
          sessionState: sess ? (sess.isPaused ? 'PAUSED' : 'LIVE') : undefined,
          primaryTab: sess?.primaryTab,
          activeTabs: sess ? sess.allTabs : [],
          deviceCount: sess ? sess.deviceCount : 1,
        });
      }
      return map.get(u)!;
    };

    if (authenticatedUser) ensure(authenticatedUser);
    TEAM_MEMBERS_LIST.forEach((uid) => ensure(uid));
    sessionMap.forEach((_, u) => ensure(u));
    activePresence.forEach((p) => {
      const u = normalizeProdUser(p?.user);
      if (p?.user && u !== 'OPERADOR') ensure(u);
    });

    for (const ev of filteredByDate) {
      const entry = ensure(ev.user);
      entry.total++;
      entry.pieces += Number(ev.pieces) || 0;
      if (ev.po) entry.uniquePOs.add(ev.po);

      const mod = String(ev.module || '').toUpperCase();
      const act = String(ev.action || '').toUpperCase();

      if (mod === 'CUADRE_M') entry.cuadreM++;
      if (mod === 'CUADRE_F') entry.cuadreF++;
      if (
        mod === 'WIP' ||
        mod === 'INCOMPLETOS' ||
        act === 'ENVIO_WIP' ||
        act === 'CSV_UPLOAD'
      ) {
        entry.wipIncomp++;
      }
      if (mod === 'REEMPLAZOS' || act.includes('REEMPLAZO')) {
        entry.reemplazos++;
      }
      if (mod === 'GMAIL' || act.includes('CORREO')) {
        entry.gmail++;
      }
      if (mod === 'SLACK' || act.includes('SLACK')) {
        entry.slack++;
      }
      if (act === 'SUPERVISION') {
        entry.supervision++;
      } else if (mod === 'APP_MEJORA' || act === 'MEJORA_APP') {
        entry.mejorasApp++;
      }

      if ((ev.timestamp || 0) > entry.lastTs) {
        entry.lastTs = ev.timestamp || 0;
        entry.lastSeen = ev.dateStr;
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [filteredByDate, groupedCollaboratorSessions, authenticatedUser, activePresence]);

  const userRankings = useMemo(
    () => allUserRankings.filter((u) => !hiddenUsersSet.has(u.user) && u.user !== 'OPERADOR'),
    [allUserRankings, hiddenUsersSet]
  );

  const hourlyBars = useMemo(() => {
    const slots = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
    const counts = new Map<number, number>();
    slots.forEach((h) => counts.set(h, 0));
    for (const ev of filteredByDate) {
      if (hiddenUsersSet.has(normalizeProdUser(ev.user))) continue;
      if (counts.has(ev.hour)) {
        counts.set(ev.hour, (counts.get(ev.hour) || 0) + 1);
      }
    }
    const max = Math.max(1, ...Array.from(counts.values()));
    return slots.map((h) => ({
      hour: h,
      label: h === 12 ? '12p' : h > 12 ? `${h - 12}p` : `${h}a`,
      count: counts.get(h) || 0,
      pct: Math.max(6, Math.round(((counts.get(h) || 0) / max) * 100)),
    }));
  }, [filteredByDate, hiddenUsersSet]);

  const tableRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return filteredByDate.filter((ev) => {
      const uNorm = normalizeProdUser(ev.user);
      if (hiddenUsersSet.has(uNorm)) return false;
      if (userFilter !== 'ALL' && uNorm !== userFilter) return false;
      if (moduleFilter !== 'ALL' && String(ev.module) !== moduleFilter) return false;
      if (q) {
        return (
          (ev.po || '').toLowerCase().includes(q) ||
          (ev.line || '').toLowerCase().includes(q) ||
          (ev.details || '').toLowerCase().includes(q) ||
          getProdUserFullName(ev.user).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [filteredByDate, hiddenUsersSet, userFilter, moduleFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const safe = Math.min(page, totalPages);
    return tableRows.slice((safe - 1) * PAGE_SIZE, safe * PAGE_SIZE);
  }, [tableRows, page, totalPages]);

  const handleJumpToTab = useCallback(
    (tab?: ExtendedProductionPresence) => {
      if (!tab || !onNavigateToUserLocation) return;
      onNavigateToUserLocation(String(tab.module || ''), formatLocationText(tab));
    },
    [onNavigateToUserLocation]
  );

  const handleSaveSupervisionLog = async () => {
    if (!supDetail.trim()) return;
    setSavingSup(true);
    try {
      const targetFullName = getProdUserFullName(supTargetUser);
      await logProductionActivity({
        user: 'JMERCADO',
        module: supCategory === 'GMAIL' ? 'GMAIL' : supCategory === 'SLACK' ? 'SLACK' : 'APP_MEJORA',
        action:
          supCategory === 'GMAIL'
            ? 'CORREO_TRABAJO'
            : supCategory === 'SLACK'
            ? 'SLACK_COTEJO'
            : 'SUPERVISION',
        po: supPo.trim().toUpperCase() || undefined,
        details: `[${targetFullName}] ${supDetail.trim()}`,
      });
      setSupDetail('');
      setSupPo('');
      setIsSupervisionModalOpen(false);
      await syncFromCloud(true, false);
    } finally {
      setSavingSup(false);
    }
  };

  return (
    <div className="space-y-4 pb-12 max-w-[1700px] mx-auto">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#12161f] p-4 rounded-2xl border border-amber-400/25 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black uppercase text-white tracking-wide flex flex-wrap items-center gap-2">
              <span>KPIs • Departamento de Control de Producción</span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Presencia & Productividad en Vivo
              </span>
            </h1>
            <p className="text-xs text-gray-400">
              Seguimiento multi-ventana y multi-dispositivo en Cuadre M, Cuadre F, WIP, Incompletos, Reemplazos, Gmail, Slack (✅), Mejoras App y Supervisión
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center bg-[#0d1017] rounded-xl border border-white/10 p-1 text-xs gap-1">
            {(['TODAY', 'YESTERDAY', 'WEEK', 'ALL'] as DateFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setDateFilter(key)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                  dateFilter === key
                    ? 'bg-amber-400 text-black'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                {key === 'TODAY'
                  ? 'Hoy'
                  : key === 'YESTERDAY'
                  ? 'Ayer'
                  : key === 'WEEK'
                  ? 'Esta Semana'
                  : 'Todo'}
              </button>
            ))}

            <label
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                dateFilter === 'CUSTOM'
                  ? 'bg-[#00f2fe] text-black'
                  : 'bg-white/5 text-gray-300 hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setCustomDate(e.target.value);
                    setDateFilter('CUSTOM');
                  }
                }}
                className="bg-transparent text-xs font-mono font-black outline-none cursor-pointer [color-scheme:dark]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => setIsSupervisionModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black font-black text-xs border border-amber-400/50 transition-all cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Registrar Supervisión / Cotejo</span>
          </button>

          <button
            type="button"
            onClick={() => syncFromCloud(false, true)}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 font-bold text-xs border border-white/10 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={handleOpenConfigButton}
            title="Configurar y ocultar/mostrar usuarios (requiere clave maestra)"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black font-black text-xs border border-amber-500/40 transition-all cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Config.</span>
            {hiddenUsers.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500/30 text-rose-100 font-mono text-[10px]">
                -{hiddenUsers.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Pestañas */}
      <div className="flex flex-wrap items-center gap-2 bg-[#12161f] p-2 rounded-2xl border border-white/10">
        <button
          type="button"
          onClick={() => setActiveTab('LIVE_KPI')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase cursor-pointer ${
            activeTab === 'LIVE_KPI'
              ? 'bg-emerald-500 text-black'
              : 'bg-white/5 text-gray-300 hover:text-white'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>1. En Vivo y KPI por Colaborador</span>
          <span className="px-2 py-0.5 rounded-full bg-black/25 font-mono text-[10px]">
            {activeDigitandoList.length} activos
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('HISTORIAL')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase cursor-pointer ${
            activeTab === 'HISTORIAL'
              ? 'bg-amber-400 text-black'
              : 'bg-white/5 text-gray-300 hover:text-white'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>2. Bitácora Detallada ({tableRows.length.toLocaleString()})</span>
        </button>
      </div>

      {activeTab === 'LIVE_KPI' && (
        <div className="space-y-4">
          {/* Colaboradores Activos y En Pausa */}
          <div className="bg-[#12161f] border border-emerald-500/30 rounded-2xl p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
                <span className="text-xs font-black uppercase text-white">
                  Colaboradores Conectados ({activeDigitandoList.length} en vivo)
                </span>
                {pausedSessionsList.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-mono text-[10px] font-bold">
                    {pausedSessionsList.length} en pausa
                  </span>
                )}
              </div>
              <span className="text-[10px] font-mono text-gray-400">
                Clic en la foto para ficha completa • Clic en ventana o nombre para ver en vivo dónde trabaja
              </span>
            </div>

            {activeDigitandoList.length > 0 || pausedSessionsList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {activeDigitandoList.map((sess) => {
                  const avatarSrc = getUserAvatar(sess.user, sess.picture);
                  return (
                    <div
                      key={sess.user}
                      className="p-3.5 rounded-xl bg-[#0d1017] border border-emerald-400/45 text-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenCollaboratorProfileModal(sess.user, {
                                picture: avatarSrc,
                                email: sess.email,
                                location: sess.primaryTab
                                  ? formatLocationText(sess.primaryTab)
                                  : undefined,
                              })
                            }
                            title="Ver ficha completa, contacto y galería"
                            className="relative shrink-0 rounded-full hover:scale-110 transition-transform cursor-pointer"
                          >
                            {renderAvatarContent(avatarSrc, sess.fullName, 'w-8 h-8 text-[11px]')}
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#0d1017] absolute -bottom-0.5 -right-0.5" />
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleJumpToTab(sess.primaryTab)}
                              title="Clic para ir a la sección donde trabaja este colaborador"
                              className="font-black text-white hover:text-[#00f2fe] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer text-left truncate"
                            >
                              <span className="truncate">{sess.fullName}</span>
                              <ExternalLink className="w-3 h-3 text-[#00f2fe] shrink-0" />
                            </button>
                            <div className="text-[10px] font-mono text-gray-400 truncate">
                              {sess.email || `(${sess.user})`}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-mono text-[10px] font-black">
                            {sess.allTabs.length} {sess.allTabs.length === 1 ? 'ventana' : 'ventanas'}
                          </span>
                          {sess.deviceCount > 1 && (
                            <span className="px-2 py-0.2 rounded bg-sky-500/15 border border-sky-400/35 text-sky-300 font-mono text-[9px] font-bold inline-flex items-center gap-1">
                              <Monitor className="w-2.5 h-2.5" />
                              {sess.deviceCount} equipos
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {sess.allTabs.map((tab, tIdx) => {
                          const badge = formatModuleBadge(tab.module);
                          const tabInactiveMs = nowTs - (tab.lastInteractionAt || tab.updatedAt);
                          const tabPaused = tabInactiveMs > PROD_INACTIVITY_THRESHOLD_MS;

                          return (
                            <button
                              type="button"
                              key={`${tab.tabId || tIdx}_${tIdx}`}
                              onClick={() => handleJumpToTab(tab)}
                              title="Ir a esta ventana"
                              className="w-full text-left flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#12161f] hover:bg-white/5 border border-white/10 hover:border-[#00f2fe]/40 transition-colors cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-black ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                <span className="text-[11px] font-mono text-amber-300 font-bold">
                                  {formatLocationText(tab)}
                                </span>
                                {tab.deviceLabel && (
                                  <span className="px-1.5 py-0.2 rounded bg-white/5 border border-white/15 text-[9px] font-mono text-sky-300 inline-flex items-center gap-1">
                                    <Monitor className="w-2.5 h-2.5" />
                                    {tab.deviceLabel}
                                  </span>
                                )}
                              </div>

                              {tabPaused ? (
                                <span className="text-[9px] font-mono text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded border border-amber-400/30">
                                  PAUSA ({formatElapsedCompact(tabInactiveMs)})
                                </span>
                              ) : tab.isFocused ? (
                                <span className="text-[9px] font-mono text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded border border-emerald-400/30">
                                  ACTIVA
                                </span>
                              ) : (
                                <span className="text-[9px] font-mono text-gray-400">Abierta</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {pausedSessionsList.map((sess) => {
                  const elapsed = formatElapsedCompact(nowTs - sess.lastActivityTs);
                  const avatarSrc = getUserAvatar(sess.user, sess.picture);
                  return (
                    <div
                      key={`paused_${sess.user}`}
                      className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenCollaboratorProfileModal(sess.user, {
                                picture: avatarSrc,
                                email: sess.email,
                                location: sess.primaryTab
                                  ? formatLocationText(sess.primaryTab)
                                  : undefined,
                              })
                            }
                            title="Ver ficha completa, contacto y galería"
                            className="shrink-0 rounded-full hover:scale-110 transition-transform cursor-pointer"
                          >
                            {renderAvatarContent(avatarSrc, sess.fullName, 'w-8 h-8 text-[11px]')}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => handleJumpToTab(sess.primaryTab)}
                              className="font-black text-white hover:text-amber-300 uppercase inline-flex items-center gap-1 cursor-pointer truncate"
                            >
                              <span className="truncate">{sess.fullName}</span>
                              <ExternalLink className="w-3 h-3 text-amber-300 shrink-0" />
                            </button>
                            <div className="text-[10px] font-mono text-amber-300/80 truncate">
                              {sess.email || `(${sess.user})`}
                            </div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono text-[10px] font-black shrink-0 inline-flex items-center gap-1">
                          <PauseCircle className="w-3 h-3" /> EN PAUSA ({elapsed})
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {sess.allTabs.map((tab, tIdx) => {
                          const badge = formatModuleBadge(tab.module);
                          return (
                            <button
                              type="button"
                              key={`p_${tab.tabId || tIdx}_${tIdx}`}
                              onClick={() => handleJumpToTab(tab)}
                              className="w-full text-left flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 hover:bg-black/50 border border-amber-500/20 cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded font-mono text-[10px] font-black ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                <span className="text-[11px] font-mono text-amber-200 font-bold">
                                  {formatLocationText(tab)}
                                </span>
                              </div>
                              {tab.deviceLabel && (
                                <span className="px-1.5 py-0.2 rounded bg-white/5 border border-white/15 text-[9px] font-mono text-sky-300 inline-flex items-center gap-1">
                                  <Monitor className="w-2.5 h-2.5" />
                                  {tab.deviceLabel}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-gray-500">
                Ningún colaborador conectado en este momento.
              </p>
            )}
          </div>

          {/* Tarjetas Resumen del Departamento (Gmail, Slack, Mejoras y Supervisión separados) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-9 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#12161f] border border-amber-400/35">
              <div className="text-[10px] font-black uppercase text-amber-300">Total Acciones</div>
              <div className="text-xl font-black text-white mt-1">
                {summary.totalActions.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-cyan-400/30">
              <div className="text-[10px] font-black uppercase text-cyan-300">Cuadre M</div>
              <div className="text-xl font-black text-[#00f2fe] mt-1">
                {summary.cuadreMCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-pink-400/30">
              <div className="text-[10px] font-black uppercase text-pink-300">Cuadre F</div>
              <div className="text-xl font-black text-[#ff007f] mt-1">
                {summary.cuadreFCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-indigo-400/30">
              <div className="text-[10px] font-black uppercase text-indigo-300">WIP / Incomp.</div>
              <div className="text-xl font-black text-indigo-300 mt-1">
                {summary.wipIncompCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-rose-400/30">
              <div className="text-[10px] font-black uppercase text-rose-300">Reemplazos</div>
              <div className="text-xl font-black text-rose-300 mt-1">
                {summary.reemplazosCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-blue-400/30">
              <div className="text-[10px] font-black uppercase text-blue-300">Gmail</div>
              <div className="text-xl font-black text-blue-300 mt-1">
                {summary.gmailCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-fuchsia-400/30">
              <div className="text-[10px] font-black uppercase text-fuchsia-300">Slack ✅</div>
              <div className="text-xl font-black text-fuchsia-300 mt-1">
                {summary.slackCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-amber-400/30">
              <div className="text-[10px] font-black uppercase text-amber-300">Mejoras App</div>
              <div className="text-xl font-black text-amber-300 mt-1">
                {summary.mejorasAppCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[#12161f] border border-emerald-400/30">
              <div className="text-[10px] font-black uppercase text-emerald-300">Supervisión</div>
              <div className="text-xl font-black text-emerald-400 mt-1">
                {summary.supervisionCount.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Ritmo por hora + Ranking por colaborador (Tarjetas de 2 filas de 4 cuadros como Inventario) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-black uppercase text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#00f2fe]" /> Ritmo por Hora (7 AM – 6 PM)
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1 items-end h-56 pt-4 px-2 bg-[#0d1017] rounded-xl border border-white/5">
                {hourlyBars.map((h) => (
                  <div
                    key={h.hour}
                    className="flex flex-col items-center gap-1 h-full justify-end pb-2"
                  >
                    <span className="text-[9px] font-mono font-black text-[#00f2fe]">
                      {h.count > 0 ? h.count : ''}
                    </span>
                    <div className="w-full max-w-[18px] h-36 bg-white/5 rounded-md flex items-end p-0.5">
                      <div
                        style={{ height: `${h.pct}%` }}
                        className="w-full rounded-sm bg-gradient-to-t from-amber-400 to-emerald-400"
                      />
                    </div>
                    <span className="text-[9px] font-black text-gray-400">{h.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-8 bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-black uppercase text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" /> Productividad por Colaborador
                </span>
                <span className="text-[10px] font-mono text-gray-400">
                  Clic en la foto = ficha completa • Clic en el nombre = ir a su módulo
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {userRankings.map((u, idx) => {
                  const avatarSrc = getUserAvatar(u.user, u.picture);
                  return (
                    <div
                      key={u.user}
                      onClick={() => {
                        setUserFilter(u.user);
                        setActiveTab('HISTORIAL');
                      }}
                      className={`p-3.5 rounded-xl bg-[#0d1017] border transition-all cursor-pointer space-y-2.5 ${
                        u.sessionState === 'PAUSED'
                          ? 'border-amber-500/40 hover:border-amber-400'
                          : u.sessionState === 'LIVE'
                          ? 'border-emerald-500/40 hover:border-[#00f2fe]'
                          : 'border-white/10 hover:border-amber-400/60'
                      }`}
                    >
                      {/* Encabezado de tarjeta con foto/avatar, nombre clicable y total de acciones */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
                            {idx === 0 && u.total > 0 ? <Award className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenCollaboratorProfileModal(u.user, {
                                picture: avatarSrc,
                                email: u.email,
                                location: u.primaryTab
                                  ? formatLocationText(u.primaryTab)
                                  : undefined,
                              });
                            }}
                            title="Ver ficha completa, contacto y galería"
                            className="shrink-0 rounded-full hover:scale-110 transition-transform cursor-pointer"
                          >
                            {renderAvatarContent(avatarSrc, u.fullName, 'w-8 h-8 text-xs')}
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-white uppercase flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (u.primaryTab) {
                                    handleJumpToTab(u.primaryTab);
                                  } else {
                                    setUserFilter(u.user);
                                    setActiveTab('HISTORIAL');
                                  }
                                }}
                                title={
                                  u.primaryTab
                                    ? `Ir directamente a donde está trabajando ${u.fullName}`
                                    : `Ver historial de ${u.fullName}`
                                }
                                className="hover:text-[#00f2fe] underline decoration-white/20 hover:decoration-[#00f2fe] inline-flex items-center gap-1 cursor-pointer text-left truncate"
                              >
                                <span className="truncate">{u.fullName}</span>
                                {u.primaryTab && (
                                  <ExternalLink className="w-3 h-3 text-[#00f2fe] shrink-0" />
                                )}
                              </button>

                              {u.sessionState === 'LIVE' ? (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono text-emerald-300">
                                  ● EN VIVO
                                </span>
                              ) : u.sessionState === 'PAUSED' ? (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono text-amber-300">
                                  EN PAUSA
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.2 rounded bg-white/5 border border-white/10 text-[9px] font-mono text-gray-400">
                                  HISTÓRICO
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-gray-400 truncate">
                              Última actividad: {u.lastSeen}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-lg font-black text-[#00f2fe]">
                            {u.total.toLocaleString()}
                          </div>
                          <div className="text-[9px] text-gray-400 uppercase font-bold">
                            Acciones Totales
                          </div>
                        </div>
                      </div>

                      {/* Ventanas abiertas actualmente */}
                      {u.activeTabs.length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-white/10">
                          {u.activeTabs.map((tab, tIdx) => {
                            const badge = formatModuleBadge(tab.module);
                            return (
                              <div
                                key={`card_tab_${tab.tabId || tIdx}_${tIdx}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleJumpToTab(tab);
                                }}
                                title="Clic para abrir esta sección"
                                className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#12161f] hover:bg-white/5 border border-white/5 hover:border-[#00f2fe]/40 text-[10px] font-mono cursor-pointer"
                              >
                                <div className="flex items-center gap-1.5 truncate">
                                  <span className={`px-1.5 py-0.2 rounded font-black ${badge.className}`}>
                                    {badge.label}
                                  </span>
                                  <span className="text-amber-300 truncate">
                                    {formatLocationText(tab)}
                                  </span>
                                  {tab.deviceLabel && (
                                    <span className="px-1 py-0.2 rounded bg-white/5 text-[9px] text-sky-300 shrink-0">
                                      {tab.deviceLabel}
                                    </span>
                                  )}
                                </div>
                                <ExternalLink className="w-2.5 h-2.5 text-gray-400 shrink-0" />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Dos filas de 4 cuadros de detalle (mismo diseño que KPI de Inventario) */}
                      <div className="space-y-1.5 pt-2 border-t border-white/10 text-[10px]">
                        {/* Fila 1: Módulos Operativos */}
                        <div className="grid grid-cols-4 gap-1.5 text-center">
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Cuadre M</div>
                            <div className="text-xs font-black text-[#00f2fe] mt-0.5">
                              {u.cuadreM}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Cuadre F</div>
                            <div className="text-xs font-black text-[#ff007f] mt-0.5">
                              {u.cuadreF}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">WIP / Inc.</div>
                            <div className="text-xs font-black text-indigo-300 mt-0.5">
                              {u.wipIncomp}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Reemplazos</div>
                            <div className="text-xs font-black text-rose-300 mt-0.5">
                              {u.reemplazos}
                            </div>
                          </div>
                        </div>

                        {/* Fila 2: Comunicación, Mejoras y Supervisión */}
                        <div className="grid grid-cols-4 gap-1.5 text-center">
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Gmail</div>
                            <div className="text-xs font-black text-blue-300 mt-0.5">{u.gmail}</div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Slack ✅</div>
                            <div className="text-xs font-black text-fuchsia-300 mt-0.5">
                              {u.slack}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Mejoras App</div>
                            <div className="text-xs font-black text-amber-300 mt-0.5">
                              {u.mejorasApp}
                            </div>
                          </div>
                          <div className="p-1.5 rounded-lg bg-[#12161f] border border-white/5">
                            <div className="text-gray-400 font-semibold">Supervisión</div>
                            <div className="text-xs font-black text-emerald-400 mt-0.5">
                              {u.supervision}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Pie de tarjeta con POs distintos y Piezas digitadas */}
                      <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[10px] font-mono">
                        <span className="text-gray-400">
                          POs distintos:{' '}
                          <strong className="text-white">{u.uniquePOs.size.toLocaleString()}</strong>
                        </span>
                        <span className="text-gray-400">
                          Piezas digitadas:{' '}
                          <strong className="text-emerald-400">
                            {u.pieces.toLocaleString()}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'HISTORIAL' && (
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-400" />
              Movimientos Registrados ({tableRows.length.toLocaleString()})
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="bg-[#0d1017] border border-white/15 text-xs text-white rounded-xl px-3 py-1.5 font-bold outline-none"
              >
                <option value="ALL">Todos los Colaboradores</option>
                {userRankings.map((u) => (
                  <option key={u.user} value={u.user}>
                    {u.fullName} ({u.total})
                  </option>
                ))}
              </select>

              <select
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
                className="bg-[#0d1017] border border-white/15 text-xs text-white rounded-xl px-3 py-1.5 font-bold outline-none"
              >
                <option value="ALL">Todos los Módulos</option>
                <option value="CUADRE_M">Cuadre M (7.0)</option>
                <option value="CUADRE_F">Cuadre F (6.1)</option>
                <option value="WIP">WIP</option>
                <option value="INCOMPLETOS">Incompletos</option>
                <option value="REEMPLAZOS">Reemplazos</option>
                <option value="MASTER_DB">Base de Datos Maestra</option>
                <option value="GMAIL">Correos Gmail</option>
                <option value="SLACK">Slack / Cotejo ✅</option>
                <option value="APP_MEJORA">Mejoras App & Supervisión</option>
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar PO, módulo o detalle..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-[#0d1017] border border-white/15 text-xs text-white outline-none w-52"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[58vh] custom-scrollbar border border-white/10 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 bg-[#0d1017] text-gray-400 uppercase text-[10px] font-black border-b border-white/10">
                <tr>
                  <th className="py-2.5 px-3">Colaborador</th>
                  <th className="py-2.5 px-3">Módulo</th>
                  <th className="py-2.5 px-3">Acción</th>
                  <th className="py-2.5 px-3">Día / Línea</th>
                  <th className="py-2.5 px-3">PO / Contrato</th>
                  <th className="py-2.5 px-3 text-right">Piezas</th>
                  <th className="py-2.5 px-3">Detalle</th>
                  <th className="py-2.5 px-3 text-right">Fecha y Hora</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-gray-500">
                      Sin registros para el filtro seleccionado.
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((ev) => {
                    const modUpper = String(ev.module || '').toUpperCase();
                    const fullName = getProdUserFullName(ev.user);
                    return (
                      <tr key={ev.id} className="hover:bg-white/5">
                        <td className="py-2 px-3 font-black text-white uppercase">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenCollaboratorProfileModal(ev.user)}
                              title="Ver ficha completa"
                              className="shrink-0 rounded-full hover:scale-110 transition-transform cursor-pointer"
                            >
                              {renderAvatarContent(getUserAvatar(ev.user), fullName, 'w-6 h-6 text-[10px]')}
                            </button>
                            <span>{fullName}</span>
                          </div>
                        </td>
                        <td className="py-2 px-3 font-mono text-[11px] font-bold text-[#00f2fe]">
                          {ev.module}
                        </td>
                        <td className="py-2 px-3">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-amber-300 text-[10px] font-black">
                            {ev.action === 'CSV_UPLOAD' ? (
                              <Upload className="w-3 h-3" />
                            ) : ev.action === 'ENVIO_WIP' ? (
                              <ArrowUpRight className="w-3 h-3" />
                            ) : ev.action === 'REPORTE' ? (
                              <Send className="w-3 h-3" />
                            ) : modUpper === 'GMAIL' ? (
                              <Mail className="w-3 h-3" />
                            ) : modUpper === 'SLACK' ? (
                              <MessageSquare className="w-3 h-3" />
                            ) : modUpper === 'APP_MEJORA' ? (
                              <Wrench className="w-3 h-3" />
                            ) : (
                              <Keyboard className="w-3 h-3" />
                            )}
                            {ev.action}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-gray-300">
                          {ev.day ? `${ev.day} • ${ev.line || ''}` : '—'}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-amber-300">
                          {ev.po || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-emerald-400">
                          {(Number(ev.pieces) || 0).toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-gray-300 max-w-[320px] truncate" title={ev.details}>
                          {ev.details || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[11px] text-gray-400">
                          {ev.dateStr}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {tableRows.length > PAGE_SIZE && (
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span className="text-gray-400 font-mono">
                Página {page} / {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                >
                  Siguiente <ChevronRight className="w-3.5 h-3.5" />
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
                <KeyRound className="w-4 h-4" /> Acceso a Config. de Colaboradores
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
              Ingresa la clave maestra para administrar y ocultar/mostrar usuarios en KPIs de Producción:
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

      {/* Modal Config.: Ocultar / Mostrar Colaboradores en KPI Producción */}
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
                    <span>Config. • Gestión de Colaboradores KPI Producción</span>
                    {savingHiddenUsers && (
                      <span className="text-[10px] font-mono text-[#00f2fe]">Guardando...</span>
                    )}
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    Oculta usuarios que pertenecen a otra área (ej. Inventario) o vuelve a mostrarlos cuando quieras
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
              {allUserRankings.length > 0 ? (
                allUserRankings.map((op) => {
                  const isHidden = hiddenUsersSet.has(op.user);
                  return (
                    <div
                      key={op.user}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border text-xs transition-colors ${
                        isHidden
                          ? 'bg-rose-500/10 border-rose-500/30 opacity-80'
                          : 'bg-[#0d1017] border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {renderAvatarContent(
                          getUserAvatar(op.user, op.picture),
                          op.fullName,
                          'w-8 h-8 text-xs'
                        )}
                        <div className="space-y-0.5">
                          <div className="font-black text-white uppercase flex items-center gap-2">
                            <span>{op.fullName}</span>
                            <span className="text-[10px] font-mono text-gray-400">({op.user})</span>
                            {isHidden ? (
                              <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-[9px] font-mono text-rose-300">
                                OCULTO
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-mono text-emerald-300">
                                VISIBLE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Acciones en período:{' '}
                            <strong className="text-gray-200">{op.total.toLocaleString()}</strong> •{' '}
                            Última: {op.lastSeen}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleHideUser(op.user)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                          isHidden
                            ? 'bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border-emerald-500/40'
                            : 'bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border-rose-500/40'
                        }`}
                      >
                        {isHidden ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Mostrar</span>
                          </>
                        ) : (
                          <>
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>Ocultar</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className="py-10 text-center text-xs text-gray-400">
                  No hay colaboradores registrados todavía.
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

      {/* Modal Registrar Supervisión / Confirmación Correo o Slack ✅ */}
      {isSupervisionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-400/50 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Registrar Supervisión / Correo / Slack ✅
              </span>
              <button
                type="button"
                onClick={() => setIsSupervisionModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Tipo de Actividad (Se acredita a JUAN MERCADO)
                </label>
                <select
                  value={supCategory}
                  onChange={(e) => setSupCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none"
                >
                  <option value="SUPERVISION">👁️ Supervisión / Revisión de Colaborador</option>
                  <option value="GMAIL">📧 Correo de Trabajo / Reporte / Ready-Recibido</option>
                  <option value="SLACK">✅ Respuesta / Cotejo en Slack</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Colaborador Supervisado / Involucrado
                </label>
                <select
                  value={supTargetUser}
                  onChange={(e) => setSupTargetUser(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none"
                >
                  {TEAM_MEMBERS_LIST.map((uid) => (
                    <option key={uid} value={uid}>
                      {getProdUserFullName(uid)} ({uid})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  PO / Contrato (Opcional)
                </label>
                <input
                  type="text"
                  value={supPo}
                  onChange={(e) => setSupPo(e.target.value.toUpperCase())}
                  placeholder="Ej: 439239"
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-amber-300 font-mono font-bold outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  Descripción / Resumen
                </label>
                <textarea
                  rows={3}
                  value={supDetail}
                  onChange={(e) => setSupDetail(e.target.value)}
                  placeholder="Ej: Revisión de cuadre C1/C2, confirmación received/ready o cotejo ✅ en Slack..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsSupervisionModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingSup || !supDetail.trim()}
                onClick={handleSaveSupervisionLog}
                className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-black text-xs cursor-pointer disabled:opacity-40"
              >
                {savingSup ? 'Guardando...' : 'Guardar en KPI'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
