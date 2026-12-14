import React, { useState, useEffect } from 'react';
import {
  Zap,
  Layers,
  Calculator,
  FileSpreadsheet,
  BookOpen,
  Settings,
  LogOut,
  ChevronDown,
  Box,
  Truck,
  Shirt,
  RotateCcw,
  CheckSquare,
  Users,
  HardHat,
  Database,
  Activity,
  CalendarCheck,
  Boxes,
  Warehouse,
  Edit3,
  History,
  BarChart3,
  ClipboardCheck,
  RefreshCw,
} from 'lucide-react';
import { TabType } from '../types';
import { SHEETS_CONFIG } from '../data/sheetsConfig';
import { supabase } from '../data/supabaseClient';
import { useAppVersion } from '../hooks/useAppVersion';

interface SidebarProps {
  activeTab: TabType;
  activeSubTabGid?: string;
  isOpen: boolean;
  headerVisible: boolean;
  onSelectTab: (tab: TabType, subGid?: string, customTitle?: string) => void;
  onLogout: () => void;
  isJuanMercado?: boolean;
  isForcingGlobalUpgrade?: boolean;
  onForceGlobalUpgrade?: () => void;
}

const APPS_SCRIPT_URLS: Record<string, string> = {
  'seguimiento-ordenes': 'https://script.google.com/macros/s/AKfycbwXGZ0sU8J2M8L_SEGUIMIENTO_2026/exec',
  'cuadre-fd': 'https://script.google.com/macros/s/AKfycbwv25duzkoZzhFv1jFXm3IvWxvCCHp2Rien6ELGGh-phzWDXVOJon37SRQ2itdGPGLnew/exec',
  'cuadre-mochilas': 'https://script.google.com/macros/s/AKfycbxEat8pLxn28Jlkq9gHIbw4ilGtXk51St54JuxThXOtA7ZmQ2501rsaQ0LO3vFyWsmI/exec',
  'wip-stocks': 'https://script.google.com/macros/s/AKfycbyTvDcxeOGU4u6gcJPnlEP-sCm-cjRbIZ-FyUS7xC9oIdDtoGrEzx5F9_e_-dxQs1MGXQ/exec',
  'wip-ts': 'https://script.google.com/macros/s/AKfycbxwnmm58b3Cor5Rbblrm7DTwJQU6yD63_veNDlsAjEWiHz5L8X-RHvns6nVgbSmJLsK/exec',
  'helmets-wip': 'https://script.google.com/macros/s/AKfycbzsJjzvY4MuEWjPPp45Y3FWxrcILoIUUSiqQxtZQriw2QPkHeNgzYI7MPgBOraif6CBnA/exec',
  'newsoft-orders': 'https://script.google.com/macros/s/AKfycbx9y-Vethcrst1A0z6yLL_eFOGxwjF-OCyg6mxDG-wV7yVCkXFI3H-i32aqMW4ssX6CJw/exec',
  'ups-shipping': 'https://script.google.com/macros/s/AKfycbyI7IThvJ7U2S41mX2oF-R4O9N_W82Z1iXJ33P9x6_4D9A83c0fG931XG5V9G1f0R4L/exec',
  'reemplazos': 'https://script.google.com/macros/s/AKfycbz_E2R13M1v8G40C1Lg3W298D40H0X_Z17G2Y08V2c4G925L5V4C1f85521H3X25V8G/exec',
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  activeSubTabGid,
  isOpen,
  headerVisible,
  onSelectTab,
  onLogout,
  isJuanMercado = false,
  isForcingGlobalUpgrade = false,
  onForceGlobalUpgrade,
}) => {
  const appVersion = useAppVersion();

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'wip': activeTab === 'wip',
    'seguimiento-ordenes': activeTab === ('seguimiento-ordenes' as TabType),
    'inventario':
      activeTab === 'inventario-nave-6' ||
      activeTab === 'inventario-desglose' ||
      activeTab === ('inventario-pase' as TabType) ||
      activeTab === ('inventario-kpi' as TabType),
  });

  const [dynamicSubTabs, setDynamicSubTabs] = useState<Record<string, { nombre: string; gid: string }[]>>({});

  useEffect(() => {
    Object.entries(APPS_SCRIPT_URLS).forEach(([tabKey, url]) => {
      fetch(url)
        .then((res) => res.json())
        .then((data) => {
          if (Array.isArray(data)) {
            setDynamicSubTabs((prev) => ({
              ...prev,
              [tabKey]: data,
            }));
          }
        })
        .catch(() => {});
    });
  }, []);

  const toggleGroup = (groupId: string, defaultTab: TabType, defaultTitle: string) => {
    const isCurrentlyOpen = !!openGroups[groupId];
    setOpenGroups((prev) => ({
      ...prev,
      [groupId]: !isCurrentlyOpen,
    }));

    if (!isCurrentlyOpen) {
      const config = SHEETS_CONFIG[groupId];
      const defaultGid = config ? config.defaultGid : '699586467';
      onSelectTab(defaultTab, defaultGid, defaultTitle);
    }
  };

  const handleLogoutAsync = async () => {
    try {
      if (supabase && supabase.auth) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.warn("Error al cerrar sesión en Supabase:", err);
    } finally {
      localStorage.clear();
      sessionStorage.clear();
      onLogout();
      window.location.reload();
    }
  };

  const renderSubMenuButtons = (tabKey: TabType, mainTitle: string) => {
    const dynamicList = dynamicSubTabs[tabKey];
    const staticConfig = SHEETS_CONFIG[tabKey];
    
    const fallbackSubTabs = tabKey === ('seguimiento-ordenes' as TabType) 
      ? [{ nombre: '7.0 SEGUIMIENTO 2026', gid: '699586467' }] 
      : [];

    const tabsToRender = (dynamicList && dynamicList.length > 0) 
      ? dynamicList 
      : (staticConfig?.subTabs || fallbackSubTabs);

    return tabsToRender.map((sub) => (
      <button
        key={sub.gid}
        onClick={() => onSelectTab(tabKey, sub.gid, `${mainTitle} - ${sub.nombre}`)}
        className={`px-6 py-2 text-[11px] font-semibold text-left transition-all truncate cursor-pointer ${
          activeTab === tabKey && activeSubTabGid === sub.gid
            ? 'text-[#00f2fe] font-bold bg-[#00f2fe]/15'
            : 'text-[#6c7a89] hover:text-[#00f2fe] hover:bg-white/5'
        }`}
      >
- {sub.nombre}
      </button>
    ));
  };

  return (
    <aside
      className={`fixed ${headerVisible ? 'top-15' : 'top-0'} bottom-0 left-0 w-65 bg-[#12161f] border-r border-white/5 shadow-[4px_0_20px_rgba(0,0,0,0.5)] z-30 flex flex-col transition-all duration-300 overflow-y-auto ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      <div className="flex flex-col py-3 space-y-1 flex-1">
        {/* Main Live Dashboard */}
        <button
          onClick={() => onSelectTab('dashboard-live', undefined, 'DASHBOARD EN VIVO')}
          className={`flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'dashboard-live'
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe] shadow-[inset_0_0_12px_rgba(0,242,254,0.15)]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <Zap className="w-4 h-4 text-[#00f2fe] animate-pulse" />
          <span>⚡ DASHBOARD EN VIVO</span>
        </button>

        {/* Planos Search */}
        <button
          onClick={() => onSelectTab('planos', undefined, 'Buscador de Planos')}
          className={`flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'planos'
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe] shadow-[inset_0_0_12px_rgba(0,242,254,0.15)]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <Layers className="w-4 h-4 text-[#00f2fe]" />
          <span>Buscador de Planos</span>
        </button>

        {/* Sizing Packs Multi-Style Calculator */}
        <button
          onClick={() => onSelectTab('sizing-calculator', undefined, 'Calculadora Multi-Estilo Sizing Packs')}
          className={`flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'sizing-calculator'
              ? 'text-[#39ff14] bg-[#39ff14]/10 border-[#39ff14] shadow-[inset_0_0_12px_rgba(57,255,20,0.15)]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <Calculator className="w-4 h-4 text-[#39ff14]" />
          <span>🧮 CALCULADORA SIZING PACKS</span>
        </button>

        {/* Módulo de Validación Slack / OCR */}
        <button
          onClick={() => onSelectTab('slack-validation', undefined, 'VALIDACIÓN DE RUTAS SLACK')}
          className={`flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'slack-validation'
              ? 'text-[#ff007f] bg-[#ff007f]/10 border-[#ff007f] shadow-[inset_0_0_12px_rgba(255,0,127,0.15)]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <Activity className="w-4 h-4 text-[#ff007f]" />
          <span>🔍 VALIDACIÓN SLACK</span>
        </button>

        {/* SECCIÓN PRINCIPAL: INVENTARIO */}
        <div className="flex flex-col pt-1">
          <button
            onClick={() => {
              const isCurrentlyOpen = !!openGroups['inventario'];
              setOpenGroups((prev) => ({
                ...prev,
                inventario: !isCurrentlyOpen,
              }));
              if (!isCurrentlyOpen) {
                onSelectTab('inventario-nave-6', undefined, 'INVENTARIO - NAVE 6');
              }
            }}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'inventario-nave-6' ||
              activeTab === 'inventario-desglose' ||
              activeTab === ('inventario-pase' as TabType) ||
              activeTab === ('inventario-kpi' as TabType)
                ? 'text-amber-400 bg-amber-400/10 border-amber-400'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Boxes className="w-3.5 h-3.5 text-amber-400" />
              <span>INVENTARIO</span>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                openGroups['inventario'] ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Submenú de Inventario */}
          {openGroups['inventario'] && (
            <div className="bg-[#0d1017] border-l-4 border-amber-400 py-1 flex flex-col">
              {/* Nave 6 */}
              <button
                onClick={() => onSelectTab('inventario-nave-6', undefined, 'INVENTARIO - NAVE 6')}
                className={`flex items-center justify-between px-6 py-2 text-[11px] font-semibold text-left transition-all cursor-pointer ${
                  activeTab === 'inventario-nave-6'
                    ? 'text-amber-400 font-bold bg-amber-400/15'
                    : 'text-[#6c7a89] hover:text-amber-400 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <Warehouse className="w-3 h-3 text-amber-400/80" />
                  <span>Nave 6</span>
                </div>
                <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                  Activo
                </span>
              </button>

              {/* Desglose Operativo */}
              <button
                onClick={() => onSelectTab('inventario-desglose', undefined, 'INVENTARIO - DESGLOSE OPERATIVO')}
                className={`flex items-center justify-between px-6 py-2 text-[11px] font-semibold text-left transition-all cursor-pointer ${
                  activeTab === 'inventario-desglose'
                    ? 'text-amber-400 font-bold bg-amber-400/15'
                    : 'text-[#6c7a89] hover:text-amber-400 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <FileSpreadsheet className="w-3 h-3 text-amber-400/80" />
                  <span>Desglose Operativo</span>
                </div>
                <span className="text-[9px] font-mono text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded border border-cyan-500/20">
                  20k+
                </span>
              </button>

              {/* Pase de Inventario */}
              <button
                onClick={() => onSelectTab('inventario-pase' as TabType, undefined, 'INVENTARIO - PASE DE INVENTARIO')}
                className={`flex items-center justify-between px-6 py-2 text-[11px] font-semibold text-left transition-all cursor-pointer ${
                  activeTab === ('inventario-pase' as TabType)
                    ? 'text-amber-400 font-bold bg-amber-400/15'
                    : 'text-[#6c7a89] hover:text-amber-400 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <Edit3 className="w-3 h-3 text-amber-400/80" />
                  <span>Pase de Inventario</span>
                </div>
                <span className="text-[9px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                  Conteo
                </span>
              </button>

              {/* KPI por Usuario (Temporada desde 13 Nov 2026) */}
              <button
                onClick={() =>
                  onSelectTab(
                    'inventario-kpi' as TabType,
                    undefined,
                    'INVENTARIO - KPI POR USUARIO (TEMPORADA 13 NOV 2026)'
                  )
                }
                className={`flex items-center justify-between px-6 py-2 text-[11px] font-semibold text-left transition-all cursor-pointer ${
                  activeTab === ('inventario-kpi' as TabType)
                    ? 'text-amber-400 font-bold bg-amber-400/15'
                    : 'text-[#6c7a89] hover:text-amber-400 hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <BarChart3 className="w-3 h-3 text-[#00f2fe]" />
                  <span>KPI por Usuario</span>
                </div>
                <span className="text-[9px] font-mono text-[#00f2fe] bg-[#00f2fe]/10 px-1.5 py-0.5 rounded border border-[#00f2fe]/25">
                  13 Nov
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="px-4 pt-3 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5f6e7d]">
          Hojas Operativas WIP & Cuadre
        </div>

        {/* Seguimiento Órdenes del Día */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('seguimiento-ordenes', 'seguimiento-ordenes' as TabType, 'SEGUIMIENTO ÓRDENES DEL DÍA')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === ('seguimiento-ordenes' as TabType)
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CalendarCheck className="w-3.5 h-3.5 text-[#00f2fe]" />
              <span>SEGUIMIENTO ÓRDENES DEL DÍA</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['seguimiento-ordenes'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['seguimiento-ordenes'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('seguimiento-ordenes' as TabType, 'SEGUIMIENTO ÓRDENES DEL DÍA')}
            </div>
          )}
        </div>

        {/* WIP Stocks & Vendidas Nativo */}
        <button
          onClick={() => onSelectTab('wip-stocks-vendidas', undefined, 'WIP STOCKS & VENDIDAS')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'wip-stocks-vendidas'
              ? 'text-[#39ff14] bg-[#39ff14]/10 border-[#39ff14] shadow-[inset_0_0_12px_rgba(57,255,20,0.15)]'
              : 'text-[#39ff14]/80 border-transparent hover:text-[#39ff14] hover:bg-white/5'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[#39ff14]" />
          <span>📊 WIP STOCKS & VENDIDAS</span>
        </button>

        {/* WIP Demo Nativo */}
        <button
          onClick={() => onSelectTab('wip-demo', undefined, 'CONTROL WIP (DEMO)')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'wip-demo'
              ? 'text-[#39ff14] bg-[#39ff14]/10 border-[#39ff14] shadow-[inset_0_0_12px_rgba(57,255,20,0.15)]'
              : 'text-[#39ff14]/80 border-transparent hover:text-[#39ff14] hover:bg-white/5'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-[#39ff14]" />
          <span>⚡ CONTROL WIP (DEMO)</span>
        </button>

        {/* Cuadre M (7.0) Nativo */}
        <button
          onClick={() => onSelectTab('cuadre-m' as TabType, undefined, 'CUADRE M (7.0)')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === ('cuadre-m' as TabType)
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe] shadow-[inset_0_0_12px_rgba(0,242,254,0.15)]'
              : 'text-[#00f2fe]/80 border-transparent hover:text-[#00f2fe] hover:bg-white/5'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5 text-[#00f2fe]" />
          <span>📋 CUADRE M (7.0)</span>
        </button>

        {/* Cuadre F (6.1) Nativo */}
        <button
          onClick={() => onSelectTab('cuadre-f' as TabType, undefined, 'CUADRE F (6.1)')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === ('cuadre-f' as TabType)
              ? 'text-[#ff007f] bg-[#ff007f]/10 border-[#ff007f] shadow-[inset_0_0_12px_rgba(255,0,127,0.15)]'
              : 'text-[#ff007f]/85 border-transparent hover:text-[#ff007f] hover:bg-white/5'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5 text-[#ff007f]" />
          <span>📋 CUADRE F (6.1)</span>
        </button>

        {/* Base de Datos Maestra Nativa */}
        <button
          onClick={() => onSelectTab('master-db' as TabType, undefined, 'BASE DE DATOS MAESTRA')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === ('master-db' as TabType)
              ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400 shadow-[inset_0_0_12px_rgba(16,185,129,0.2)]'
              : 'text-emerald-400/85 border-transparent hover:text-emerald-300 hover:bg-white/5'
          }`}
        >
          <Database className="w-3.5 h-3.5 text-emerald-400" />
          <span>🗄️ BASE DE DATOS MAESTRA</span>
        </button>

        {/* KPIs Control de Producción */}
        <button
          onClick={() =>
            onSelectTab(
              'production-kpi' as TabType,
              undefined,
              'KPIs • CONTROL DE PRODUCCIÓN'
            )
          }
          className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === ('production-kpi' as TabType)
              ? 'text-amber-300 bg-amber-500/15 border-amber-400 shadow-[inset_0_0_12px_rgba(245,158,11,0.2)]'
              : 'text-amber-300/85 border-transparent hover:text-amber-200 hover:bg-white/5'
          }`}
        >
          <div className="flex items-center gap-3">
            <BarChart3 className="w-3.5 h-3.5 text-amber-400" />
            <span>📊 KPIs PRODUCCIÓN</span>
          </div>
          <span className="text-[9px] font-mono text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/25">
            En Vivo
          </span>
        </button>

        {/* WIP Incompletos */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('wip', 'wip', 'Control WIP Incompletos')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'wip'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Control WIP Incompletos</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['wip'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['wip'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('wip', 'Control WIP Incompletos')}
            </div>
          )}
        </div>

        {/* Cuadre Full Dye */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('cuadre-fd', 'cuadre-fd', 'Cuadre Full Dye')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'cuadre-fd'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Shirt className="w-3.5 h-3.5" />
              <span>Cuadre Full Dye</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['cuadre-fd'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['cuadre-fd'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('cuadre-fd', 'Cuadre Full Dye')}
            </div>
          )}
        </div>

        {/* Cuadre Mochilas */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('cuadre-mochilas', 'cuadre-mochilas', 'Cuadre Mochilas (Backpacks)')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'cuadre-mochilas'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Box className="w-3.5 h-3.5" />
              <span>Cuadre Mochilas</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['cuadre-mochilas'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['cuadre-mochilas'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('cuadre-mochilas', 'Cuadre Mochilas')}
            </div>
          )}
        </div>

        {/* WIP Stocks & Vendidas (Sheet) */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('wip-stocks', 'wip-stocks', 'WIP Stocks & ordenes Vendidas')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'wip-stocks'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>WIP Stocks & Vendidas (Sheet)</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['wip-stocks'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['wip-stocks'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('wip-stocks', 'WIP Stocks & Vendidas')}
            </div>
          )}
        </div>

        {/* WIP TS TeamSpirit */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('wip-ts', 'wip-ts', 'WIP TS (TeamSpirit)')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'wip-ts'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Users className="w-3.5 h-3.5" />
              <span>WIP TS (TeamSpirit)</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['wip-ts'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['wip-ts'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('wip-ts', 'WIP TS')}
            </div>
          )}
        </div>

        {/* Helmets WIP */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('helmets-wip', 'helmets-wip', 'Helmets WIP')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'helmets-wip'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <HardHat className="w-3.5 h-3.5" />
              <span>Helmets WIP</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['helmets-wip'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['helmets-wip'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('helmets-wip', 'Helmets WIP')}
            </div>
          )}
        </div>

        {/* Newsoft Orders */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('newsoft-orders', 'newsoft-orders', 'Newsoft Orders')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'newsoft-orders'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Newsoft Orders</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['newsoft-orders'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['newsoft-orders'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('newsoft-orders', 'Newsoft Orders')}
            </div>
          )}
        </div>

        {/* UPS Shipping */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('ups-shipping', 'ups-shipping', 'Shipping Contenedor & Nave 6')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'ups-shipping'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Truck className="w-3.5 h-3.5" />
              <span>Shipping Nave 6</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['ups-shipping'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['ups-shipping'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('ups-shipping', 'Shipping Nave 6')}
            </div>
          )}
        </div>

        {/* Historial Reemplazos */}
        <div className="flex flex-col">
          <button
            onClick={() => toggleGroup('reemplazos', 'reemplazos', 'Historial Reemplazos')}
            className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
              activeTab === 'reemplazos'
                ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
                : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Historial Reemplazos</span>
            </div>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openGroups['reemplazos'] ? 'rotate-180' : ''}`} />
          </button>
          {openGroups['reemplazos'] && (
            <div className="bg-[#0d1017] border-l-4 border-[#00f2fe] py-1 flex flex-col">
              {renderSubMenuButtons('reemplazos', 'Historial Reemplazos')}
            </div>
          )}
        </div>

        {/* Manual de Producción */}
        <button
          onClick={() => onSelectTab('manual', undefined, 'Manual de Control de Producción')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === 'manual'
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Manual de Producción</span>
        </button>

        {/* Historial Permanente de Updates */}
        <button
          onClick={() => onSelectTab('updates-history' as TabType, undefined, 'HISTORIAL DE UPDATES')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            activeTab === ('updates-history' as TabType)
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe] shadow-[inset_0_0_12px_rgba(0,242,254,0.15)]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <History className="w-3.5 h-3.5 text-[#00f2fe]" />
          <span>Historial de Updates</span>
        </button>

        {/* Botón exclusivo para Juan Mercado: Forzar Upgrade Global antes de Configuración */}
        {isJuanMercado && onForceGlobalUpgrade && (
          <button
            type="button"
            disabled={isForcingGlobalUpgrade}
            onClick={onForceGlobalUpgrade}
            title="Enviar aviso de actualización de versión a todas las pantallas abiertas"
            className="flex items-center gap-3 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-left text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 transition-all border-l-4 border-emerald-400 cursor-pointer disabled:opacity-50 mt-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isForcingGlobalUpgrade ? 'animate-spin' : ''}`} />
            <span>
              {isForcingGlobalUpgrade ? 'Actualizando Pantallas...' : '🚀 Forzar Upgrade Global'}
            </span>
          </button>
        )}

        {/* Configuración */}
        <button
          onClick={() => onSelectTab('configuracion', undefined, 'Configuración del Sistema')}
          className={`flex items-center gap-3 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-left transition-all border-l-4 cursor-pointer ${
            isJuanMercado ? '' : 'mt-auto'
          } ${
            activeTab === 'configuracion'
              ? 'text-[#00f2fe] bg-[#00f2fe]/10 border-[#00f2fe]'
              : 'text-[#8f9ba8] border-transparent hover:text-white hover:bg-white/5'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>⚙️ CONFIGURACIÓN</span>
        </button>

        {/* Cerrar Sesión */}
        <button
          onClick={handleLogoutAsync}
          className="flex items-center gap-3 px-4 py-3 text-xs font-bold uppercase tracking-wider text-left text-[#ff007f] hover:bg-[#ff007f]/10 transition-all border-l-4 border-transparent hover:border-[#ff007f] cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>🔒 CERRAR SESIÓN</span>
        </button>
      </div>

      {/* Pie de Versión Visible */}
      <div className="px-4 py-2.5 border-t border-white/10 bg-[#0d1017] flex items-center justify-between text-[10px] font-mono">
        <span className="text-gray-500 uppercase tracking-wider font-bold">Boombah Workspace</span>
        <button
          type="button"
          onClick={() => onSelectTab('updates-history' as TabType, undefined, 'HISTORIAL DE UPDATES')}
          title="Ver registro de versiones y cambios"
          className="px-2 py-0.5 rounded bg-[#00f2fe]/10 hover:bg-[#00f2fe]/20 text-[#00f2fe] border border-[#00f2fe]/30 font-black transition-colors cursor-pointer"
        >
          {appVersion}
        </button>
      </div>
    </aside>
  );
};
