import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import { RefreshCw, Clock, Sparkles, CheckCircle2, AlertCircle, X, ArrowLeft } from 'lucide-react';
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

const SUPABASE_URL = 'https://qpozgkxdzcixjkjblntd.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInJlZiI6InFwb3pna3hkemNpeGpramJsbnRkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg0NDAzMjEsImV4cCI6MjEwNDAxNjMyMX0.RYHR0XYeG6-YGI8zmird9FF-KP67_CmVsVpv5gYTS5o';
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

const SAVED_NAV_STATE_KEY = 'boombah_active_nav_state_v1';
const GLOBAL_APP_VERSION_KEY = 'boombah_global_app_version';
const SNOOZE_DURATION_MS = 60 * 1000; // 1 minuto

interface SavedNavState {
  tab: TabType;
  subGid?: string;
  title: string;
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
    return sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user') || null;
  });

  const [userEmail, setUserEmail] = useState<string | null>(() => {
    return sessionStorage.getItem('authenticated_email') || localStorage.getItem('authenticated_email') || null;
  });

  const [userPicture, setUserPicture] = useState<string | null>(() => {
    return sessionStorage.getItem('authenticated_picture') || localStorage.getItem('authenticated_picture') || null;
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
    setDarkMode(prevMode => {
      const nextMode = !prevMode;
      localStorage.setItem('theme_mode', nextMode ? 'dark' : 'light');
      return nextMode;
    });
  };

  useEffect(() => {
    let isMounted = true;

    const initializeAuth = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        
        if (session?.user && isMounted) {
          const email = session.user.email || '';
          const phone = session.user.phone || session.user.user_metadata?.phone || '';
          const rawName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || email.split('@')[0];
          const name = rawName.toUpperCase();
          const picture = session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '';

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

        const localUser = sessionStorage.getItem('authenticated_user') || localStorage.getItem('authenticated_user');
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

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;

      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session?.user) {
        const email = session.user.email || '';
        const phone = session.user.phone || session.user.user_metadata?.phone || '';
        const rawName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || email.split('@')[0];
        const name = rawName.toUpperCase();
        const picture = session.user.user_metadata?.avatar_url || session.user.user_metadata?.picture || '';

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

  const handleOpenUpdatesHistory = useCallback((selectedTitle?: string) => {
    setSelectedUpdateTitle(selectedTitle || null);
    handleSelectTab('updates-history' as TabType, undefined, 'NOVEDADES E HISTORIAL');
  }, [handleSelectTab]);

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
    : (dashboardData?.kpiOrdenesDia?.total ?? (dashboardData as any)?.kpiOrdenesDia?.ordenesTotal ?? 147);

  const capturadoOrdenesDia = matchCaptura 
    ? parseInt(matchCaptura[1], 10) 
    : (dashboardData?.kpiOrdenesDia?.captura ?? (dashboardData as any)?.kpiOrdenesDia?.ordenesCapturado ?? 35);

  const restaOrdenesDia = matchResta 
    ? parseInt(matchResta[1], 10) 
    : (totalOrdenesDia - capturadoOrdenesDia);

  const rawPct = 
    dashboardData?.contenedor?.pctAcumulado ?? 
    dashboardData?.contenedorPctAcumulado ?? 
    (dashboardData as any)?.porcentajeAcumuladoTotal ?? 
    0;

  const pctContenedor = (typeof rawPct === 'number' && rawPct > 0 && rawPct <= 2.5) 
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

      {/* Ficha Ejecutiva Global de Colaborador (se abre al darle clic a cualquier avatar/foto en la app) */}
      <CollaboratorProfileGlobalHost onNavigateToLocation={handleNavigateToUserLocation} />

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

      {/* Modal de Aviso de Actualización Disponible (Actualizar Ahora o Aplazar 1 minuto) */}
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

      {/* Píldora discreta en esquina inferior izquierda mientras corre el minuto aplazado */}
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

        <main className="flex-1 min-w-0 flex flex-col overflow-y-auto custom-scrollbar pt-16">
          {activeTab !== 'inventario-desglose' && <MemoizedProductionToolbar />}
          <MemoizedFeaturesTicker onOpenHistory={handleOpenUpdatesHistory} />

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
      </div>
    </div>
  );
}
