import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Database,
  RefreshCw,
  Search,
  Upload,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  X,
  Table2,
  Layers,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';
import {
  MASTER_DB_APPS_SCRIPT_URL,
  MASTER_DB_LOCAL_CACHE_KEY,
} from './cuadreF/cuadreFTypes';
import { MASTER_DB_LOCAL_CACHE_KEY_M } from './cuadreM/cuadreMTypes';
import {
  MasterDbCsvDropdown,
  MasterDbCsvModal,
  MasterSheetMeta,
} from './MasterDbCsvModal';
import {
  logProductionActivity,
  publishProductionPresence,
  normalizeProdUser,
} from '../utils/productionActivityTracker';

const MASTER_DB_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1UQGhFP-ihxictCz0A1Z941nKM-g3p2_kfu0nU11WGZA/edit';

const PAGE_SIZE = 150;

const SHEET_DESCRIPTIONS: Record<string, { badge: string; desc: string; priority?: boolean }> = {
  'PO_NS FullDye & Apparel': {
    badge: 'CUADRE F (6.1)',
    desc: 'Piezas cortadas y sorteadas de Newsoft para FullDye y Apparel.',
    priority: true,
  },
  'PO_NS Mochilas': {
    badge: 'CUADRE M (7.0)',
    desc: 'Piezas cortadas y sorteadas de Newsoft para Mochilas / Backpacks.',
    priority: true,
  },
  CAPTURA: {
    badge: 'PRODUCCIÓN DÍA',
    desc: 'Captura diaria por departamento/módulo (preserva Fila 1 y fórmula J1).',
    priority: true,
  },
  'DATABASE DE CONTRATOS': {
    badge: 'CATÁLOGO MAESTRO',
    desc: 'Base histórica de contratos, estilos, colores y cantidades pedidas.',
    priority: true,
  },
  BDSIZES: {
    badge: 'TALLAS',
    desc: 'Desglose de tallas por orden y contrato.',
  },
  MASTER: {
    badge: 'MASTER',
    desc: 'Tabla maestra consolidada de referencias de producción.',
  },
  CustomizationQueue2Results: {
    badge: 'CUSTOM',
    desc: 'Cola y resultados de personalización.',
  },
  META: {
    badge: 'METAS',
    desc: 'Metas diarias y semanales por departamento y celda.',
  },
};

interface MasterDbViewProps {
  authenticatedUser?: string | null;
}

export const MasterDbView: React.FC<MasterDbViewProps> = ({ authenticatedUser }) => {
  const [viewMode, setViewMode] = useState<'SUMMARY' | 'TABLE'>('SUMMARY');
  const [sheetsList, setSheetsList] = useState<MasterSheetMeta[]>([]);
  const [activeSheet, setActiveSheet] = useState<string>('PO_NS FullDye & Apparel');
  const [loadingSheets, setLoadingSheets] = useState<boolean>(false);

  const [rows, setRows] = useState<string[][]>([]);
  const [totalRows, setTotalRows] = useState<number>(0);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [lastSync, setLastSync] = useState<string>('');

  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [csvTargetSheet, setCsvTargetSheet] = useState<string>('PO_NS FullDye & Apparel');

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const fetchRequestSeqRef = useRef<number>(0);

  const currentUserNorm = useMemo(() => {
    const raw =
      authenticatedUser ||
      sessionStorage.getItem('authenticated_user') ||
      localStorage.getItem('authenticated_user') ||
      '';
    return raw ? normalizeProdUser(raw) : '';
  }, [authenticatedUser]);

  // Reportar presencia en vivo indicando si está en Resumen o en una pestaña específica
  useEffect(() => {
    if (!currentUserNorm || currentUserNorm === 'OPERADOR') return;
    const label =
      viewMode === 'SUMMARY'
        ? 'Base de Datos Maestra • Resumen'
        : `Base de Datos Maestra • ${activeSheet}`;
    publishProductionPresence(currentUserNorm, 'MASTER_DB', 'EN_LINEA', label);
    const iv = setInterval(() => {
      publishProductionPresence(currentUserNorm, 'MASTER_DB', 'EN_LINEA', label);
    }, 15000);
    return () => clearInterval(iv);
  }, [currentUserNorm, viewMode, activeSheet]);

  const fetchSheetsList = useCallback(async (preferredSheet?: string) => {
    setLoadingSheets(true);
    try {
      const res = await fetch(`${MASTER_DB_APPS_SCRIPT_URL}?action=GET_SHEETS_LIST`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.sheets)) {
          setSheetsList(data.sheets);
          setLastSync(new Date().toLocaleTimeString());
          const target = preferredSheet;
          if (target) {
            setActiveSheet((prev) => {
              const desired = target || prev;
              const exact = data.sheets.find((s: MasterSheetMeta) => s.name === desired);
              if (exact) return exact.name;
              const ci = data.sheets.find(
                (s: MasterSheetMeta) => s.name.trim().toUpperCase() === desired.trim().toUpperCase()
              );
              return ci ? ci.name : data.sheets[0]?.name || desired;
            });
          }
        }
      }
    } catch {} finally {
      setLoadingSheets(false);
    }
  }, []);

  const fetchSheetRows = useCallback(
    async (sheetName: string, queryText = '') => {
      if (!sheetName) return;

      if (activeFetchAbortRef.current) {
        activeFetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      activeFetchAbortRef.current = controller;
      const reqId = ++fetchRequestSeqRef.current;

      setLoadingData(true);
      try {
        const params = new URLSearchParams({
          action: 'GET_SHEET_DATA',
          sheetName,
          query: queryText.trim(),
          limit: '1500',
        });
        const res = await fetch(`${MASTER_DB_APPS_SCRIPT_URL}?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok || reqId !== fetchRequestSeqRef.current) return;

        const data = await res.json();
        if (reqId !== fetchRequestSeqRef.current) return;

        if (data && data.success) {
          setRows(Array.isArray(data.rows) ? data.rows : []);
          setTotalRows(Number(data.totalRows) || 0);
          setPage(1);
          setLastSync(new Date().toLocaleTimeString());
        } else if (data?.error) {
          setNotification({ type: 'error', text: data.error });
        }
      } catch (err: any) {
        if (err?.name === 'AbortError' || reqId !== fetchRequestSeqRef.current) return;
        setNotification({
          type: 'error',
          text: 'Error cargando pestaña maestra: ' + (err.message || String(err)),
        });
      } finally {
        if (reqId === fetchRequestSeqRef.current) {
          setLoadingData(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    fetchSheetsList();
    return () => {
      activeFetchAbortRef.current?.abort();
    };
  }, [fetchSheetsList]);

  useEffect(() => {
    if (viewMode !== 'TABLE') return;
    const timer = setTimeout(() => {
      fetchSheetRows(activeSheet, searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [viewMode, activeSheet, searchTerm, fetchSheetRows]);

  // Refrescar automáticamente si se subió un CSV desde el botón discreto del Header
  useEffect(() => {
    const handleGlobalMasterDbUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ uploadedSheet?: string; message?: string }>;
      const uploadedSheet = customEvent.detail?.uploadedSheet || activeSheet;
      if (customEvent.detail?.message) {
        setNotification({ type: 'success', text: customEvent.detail.message });
      }
      fetchSheetsList(uploadedSheet);
      if (viewMode === 'TABLE') {
        setRows([]);
        setTotalRows(0);
        setActiveSheet(uploadedSheet);
        fetchSheetRows(uploadedSheet, searchTerm);
      }
    };

    window.addEventListener('boombah_master_db_updated', handleGlobalMasterDbUpdated);
    return () => {
      window.removeEventListener('boombah_master_db_updated', handleGlobalMasterDbUpdated);
    };
  }, [viewMode, activeSheet, searchTerm, fetchSheetsList, fetchSheetRows]);

  const handleSelectSheetTab = (sheetName: string) => {
    setRows([]);
    setTotalRows(0);
    setPage(1);
    setSearchTerm('');
    setActiveSheet(sheetName);
    setViewMode('TABLE');
  };

  const visibleSheets = useMemo(
    () => sheetsList.filter((sh) => sh && sh.name && !sh.name.startsWith('_')),
    [sheetsList]
  );

  const summaryMetrics = useMemo(() => {
    const getCount = (name: string) => {
      const hit = visibleSheets.find(
        (s) => s.name.trim().toUpperCase() === name.trim().toUpperCase()
      );
      return hit ? Math.max(0, (Number(hit.rowCount) || 0) - 1) : 0;
    };
    return {
      poNsF: getCount('PO_NS FullDye & Apparel'),
      poNsM: getCount('PO_NS Mochilas'),
      captura: getCount('CAPTURA'),
      contracts: getCount('DATABASE DE CONTRATOS'),
      totalTabs: visibleSheets.length,
    };
  }, [visibleSheets]);

  const headerRow = useMemo(() => (rows.length > 0 ? rows[0] : []), [rows]);
  const dataRows = useMemo(() => (rows.length > 1 ? rows.slice(1) : []), [rows]);

  const totalPages = Math.max(1, Math.ceil(dataRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return dataRows.slice(start, start + PAGE_SIZE);
  }, [dataRows, page]);

  const openCsvModalFor = (sheetName: string) => {
    setCsvTargetSheet(sheetName);
    setIsCsvModalOpen(true);
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Encabezado Principal */}
      <div className="bg-[#12161f] border border-emerald-400/25 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>BASE DE DATOS MAESTRA • PRODUCCIÓN</span>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  Conectada
                </span>
              </h2>
              <span className="text-xs text-gray-400">
                Libro: <strong className="text-white">BOOMBAH_DB_MAESTRA_PRODUCCION</strong>
                {lastSync ? ` • Actualizado: ${lastSync}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('SUMMARY')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                viewMode === 'SUMMARY'
                  ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                  : 'bg-white/5 hover:bg-white/10 text-gray-300 border-white/10'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Resumen General</span>
            </button>

            <MasterDbCsvDropdown
              appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
              defaultPrioritySheet={activeSheet}
              onSelectSheet={openCsvModalFor}
            />

            {viewMode === 'TABLE' && (
              <button
                type="button"
                onClick={() => openCsvModalFor(activeSheet)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-400 text-cyan-300 hover:text-black border border-cyan-400/40 font-black text-xs transition-all cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Subir CSV a {activeSheet}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                fetchSheetsList();
                if (viewMode === 'TABLE') {
                  fetchSheetRows(activeSheet, searchTerm);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingData || loadingSheets ? 'animate-spin text-emerald-400' : ''
                }`}
              />
              <span>Refrescar</span>
            </button>

            <a
              href={MASTER_DB_SHEET_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 font-bold text-xs border border-white/10 transition-all"
            >
              <span>Abrir Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {/* Barra rápida de navegación por pestaña */}
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pestañas:</span>
          </div>

          {visibleSheets.map((sh) => {
            const isSel = viewMode === 'TABLE' && sh.name === activeSheet;
            return (
              <button
                key={sh.name}
                type="button"
                onClick={() => handleSelectSheetTab(sh.name)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                  isSel
                    ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                    : 'bg-[#0d1017] text-gray-300 hover:text-white border border-white/10'
                }`}
              >
                <span>{sh.name}</span>
                {sh.rowCount > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                      isSel ? 'bg-black/20 text-black' : 'bg-white/5 text-gray-400'
                    }`}
                  >
                    {Math.max(0, sh.rowCount - 1).toLocaleString()}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {notification && (
        <div
          className={`p-3 rounded-xl text-xs flex items-center justify-between gap-2 ${
            notification.type === 'success'
              ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{notification.text}</span>
          </div>
          <button onClick={() => setNotification(null)} className="hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* VISTA 1: RESUMEN EJECUTIVO INICIAL (SIN CARGAR TABLAS PESADAS AL INICIO) */}
      {viewMode === 'SUMMARY' && (
        <div className="space-y-4">
          {/* KPIs principales de las 4 tablas críticas */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#12161f] border border-pink-500/30 rounded-2xl p-4">
              <div className="text-[10px] font-black uppercase text-pink-300">
                PO_NS FullDye & Apparel
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {summaryMetrics.poNsF.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5">registros activos (Cuadre F)</div>
            </div>

            <div className="bg-[#12161f] border border-cyan-500/30 rounded-2xl p-4">
              <div className="text-[10px] font-black uppercase text-cyan-300">
                PO_NS Mochilas
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {summaryMetrics.poNsM.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5">registros activos (Cuadre M)</div>
            </div>

            <div className="bg-[#12161f] border border-emerald-500/30 rounded-2xl p-4">
              <div className="text-[10px] font-black uppercase text-emerald-300">
                Captura del Día
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {summaryMetrics.captura.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5">módulos capturados hoy</div>
            </div>

            <div className="bg-[#12161f] border border-amber-500/30 rounded-2xl p-4">
              <div className="text-[10px] font-black uppercase text-amber-300">
                Database de Contratos
              </div>
              <div className="text-2xl font-black font-mono text-white mt-1">
                {summaryMetrics.contracts.toLocaleString()}
              </div>
              <div className="text-[11px] text-gray-400 mt-0.5">contratos catalogados</div>
            </div>
          </div>

          {/* Tarjetas por Pestaña del Libro Maestro */}
          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-black uppercase text-white tracking-wide">
                  Resumen por Pestaña ({summaryMetrics.totalTabs} hojas disponibles)
                </h3>
              </div>
              <span className="text-[11px] text-gray-400">
                Selecciona una tarjeta para abrir sus registros o actualizar su CSV
              </span>
            </div>

            {loadingSheets && visibleSheets.length === 0 ? (
              <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Cargando resumen de Base de Datos Maestra...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                {visibleSheets.map((sh) => {
                  const meta = SHEET_DESCRIPTIONS[sh.name] || {
                    badge: 'PESTAÑA',
                    desc: 'Datos almacenados en el libro maestro de producción.',
                  };
                  const recordCount = Math.max(0, (Number(sh.rowCount) || 0) - 1);

                  return (
                    <div
                      key={sh.name}
                      className={`rounded-2xl p-4 border transition-all flex flex-col justify-between space-y-3 ${
                        meta.priority
                          ? 'bg-[#0d1017] border-emerald-400/35 hover:border-emerald-400'
                          : 'bg-[#0d1017]/80 border-white/10 hover:border-white/25'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-mono text-[9px] font-black uppercase">
                            {meta.badge}
                          </span>
                          <span className="font-mono text-xs font-black text-amber-300">
                            {recordCount.toLocaleString()} filas
                          </span>
                        </div>

                        <h4 className="text-sm font-black text-white truncate" title={sh.name}>
                          {sh.name}
                        </h4>

                        <p className="text-[11px] text-gray-400 leading-relaxed">{meta.desc}</p>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => handleSelectSheetTab(sh.name)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white font-bold text-[11px] border border-white/10 transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Ver Datos</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openCsvModalFor(sh.name)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black font-black text-[11px] border border-emerald-400/40 transition-colors cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>CSV</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: TABLA DE REGISTROS (SOLO CUANDO SE ABRE UNA PESTAÑA ESPECÍFICA) */}
      {viewMode === 'TABLE' && (
        <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-gray-300">
              <button
                type="button"
                onClick={() => setViewMode('SUMMARY')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-emerald-300 font-black border border-white/10 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Resumen</span>
              </button>
              <Table2 className="w-4 h-4 text-emerald-400 ml-1" />
              <span>
                <strong className="text-emerald-300">{activeSheet}</strong> • Mostrando{' '}
                <strong className="text-white">{paginatedRows.length}</strong> de{' '}
                <strong className="text-emerald-300">{dataRows.length.toLocaleString()}</strong>{' '}
                registros filtrados (Total en hoja:{' '}
                <strong className="text-amber-300">
                  {Math.max(0, totalRows - 1).toLocaleString()}
                </strong>
                )
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={`Buscar PO, estilo o cliente en ${activeSheet}...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 pr-7 py-1.5 rounded-xl bg-[#0d1017] border border-white/10 focus:border-emerald-400 text-xs text-white placeholder-gray-500 outline-none w-72"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {totalPages > 1 && (
                <div className="inline-flex items-center gap-1 bg-[#0d1017] px-2 py-1 rounded-xl border border-white/10 text-xs">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1 text-gray-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="font-mono font-bold text-emerald-300 px-1">
                    {page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1 text-gray-300 hover:text-white disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-auto max-h-[66vh] custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
            {loadingData ? (
              <div className="py-20 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                <span>Cargando registros de {activeSheet}...</span>
              </div>
            ) : headerRow.length > 0 ? (
              <table className="w-full text-left text-xs border-collapse font-mono">
                <thead className="sticky top-0 z-10 bg-[#161c28] text-emerald-300 uppercase text-[10px] font-black">
                  <tr className="border-b border-white/15">
                    <th className="py-2.5 px-2.5 text-center text-gray-400 border-r border-white/10 w-14">
                      #
                    </th>
                    {headerRow.map((colName, cIdx) => (
                      <th
                        key={cIdx}
                        className="py-2.5 px-3 border-r border-white/10 whitespace-nowrap"
                      >
                        {colName || `COL ${cIdx + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {paginatedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={headerRow.length + 1}
                        className="py-16 text-center text-xs text-gray-500"
                      >
                        No se encontraron registros en {activeSheet}.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((rowVals, rIdx) => (
                      <tr key={rIdx} className="hover:bg-white/5 transition-colors">
                        <td className="py-1.5 px-2.5 text-center text-gray-500 border-r border-white/5">
                          {(page - 1) * PAGE_SIZE + rIdx + 2}
                        </td>
                        {headerRow.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className="py-1.5 px-3 border-r border-white/5 whitespace-nowrap text-gray-200"
                          >
                            {rowVals[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <div className="py-16 text-center text-xs text-gray-500">
                La pestaña {activeSheet} está vacía.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Reutilizable de Subida CSV */}
      <MasterDbCsvModal
        isOpen={isCsvModalOpen}
        initialSheet={csvTargetSheet}
        appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
        onClose={() => setIsCsvModalOpen(false)}
        onUploadSuccess={(uploadedSheet, message) => {
          setNotification({ type: 'success', text: message });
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
            user: currentUserNorm || authenticatedUser,
            module: 'MASTER_DB',
            action: 'CSV_UPLOAD',
            details: `CSV cargado en ${uploadedSheet}`,
          });
          fetchSheetsList(uploadedSheet);
          if (viewMode === 'TABLE') {
            setRows([]);
            setTotalRows(0);
            setActiveSheet(uploadedSheet);
            fetchSheetRows(uploadedSheet, searchTerm);
          }
        }}
        onUploadError={(errMsg) => setNotification({ type: 'error', text: errMsg })}
      />
    </div>
  );
};
