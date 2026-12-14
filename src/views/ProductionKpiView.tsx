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
} from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import { ProductionActivityLog } from '../types';
import {
  PROD_ACTIVITY_GLOBAL_ID,
  PROD_PRESENCE_PREFIX,
  PROD_ACTIVITY_LOCAL_CACHE,
  PROD_PRESENCE_LOCAL_CACHE,
  PROD_BROADCAST_CHANNEL,
  PROD_INACTIVITY_THRESHOLD_MS,
  ExtendedProductionPresence,
  normalizeProdUser,
  getProdUserFullName,
  syncAppImprovementsForLead,
  logProductionActivity,
} from '../utils/productionActivityTracker';

interface ProductionKpiViewProps {
  authenticatedUser?: string | null;
}

type DateFilter = 'TODAY' | 'YESTERDAY' | 'WEEK' | 'ALL' | 'CUSTOM';
type TabKey = 'LIVE_KPI' | 'HISTORIAL';

const PAGE_SIZE = 50;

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
        return Object.values(parsed).filter((p) => p && now - p.updatedAt <= 35000);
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
    setPage(1);
  }, [dateFilter, customDate, userFilter, moduleFilter, searchTerm]);

  const syncFromCloud = useCallback(async (silent = true, forceGithub = false) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    if (!silent) setLoading(true);

    try {
      await syncAppImprovementsForLead(forceGithub);

      const now = Date.now();
      if (supabase) {
        const [{ data: actRow }, { data: presRows }] = await Promise.all([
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
        ]);

        if (actRow?.message) {
          try {
            const remote = JSON.parse(actRow.message);
            if (Array.isArray(remote)) {
              setLogs((prev) => {
                const map = new Map<string, ProductionActivityLog>();
                for (const item of [...remote, ...prev]) {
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
          } catch {}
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
              if (parsed && now - updatedMs <= 35000) {
                const normU = normalizeProdUser(parsed.user);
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
        if (ev?.data?.type === 'PRESENCE_PING' && ev.data.presence) {
          const p = ev.data.presence as ExtendedProductionPresence;
          const normU = normalizeProdUser(p.user);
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
      if (!document.hidden) syncFromCloud(true, false);
    }, 4500);

    return () => {
      clearInterval(iv);
      if (bc) bc.close();
    };
  }, [syncFromCloud]);

  // Agrupar todas las pestañas abiertas por usuario y evaluar actividad vs pausa (>10 min)
  const groupedCollaboratorSessions = useMemo(() => {
    const byUser = new Map<
      string,
      {
        user: string;
        fullName: string;
        primaryTab: ExtendedProductionPresence;
        allTabs: ExtendedProductionPresence[];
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

    const aliveTabs = activePresence.filter((p) => nowTs - p.updatedAt <= 35000);

    for (const tab of aliveTabs) {
      const u = normalizeProdUser(tab.user);
      if (!byUser.has(u)) {
        byUser.set(u, {
          user: u,
          fullName: getProdUserFullName(u),
          primaryTab: tab,
          allTabs: [tab],
          isPaused: false,
          lastActivityTs: tab.lastInteractionAt || tab.updatedAt,
        });
      } else {
        const entry = byUser.get(u)!;
        entry.allTabs.push(tab);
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
      // Ordenar las ventanas dejando primero la que tiene foco o interacción más reciente
      const sortedTabs = [...entry.allTabs].sort((a, b) => {
        const scoreA = (a.isFocused ? 10000000000000 : 0) + (a.lastInteractionAt || a.updatedAt);
        const scoreB = (b.isFocused ? 10000000000000 : 0) + (b.lastInteractionAt || b.updatedAt);
        return scoreB - scoreA;
      });

      const latestRealAction = Math.max(
        entry.lastActivityTs,
        lastLogTsByUser.get(entry.user) || 0
      );
      const isPaused =
        latestRealAction > 0 && nowTs - latestRealAction > PROD_INACTIVITY_THRESHOLD_MS;

      return {
        ...entry,
        allTabs: sortedTabs,
        isPaused,
        lastActivityTs: latestRealAction,
      };
    });

    return result.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [activePresence, logs, nowTs]);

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
    let csvUploads = 0;
    let wipSent = 0;
    let reportes = 0;
    let correosSlack = 0;
    let mejorasApp = 0;
    let totalPieces = 0;
    const uniquePOs = new Set<string>();

    for (const ev of filteredByDate) {
      totalActions++;
      totalPieces += Number(ev.pieces) || 0;
      if (ev.po) uniquePOs.add(ev.po);
      const mod = String(ev.module || '').toUpperCase();
      const act = String(ev.action || '').toUpperCase();

      if (mod === 'CUADRE_M') cuadreMCount++;
      else if (mod === 'CUADRE_F') cuadreFCount++;
      if (act === 'CSV_UPLOAD') csvUploads++;
      if (act === 'ENVIO_WIP') wipSent++;
      if (act === 'REPORTE') reportes++;
      if (mod === 'GMAIL' || mod === 'SLACK' || act.includes('CORREO') || act.includes('SLACK')) {
        correosSlack++;
      }
      if (mod === 'APP_MEJORA' || act === 'MEJORA_APP' || act === 'SUPERVISION') {
        mejorasApp++;
      }
    }

    return {
      totalActions,
      cuadreMCount,
      cuadreFCount,
      csvUploads,
      wipSent,
      reportes,
      correosSlack,
      mejorasApp,
      totalPieces,
      uniquePOs: uniquePOs.size,
    };
  }, [filteredByDate]);

  const userRankings = useMemo(() => {
    const map = new Map<
      string,
      {
        user: string;
        fullName: string;
        total: number;
        cuadreM: number;
        cuadreF: number;
        csvUploads: number;
        wipSent: number;
        reportes: number;
        correosSlack: number;
        mejorasSupervision: number;
        pieces: number;
        uniquePOs: Set<string>;
        lastSeen: string;
        lastTs: number;
        sessionState?: 'LIVE' | 'PAUSED';
        activeTabs: ExtendedProductionPresence[];
      }
    >();

    const sessionMap = new Map(groupedCollaboratorSessions.map((s) => [s.user, s]));

    const ensure = (rawUser: string) => {
      const u = normalizeProdUser(rawUser);
      if (!map.has(u)) {
        const sess = sessionMap.get(u);
        map.set(u, {
          user: u,
          fullName: getProdUserFullName(u),
          total: 0,
          cuadreM: 0,
          cuadreF: 0,
          csvUploads: 0,
          wipSent: 0,
          reportes: 0,
          correosSlack: 0,
          mejorasSupervision: 0,
          pieces: 0,
          uniquePOs: new Set<string>(),
          lastSeen: '—',
          lastTs: 0,
          sessionState: sess ? (sess.isPaused ? 'PAUSED' : 'LIVE') : undefined,
          activeTabs: sess ? sess.allTabs : [],
        });
      }
      return map.get(u)!;
    };

    if (authenticatedUser) ensure(authenticatedUser);
    sessionMap.forEach((_, u) => ensure(u));

    for (const ev of filteredByDate) {
      const entry = ensure(ev.user);
      entry.total++;
      entry.pieces += Number(ev.pieces) || 0;
      if (ev.po) entry.uniquePOs.add(ev.po);

      const mod = String(ev.module || '').toUpperCase();
      const act = String(ev.action || '').toUpperCase();

      if (mod === 'CUADRE_M') entry.cuadreM++;
      if (mod === 'CUADRE_F') entry.cuadreF++;
      if (act === 'CSV_UPLOAD') entry.csvUploads++;
      if (act === 'ENVIO_WIP') entry.wipSent++;
      if (act === 'REPORTE') entry.reportes++;
      if (mod === 'GMAIL' || mod === 'SLACK' || act.includes('CORREO') || act.includes('SLACK')) {
        entry.correosSlack++;
      }
      if (mod === 'APP_MEJORA' || act === 'MEJORA_APP' || act === 'SUPERVISION') {
        entry.mejorasSupervision++;
      }

      if ((ev.timestamp || 0) > entry.lastTs) {
        entry.lastTs = ev.timestamp || 0;
        entry.lastSeen = ev.dateStr;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredByDate, groupedCollaboratorSessions, authenticatedUser]);

  const hourlyBars = useMemo(() => {
    const slots = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
    const counts = new Map<number, number>();
    slots.forEach((h) => counts.set(h, 0));
    for (const ev of filteredByDate) {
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
  }, [filteredByDate]);

  const tableRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return filteredByDate.filter((ev) => {
      if (userFilter !== 'ALL' && normalizeProdUser(ev.user) !== userFilter) return false;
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
  }, [filteredByDate, userFilter, moduleFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const safe = Math.min(page, totalPages);
    return tableRows.slice((safe - 1) * PAGE_SIZE, safe * PAGE_SIZE);
  }, [tableRows, page, totalPages]);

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
              Seguimiento multi-ventana en Cuadre M, Cuadre F, Base Maestra, Gmail, Slack (✅), Mejoras App y Supervisión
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
          <span>2. Bitácora Detallada ({filteredByDate.length.toLocaleString()})</span>
        </button>
      </div>

      {activeTab === 'LIVE_KPI' && (
        <div className="space-y-4">
          {/* Colaboradores Activos y En Pausa (con todas sus ventanas desplegadas debajo dentro de cada tarjeta) */}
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
                Ventanas sin actividad por &gt;10 min pasan automáticamente a En Pausa
              </span>
            </div>

            {activeDigitandoList.length > 0 || pausedSessionsList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {activeDigitandoList.map((sess) => {
                  return (
                    <div
                      key={sess.user}
                      className="p-3.5 rounded-xl bg-[#0d1017] border border-emerald-400/45 text-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                          <span className="font-black text-white uppercase">{sess.fullName}</span>
                          <span className="text-[10px] font-mono text-gray-400">({sess.user})</span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-mono text-[10px] font-black">
                          {sess.allTabs.length} {sess.allTabs.length === 1 ? 'ventana' : 'ventanas'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {sess.allTabs.map((tab, tIdx) => {
                          const badge = formatModuleBadge(tab.module);
                          const tabInactiveMs = nowTs - (tab.lastInteractionAt || tab.updatedAt);
                          const tabPaused = tabInactiveMs > PROD_INACTIVITY_THRESHOLD_MS;

                          return (
                            <div
                              key={`${tab.tabId || tIdx}_${tIdx}`}
                              className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#12161f] border border-white/10"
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
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {pausedSessionsList.map((sess) => {
                  const elapsed = formatElapsedCompact(nowTs - sess.lastActivityTs);
                  return (
                    <div
                      key={`paused_${sess.user}`}
                      className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs text-amber-200 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                        <div className="flex items-center gap-2">
                          <PauseCircle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="font-black text-white uppercase">{sess.fullName}</span>
                          <span className="text-[10px] font-mono text-amber-300">({sess.user})</span>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono text-[10px] font-black">
                          EN PAUSA ({elapsed})
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        {sess.allTabs.map((tab, tIdx) => {
                          const badge = formatModuleBadge(tab.module);
                          return (
                            <div
                              key={`p_${tab.tabId || tIdx}_${tIdx}`}
                              className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black/30 border border-amber-500/20"
                            >
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[10px] font-black ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-[11px] font-mono text-amber-200 font-bold">
                                {formatLocationText(tab)}
                              </span>
                            </div>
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

          {/* Tarjetas Resumen del Departamento */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-amber-400/35">
              <div className="text-[10px] font-black uppercase text-amber-300">Total Acciones</div>
              <div className="text-xl font-black text-white mt-1">
                {summary.totalActions.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-cyan-400/30">
              <div className="text-[10px] font-black uppercase text-cyan-300">Cuadre M</div>
              <div className="text-xl font-black text-[#00f2fe] mt-1">
                {summary.cuadreMCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-pink-400/30">
              <div className="text-[10px] font-black uppercase text-pink-300">Cuadre F</div>
              <div className="text-xl font-black text-[#ff007f] mt-1">
                {summary.cuadreFCount.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-emerald-400/30">
              <div className="text-[10px] font-black uppercase text-emerald-300">Piezas Digitadas</div>
              <div className="text-xl font-black text-emerald-400 mt-1">
                {summary.totalPieces.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-white/10">
              <div className="text-[10px] font-black uppercase text-gray-300">POs Únicos</div>
              <div className="text-xl font-black text-white mt-1">
                {summary.uniquePOs.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-emerald-400/20">
              <div className="text-[10px] font-black uppercase text-emerald-300">Cargas CSV / WIP</div>
              <div className="text-xl font-black text-emerald-300 mt-1">
                {(summary.csvUploads + summary.wipSent + summary.reportes).toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-blue-400/30">
              <div className="text-[10px] font-black uppercase text-blue-300">Correos / Slack ✅</div>
              <div className="text-xl font-black text-blue-300 mt-1">
                {summary.correosSlack.toLocaleString()}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#12161f] border border-amber-400/30">
              <div className="text-[10px] font-black uppercase text-amber-300">Mejoras & Sup.</div>
              <div className="text-xl font-black text-amber-300 mt-1">
                {summary.mejorasApp.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Ritmo por hora + Ranking por colaborador */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-black uppercase text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#00f2fe]" /> Ritmo por Hora (7 AM – 6 PM)
                </span>
              </div>
              <div className="grid grid-cols-12 gap-1 items-end h-48 pt-4 px-2 bg-[#0d1017] rounded-xl border border-white/5">
                {hourlyBars.map((h) => (
                  <div
                    key={h.hour}
                    className="flex flex-col items-center gap-1 h-full justify-end pb-2"
                  >
                    <span className="text-[9px] font-mono font-black text-[#00f2fe]">
                      {h.count > 0 ? h.count : ''}
                    </span>
                    <div className="w-full max-w-[18px] h-28 bg-white/5 rounded-md flex items-end p-0.5">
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

            <div className="lg:col-span-7 bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="text-xs font-black uppercase text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-400" /> Productividad por Colaborador
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {userRankings.map((u, idx) => (
                  <div
                    key={u.user}
                    onClick={() => {
                      setUserFilter(u.user);
                      setActiveTab('HISTORIAL');
                    }}
                    className={`p-3.5 rounded-xl bg-[#0d1017] border transition-all cursor-pointer space-y-2.5 ${
                      u.sessionState === 'PAUSED'
                        ? 'border-amber-500/40 hover:border-amber-400'
                        : 'border-white/10 hover:border-amber-400/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
                          {idx === 0 && u.total > 0 ? <Award className="w-3.5 h-3.5" /> : idx + 1}
                        </span>
                        <div>
                          <div className="text-xs font-black text-white uppercase flex flex-wrap items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {u.sessionState === 'LIVE' ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono text-emerald-300">
                                EN VIVO
                              </span>
                            ) : u.sessionState === 'PAUSED' ? (
                              <span className="px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono text-amber-300">
                                EN PAUSA
                              </span>
                            ) : null}
                          </div>
                          <div className="text-[10px] text-gray-400">Última: {u.lastSeen}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-base font-black text-amber-300">
                          {u.total.toLocaleString()}
                        </div>
                        <div className="text-[9px] text-gray-400 uppercase font-bold">Acciones</div>
                      </div>
                    </div>

                    {/* Todas las ventanas activas del usuario desplegadas debajo */}
                    {u.activeTabs.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-white/10">
                        {u.activeTabs.map((tab, tIdx) => {
                          const badge = formatModuleBadge(tab.module);
                          return (
                            <div
                              key={`card_tab_${tab.tabId || tIdx}_${tIdx}`}
                              className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#12161f] text-[10px] font-mono"
                            >
                              <div className="flex items-center gap-1.5 truncate">
                                <span className={`px-1.5 py-0.2 rounded font-black ${badge.className}`}>
                                  {badge.label}
                                </span>
                                <span className="text-amber-300 truncate">
                                  {formatLocationText(tab)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-5 gap-1 text-center pt-2 border-t border-white/10 text-[10px]">
                      <div className="p-1.5 rounded bg-[#12161f]">
                        <div className="text-gray-400">Cuadre M</div>
                        <div className="font-black text-[#00f2fe]">{u.cuadreM}</div>
                      </div>
                      <div className="p-1.5 rounded bg-[#12161f]">
                        <div className="text-gray-400">Cuadre F</div>
                        <div className="font-black text-[#ff007f]">{u.cuadreF}</div>
                      </div>
                      <div className="p-1.5 rounded bg-[#12161f]">
                        <div className="text-gray-400">Mail/Slack</div>
                        <div className="font-black text-blue-300">{u.correosSlack}</div>
                      </div>
                      <div className="p-1.5 rounded bg-[#12161f]">
                        <div className="text-gray-400">Mej/Sup</div>
                        <div className="font-black text-amber-300">{u.mejorasSupervision}</div>
                      </div>
                      <div className="p-1.5 rounded bg-[#12161f]">
                        <div className="text-gray-400">Piezas</div>
                        <div className="font-black text-emerald-400">
                          {u.pieces.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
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
                <option value="MASTER_DB">Base de Datos Maestra</option>
                <option value="GMAIL">Correos Gmail</option>
                <option value="SLACK">Slack / Cotejo ✅</option>
                <option value="APP_MEJORA">Mejoras App & Supervisión</option>
                <option value="WIP">Envíos al WIP</option>
                <option value="REPORTE">Reportes Enviados</option>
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
                    return (
                      <tr key={ev.id} className="hover:bg-white/5">
                        <td className="py-2 px-3 font-black text-white uppercase">
                          {getProdUserFullName(ev.user)}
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
