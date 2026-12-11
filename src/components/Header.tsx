import React, { useState, useRef, useEffect } from 'react';
import { 
  Menu, 
  ChevronUp, 
  RefreshCw, 
  Shield, 
  LogOut, 
  Sun, 
  Moon, 
  Package, 
  Box,
  Shirt,
  Palette as PaletteIcon,
  X,
  Check,
  Zap,
  Briefcase,
  ArrowUpCircle,
  Share2,
  Mail,
  Copy,
  Database
} from 'lucide-react';
import { THEME_OPTIONS } from '../data/themesData';
import { ThemeType } from '../types';
import { useAppVersion } from '../hooks/useAppVersion';
import { useUpdateChecker } from '../hooks/useUpdateChecker';

export interface HeaderMetrics {
  totalOrdenesDia?: number;
  capturadoOrdenesDia?: number;
  restaOrdenesDia?: number;
  pctContenedor?: number;
  ordenesMochilas?: number;
  ordenesApparel?: number;
}

interface HeaderProps {
  currentTitle: string;
  sidebarOpen: boolean;
  headerVisible: boolean;
  onToggleSidebar: () => void;
  onToggleHeader: () => void;
  onRefreshDashboard?: () => void;
  isRefreshing?: boolean;
  lastSyncTime?: string;
  isLiveConnection?: boolean;
  onLogout: () => void;
  authenticatedUser: string;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  currentTheme?: ThemeType;
  onSelectTheme?: (theme: ThemeType) => void;
  metrics?: HeaderMetrics;
  onUploadMasterDbFile?: (file: File) => Promise<void> | void;
  isUploadingMasterDb?: boolean;
  masterDbUploadSuccess?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentTitle,
  sidebarOpen,
  headerVisible,
  onToggleSidebar,
  onToggleHeader,
  onRefreshDashboard,
  isRefreshing,
  lastSyncTime,
  isLiveConnection,
  onLogout,
  authenticatedUser,
  darkMode = true,
  onToggleTheme,
  currentTheme = 'neon-cyber',
  onSelectTheme,
  metrics = {},
  onUploadMasterDbFile,
  isUploadingMasterDb = false,
  masterDbUploadSuccess = false,
}) => {
  const liveAppVersion = useAppVersion();
  const [loadedAppVersion, setLoadedAppVersion] = useState<string>(() => liveAppVersion || '');
  const { updateAvailable, applyUpdate } = useUpdateChecker();
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'neon' | 'corporate'>('neon');
  const dbFileInputRef = useRef<HTMLInputElement | null>(null);

  // Congelar la versión con la que cargó esta pestaña hasta que el usuario reinicie o pulse Ctrl+F5
  useEffect(() => {
    if (!loadedAppVersion && liveAppVersion && liveAppVersion !== 'v...') {
      setLoadedAppVersion(liveAppVersion);
    }
  }, [liveAppVersion, loadedAppVersion]);

  const appVersion = loadedAppVersion || liveAppVersion;
  const targetVersionLabel =
    liveAppVersion && liveAppVersion !== 'v...' && liveAppVersion !== appVersion
      ? liveAppVersion
      : '';

  // Estado para el menú desplegable de Compartir / Enviar por Correo
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const shareMenuRef = useRef<HTMLDivElement | null>(null);

  const appShareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://workspace-production-control-rho.vercel.app/';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setIsShareMenuOpen(false);
      }
    };
    if (isShareMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isShareMenuOpen]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(appShareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = appShareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setLinkCopied(true);
    setTimeout(() => {
      setLinkCopied(false);
      setIsShareMenuOpen(false);
    }, 1500);
  };

  const handleSendEmail = () => {
    const subject = encodeURIComponent('Acceso a Boombah Workspace - Control de Producción');
    const body = encodeURIComponent(
      `Hola,\n\nTe comparto el enlace de acceso en vivo al panel de Control de Producción Boombah Workspace:\n\n${appShareUrl}\n\nSaludos,\n${authenticatedUser}`
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, '_self');
    setIsShareMenuOpen(false);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Boombah Workspace - Control de Producción',
          text: 'Accede al panel en vivo de Control de Producción Boombah Workspace:',
          url: appShareUrl,
        });
        setIsShareMenuOpen(false);
      } catch {
        // Usuario canceló
      }
    } else {
      await handleCopyLink();
    }
  };

  const handleDbFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadMasterDbFile) return;
    await onUploadMasterDbFile(file);
  };

  if (!headerVisible) {
    return (
      <button
        id="restore-header-btn"
        onClick={onToggleHeader}
        className="fixed top-3 right-6 z-50 flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#12161f] border border-[#00f2fe]/60 text-[#00f2fe] text-xs font-bold shadow-[0_0_15px_rgba(0,242,254,0.4)] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer"
      >
        <span>▼ Mostrar Barra</span>
      </button>
    );
  }

  // EXTRACCIÓN DINÁMICA SIN HARDCODING
  const total = metrics.totalOrdenesDia ?? 0;
  const capturado = metrics.capturadoOrdenesDia ?? 0;
  const resta = metrics.restaOrdenesDia ?? (total - capturado);
  const pct = metrics.pctContenedor ?? 0;
  const mochilas = metrics.ordenesMochilas ?? 0;
  const apparel = metrics.ordenesApparel ?? 0;

  const handleLogoutClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onLogout) {
      onLogout();
    }
  };

  // Filtrado de temas por categoría
  const corporateThemeIds = ['netsuite-erp', 'sap-fiori', 'salesforce-lightning', 'ms-dynamics', 'light-corporate'];
  
  const filteredThemes = THEME_OPTIONS.filter((theme) => {
    if (activeTab === 'corporate') {
      return corporateThemeIds.includes(theme.id);
    }
    return !corporateThemeIds.includes(theme.id);
  });

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-16 bg-[#12161f] border-b border-[#00f2fe]/20 shadow-[0_4px_20px_rgba(0,0,0,0.6)] flex items-center justify-between px-3 lg:px-5 z-50 transition-transform duration-300 no-print">
        {/* Controles esquinales y Marca */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleSidebar}
            className="flex items-center justify-center p-1.5 px-2 rounded-md border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all shadow-[0_0_8px_rgba(0,242,254,0.25)] text-sm font-bold cursor-pointer"
            title={sidebarOpen ? 'Colapsar menú lateral' : 'Expandir menú lateral'}
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            onClick={onToggleHeader}
            className="flex items-center gap-1 px-2 py-1 rounded-md border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all shadow-[0_0_8px_rgba(0,242,254,0.25)] text-xs font-bold cursor-pointer"
            title="Ocultar barra superior"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Header</span>
          </button>

          {/* Badge Boombah + Versión Fija de Sesión */}
          <div className="flex items-center gap-2 pl-1">
            <div className="relative flex items-center justify-center w-7 h-7 rounded-lg bg-gradient-to-br from-[#00f2fe]/20 to-[#ff007f]/20 border border-[#00f2fe]/50 shadow-[0_0_12px_rgba(0,242,254,0.3)]">
              <span className="text-xs font-black italic tracking-tighter text-[#00f2fe]">B</span>
            </div>
            <div className="hidden 2xl:flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black tracking-widest text-[#00f2fe] uppercase leading-tight">
                  BOOMBAH
                </span>
                <span
                  title="Versión activa en esta pestaña (actualiza con Update • Reiniciar o Ctrl+F5)"
                  className="text-[9px] font-mono font-black px-1.5 py-0.2 rounded bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/35"
                >
                  {appVersion}
                </span>
              </div>
              <span className="text-[8px] font-bold tracking-wider text-[#8f9ba8] uppercase">
                PRODUCTION CONTROL
              </span>
            </div>
            <span
              title="Versión activa en esta pestaña (actualiza con Update • Reiniciar o Ctrl+F5)"
              className="2xl:hidden text-[9px] font-mono font-black px-1.5 py-0.5 rounded bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/35"
            >
              {appVersion}
            </span>
          </div>
        </div>

        {/* METRICOS GLOBALES DINÁMICOS PERMANENTES */}
        <div className="flex items-center gap-3 bg-[#0d1017] border border-white/10 px-3 py-1 rounded-xl shadow-inner">
          {/* 1. Órdenes del día */}
          <div className="flex items-center gap-1.5 border-r border-white/10 pr-3">
            <Package className="w-3.5 h-3.5 text-[#39ff14] shrink-0" />
            <div className="text-[10px] md:text-[11px] font-bold whitespace-nowrap">
              <span className="text-gray-400">Ordenes del día: </span>
              <span className="text-[#39ff14] font-black">{total}</span>
              <span className="text-gray-600 mx-1">/</span>
              <span className="text-gray-400">CAPTURADO: </span>
              <span className="text-[#39ff14] font-black">{capturado}</span>
              <span className="text-gray-600 mx-1">/</span>
              <span className="text-gray-400">RESTA: </span>
              <span className="text-red-400 font-black">{resta}</span>
            </div>
          </div>

          {/* 2. Porcentaje Acumulado Total del Contenedor */}
          <div className="hidden md:flex items-center gap-2 border-r border-white/10 pr-3">
            <div className="space-y-0.5">
              <div className="flex justify-between items-center text-[9px] font-bold gap-2">
                <span className="text-amber-400 uppercase tracking-wide">Acumulado Contenedor</span>
                <span className="text-amber-400 font-black">
                  {typeof pct === 'number' ? (pct > 1 ? pct.toFixed(2) : (pct * 100).toFixed(2)) : pct}%
                </span>
              </div>
              <div className="w-20 bg-[#12161f] h-1.5 rounded-full overflow-hidden border border-amber-500/30">
                <div 
                  className="bg-amber-500 h-full rounded-full transition-all duration-500" 
                  style={{ width: `${Math.min(typeof pct === 'number' ? (pct <= 1 ? pct * 100 : pct) : 0, 100)}%` }} 
                />
              </div>
            </div>
          </div>

          {/* 3. Mochilas Abiertas */}
          <div className="hidden lg:flex items-center gap-1.5 border-r border-white/10 pr-3">
            <Box className="w-3.5 h-3.5 text-[#00f2fe] shrink-0" />
            <span className="text-[10px] font-bold uppercase text-gray-400">Mochilas:</span>
            <span className="text-[11px] font-black text-[#00f2fe] bg-[#00f2fe]/10 px-1.5 py-0.5 rounded border border-[#00f2fe]/30">
              {mochilas}
            </span>
          </div>

          {/* 4. Apparel Abiertas */}
          <div className="hidden lg:flex items-center gap-1.5">
            <Shirt className="w-3.5 h-3.5 text-[#ff007f] shrink-0" />
            <span className="text-[10px] font-bold uppercase text-gray-400">Apparel:</span>
            <span className="text-[11px] font-black text-[#ff007f] bg-[#ff007f]/10 px-1.5 py-0.5 rounded border border-[#ff007f]/30">
              {apparel}
            </span>
          </div>
        </div>

        {/* Controles de la Derecha (Update, Cargar BD Discreto, Compartir, Temas, Sincronización, Usuario) */}
        <div className="flex items-center gap-2">
          {/* BOTÓN ESTILO CHROME CUANDO HAY NUEVA ACTUALIZACIÓN LISTA */}
          {updateAvailable && (
            <button
              type="button"
              onClick={applyUpdate}
              title={`Subir de ${appVersion} a ${targetVersionLabel || 'la última versión'} y reiniciar en esta misma vista`}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-[#00f2fe] text-[#0b0e14] text-xs font-black uppercase tracking-wide shadow-[0_0_16px_rgba(0,242,254,0.65)] hover:brightness-110 transition-all cursor-pointer animate-pulse"
            >
              <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {targetVersionLabel
                  ? `Update ${targetVersionLabel} • Reiniciar`
                  : 'Update • Reiniciar'}
              </span>
            </button>
          )}

          {/* BOTÓN DISCRETO PARA CARGAR ARCHIVO A LA BASE DE DATOS */}
          {onUploadMasterDbFile && (
            <>
              <input
                ref={dbFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleDbFileSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingMasterDb}
                onClick={() => dbFileInputRef.current?.click()}
                title="Cargar archivo Excel/CSV directamente a la Base de Datos"
                className={`p-1.5 rounded-md border transition-all cursor-pointer disabled:opacity-50 ${
                  masterDbUploadSuccess
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    : 'bg-white/5 border-white/10 text-gray-400 hover:text-[#00f2fe] hover:border-[#00f2fe]/40 hover:bg-[#00f2fe]/10'
                }`}
              >
                {isUploadingMasterDb ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#00f2fe]" />
                ) : masterDbUploadSuccess ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Database className="w-3.5 h-3.5" />
                )}
              </button>
            </>
          )}

          {/* BOTÓN COMPARTIR APP / ENVIAR POR CORREO */}
          <div ref={shareMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setIsShareMenuOpen((prev) => !prev)}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/10 border border-emerald-400/40 text-emerald-300 hover:bg-emerald-400 hover:text-[#0b0e14] transition-all cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.2)] text-xs font-bold"
              title="Compartir enlace de la app o enviar por correo"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Compartir</span>
            </button>

            {isShareMenuOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl bg-[#12161f] border border-[#00f2fe]/40 shadow-[0_10px_30px_rgba(0,0,0,0.85)] p-2 z-50 space-y-1">
                <div className="px-2.5 py-1.5 border-b border-white/10">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#00f2fe]">
                    Compartir Boombah Workspace
                  </div>
                  <div className="text-[10px] font-mono text-gray-400 truncate mt-0.5">
                    {appShareUrl}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-[#00f2fe]/15 hover:text-[#00f2fe] transition-colors cursor-pointer text-left"
                >
                  {linkCopied ? (
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#00f2fe] shrink-0" />
                  )}
                  <span>{linkCopied ? '¡Enlace copiado!' : 'Copiar enlace directo'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSendEmail}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-amber-500/15 hover:text-amber-300 transition-colors cursor-pointer text-left"
                >
                  <Mail className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Enviar enlace por correo</span>
                </button>

                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-bold text-gray-200 hover:bg-emerald-500/15 hover:text-emerald-300 transition-colors cursor-pointer text-left"
                >
                  <Share2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Compartir por WhatsApp / App...</span>
                </button>
              </div>
            )}
          </div>

          {/* BOTÓN SELECTOR DE TEMAS */}
          <button
            onClick={() => setIsThemeModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#00f2fe]/10 border border-[#00f2fe]/40 text-[#00f2fe] hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer shadow-[0_0_8px_rgba(0,242,254,0.2)] text-xs font-bold"
            title="Elegir Tema de Personalización"
          >
            <PaletteIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Temas</span>
          </button>

          {onToggleTheme && (
            <button
              onClick={onToggleTheme}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 border border-white/10 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              title={darkMode ? 'Cambiar a Modo Día' : 'Cambiar a Modo Noche'}
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-sky-400" />
              )}
            </button>
          )}

          {onRefreshDashboard && (
            <button
              onClick={onRefreshDashboard}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#00f2fe]/10 border border-[#00f2fe]/40 text-[#00f2fe] text-xs font-bold hover:bg-[#00f2fe] hover:text-[#0b0e14] transition-all cursor-pointer disabled:opacity-50"
              title="Sincronizar datos con Google Sheets"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">Sincronizar</span>
            </button>
          )}

          <div className="hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#0d1017] border border-white/5 text-[10px] text-[#8f9ba8]">
            <span
              className={`w-2 h-2 rounded-full ${
                isLiveConnection
                  ? 'bg-[#39ff14] shadow-[0_0_8px_#39ff14]'
                  : 'bg-[#ffe600] shadow-[0_0_8px_#ffe600]'
              }`}
            ></span>
            <span>{isLiveConnection ? 'En Vivo' : 'Local Sync'}</span>
          </div>

          <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 border border-white/10 text-xs text-white/90">
              <Shield className="w-3 h-3 text-[#39ff14]" />
              <span className="font-semibold uppercase">{authenticatedUser}</span>
            </div>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="p-1.5 rounded text-[#ff007f] hover:bg-[#ff007f]/10 border border-[#ff007f]/30 hover:border-[#ff007f] transition-all cursor-pointer"
              title="Cerrar sesión"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* MODAL CORREGIDO CON SCROLL PROPIO Y CATEGORÍAS */}
      {isThemeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md no-print">
          <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl w-full max-w-md p-5 shadow-[0_0_40px_rgba(0,242,254,0.3)] flex flex-col max-h-[80vh]">
            
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between border-b border-white/10 pb-3 shrink-0">
              <span className="text-sm font-black uppercase text-[#00f2fe] flex items-center gap-2 tracking-wider">
                <PaletteIcon className="w-4 h-4" /> Personalización de Tema
              </span>
              <button
                onClick={() => setIsThemeModalOpen(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Pestañas de Categoría */}
            <div className="flex gap-2 my-3 p-1 bg-[#0d1017] rounded-xl border border-white/10 shrink-0">
              <button
                onClick={() => setActiveTab('neon')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'neon'
                    ? 'bg-[#00f2fe] text-[#0b0e14] shadow-[0_0_10px_rgba(0,242,254,0.4)]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5" /> Dark & Neón
              </button>
              <button
                onClick={() => setActiveTab('corporate')}
                className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  activeTab === 'corporate'
                    ? 'bg-[#00f2fe] text-[#0b0e14] shadow-[0_0_10px_rgba(0,242,254,0.4)]'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" /> ERP Corporativo
              </button>
            </div>

            {/* Contenedor con Scroll Interno Propio */}
            <div className="space-y-2.5 overflow-y-auto pr-1 my-1 flex-1 custom-scrollbar">
              {filteredThemes.map((theme) => {
                const isSelected = currentTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => {
                      if (onSelectTheme) onSelectTheme(theme.id);
                    }}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#00f2fe]/20 border-[#00f2fe] shadow-[0_0_15px_rgba(0,242,254,0.3)]'
                        : 'bg-[#0d1017] border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{theme.icon}</span>
                      <div>
                        <h4 className="text-xs font-black text-white uppercase tracking-wide">
                          {theme.name}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-1.5">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.background }}
                            title="Fondo"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.cardBg }}
                            title="Tarjetas"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.primary }}
                            title="Primario"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/30"
                            style={{ backgroundColor: theme.colors.secondary }}
                            title="Secundario"
                          />
                        </div>
                      </div>
                    </div>

                    {isSelected && <Check className="w-4 h-4 text-[#00f2fe]" />}
                  </button>
                );
              })}
            </div>

            {/* Pie del Modal */}
            <div className="pt-3 border-t border-white/10 text-right shrink-0">
              <button
                onClick={() => setIsThemeModalOpen(false)}
                className="px-5 py-2 bg-[#00f2fe] text-[#0b0e14] font-black rounded-xl text-xs hover:bg-[#00f2fe]/80 transition-all cursor-pointer shadow-[0_0_10px_rgba(0,242,254,0.4)]"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
