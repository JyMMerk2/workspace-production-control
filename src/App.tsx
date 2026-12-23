import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  RefreshCw,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  ArrowLeft,
  Search,
  StickyNote,
  Plus,
  Trash2,
  Users,
  Lock,
  Edit2,
  Check,
  ShieldCheck,
  AlertTriangle,
  BellRing,
  Loader2,
} from 'lucide-react';
import { supabase } from './data/supabaseClient';
import { TabType, DashboardData, ThemeType } from './types';
import { Header } from './components/Header';
import { CollaboratorProfileGlobalHost } from './components/CollaboratorProfileModal';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { PlanosView } from './components/PlanosView';
import { SizingCalculatorView } from './components/SizingCalculatorView';
import { SlackValidationView } from './components/SlackValidationView';
import { SheetsView } from './components/SheetsView';
import { ManualView } from './components/ManualView';
import { ConfigView } from './components/ConfigView';
import { TestWipNativoView } from './components/TestWipNativoView';
import { CuadreMView } from './components/CuadreMView';
import { CuadreFView } from './components/CuadreFView';
import { MasterDbView } from './components/MasterDbView';
import { MasterDbCsvModal } from './components/MasterDbCsvModal';
import {
  MASTER_DB_APPS_SCRIPT_URL,
  MASTER_DB_LOCAL_CACHE_KEY,
} from './components/cuadreF/cuadreFTypes';
import { MASTER_DB_LOCAL_CACHE_KEY_M } from './components/cuadreM/cuadreMTypes';
import { WipStocksVendidasView } from './components/WipStocksVendidasView';
import { InventoryDashboard } from './components/InventoryDashboard';
import { InventoryDesgloseView } from './components/InventoryDesgloseView';
import { PaseInventarioView } from './views/PaseInventarioView';
import { InventarioKpiUsuariosView } from './views/InventarioKpiUsuariosView';
import { ProductionKpiView } from './views/ProductionKpiView';
import {
  logProductionActivity,
  publishProductionPresence,
} from './utils/productionActivityTracker';
import ProductionControlToolbar from './components/ProductionControlToolbar';
import { FeaturesTicker } from './components/FeaturesTicker';
import { UpdatesHistoryView } from './components/UpdatesHistoryView';
import { AuthModal } from './components/AuthModal';
import { SHEETS_CONFIG } from './data/sheetsConfig';
import {
  INITIAL_FALLBACK_DASHBOARD,
  fetchLiveDashboardData,
  forceGlobalDashboardUpgrade,
} from './data/dashboardService';
import {
  updateSheetRowGAS,
  postSheetRowGAS,
  toBoolFlag,
  toCleanNumber,
} from './components/inventory/desgloseHelpers';

const SAVED_NAV_STATE_KEY = 'boombah_active_nav_state_v1';
const GLOBAL_APP_VERSION_KEY = 'boombah_global_app_version';
const SNOOZE_DURATION_MS = 60 * 1000; // 1 minuto
const SHARED_NOTES_DB_ID = 'global_nave6_shared_notes';
const SHARED_NOTES_CACHE_KEY = 'nave6_shared_notes_cache_v1';
const SEEN_MENTIONS_CACHE_KEY = 'nave6_seen_mentions_v1';

interface SavedNavState {
  tab: TabType;
  subGid?: string;
  title: string;
}

interface InventorySharedNote {
  id: string;
  author: string;
  text: string;
  scope: 'ALL' | 'SELECTED';
  sharedWith: string[];
  mentions?: string[];
  createdAt: string;
  timestamp: number;
  editedAt?: string;
}

function extractMentionsFromText(text: string, users: string[]): string[] {
  const upperText = text.toUpperCase();
  const matched = new Set<string>();
  users.forEach((u) => {
    const clean = u.trim().toUpperCase();
    if (!clean) return;
    if (upperText.includes(`@${clean}`)) {
      matched.add(clean);
    }
  });
  return Array.from(matched);
}

function renderNoteTextWithMentions(
  text: string,
  knownUsers: string[],
  currentUserUpper: string
) {
  if (!text) return null;
  const sortedUsers = [...knownUsers].filter(Boolean).sort((a, b) => b.length - a.length);
  if (sortedUsers.length === 0) return text;

  const escaped = sortedUsers.map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(@(?:${escaped.join('|')}))`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) => {
    if (part.startsWith('@')) {
      const mentionedName = part.slice(1).trim().toUpperCase();
      const isMe =
        mentionedName === currentUserUpper ||
        (currentUserUpper && currentUserUpper.includes(mentionedName));
      return (
        <span
          key={idx}
          className={`inline-block px-1 py-0 rounded font-black ${
            isMe
              ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
              : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
          }`}
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getInitialNavState(): SavedNavState {
  try {
    const raw = sessionStorage.getItem(SAVED_NAV_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.tab) {
        return {
          tab: parsed.tab as TabType,
          subGid: parsed.subGid || undefined,
          title: parsed.title || 'DASHBOARD EN VIVO',
        };
      }
    }
  } catch {
    // Ignorar errores de storage
  }
  return {
    tab: 'dashboard-live',
    subGid: undefined,
    title: 'DASHBOARD EN VIVO',
  };
}

function triggerGlobalAppReload(newVersion: string) {
  try {
    localStorage.setItem(GLOBAL_APP_VERSION_KEY, newVersion);
  } catch {
    // Ignorar errores de storage
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        registrations.forEach((reg) => reg.unregister());
      })
      .finally(() => {
        window.location.reload();
      });
  } else {
    window.location.reload();
  }
}

// Blindar las barras superiores para que NO se re-rendericen ni parpadeen con el polling de 5s
const MemoizedProductionToolbar = React.memo(ProductionControlToolbar);
const MemoizedFeaturesTicker = React.memo(FeaturesTicker);

export default function App() {
  const [authenticatedUser, setAuthenticatedUser] = useState<string | null>(() => {
    return (
      sessionStorage.getItem('authenticated_user') ||
      localStorage.getItem('authenticated_user') ||
      null
    );
  });

  const [userEmail, setUserEmail] = useState<string | null>(() => {
    return (
      sessionStorage.getItem('authenticated_email') ||
      localStorage.getItem('authenticated_email') ||
      null
    );
  });

  const [userPicture, setUserPicture] = useState<string | null>(() => {
    return (
      sessionStorage.getItem('authenticated_picture') ||
      localStorage.getItem('authenticated_picture') ||
      null
    );
  });

  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isForcingGlobalUpgrade, setIsForcingGlobalUpgrade] = useState<boolean>(false);

  // Estado para modal rápido global de carga CSV a Base de Datos Maestra desde el Header
  const [isGlobalMasterDbModalOpen, setIsGlobalMasterDbModalOpen] = useState<boolean>(false);
  const [globalMasterDbToast, setGlobalMasterDbToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Estado para aviso de actualización remota (Actualizar Ahora vs Aplazar 1 minuto)
  const [pendingRemoteVersion, setPendingRemoteVersion] = useState<string | null>(null);
  const [snoozedUntil, setSnoozedUntil] = useState<number>(0);
  const [snoozeSecondsLeft, setSnoozeSecondsLeft] = useState<number>(0);

  const [initialNav] = useState<SavedNavState>(getInitialNavState);
  const [activeTab, setActiveTab] = useState<TabType>(initialNav.tab);
  const [activeSubTabGid, setActiveSubTabGid] = useState<string | undefined>(initialNav.subGid);
  const [currentTabTitle, setCurrentTabTitle] = useState<string>(initialNav.title);
  const [selectedUpdateTitle, setSelectedUpdateTitle] = useState<string | null>(null);
  const [returnNavHistory, setReturnNavHistory] = useState<SavedNavState | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [headerVisible, setHeaderVisible] = useState<boolean>(true);

  // === Paneles globales de Inventario: Ocultos por defecto (w-64 en columna fija) ===
  const [showInvLookupDrawer, setShowInvLookupDrawer] = useState<boolean>(false);
  const [invLookupQuery, setInvLookupQuery] = useState<string>('');
  const [invLookupLoading, setInvLookupLoading] = useState<boolean>(false);
  const [invLookupResults, setInvLookupResults] = useState<any[]>([]);
  const [invLookupSearched, setInvLookupSearched] = useState<boolean>(false);
  const [invEditingKey, setInvEditingKey] = useState<string | null>(null);
  const [invEditDraft, setInvEditDraft] = useState<{
    ns: string;
    almacen: string;
    salida: string;
    nave7: string;
    ubicacion: string;
    comentario: string;
  }>({ ns: '0', almacen: '0', salida: '0', nave7: '0', ubicacion: '', comentario: '' });
  const [invSavingKey, setInvSavingKey] = useState<string | null>(null);
  const [invLookupFeedback, setInvLookupFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const lookupDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showInvNotesDrawer, setShowInvNotesDrawer] = useState<boolean>(false);
  const [invNotes, setInvNotes] = useState<InventorySharedNote[]>(() => {
    try {
      const saved = localStorage.getItem(SHARED_NOTES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [invNoteText, setInvNoteText] = useState<string>('');
  const [invNoteScope, setInvNoteScope] = useState<'ALL' | 'SELECTED'>('ALL');
  const [invNoteSharedInput, setInvNoteSharedInput] = useState<string>('');
  const [invNoteSaving, setInvNoteSaving] = useState<boolean>(false);
  const [invNotesSyncError, setInvNotesSyncError] = useState<string | null>(null);
  const [invNotesRefreshing, setInvNotesRefreshing] = useState<boolean>(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [editingNoteScope, setEditingNoteScope] = useState<'ALL' | 'SELECTED'>('ALL');
  const [editingNoteSharedInput, setEditingNoteSharedInput] = useState<string>('');
  const [remoteUsersList, setRemoteUsersList] = useState<string[]>([]);

  // === Estados de @menciones y notificaciones ===
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [editMentionQuery, setEditMentionQuery] = useState<string | null>(null);
  const [seenMentionIds, setSeenMentionIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(SEEN_MENTIONS_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [activeMentionToast, setActiveMentionToast] = useState<InventorySharedNote | null>(null);

  const isInventoryModule = useMemo(() => {
    const t = String(activeTab);
    return (
      t === 'inventario-nave-6' ||
      t === 'inventario-desglose' ||
      t === 'inventario-pase' ||
      t === 'inventario-kpi'
    );
  }, [activeTab]);

  const currentUserUpper = String(authenticatedUser || '').trim().toUpperCase();

  // Cargar todos los usuarios disponibles desde Supabase + localStorage
  const loadKnownUsersFromSupabase = useCallback(async () => {
    const userSet = new Set<string>();
    if (currentUserUpper) userSet.add(currentUserUpper);

    try {
      const raw = localStorage.getItem('boombah_user_profiles_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.keys(parsed || {}).forEach((u) => {
          const clean = u.trim().toUpperCase();
          if (clean) userSet.add(clean);
        });
      }
    } catch {}

    try {
      const { data: actData } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', 'global_nave6_season_activity')
        .maybeSingle();
      if (actData?.message) {
        const parsed = JSON.parse(actData.message);
        if (Array.isArray(parsed)) {
          parsed.forEach((ev: any) => {
            const u = String(ev?.usuario || '').trim().toUpperCase();
            if (u) userSet.add(u);
          });
        }
      }
    } catch {}

    try {
      const { data: allRows } = await supabase
        .from('boombah_announcements')
        .select('updated_by')
        .limit(100);
      if (Array.isArray(allRows)) {
        allRows.forEach((r: any) => {
          const u = String(r?.updated_by || '').trim().toUpperCase();
          if (u) userSet.add(u);
        });
      }
    } catch {}

    invNotes.forEach((n) => {
      if (n.author) userSet.add(n.author.trim().toUpperCase());
      (n.sharedWith || []).forEach((s) => {
        if (s) userSet.add(s.trim().toUpperCase());
      });
      (n.mentions || []).forEach((m) => {
        if (m) userSet.add(m.trim().toUpperCase());
      });
    });

    setRemoteUsersList(Array.from(userSet).sort());
  }, [currentUserUpper, invNotes]);

  useEffect(() => {
    if (authenticatedUser) {
      loadKnownUsersFromSupabase();
    }
  }, [authenticatedUser, loadKnownUsersFromSupabase]);

  const knownCollaborators = useMemo(() => {
    const userSet = new Set<string>(remoteUsersList);
    if (currentUserUpper) userSet.add(currentUserUpper);
    return Array.from(userSet).filter(Boolean).sort();
  }, [remoteUsersList, currentUserUpper]);

  const mentionSuggestions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toUpperCase();
    return knownCollaborators.filter((u) => !q || u.includes(q)).slice(0, 8);
  }, [mentionQuery, knownCollaborators]);

  const editMentionSuggestions = useMemo(() => {
    if (editMentionQuery === null) return [];
    const q = editMentionQuery.trim().toUpperCase();
    return knownCollaborators.filter((u) => !q || u.includes(q)).slice(0, 8);
  }, [editMentionQuery, knownCollaborators]);

  const handleNoteTextChange = (val: string) => {
    setInvNoteText(val);
    const match = val.match(/@([^\s@]*)$/);
    setMentionQuery(match ? match[1] : null);
  };

  const handleInsertMention = (username: string) => {
    setInvNoteText((prev) => prev.replace(/@([^\s@]*)$/, `@${username} `));
    setMentionQuery(null);
  };

  const handleEditNoteTextChange = (val: string) => {
    setEditingNoteText(val);
    const match = val.match(/@([^\s@]*)$/);
    setEditMentionQuery(match ? match[1] : null);
  };

  const handleInsertEditMention = (username: string) => {
    setEditingNoteText((prev) => prev.replace(/@([^\s@]*)$/, `@${username} `));
    setEditMentionQuery(null);
  };

  const markMentionSeen = useCallback((noteId: string) => {
    setSeenMentionIds((prev) => {
      if (prev.includes(noteId)) return prev;
      const next = [...prev, noteId];
      try {
        localStorage.setItem(SEEN_MENTIONS_CACHE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    setActiveMentionToast((prev) => (prev?.id === noteId ? null : prev));
  }, []);

  const loadSharedNotes = useCallback(async (manual = false) => {
    if (manual) setInvNotesRefreshing(true);
    try {
      const { data, error } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', SHARED_NOTES_DB_ID)
        .maybeSingle();

      if (error) {
        setInvNotesSyncError(`Error al leer Supabase: ${error.message}`);
        return;
      }
      setInvNotesSyncError(null);
      if (data?.message) {
        const parsed = JSON.parse(data.message);
        if (Array.isArray(parsed)) {
          setInvNotes(parsed);
          try {
            localStorage.setItem(SHARED_NOTES_CACHE_KEY, JSON.stringify(parsed));
          } catch {}
        }
      }
    } catch (err: any) {
      setInvNotesSyncError(`Error de red: ${err?.message || err}`);
    } finally {
      if (manual) setInvNotesRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticatedUser) return;
    loadSharedNotes();

    const channel = supabase
      .channel('nave6-shared-notes-channel')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'boombah_announcements',
          filter: `id=eq.${SHARED_NOTES_DB_ID}`,
        },
        (payload) => {
          const row = payload.new as any;
          if (row?.message) {
            try {
              const parsed = JSON.parse(row.message);
              if (Array.isArray(parsed)) {
                setInvNotes(parsed);
                setInvNotesSyncError(null);
                try {
                  localStorage.setItem(SHARED_NOTES_CACHE_KEY, JSON.stringify(parsed));
                } catch {}
              }
            } catch {}
          }
        }
      )
      .subscribe();

    const pollInterval = setInterval(() => {
      if (!document.hidden) loadSharedNotes();
    }, 10000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [authenticatedUser, loadSharedNotes]);

  const persistSharedNotes = useCallback(
    async (nextNotes: InventorySharedNote[]) => {
      setInvNotes(nextNotes);
      try {
        localStorage.setItem(SHARED_NOTES_CACHE_KEY, JSON.stringify(nextNotes));
      } catch {}
      try {
        const { error } = await supabase.from('boombah_announcements').upsert({
          id: SHARED_NOTES_DB_ID,
          message: JSON.stringify(nextNotes),
          active: true,
          priority: 'AVISO',
          updated_by: currentUserUpper || 'OPERADOR',
          updated_at: new Date().toISOString(),
        });
        if (error) {
          setInvNotesSyncError(`Error al guardar en Supabase: ${error.message}`);
        } else {
          setInvNotesSyncError(null);
        }
      } catch (err: any) {
        setInvNotesSyncError(`Error al guardar en Supabase: ${err?.message || err}`);
      }
    },
    [currentUserUpper]
  );

  const handleAddSharedNote = async () => {
    const cleanText = invNoteText.trim();
    if (!cleanText || !currentUserUpper) return;
    const mentions = extractMentionsFromText(cleanText, knownCollaborators);
    const sharedList =
      invNoteScope === 'SELECTED'
        ? Array.from(
            new Set([
              ...invNoteSharedInput
                .split(',')
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean),
              ...mentions,
            ])
          )
        : [];
    const newNote: InventorySharedNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      author: currentUserUpper,
      text: cleanText,
      scope: invNoteScope,
      sharedWith: sharedList,
      mentions,
      createdAt: new Date().toLocaleString('es-DO', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      timestamp: Date.now(),
    };
    setInvNoteSaving(true);
    try {
      await persistSharedNotes([newNote, ...invNotes]);
      setInvNoteText('');
      setInvNoteSharedInput('');
      setMentionQuery(null);
    } finally {
      setInvNoteSaving(false);
    }
  };

  const handleStartEditNote = (note: InventorySharedNote) => {
    setEditingNoteId(note.id);
    setEditingNoteText(note.text);
    setEditingNoteScope(note.scope);
    setEditingNoteSharedInput((note.sharedWith || []).join(', '));
    setEditMentionQuery(null);
  };

  const handleSaveEditNote = async () => {
    if (!editingNoteId || !editingNoteText.trim()) return;
    const mentions = extractMentionsFromText(editingNoteText.trim(), knownCollaborators);
    const sharedList =
      editingNoteScope === 'SELECTED'
        ? Array.from(
            new Set([
              ...editingNoteSharedInput
                .split(',')
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean),
              ...mentions,
            ])
          )
        : [];
    const editedAt = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
    const nextNotes = invNotes.map((n) =>
      n.id === editingNoteId
        ? {
            ...n,
            text: editingNoteText.trim(),
            scope: editingNoteScope,
            sharedWith: sharedList,
            mentions,
            editedAt,
          }
        : n
    );
    await persistSharedNotes(nextNotes);
    setEditingNoteId(null);
    setEditingNoteText('');
    setEditingNoteSharedInput('');
    setEditMentionQuery(null);
  };

  const handleDeleteSharedNote = async (id: string) => {
    await persistSharedNotes(invNotes.filter((n) => n.id !== id));
  };

  const visibleInvNotes = useMemo(() => {
    return invNotes.filter((n) => {
      if (n.scope === 'ALL') return true;
      if (n.author.trim().toUpperCase() === currentUserUpper) return true;
      const sharedMatch = (n.sharedWith || []).some((u) => {
        const nu = u.trim().toUpperCase();
        return nu === currentUserUpper || currentUserUpper.includes(nu);
      });
      const mentionMatch = (n.mentions || []).some((u) => {
        const nu = u.trim().toUpperCase();
        return nu === currentUserUpper || currentUserUpper.includes(nu);
      });
      return sharedMatch || mentionMatch;
    });
  }, [invNotes, currentUserUpper]);

  const unreadMentions = useMemo(() => {
    if (!currentUserUpper) return [];
    return visibleInvNotes.filter((n) => {
      if (n.author.trim().toUpperCase() === currentUserUpper) return false;
      if (seenMentionIds.includes(n.id)) return false;
      const inArray = (n.mentions || []).some((u) => {
        const nu = u.trim().toUpperCase();
        return nu === currentUserUpper || currentUserUpper.includes(nu);
      });
      const inText = n.text.toUpperCase().includes(`@${currentUserUpper}`);
      return inArray || inText;
    });
  }, [visibleInvNotes, currentUserUpper, seenMentionIds]);

  useEffect(() => {
    if (unreadMentions.length > 0 && !activeMentionToast) {
      setActiveMentionToast(unreadMentions[0]);
    }
  }, [unreadMentions, activeMentionToast]);

  const handleRunInvLookup = useCallback(
    async (overrideQuery?: string) => {
      const q = (overrideQuery !== undefined ? overrideQuery : invLookupQuery).trim();
      if (!q) {
        setInvLookupResults([]);
        setInvLookupSearched(false);
        setInvEditingKey(null);
        return;
      }
      setInvLookupLoading(true);
      setInvLookupSearched(true);
      try {
        const res = await updateSheetRowGAS({ action: 'SEARCH_ITEM', query: q });
        const list = Array.isArray(res?.items) ? res.items : res?.item ? [res.item] : [];
        setInvLookupResults(list);
      } catch {
        setInvLookupResults([]);
      } finally {
        setInvLookupLoading(false);
      }
    },
    [invLookupQuery]
  );

  // Sugerencias automáticas en vivo al escribir + auto-limpieza al vaciar el input
  useEffect(() => {
    if (!isInventoryModule || !showInvLookupDrawer) return;
    if (lookupDebounceRef.current) clearTimeout(lookupDebounceRef.current);

    if (!invLookupQuery.trim()) {
      setInvLookupResults([]);
      setInvLookupSearched(false);
      setInvEditingKey(null);
      return;
    }

    if (invLookupQuery.trim().length < 2) return;

    lookupDebounceRef.current = setTimeout(() => {
      handleRunInvLookup(invLookupQuery);
    }, 350);

    return () => {
      if (lookupDebounceRef.current) clearTimeout(lookupDebounceRef.current);
    };
  }, [invLookupQuery, isInventoryModule, showInvLookupDrawer, handleRunInvLookup]);

  const handleClearInvLookup = () => {
    setInvLookupQuery('');
    setInvLookupResults([]);
    setInvLookupSearched(false);
    setInvEditingKey(null);
    setInvLookupFeedback(null);
  };

  const handleLookupToggleDigitado = async (it: any, key: string) => {
    const rowNumber = Number(it.rowNumber) || 0;
    const codigo = String(it.colB_Codigo || '').trim();
    const nuevoEstado = !toBoolFlag(it.colO_Digitado);
    setInvSavingKey(key);
    setInvLookupFeedback(null);
    try {
      const res = await postSheetRowGAS('TOGGLE_DIGITADO', {
        rowNumber,
        codigo,
        digitado: nuevoEstado,
        usuario: currentUserUpper || 'OPERADOR',
      });
      if (res && res.success) {
        setInvLookupResults((prev) =>
          prev.map((row, idx) =>
            `${row.colB_Codigo || idx}_${idx}` === key
              ? { ...row, colO_Digitado: nuevoEstado }
              : row
          )
        );
        setInvLookupFeedback({
          type: 'success',
          text: `${codigo} marcado como ${nuevoEstado ? 'Digitado' : 'No digitado'}.`,
        });
      } else {
        setInvLookupFeedback({
          type: 'error',
          text: res?.error || 'No se pudo actualizar Digitado.',
        });
      }
    } catch (err: any) {
      setInvLookupFeedback({ type: 'error', text: err?.message || 'Error de conexión.' });
    } finally {
      setInvSavingKey(null);
    }
  };

  const handleStartLookupEdit = (it: any, key: string) => {
    setInvEditingKey(key);
    setInvEditDraft({
      ns: String(toCleanNumber(it.colD_NetSuite)),
      almacen: String(toCleanNumber(it.colE_Newsoft)),
      salida: String(toCleanNumber(it.colG_Salida)),
      nave7: String(toCleanNumber(it.colN_Nave7)),
      ubicacion: String(it.colH_Ubicacion || ''),
      comentario: String(it.colL_Comentario || ''),
    });
  };

  const handleSaveLookupEdit = async (it: any, key: string) => {
    const rowNumber = Number(it.rowNumber) || 0;
    const codigo = String(it.colB_Codigo || '').trim();
    const ns = parseFloat(invEditDraft.ns) || 0;
    const almacen = parseFloat(invEditDraft.almacen) || 0;
    const salida = parseFloat(invEditDraft.salida) || 0;
    const nave7 = parseFloat(invEditDraft.nave7) || 0;
    const ubicacion = invEditDraft.ubicacion.trim().toUpperCase() || '-';
    const comentario = invEditDraft.comentario.trim();

    setInvSavingKey(key);
    setInvLookupFeedback(null);
    try {
      const res = await postSheetRowGAS('UPDATE_ITEM', {
        rowNumber,
        codigo,
        colD: ns,
        colE: almacen,
        colG: salida,
        colN: nave7,
        colH: ubicacion,
        colL: comentario,
      });
      if (res && res.success) {
        const bal = almacen - salida + nave7;
        setInvLookupResults((prev) =>
          prev.map((row, idx) =>
            `${row.colB_Codigo || idx}_${idx}` === key
              ? {
                  ...row,
                  colD_NetSuite: ns,
                  colE_Newsoft: almacen,
                  colG_Salida: salida,
                  colN_Nave7: nave7,
                  colF_Diferencia: bal - ns,
                  colH_Ubicacion: ubicacion,
                  colL_Comentario: comentario,
                }
              : row
          )
        );
        setInvEditingKey(null);
        setInvLookupFeedback({
          type: 'success',
          text: `${codigo} actualizado en Google Sheets.`,
        });
      } else {
        setInvLookupFeedback({
          type: 'error',
          text: res?.error || 'No se pudo actualizar el ítem.',
        });
      }
    } catch (err: any) {
      setInvLookupFeedback({ type: 'error', text: err?.message || 'Error de conexión.' });
    } finally {
      setInvSavingKey(null);
    }
  };

  const isJuanMercado = useMemo(() => {
    const normUser = String(authenticatedUser || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
    const normEmail = String(userEmail || '').toLowerCase().trim();
    return (
      normUser === 'JUAN MERCADO' ||
      normUser.includes('JUAN MERCADO') ||
      normEmail.includes('juan.mercado')
    );
  }, [authenticatedUser, userEmail]);

  useEffect(() => {
    if (!pendingRemoteVersion || snoozedUntil <= 0) {
      setSnoozeSecondsLeft(0);
      return;
    }

    const updateCountdown = () => {
      const remainingMs = snoozedUntil - Date.now();
      if (remainingMs <= 0) {
        setSnoozedUntil(0);
        setSnoozeSecondsLeft(0);
      } else {
        setSnoozeSecondsLeft(Math.ceil(remainingMs / 1000));
      }
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [pendingRemoteVersion, snoozedUntil]);

  useEffect(() => {
    try {
      sessionStorage.setItem(
        SAVED_NAV_STATE_KEY,
        JSON.stringify({
          tab: activeTab,
          subGid: activeSubTabGid,
          title: currentTabTitle,
        })
      );
    } catch {}
    if (currentTabTitle) {
      document.title = `${currentTabTitle} - Boombah Workspace`;
    }
  }, [activeTab, activeSubTabGid, currentTabTitle]);

  useEffect(() => {
    if (!authenticatedUser) return;
    try {
      const rawMap = localStorage.getItem('boombah_user_profiles_v1');
      const profiles = rawMap ? JSON.parse(rawMap) : {};
      const key = authenticatedUser.toUpperCase().trim();
      profiles[key] = {
        ...(profiles[key] || {}),
        name: authenticatedUser,
        email: userEmail || profiles[key]?.email || '',
        picture: userPicture || profiles[key]?.picture || '',
        updatedAt: Date.now(),
      };
      localStorage.setItem('boombah_user_profiles_v1', JSON.stringify(profiles));
      localStorage.setItem('boombah_last_known_user', authenticatedUser);
    } catch {}
  }, [authenticatedUser, userEmail, userPicture]);

  useEffect(() => {
    if (isAuthChecking || authenticatedUser) return;
    const knownUser = localStorage.getItem('boombah_last_known_user');
    if (!knownUser) return;

    publishProductionPresence(
      knownUser,
      'WORKSPACE' as any,
      'EN_LINEA',
      'Pantalla de Inicio / Acceso (Login)'
    );

    const iv = setInterval(() => {
      publishProductionPresence(
        knownUser,
        'WORKSPACE' as any,
        'EN_LINEA',
        'Pantalla de Inicio / Acceso (Login)'
      );
    }, 10000);

    return () => clearInterval(iv);
  }, [isAuthChecking, authenticatedUser]);

  useEffect(() => {
    if (!authenticatedUser) return;
    const tabStr = String(activeTab);
    if (tabStr === 'cuadre-m' || tabStr === 'cuadre-f') return;

    const isEmbeddedSheet = activeTab in SHEETS_CONFIG;
    const sectionLabel =
      tabStr === 'dashboard-live'
        ? 'DASHBOARD EN VIVO (Pantalla de Inicio)'
        : isEmbeddedSheet
        ? `Sheet • ${currentTabTitle}`
        : currentTabTitle || tabStr.toUpperCase();

    publishProductionPresence(
      authenticatedUser,
      isEmbeddedSheet ? ('GOOGLE_SHEET' as any) : ('WORKSPACE' as any),
      'EN_LINEA',
      sectionLabel,
      {
        email: userEmail || undefined,
        picture: userPicture || undefined,
      } as any
    );

    const iv = setInterval(() => {
      publishProductionPresence(
        authenticatedUser,
        isEmbeddedSheet ? ('GOOGLE_SHEET' as any) : ('WORKSPACE' as any),
        'EN_LINEA',
        sectionLabel,
        {
          email: userEmail || undefined,
          picture: userPicture || undefined,
        } as any
      );
    }, 8000);

    return () => clearInterval(iv);
  }, [authenticatedUser, userEmail, userPicture, activeTab, activeSubTabGid, currentTabTitle]);

  const [currentTheme, setCurrentTheme] = useState<ThemeType>(() => {
    return (localStorage.getItem('boombah_app_theme') as ThemeType) || 'neon-cyber';
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('theme_mode') !== 'light';
  });

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;

    localStorage.setItem('boombah_app_theme', currentTheme);
    root.setAttribute('data-theme', currentTheme);

    if (currentTheme === 'light-corporate') {
      setDarkMode(false);
      localStorage.setItem('theme_mode', 'light');
      root.classList.add('light');
      root.classList.remove('dark');
      body.classList.add('light');
      body.classList.remove('dark');
    } else {
      setDarkMode(true);
      localStorage.setItem('theme_mode', 'dark');
      root.classList.add('dark');
      root.classList.remove('light');
      body.classList.add('dark');
      body.classList.remove('light');
    }
  }, [currentTheme]);

  const toggleTheme = () => {
    setDarkMode((prevMode) => {
      const nextMode = !prevMode;
      localStorage.setItem('theme_mode', nextMode ? 'dark' : 'light');
      return nextMode;
    });
  };

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user && isMounted) {
          const email = session.user.email || '';
          const phone = session.user.phone || session.user.user_metadata?.phone || '';
          const rawName =
            session.user.user_metadata?.full_name ||
            session.user.user_metadata?.name ||
            email.split('@')[0];
          const name = rawName.toUpperCase();
          const picture =
            session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '';

          sessionStorage.setItem('authenticated_user', name);
          sessionStorage.setItem('authenticated_email', email);
          sessionStorage.setItem('authenticated_picture', picture);
          localStorage.setItem('authenticated_user', name);
          localStorage.setItem('authenticated_email', email);
          if (phone) {
            sessionStorage.setItem('authenticated_phone', phone);
            localStorage.setItem('authenticated_phone', phone);
          }
          if (picture) localStorage.setItem('authenticated_picture', picture);

          setAuthenticatedUser(name);
          setUserEmail(email);
          setUserPicture(picture);
          setIsAuthChecking(false);
          return;
        }

        const localUser =
          sessionStorage.getItem('authenticated_user') ||
          localStorage.getItem('authenticated_user');
        if (localUser && isMounted) {
          setAuthenticatedUser(localUser);
        }
      } catch (err) {
        console.error('Error al verificar sesión de autenticación:', err);
      } finally {
        if (isMounted) setIsAuthChecking(false);
      }
    };

    initializeAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;

      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        const email = session.user.email || '';
        const phone = session.user.phone || session.user.user_metadata?.phone || '';
        const rawName =
          session.user.user_metadata?.full_name ||
          session.user.user_metadata?.name ||
          email.split('@')[0];
        const name = rawName.toUpperCase();
        const picture =
          session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '';

        sessionStorage.setItem('authenticated_user', name);
        sessionStorage.setItem('authenticated_email', email);
        sessionStorage.setItem('authenticated_picture', picture);
        localStorage.setItem('authenticated_user', name);
        localStorage.setItem('authenticated_email', email);
        if (phone) {
          sessionStorage.setItem('authenticated_phone', phone);
          localStorage.setItem('authenticated_phone', phone);
        }
        if (picture) localStorage.setItem('authenticated_picture', picture);

        setAuthenticatedUser(name);
        setUserEmail(email);
        setUserPicture(picture);
        setIsAuthChecking(false);
      } else if (event === 'SIGNED_OUT') {
        setAuthenticatedUser(null);
        setUserEmail(null);
        setUserPicture(null);
        setIsAuthChecking(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const [dashboardData, setDashboardData] = useState<DashboardData>(() => {
    const cached = localStorage.getItem('boombah_dashboard_cached_data');
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        console.error('Error al leer caché del dashboard:', e);
      }
    }
    return INITIAL_FALLBACK_DASHBOARD;
  });

  const [isLiveConnection, setIsLiveConnection] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const refreshDashboard = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const { data, isLive } = await fetchLiveDashboardData();

      if (data) {
        const remoteVersion = String((data as any).appVersion || '').trim();
        if (remoteVersion) {
          const localVersion = localStorage.getItem(GLOBAL_APP_VERSION_KEY);
          if (!localVersion) {
            localStorage.setItem(GLOBAL_APP_VERSION_KEY, remoteVersion);
          } else if (localVersion !== remoteVersion) {
            setPendingRemoteVersion(remoteVersion);
          }
        }

        setDashboardData(data);
        setIsLiveConnection(isLive);
        localStorage.setItem('boombah_dashboard_cached_data', JSON.stringify(data));
      } else {
        setIsLiveConnection(false);
      }
    } catch (err) {
      setIsLiveConnection(false);
      console.warn('Falla temporal de red. Se conservan datos previos:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const handleForceGlobalUpgrade = useCallback(async () => {
    if (!isJuanMercado || isForcingGlobalUpgrade) return;
    setIsForcingGlobalUpgrade(true);
    try {
      const res = await forceGlobalDashboardUpgrade();
      if (res && res.status === 'SUCCESS' && res.appVersion) {
        triggerGlobalAppReload(String(res.appVersion).trim());
      } else {
        alert(res?.message || 'No se pudo enviar la orden de actualización global.');
      }
    } catch (err: any) {
      alert('Error al conectar con el servidor para forzar actualización: ' + (err?.message || err));
    } finally {
      setIsForcingGlobalUpgrade(false);
    }
  }, [isJuanMercado, isForcingGlobalUpgrade]);

  const handleConfirmUpdateNow = useCallback(() => {
    if (!pendingRemoteVersion) return;
    triggerGlobalAppReload(pendingRemoteVersion);
  }, [pendingRemoteVersion]);

  const handleSnoozeUpdateOneMinute = useCallback(() => {
    setSnoozedUntil(Date.now() + SNOOZE_DURATION_MS);
  }, []);

  useEffect(() => {
    if (authenticatedUser) {
      refreshDashboard();

      const interval = setInterval(refreshDashboard, 5000);

      const handleTriggerRefresh = () => {
        refreshDashboard();
      };

      window.addEventListener('focus', handleTriggerRefresh);
      document.addEventListener('visibilitychange', handleTriggerRefresh);

      return () => {
        clearInterval(interval);
        window.removeEventListener('focus', handleTriggerRefresh);
        document.removeEventListener('visibilitychange', handleTriggerRefresh);
      };
    }
  }, [authenticatedUser, refreshDashboard]);

  const handleSelectTab = useCallback((tab: TabType, subGid?: string, customTitle?: string) => {
    setActiveTab(tab);
    setActiveSubTabGid(subGid);

    if (customTitle) {
      setCurrentTabTitle(customTitle);
      document.title = `${customTitle} - Boombah Workspace`;
    } else {
      const sheet = SHEETS_CONFIG[tab];
      const title = sheet ? sheet.title : String(tab).toUpperCase();
      setCurrentTabTitle(title);
      document.title = `${title} - Boombah Workspace`;
    }

    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, []);

  // Navegar directamente al módulo o sheet donde está trabajando un colaborador y guardar botón Volver
  const handleNavigateToUserLocation = useCallback(
    (moduleName: string, sectionText?: string) => {
      const mod = String(moduleName || '').toUpperCase().trim();
      const sec = String(sectionText || '').toUpperCase().trim();

      setReturnNavHistory({
        tab: activeTab,
        subGid: activeSubTabGid,
        title: currentTabTitle,
      });

      const dispatchCuadreDetail = (targetMod: 'CUADRE_F' | 'CUADRE_M') => {
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('boombah_navigate_cuadre_detail', {
              detail: { module: targetMod, sectionText: sectionText || '' },
            })
          );
        }, 120);
      };

      if (mod === 'CUADRE_M' || sec.includes('CUADRE M')) {
        handleSelectTab('cuadre-m' as TabType, undefined, 'CUADRE M (7.0)');
        dispatchCuadreDetail('CUADRE_M');
        return;
      }
      if (mod === 'CUADRE_F' || sec.includes('CUADRE F')) {
        handleSelectTab('cuadre-f' as TabType, undefined, 'CUADRE F (6.1)');
        dispatchCuadreDetail('CUADRE_F');
        return;
      }
      if (mod === 'MASTER_DB' || sec.includes('BASE DE DATOS MAESTRA')) {
        handleSelectTab('master-db' as TabType, undefined, 'BASE DE DATOS MAESTRA');
        return;
      }
      if (mod === 'INVENTORY' || sec.includes('INVENTARIO')) {
        if (sec.includes('PASE')) {
          handleSelectTab('inventario-pase' as TabType, undefined, 'INVENTARIO - PASE DE INVENTARIO');
        } else if (sec.includes('KPI')) {
          handleSelectTab('inventario-kpi' as TabType, undefined, 'INVENTARIO - KPI POR USUARIO');
        } else if (sec.includes('DESGLOSE')) {
          handleSelectTab('inventario-desglose' as TabType, undefined, 'INVENTARIO - DESGLOSE OPERATIVO');
        } else {
          handleSelectTab('inventario-nave-6' as TabType, undefined, 'INVENTARIO NAVE 6');
        }
        return;
      }
      if (mod === 'WIP' || sec.includes('WIP STOCKS')) {
        handleSelectTab('wip-stocks-vendidas' as TabType, undefined, 'WIP STOCKS & VENDIDAS');
        return;
      }
      if (sec.includes('DASHBOARD EN VIVO')) {
        handleSelectTab('dashboard-live', undefined, 'DASHBOARD EN VIVO');
        return;
      }
      if (sec.includes('SIZING')) {
        handleSelectTab('sizing-calculator', undefined, 'CALCULADORA SIZING PACKS');
        return;
      }
      if (sec.includes('PLANOS')) {
        handleSelectTab('planos', undefined, 'BUSCADOR DE PLANOS');
        return;
      }
      if (sec.includes('SLACK')) {
        handleSelectTab('slack-validation', undefined, 'VALIDACIÓN SLACK');
        return;
      }

      const sheetEntries = Object.entries(SHEETS_CONFIG);
      for (const [tabKey, cfg] of sheetEntries) {
        const cfgTitle = String(cfg.title || '').toUpperCase();
        if (cfgTitle && (sec.includes(cfgTitle) || cfgTitle.includes(sec.replace('SHEET • ', '')))) {
          handleSelectTab(tabKey as TabType, undefined, cfg.title);
          return;
        }
      }

      handleSelectTab('dashboard-live', undefined, 'DASHBOARD EN VIVO');
    },
    [activeTab, activeSubTabGid, currentTabTitle, handleSelectTab]
  );

  // Navegar directamente desde el KPI de Inventario hacia Pase de Inventario o Desglose Operativo
  const handleNavigateInventoryOperator = useCallback(
    (target: 'PASE' | 'DESGLOSE') => {
      setReturnNavHistory({
        tab: activeTab,
        subGid: activeSubTabGid,
        title: currentTabTitle,
      });
      if (target === 'PASE') {
        handleSelectTab('inventario-pase' as TabType, undefined, 'INVENTARIO - PASE DE INVENTARIO');
      } else {
        handleSelectTab('inventario-desglose', undefined, 'INVENTARIO - DESGLOSE OPERATIVO');
      }
    },
    [activeTab, activeSubTabGid, currentTabTitle, handleSelectTab]
  );

  const handleOpenUpdatesHistory = useCallback(
    (selectedTitle?: string) => {
      setSelectedUpdateTitle(selectedTitle || null);
      handleSelectTab('updates-history' as TabType, undefined, 'NOVEDADES E HISTORIAL');
    },
    [handleSelectTab]
  );

  const handleLoginSuccess = (username: string, email?: string, picture?: string) => {
    sessionStorage.setItem('authenticated_user', username);
    localStorage.setItem('authenticated_user', username);
    if (email) {
      sessionStorage.setItem('authenticated_email', email);
      localStorage.setItem('authenticated_email', email);
    }
    if (picture) {
      sessionStorage.setItem('authenticated_picture', picture);
      localStorage.setItem('authenticated_picture', picture);
    }

    setAuthenticatedUser(username);
    if (email) setUserEmail(email);
    if (picture) setUserPicture(picture);

    refreshDashboard();
  };

  const handleLogout = async () => {
    setIsAuthChecking(true);
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn('Cierre de sesión de Supabase completado o no requerido:', e);
    }

    sessionStorage.removeItem('authenticated_user');
    sessionStorage.removeItem('authenticated_email');
    sessionStorage.removeItem('authenticated_picture');
    sessionStorage.removeItem(SAVED_NAV_STATE_KEY);
    localStorage.removeItem('authenticated_user');
    localStorage.removeItem('authenticated_email');
    localStorage.removeItem('authenticated_picture');

    setTimeout(() => {
      setAuthenticatedUser(null);
      setUserEmail(null);
      setUserPicture(null);
      setIsAuthChecking(false);
    }, 350);
  };

  if (isAuthChecking) {
    return (
      <div className="fixed inset-0 bg-[#0b0e14] flex flex-col items-center justify-center z-50">
        <div className="relative flex items-center justify-center w-16 h-16 mb-4">
          <div className="absolute inset-0 rounded-full border-4 border-[#00f2fe]/20 animate-ping" />
          <div className="w-12 h-12 border-4 border-transparent border-t-[#00f2fe] border-r-[#ff007f] rounded-full animate-spin" />
        </div>
        <span className="text-[#00f2fe] font-black text-xs uppercase tracking-widest animate-pulse">
          Validando Sesión Boombah...
        </span>
      </div>
    );
  }

  if (!authenticatedUser) {
    return <AuthModal onLoginSuccess={handleLoginSuccess} />;
  }

  const isSheetTab = activeTab in SHEETS_CONFIG;
  const currentSheetConfig = isSheetTab ? SHEETS_CONFIG[activeTab] : null;

  const textoContenedor = dashboardData?.contenedor?.textoOrdenes || '';

  const matchTotal = textoContenedor.match(/(?:d[íi]a|total):\s*(\d+)/i);
  const matchCaptura = textoContenedor.match(/CAPTURADO:\s*(\d+)/i);
  const matchResta = textoContenedor.match(/RESTA:\s*(\d+)/i);

  const totalOrdenesDia = matchTotal
    ? parseInt(matchTotal[1], 10)
    : dashboardData?.kpiOrdenesDia?.total ?? (dashboardData as any)?.kpiOrdenesDia?.ordenesTotal ?? 147;

  const capturadoOrdenesDia = matchCaptura
    ? parseInt(matchCaptura[1], 10)
    : dashboardData?.kpiOrdenesDia?.captura ??
      (dashboardData as any)?.kpiOrdenesDia?.ordenesCapturado ??
      35;

  const restaOrdenesDia = matchResta
    ? parseInt(matchResta[1], 10)
    : totalOrdenesDia - capturadoOrdenesDia;

  const rawPct =
    dashboardData?.contenedor?.pctAcumulado ??
    dashboardData?.contenedorPctAcumulado ??
    (dashboardData as any)?.porcentajeAcumuladoTotal ??
    0;

  const pctContenedor =
    typeof rawPct === 'number' && rawPct > 0 && rawPct <= 2.5
      ? Number((rawPct * 100).toFixed(2))
      : Number(rawPct);

  const ordenesMochilas =
    dashboardData?.kpiMochilas?.ordenes ??
    dashboardData?.kpiMochilas?.ordenesAbiertas ??
    (dashboardData as any)?.mochilasAbiertas ??
    44;

  const ordenesApparel =
    dashboardData?.kpiApparel?.ordenes ??
    dashboardData?.kpiApparel?.ordenesAbiertas ??
    (dashboardData as any)?.apparelAbiertas ??
    27;

  const showUpdateReminderModal = Boolean(pendingRemoteVersion) && snoozedUntil === 0;

  return (
    <div
      className={`min-h-screen ${
        darkMode ? 'dark bg-[#0b0e14] text-[#e1e6ed]' : 'light bg-slate-100 text-slate-900'
      } flex flex-col font-sans antialiased overflow-x-hidden transition-colors duration-200`}
    >
      <Header
        currentTitle={currentTabTitle}
        sidebarOpen={sidebarOpen}
        headerVisible={headerVisible}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        onToggleHeader={() => setHeaderVisible(!headerVisible)}
        onRefreshDashboard={refreshDashboard}
        isRefreshing={isRefreshing}
        lastSyncTime={dashboardData.lastUpdated}
        isLiveConnection={isLiveConnection}
        onLogout={handleLogout}
        authenticatedUser={authenticatedUser}
        darkMode={darkMode}
        onToggleTheme={toggleTheme}
        currentTheme={currentTheme}
        onSelectTheme={(theme) => setCurrentTheme(theme)}
        onOpenMasterDbUpload={() => setIsGlobalMasterDbModalOpen(true)}
        metrics={{
          totalOrdenesDia,
          capturadoOrdenesDia,
          restaOrdenesDia,
          pctContenedor,
          ordenesMochilas,
          ordenesApparel,
        }}
      />

      {/* Ficha Ejecutiva Global de Colaborador */}
      <CollaboratorProfileGlobalHost onNavigateToLocation={handleNavigateToUserLocation} />

      {/* Toast flotante cuando mencionan al usuario actual en una nota */}
      {activeMentionToast && (
        <div className="fixed bottom-4 right-4 z-[96] max-w-sm bg-[#12161f]/98 border-2 border-rose-400/70 rounded-2xl p-3.5 shadow-[0_0_30px_rgba(244,63,94,0.35)] backdrop-blur-md space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-300 font-black text-xs uppercase tracking-wide">
              <BellRing className="w-4 h-4 animate-bounce shrink-0" />
              <span>{activeMentionToast.author} te mencionó</span>
            </div>
            <button
              type="button"
              onClick={() => markMentionSeen(activeMentionToast.id)}
              className="text-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-xs text-gray-200 line-clamp-3 leading-relaxed">
            {activeMentionToast.text}
          </p>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => markMentionSeen(activeMentionToast.id)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-gray-300 text-[11px] font-bold cursor-pointer"
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => {
                setShowInvNotesDrawer(true);
                markMentionSeen(activeMentionToast.id);
              }}
              className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[11px] font-black cursor-pointer"
            >
              Ver nota
            </button>
          </div>
        </div>
      )}

      {/* Botón flotante Volver cuando se navegó desde KPIs hacia el módulo de un colaborador */}
      {returnNavHistory && (
        <div className="fixed bottom-4 left-4 z-[95] flex items-center gap-1.5 rounded-full bg-[#12161f]/95 border-2 border-[#00f2fe] px-3.5 py-2 shadow-[0_0_25px_rgba(0,242,254,0.45)] backdrop-blur-md no-print">
          <button
            type="button"
            onClick={() => {
              const target = returnNavHistory;
              setReturnNavHistory(null);
              handleSelectTab(target.tab, target.subGid, target.title);
            }}
            className="inline-flex items-center gap-2 text-xs font-black uppercase text-[#00f2fe] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Volver a {returnNavHistory.title}</span>
          </button>
          <button
            type="button"
            onClick={() => setReturnNavHistory(null)}
            title="Ocultar botón volver"
            className="ml-1 p-0.5 rounded-full text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modal Rápido Global para Subir CSV a la Base de Datos Maestra desde el Header */}
      <MasterDbCsvModal
        isOpen={isGlobalMasterDbModalOpen}
        initialSheet="PO_NS FullDye & Apparel"
        appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
        onClose={() => setIsGlobalMasterDbModalOpen(false)}
        onUploadSuccess={(uploadedSheet, message) => {
          try {
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY);
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY_M);
          } catch {}
          window.dispatchEvent(
            new CustomEvent('boombah_master_db_updated', {
              detail: { uploadedSheet, message },
            })
          );
          logProductionActivity({
            user: authenticatedUser,
            module: 'MASTER_DB',
            action: 'CSV_UPLOAD',
            details: `CSV cargado en ${uploadedSheet}`,
          });
          setGlobalMasterDbToast({
            type: 'success',
            text: `${message} (${uploadedSheet})`,
          });
          setTimeout(() => setGlobalMasterDbToast(null), 5000);
        }}
        onUploadError={(errMsg) => {
          setGlobalMasterDbToast({ type: 'error', text: errMsg });
          setTimeout(() => setGlobalMasterDbToast(null), 6000);
        }}
      />

      {/* Toast discreto tras cargar CSV desde el Header */}
      {globalMasterDbToast && (
        <div
          className={`fixed bottom-4 right-4 z-[90] flex items-center gap-2.5 px-4 py-2.5 rounded-xl border text-xs font-bold shadow-2xl backdrop-blur-md ${
            globalMasterDbToast.type === 'success'
              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
              : 'bg-rose-500/20 border-rose-400/60 text-rose-200'
          }`}
        >
          {globalMasterDbToast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{globalMasterDbToast.text}</span>
          <button
            type="button"
            onClick={() => setGlobalMasterDbToast(null)}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Modal de Aviso de Actualización Disponible */}
      {showUpdateReminderModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#12161f] border-2 border-[#00f2fe]/60 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-[0_0_40px_rgba(0,242,254,0.25)]">
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <div className="p-2.5 rounded-xl bg-[#00f2fe]/15 border border-[#00f2fe]/40 text-[#00f2fe]">
                <Sparkles className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase text-white tracking-wide">
                  Nueva Actualización Disponible
                </h3>
                <p className="text-[11px] font-mono text-[#00f2fe]">
                  Versión: {pendingRemoteVersion}
                </p>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Se publicó una nueva versión de <strong>Boombah Workspace</strong>. Si estás
              digitando o guardando información en este momento, puedes{' '}
              <strong className="text-amber-300">aplazar 1 minuto</strong> para terminar sin perder
              nada; el aviso volverá a aparecer hasta que actualices.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={handleSnoozeUpdateOneMinute}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/50 font-black text-xs transition-all cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Aplazar 1 minuto</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmUpdateNow}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(0,242,254,0.35)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar Ahora</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Píldora discreta mientras corre el minuto aplazado */}
      {pendingRemoteVersion && snoozedUntil > 0 && (
        <button
          type="button"
          onClick={handleConfirmUpdateNow}
          title="Haz clic para actualizar ahora"
          className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/50 font-mono font-black text-xs backdrop-blur-md shadow-lg transition-all cursor-pointer"
        >
          <Clock className="w-3.5 h-3.5 animate-spin" />
          <span>Actualización aplazada ({snoozeSecondsLeft}s) • Clic para actualizar ya</span>
        </button>
      )}

      <div className="flex flex-1 w-full overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          activeSubTabGid={activeSubTabGid}
          isOpen={sidebarOpen}
          headerVisible={headerVisible}
          onSelectTab={handleSelectTab}
          onLogout={handleLogout}
          isJuanMercado={isJuanMercado}
          isForcingGlobalUpgrade={isForcingGlobalUpgrade}
          onForceGlobalUpgrade={handleForceGlobalUpgrade}
        />

        {/* Contenedor responsive: se desplaza a la derecha cuando el menú lateral está abierto */}
        <div
          className={`flex flex-1 min-w-0 overflow-hidden transition-all duration-300 ease-in-out ${
            sidebarOpen ? 'lg:ml-64' : 'lg:ml-0'
          }`}
        >
          {/* Columna fija izquierda de Inventario: Consulta Rápida de Ítems (w-64, sin tapar nada) */}
          {isInventoryModule && showInvLookupDrawer && (
            <aside className="relative w-64 shrink-0 pt-16 bg-[#0d1017] border-r border-cyan-500/30 flex flex-col max-h-screen overflow-hidden">
              {invSavingKey !== null && (
                <div className="absolute inset-0 z-50 bg-[#0b0e14]/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2 p-4 text-center">
                  <Loader2 className="w-7 h-7 text-[#00f2fe] animate-spin" />
                  <span className="text-xs font-black text-white">Guardando cambios...</span>
                  <span className="text-[10px] text-gray-400">No cierres ni hagas clic.</span>
                </div>
              )}
              <div className="p-2.5 border-b border-white/10 flex items-center justify-between bg-[#12161f]">
                <div className="flex items-center gap-1.5 text-cyan-300 font-black text-[11px] uppercase tracking-wide truncate">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Consulta Rápida</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInvLookupDrawer(false)}
                  title="Ocultar panel"
                  className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-2 border-b border-white/10 flex gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    placeholder="Código o SKU..."
                    value={invLookupQuery}
                    onChange={(e) => setInvLookupQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleRunInvLookup()}
                    className="w-full pl-2.5 pr-6 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-[11px] text-white placeholder-gray-500 focus:border-[#00f2fe] outline-none"
                  />
                  {invLookupQuery && (
                    <button
                      type="button"
                      onClick={handleClearInvLookup}
                      title="Limpiar búsqueda"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleRunInvLookup()}
                  disabled={invLookupLoading || !invLookupQuery.trim()}
                  className="px-2 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-[11px] cursor-pointer disabled:opacity-40 shrink-0"
                >
                  {invLookupLoading ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Search className="w-3 h-3" />
                  )}
                </button>
              </div>
              {invLookupFeedback && (
                <div
                  className={`mx-2 mt-2 px-2 py-1 rounded-lg text-[10px] flex items-center justify-between gap-1 ${
                    invLookupFeedback.type === 'success'
                      ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
                  }`}
                >
                  <span className="truncate">{invLookupFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setInvLookupFeedback(null)}
                    className="hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
                {invLookupLoading ? (
                  <div className="text-center py-6 text-[11px] text-[#00f2fe] font-bold">
                    Consultando...
                  </div>
                ) : invLookupResults.length > 0 ? (
                  invLookupResults.map((it, idx) => {
                    const itemKey = `${it.colB_Codigo || idx}_${idx}`;
                    const isValid = toBoolFlag(it.colA_Validado);
                    const isLocked = toBoolFlag(it.colI_Candado);
                    const isDigitado = toBoolFlag(it.colO_Digitado);
                    const comentario = String(it.colL_Comentario || '');
                    const enRevision = isValid && !isLocked && /\[REVISIÓN/i.test(comentario);
                    const isEditing = invEditingKey === itemKey;
                    const isSaving = invSavingKey === itemKey;

                    return (
                      <div
                        key={itemKey}
                        className="p-2 rounded-xl bg-[#12161f] border border-white/10 text-[11px] space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-black text-cyan-300 truncate">
                            {it.colB_Codigo || '—'}
                          </span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                            {it.colH_Ubicacion || '-'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {isValid && isLocked ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-rose-400 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/30">
                              <ShieldCheck className="w-2.5 h-2.5" /> Cerrado
                            </span>
                          ) : enRevision ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-orange-300 bg-orange-500/15 px-1.5 py-0.2 rounded border border-orange-500/40">
                              <AlertTriangle className="w-2.5 h-2.5" /> Revisión
                            </span>
                          ) : isValid ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-emerald-400 bg-emerald-500/10 px-1.5 py-0.2 rounded border border-emerald-500/30">
                              <CheckCircle2 className="w-2.5 h-2.5" /> OK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-amber-400 bg-amber-500/10 px-1.5 py-0.2 rounded border border-amber-500/30">
                              <Clock className="w-2.5 h-2.5" /> Pendiente
                            </span>
                          )}
                        </div>

                        <div className="font-bold text-white leading-snug text-[11px]">
                          {it.colC_Item || '—'}
                        </div>

                        {isEditing ? (
                          <div className="space-y-1.5 pt-1 border-t border-white/10">
                            <div className="grid grid-cols-2 gap-1 text-[10px]">
                              <label className="flex flex-col text-gray-400">
                                <span>NS</span>
                                <input
                                  type="number"
                                  value={invEditDraft.ns}
                                  onChange={(e) =>
                                    setInvEditDraft((d) => ({ ...d, ns: e.target.value }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-white font-mono outline-none focus:border-[#00f2fe]"
                                />
                              </label>
                              <label className="flex flex-col text-emerald-300">
                                <span>Inv (E)</span>
                                <input
                                  type="number"
                                  value={invEditDraft.almacen}
                                  onChange={(e) =>
                                    setInvEditDraft((d) => ({ ...d, almacen: e.target.value }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-white font-mono outline-none focus:border-emerald-400"
                                />
                              </label>
                              <label className="flex flex-col text-rose-300">
                                <span>Sal (G)</span>
                                <input
                                  type="number"
                                  value={invEditDraft.salida}
                                  onChange={(e) =>
                                    setInvEditDraft((d) => ({ ...d, salida: e.target.value }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-white font-mono outline-none focus:border-rose-400"
                                />
                              </label>
                              <label className="flex flex-col text-purple-300">
                                <span>N7 (N)</span>
                                <input
                                  type="number"
                                  value={invEditDraft.nave7}
                                  onChange={(e) =>
                                    setInvEditDraft((d) => ({ ...d, nave7: e.target.value }))
                                  }
                                  className="px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-white font-mono outline-none focus:border-purple-400"
                                />
                              </label>
                            </div>
                            <input
                              type="text"
                              placeholder="Ubicación"
                              value={invEditDraft.ubicacion}
                              onChange={(e) =>
                                setInvEditDraft((d) => ({
                                  ...d,
                                  ubicacion: e.target.value.toUpperCase(),
                                }))
                              }
                              className="w-full px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-[10px] text-white font-mono uppercase outline-none focus:border-amber-400"
                            />
                            <input
                              type="text"
                              placeholder="Comentario..."
                              value={invEditDraft.comentario}
                              onChange={(e) =>
                                setInvEditDraft((d) => ({ ...d, comentario: e.target.value }))
                              }
                              className="w-full px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-[10px] text-white outline-none focus:border-amber-400"
                            />
                            <div className="flex gap-1 pt-0.5">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleSaveLookupEdit(it, itemKey)}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-[#0b0e14] font-black text-[10px] cursor-pointer disabled:opacity-50"
                              >
                                {isSaving ? (
                                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                ) : (
                                  <Check className="w-2.5 h-2.5" />
                                )}
                                <span>Guardar</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => setInvEditingKey(null)}
                                className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-gray-300 font-bold text-[10px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono text-gray-300 pt-1 border-t border-white/5">
                              <span>NS: {it.colD_NetSuite ?? 0}</span>
                              <span className="text-emerald-300">Inv: {it.colE_Newsoft ?? 0}</span>
                              <span className="text-rose-300">Sal: {it.colG_Salida ?? 0}</span>
                              <span className="text-purple-300">N7: {it.colN_Nave7 ?? 0}</span>
                            </div>
                            {comentario && (
                              <div className="text-[10px] text-gray-400 truncate">{comentario}</div>
                            )}
                            <div className="flex items-center justify-between gap-1 pt-1">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleLookupToggleDigitado(it, itemKey)}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer transition-colors ${
                                  isDigitado
                                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                                    : 'bg-white/5 border-white/15 text-gray-400 hover:text-cyan-200'
                                }`}
                              >
                                {isSaving ? (
                                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                ) : (
                                  <Check className="w-2.5 h-2.5" />
                                )}
                                <span>{isDigitado ? 'Digitado' : 'Marcar'}</span>
                              </button>
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() => handleStartLookupEdit(it, itemKey)}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[9px] font-bold cursor-pointer"
                                >
                                  <Edit2 className="w-2.5 h-2.5" />
                                  <span>Editar</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                ) : invLookupSearched ? (
                  <div className="text-center py-6 text-[11px] text-gray-400">
                    Sin resultados para "{invLookupQuery}".
                  </div>
                ) : (
                  <div className="text-center py-6 text-[11px] text-gray-500 px-1">
                    Escribe un código o SKU para ver sugerencias en vivo.
                  </div>
                )}
              </div>
            </aside>
          )}

          <main className="flex-1 min-w-0 flex flex-col overflow-y-auto custom-scrollbar pt-16">
            {!isInventoryModule && <MemoizedProductionToolbar />}
            {!isInventoryModule && <MemoizedFeaturesTicker onOpenHistory={handleOpenUpdatesHistory} />}

            {/* Barra superior fija compacta de Inventario */}
            {isInventoryModule && (
              <div className="sticky top-0 z-30 bg-[#0d1017]/95 backdrop-blur-md border-b border-white/10 px-3 md:px-5 py-1.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowInvLookupDrawer((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    showInvLookupDrawer
                      ? 'bg-[#00f2fe]/20 border-[#00f2fe]/50 text-[#00f2fe]'
                      : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Consultar Ítem</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowInvNotesDrawer((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer ${
                    showInvNotesDrawer
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                      : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10 hover:text-amber-300'
                  }`}
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>Notas Compartidas ({visibleInvNotes.length})</span>
                  {unreadMentions.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black animate-pulse">
                      @{unreadMentions.length}
                    </span>
                  )}
                </button>
              </div>
            )}

            <div className="p-3 md:p-5 w-full max-w-[1920px] mx-auto">
              {/* 1. Dashboard en Vivo */}
              {activeTab === 'dashboard-live' && (
                <DashboardView
                  data={dashboardData}
                  isLive={isLiveConnection}
                  isRefreshing={isRefreshing}
                  onRefresh={refreshDashboard}
                />
              )}

              {/* 2. WIP Stocks & Vendidas */}
              {(activeTab as string) === 'wip-stocks-vendidas' && <WipStocksVendidasView />}

              {/* 3. Módulo DEMO */}
              {(activeTab as string) === 'wip-demo' && <TestWipNativoView />}

              {/* 3.1. Módulo Cuadre M (7.0) Nativo */}
              {(activeTab as string) === 'cuadre-m' && (
                <CuadreMView authenticatedUser={authenticatedUser} />
              )}

              {/* 3.2. Módulo Cuadre F (6.1) Nativo */}
              {(activeTab as string) === 'cuadre-f' && (
                <CuadreFView authenticatedUser={authenticatedUser} />
              )}

              {/* 3.3. Base de Datos Maestra Nativa */}
              {(activeTab as string) === 'master-db' && (
                <MasterDbView authenticatedUser={authenticatedUser} />
              )}

              {/* 3.4. KPIs del Departamento de Control de Producción */}
              {(activeTab as string) === 'production-kpi' && (
                <ProductionKpiView
                  authenticatedUser={authenticatedUser}
                  onNavigateToUserLocation={handleNavigateToUserLocation}
                />
              )}

              {/* 4. Planos */}
              {activeTab === 'planos' && <PlanosView />}

              {/* 5. Calculadora Sizing Packs */}
              {activeTab === 'sizing-calculator' && <SizingCalculatorView />}

              {/* 6. Módulo Slack / OCR */}
              {activeTab === 'slack-validation' && <SlackValidationView />}

              {/* 7. Módulo Inventario: Nave 6 (Dashboard + Consulta Rápida) */}
              {activeTab === 'inventario-nave-6' && (
                <InventoryDashboard
                  onNavigateDesglose={() =>
                    handleSelectTab('inventario-desglose', undefined, 'INVENTARIO - DESGLOSE OPERATIVO')
                  }
                />
              )}

              {/* 8. Módulo Inventario: Desglose Operativo Completo */}
              {activeTab === 'inventario-desglose' && (
                <InventoryDesgloseView authenticatedUser={authenticatedUser} />
              )}

              {/* 8.1. Módulo Inventario: Pase de Inventario */}
              {(activeTab as string) === 'inventario-pase' && (
                <PaseInventarioView authenticatedUser={authenticatedUser} />
              )}

              {/* 8.2. Módulo Inventario: KPI por Usuario (Temporada 13 Nov 2026) */}
              {(activeTab as string) === 'inventario-kpi' && (
                <InventarioKpiUsuariosView
                  authenticatedUser={authenticatedUser}
                  onNavigateToOperatorLocation={handleNavigateInventoryOperator}
                />
              )}

              {/* 9. Sheets Embebidos */}
              {isSheetTab && currentSheetConfig && (
                <SheetsView
                  config={currentSheetConfig}
                  activeGid={activeSubTabGid}
                  onSelectSubTab={(gid, name) => {
                    setActiveSubTabGid(gid);
                    setCurrentTabTitle(`${currentSheetConfig.title} - ${name}`);
                  }}
                />
              )}

              {/* 10. Manual */}
              {activeTab === 'manual' && <ManualView />}

              {/* 11. Configuración */}
              {activeTab === 'configuracion' && (
                <ConfigView authenticatedUser={authenticatedUser} />
              )}

              {/* 12. Historial Permanente de Updates */}
              {(activeTab as string) === 'updates-history' && (
                <UpdatesHistoryView
                  authenticatedUser={authenticatedUser}
                  initialSelectedTitle={selectedUpdateTitle}
                  onNavigateTab={handleSelectTab}
                />
              )}
            </div>
          </main>

          {/* Columna fija derecha de Inventario: Notas Compartidas Permanentes (w-64, sin tapar nada) */}
          {isInventoryModule && showInvNotesDrawer && (
            <aside className="relative w-64 shrink-0 pt-16 bg-[#0d1017] border-l border-amber-500/30 flex flex-col max-h-screen overflow-hidden">
              {invNoteSaving && (
                <div className="absolute inset-0 z-50 bg-[#0b0e14]/75 backdrop-blur-sm flex flex-col items-center justify-center gap-2 p-4 text-center">
                  <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                  <span className="text-xs font-black text-white">Guardando nota...</span>
                  <span className="text-[10px] text-gray-400">No cierres ni hagas clic.</span>
                </div>
              )}
              <div className="p-2.5 border-b border-white/10 flex items-center justify-between bg-[#12161f]">
                <div className="flex items-center gap-1.5 text-amber-300 font-black text-[11px] uppercase tracking-wide truncate">
                  <StickyNote className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Notas ({visibleInvNotes.length})</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => loadSharedNotes(true)}
                    title="Actualizar notas desde Supabase"
                    className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-amber-300 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${invNotesRefreshing ? 'animate-spin text-amber-300' : ''}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInvNotesDrawer(false)}
                    title="Ocultar panel"
                    className="p-1 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {invNotesSyncError && (
                <div className="mx-2 mt-2 px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px]">
                  {invNotesSyncError}
                </div>
              )}

              <div className="p-2 border-b border-white/10 space-y-1.5 bg-[#12161f]/60">
                <div className="relative">
                  <textarea
                    rows={2}
                    placeholder="Nota permanente... usa @ para mencionar"
                    value={invNoteText}
                    onChange={(e) => handleNoteTextChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d1017] border border-white/15 text-[11px] text-white placeholder-gray-500 focus:border-amber-400 outline-none resize-none"
                  />
                  {mentionSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-0.5 z-50 bg-[#12161f] border border-cyan-500/40 rounded-lg shadow-xl max-h-36 overflow-y-auto custom-scrollbar">
                      {mentionSuggestions.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => handleInsertMention(u)}
                          className="w-full text-left px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer truncate"
                        >
                          @{u}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setInvNoteScope('ALL')}
                    className={`flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border font-bold cursor-pointer ${
                      invNoteScope === 'ALL'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-white/5 border-white/10 text-gray-400'
                    }`}
                  >
                    <Users className="w-2.5 h-2.5" />
                    <span>Todos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvNoteScope('SELECTED')}
                    className={`flex-1 inline-flex items-center justify-center gap-1 py-1 rounded border font-bold cursor-pointer ${
                      invNoteScope === 'SELECTED'
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                        : 'bg-white/5 border-white/10 text-gray-400'
                    }`}
                  >
                    <Lock className="w-2.5 h-2.5" />
                    <span>Específicos</span>
                  </button>
                </div>
                {invNoteScope === 'SELECTED' && (
                  <div className="space-y-1">
                    <input
                      type="text"
                      placeholder="Usuarios por coma..."
                      value={invNoteSharedInput}
                      onChange={(e) => setInvNoteSharedInput(e.target.value)}
                      className="w-full px-2 py-1 rounded bg-[#0d1017] border border-white/15 text-[10px] text-white placeholder-gray-500 focus:border-amber-400 outline-none"
                    />
                    {knownCollaborators.length > 0 && (
                      <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto custom-scrollbar">
                        {knownCollaborators.map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => {
                              const current = invNoteSharedInput
                                .split(',')
                                .map((s) => s.trim().toUpperCase())
                                .filter(Boolean);
                              if (!current.includes(u)) {
                                setInvNoteSharedInput([...current, u].join(', '));
                              }
                            }}
                            className="px-1 py-0.5 rounded bg-white/5 hover:bg-amber-500/20 text-[9px] font-mono text-gray-300 border border-white/10 cursor-pointer"
                          >
                            +{u}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleAddSharedNote}
                  disabled={invNoteSaving || !invNoteText.trim()}
                  className="w-full inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#0b0e14] font-black text-[11px] cursor-pointer disabled:opacity-40"
                >
                  {invNoteSaving ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <Plus className="w-3 h-3" />
                  )}
                  <span>Guardar Nota</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-2">
                {visibleInvNotes.length === 0 ? (
                  <div className="text-center py-6 text-[11px] text-gray-500">
                    No hay notas visibles.
                  </div>
                ) : (
                  visibleInvNotes.map((note) => {
                    const isEditingNote = editingNoteId === note.id;
                    const isUnreadMention = unreadMentions.some((u) => u.id === note.id);
                    return (
                      <div
                        key={note.id}
                        className={`p-2.5 rounded-xl bg-[#12161f] border space-y-1.5 ${
                          isUnreadMention
                            ? 'border-rose-400/70 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                            : 'border-white/10'
                        }`}
                      >
                        {isEditingNote ? (
                          <div className="space-y-1.5">
                            <div className="relative">
                              <textarea
                                rows={3}
                                value={editingNoteText}
                                onChange={(e) => handleEditNoteTextChange(e.target.value)}
                                className="w-full px-2 py-1 rounded bg-[#0d1017] border border-amber-400/60 text-[11px] text-white outline-none resize-none"
                              />
                              {editMentionSuggestions.length > 0 && (
                                <div className="absolute left-0 right-0 top-full mt-0.5 z-50 bg-[#12161f] border border-cyan-500/40 rounded-lg shadow-xl max-h-32 overflow-y-auto custom-scrollbar">
                                  {editMentionSuggestions.map((u) => (
                                    <button
                                      key={u}
                                      type="button"
                                      onClick={() => handleInsertEditMention(u)}
                                      className="w-full text-left px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20 cursor-pointer truncate"
                                    >
                                      @{u}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[9px]">
                              <button
                                type="button"
                                onClick={() => setEditingNoteScope('ALL')}
                                className={`flex-1 py-0.5 rounded border font-bold cursor-pointer ${
                                  editingNoteScope === 'ALL'
                                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                                    : 'bg-white/5 border-white/10 text-gray-400'
                                }`}
                              >
                                Todos
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingNoteScope('SELECTED')}
                                className={`flex-1 py-0.5 rounded border font-bold cursor-pointer ${
                                  editingNoteScope === 'SELECTED'
                                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                                    : 'bg-white/5 border-white/10 text-gray-400'
                                }`}
                              >
                                Específicos
                              </button>
                            </div>
                            {editingNoteScope === 'SELECTED' && (
                              <input
                                type="text"
                                placeholder="Usuarios por coma..."
                                value={editingNoteSharedInput}
                                onChange={(e) => setEditingNoteSharedInput(e.target.value)}
                                className="w-full px-1.5 py-0.5 rounded bg-[#0d1017] border border-white/15 text-[10px] text-white outline-none"
                              />
                            )}
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={handleSaveEditNote}
                                className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded bg-emerald-500 text-[#0b0e14] font-black text-[10px] cursor-pointer"
                              >
                                <Check className="w-2.5 h-2.5" />
                                <span>Guardar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteId(null);
                                  setEditMentionQuery(null);
                                }}
                                className="px-2 py-1 rounded bg-white/10 text-gray-300 font-bold text-[10px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-1">
                              <div className="flex flex-col gap-0.5 text-[9px] min-w-0">
                                <span className="font-black text-amber-300 truncate">
                                  {note.author}
                                </span>
                                <span className="text-gray-500 font-mono">
                                  {note.createdAt}
                                  {note.editedAt ? ` (ed. ${note.editedAt})` : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditNote(note)}
                                  title="Editar nota"
                                  className="p-0.5 rounded text-gray-400 hover:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                                >
                                  <Edit2 className="w-2.5 h-2.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSharedNote(note.id)}
                                  title="Borrar nota manualmente"
                                  className="p-0.5 rounded text-gray-400 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 flex-wrap">
                              <span
                                className={`inline-block px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                                  note.scope === 'ALL'
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                                    : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                }`}
                              >
                                {note.scope === 'ALL'
                                  ? 'Todos'
                                  : `Con: ${note.sharedWith.join(', ') || 'Solo tú'}`}
                              </span>
                              {isUnreadMention && (
                                <button
                                  type="button"
                                  onClick={() => markMentionSeen(note.id)}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 text-[9px] font-black cursor-pointer"
                                >
                                  <BellRing className="w-2.5 h-2.5" />
                                  <span>Te mencionaron • OK</span>
                                </button>
                              )}
                            </div>
                            <p className="text-[11px] text-gray-200 whitespace-pre-wrap leading-relaxed break-words">
                              {renderNoteTextWithMentions(note.text, knownCollaborators, currentUserUpper)}
                            </p>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
