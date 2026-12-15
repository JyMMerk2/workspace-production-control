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
  Trash2,
  Clock,
  AlertTriangle,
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
import { supabase } from '../data/supabaseClient';
import {
  logProductionActivity,
  publishProductionPresence,
  normalizeProdUser,
  getProdUserFullName,
  getStoredUserProfile,
} from '../utils/productionActivityTracker';
import { renderAvatarContent, openCollaboratorProfile } from './Header';

const MASTER_DB_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1UQGhFP-ihxictCz0A1Z941nKM-g3p2_kfu0nU11WGZA/edit';

const MASTER_DB_AUDIT_DOC_ID = 'boombah_master_db_sheet_audit_v1';
const MASTER_DB_AUDIT_LOCAL_KEY = 'boombah_master_db_sheet_audit_cache_v1';
const PAGE_SIZE = 150;

interface SheetAuditInfo {
  userId?: string;
  updatedBy: string;
  updatedAt: string;
  actionLabel: string;
}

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

function getSheetMetaConfig(rawName: string) {
  const clean = rawName.trim();
  if (SHEET_DESCRIPTIONS[clean]) return SHEET_DESCRIPTIONS[clean];
  const upper = clean.toUpperCase();
  const foundKey = Object.keys(SHEET_DESCRIPTIONS).find(
    (k) => k.trim().toUpperCase() === upper
  );
  return foundKey
    ? SHEET_DESCRIPTIONS[foundKey]
    : {
        badge: 'PESTAÑA',
        desc: 'Datos almacenados en el libro maestro de producción.',
      };
}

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
  const [avatarVersion, setAvatarVersion] = useState<number>(0);

  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [csvTargetSheet, setCsvTargetSheet] = useState<string>('PO_NS FullDye & Apparel');

  // Modal 1: Confirmación de borrado (vaciar pestaña o borrar cerrados CE)
  const [confirmDeleteModal, setConfirmDeleteModal] = useState<{
    kind: 'CLEAR_SHEET' | 'DELETE_CE';
    sheetName: string;
  } | null>(null);
  const [executingDelete, setExecutingDelete] = useState<boolean>(false);

  // Modal 2: Pregunta encadenada después de borrar ("¿Deseas cargar una actualización?")
  const [postDeleteUploadPrompt, setPostDeleteUploadPrompt] = useState<{
    sheetName: string;
    summaryMessage: string;
  } | null>(null);

  // Registro de última actualización (quién y cuándo) por pestaña
  const [sheetAuditMap, setSheetAuditMap] = useState<Record<string, SheetAuditInfo>>(() => {
    try {
      const raw = localStorage.getItem(MASTER_DB_AUDIT_LOCAL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {}
    return {};
  });

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeFetchAbortRef = useRef<AbortController | null>(null);
  const fetchRequestSeqRef = useRef<number>(0);

  useEffect(() => {
    const onAvatarsUpdated = () => setAvatarVersion((v) => v + 1);
    window.addEventListener('boombah_avatars_updated', onAvatarsUpdated);
    return () => window.removeEventListener('boombah_avatars_updated', onAvatarsUpdated);
  }, []);

  const currentUserNorm = useMemo(() => {
    const raw =
      authenticatedUser ||
      sessionStorage.getItem('authenticated_user') ||
      localStorage.getItem('authenticated_user') ||
      '';
    return raw ? normalizeProdUser(raw) : '';
  }, [authenticatedUser]);

  const currentUserFullName = useMemo(
    () => (currentUserNorm ? getProdUserFullName(currentUserNorm) : 'SISTEMA'),
    [currentUserNorm]
  );

  // Cargar historial de quién actualizó cada pestaña desde Supabase
  const loadSheetAuditMetadata = useCallback(async () => {
    try {
      if (!supabase) return;
      const { data } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', MASTER_DB_AUDIT_DOC_ID)
        .maybeSingle();

      if (data?.message) {
        const parsed = JSON.parse(data.message) as Record<string, SheetAuditInfo>;
        if (parsed && typeof parsed === 'object') {
          setSheetAuditMap(parsed);
          try {
            localStorage.setItem(MASTER_DB_AUDIT_LOCAL_KEY, JSON.stringify(parsed));
          } catch {}
        }
      }
    } catch {}
  }, []);

  const recordSheetAudit = useCallback(
    async (sheetName: string, actionLabel: string) => {
      const normKey = sheetName.trim().toUpperCase();
      const nowStr = new Date().toLocaleString('es-DO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      const entry: SheetAuditInfo = {
        userId: currentUserNorm || 'JMERCADO',
        updatedBy: currentUserFullName,
        updatedAt: nowStr,
        actionLabel,
      };

      setSheetAuditMap((prev) => {
        const next = { ...prev, [normKey]: entry };
        try {
          localStorage.setItem(MASTER_DB_AUDIT_LOCAL_KEY, JSON.stringify(next));
        } catch {}

        if (supabase) {
          supabase
            .from('boombah_announcements')
            .upsert({
              id: MASTER_DB_AUDIT_DOC_ID,
              message: JSON.stringify(next),
              active: true,
              priority: 'AVISO',
              updated_by: currentUserNorm || 'JMERCADO',
              updated_at: new Date().toISOString(),
            })
            .then(() => {});
        }
        return next;
      });
    },
    [currentUserFullName, currentUserNorm]
  );

  useEffect(() => {
    loadSheetAuditMetadata();
  }, [loadSheetAuditMetadata]);

  // Reportar presencia en vivo indicando si está en Resumen o en una pestaña específica
  useEffect(() => {
    if (!currentUserNorm || currentUserNorm === 'OPERADOR') return;
    const label =
      viewMode === 'SUMMARY'
        ? 'Base de Datos Maestra • Resumen'
        : `Base de Datos Maestra • ${activeSheet.trim()}`;
    publishProductionPresence(currentUserNorm, 'MASTER_DB', 'EN_LINEA', label);
    const iv = setInterval(() => {
      if (document.hidden) return;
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
          if (preferredSheet) {
            setActiveSheet((prev) => {
              const desired = preferredSheet || prev;
              const exact = data.sheets.find((s: MasterSheetMeta) => s.name === desired);
              if (exact) return exact.name;
              const ci = data.sheets.find(
                (s: MasterSheetMeta) =>
                  s.name.trim().toUpperCase() === desired.trim().toUpperCase()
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

  useEffect(() => {
    const handleGlobalMasterDbUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ uploadedSheet?: string; message?: string }>;
      const uploadedSheet = customEvent.detail?.uploadedSheet || activeSheet;
      if (customEvent.detail?.message) {
        setNotification({ type: 'success', text: customEvent.detail.message });
      }
      recordSheetAudit(uploadedSheet, 'CSV cargado');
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
  }, [viewMode, activeSheet, searchTerm, fetchSheetsList, fetchSheetRows, recordSheetAudit]);

  const handleSelectSheetTab = (sheetName: string) => {
    setRows([]);
    setTotalRows(0);
    setPage(1);
    setSearchTerm('');
    setActiveSheet(sheetName);
    setViewMode('TABLE');
  };

  // Ejecutar acción confirmada desde Modal 1 y abrir Modal 2 preguntando si desea subir CSV
  const handleConfirmDeleteExecution = async () => {
    if (!confirmDeleteModal || executingDelete) return;
    const { kind, sheetName } = confirmDeleteModal;

    setExecutingDelete(true);
    setNotification(null);
    try {
      if (kind === 'CLEAR_SHEET') {
        const params = new URLSearchParams({
          action: 'CLEAR_SHEET_DATA',
          sheetName,
        });
        const res = await fetch(`${MASTER_DB_APPS_SCRIPT_URL}?${params.toString()}`);
        const data = await res.json();
        if (data && data.success) {
          const msg =
            data.message || `Contenido de '${sheetName.trim()}' vaciado correctamente.`;
          try {
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY);
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY_M);
          } catch {}
          recordSheetAudit(sheetName, 'Contenido vaciado');
          logProductionActivity({
            user: currentUserNorm || authenticatedUser,
            module: 'MASTER_DB',
            action: 'BORRADO',
            details: `Contenido vaciado en pestaña ${sheetName.trim()}`,
          });
          await fetchSheetsList();
          if (
            viewMode === 'TABLE' &&
            activeSheet.trim().toUpperCase() === sheetName.trim().toUpperCase()
          ) {
            fetchSheetRows(sheetName, '');
          }
          setConfirmDeleteModal(null);
          setPostDeleteUploadPrompt({
            sheetName,
            summaryMessage: msg,
          });
        } else {
          setConfirmDeleteModal(null);
          setNotification({
            type: 'error',
            text: data?.error || `No se pudo vaciar la pestaña ${sheetName}.`,
          });
        }
      } else {
        const res = await fetch(`${MASTER_DB_APPS_SCRIPT_URL}?action=DELETE_CLOSED_CONTRACTS`);
        const data = await res.json();
        if (data && data.success) {
          const msg = data.message || 'Contratos cerrados (CE) eliminados.';
          try {
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY);
            localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY_M);
          } catch {}
          recordSheetAudit(
            'DATABASE DE CONTRATOS',
            `Cerrados (CE) borrados (${data.deletedCount || 0})`
          );
          logProductionActivity({
            user: currentUserNorm || authenticatedUser,
            module: 'MASTER_DB',
            action: 'LIMPIEZA_CE',
            details: `Contratos cerrados (CE) eliminados (${data.deletedCount || 0})`,
          });
          await fetchSheetsList();
          if (
            viewMode === 'TABLE' &&
            activeSheet.trim().toUpperCase() === 'DATABASE DE CONTRATOS'
          ) {
            fetchSheetRows(activeSheet, searchTerm);
          }
          setConfirmDeleteModal(null);
          setPostDeleteUploadPrompt({
            sheetName: 'DATABASE DE CONTRATOS',
            summaryMessage: msg,
          });
        } else {
          setConfirmDeleteModal(null);
          setNotification({
            type: 'error',
            text: data?.error || 'Error al borrar contratos cerrados (CE).',
          });
        }
      }
    } catch (err: any) {
      setConfirmDeleteModal(null);
      setNotification({
        type: 'error',
        text: 'Error al ejecutar limpieza: ' + (err.message || String(err)),
      });
    } finally {
      setExecutingDelete(false);
    }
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

  void avatarVersion;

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

            <button
              type="button"
              onClick={() =>
                setConfirmDeleteModal({
                  kind: 'DELETE_CE',
                  sheetName: 'DATABASE DE CONTRATOS',
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-black text-xs transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Borrar Cerrados (CE)</span>
            </button>

            {viewMode === 'TABLE' && (
              <button
                type="button"
                onClick={() => openCsvModalFor(activeSheet)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-400 text-cyan-300 hover:text-black border border-cyan-400/40 font-black text-xs transition-all cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Subir CSV a {activeSheet.trim()}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                fetchSheetsList();
                loadSheetAuditMetadata();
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
                <span>{sh.name.trim()}</span>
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

      {/* VISTA 1: RESUMEN EJECUTIVO INICIAL */}
      {viewMode === 'SUMMARY' && (
        <div className="space-y-4">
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

          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-black uppercase text-white tracking-wide">
                  Resumen por Pestaña ({summaryMetrics.totalTabs} hojas disponibles)
                </h3>
              </div>
              <span className="text-[11px] text-gray-400">
                Consulta registros, sube CSV o vacía el contenido de cada pestaña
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
                  const cleanName = sh.name.trim();
                  const meta = getSheetMetaConfig(sh.name);
                  const recordCount = Math.max(0, (Number(sh.rowCount) || 0) - 1);
                  const audit = sheetAuditMap[cleanName.toUpperCase()];
                  const isContracts = cleanName.toUpperCase() === 'DATABASE DE CONTRATOS';

                  const auditUserNorm = audit
                    ? normalizeProdUser(audit.userId || audit.updatedBy)
                    : '';
                  const auditFullName = audit
                    ? getProdUserFullName(auditUserNorm) || audit.updatedBy
                    : '';
                  const auditProfile = auditUserNorm
                    ? getStoredUserProfile(auditUserNorm)
                    : null;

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

                        <h4 className="text-sm font-black text-white truncate" title={cleanName}>
                          {cleanName}
                        </h4>

                        <p className="text-[11px] text-gray-400 leading-relaxed">{meta.desc}</p>

                        {/* Indicador con avatar de quién y cuándo actualizó esta pestaña */}
                        <div className="pt-2 mt-1 border-t border-white/5 text-[10px] space-y-1">
                          {audit ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openCollaboratorProfile({
                                    fullName: auditFullName,
                                    userId: auditUserNorm,
                                    picture: auditProfile?.picture,
                                    email: auditProfile?.email,
                                    phone: auditProfile?.phone,
                                    location: `Base de Datos Maestra • ${cleanName}`,
                                  })
                                }
                                title="Haz clic para abrir su ficha completa"
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 font-black transition-colors cursor-pointer max-w-full"
                              >
                                {renderAvatarContent(
                                  auditProfile?.picture,
                                  auditFullName,
                                  'w-4 h-4 text-[8px]'
                                )}
                                <span className="truncate">{auditFullName}</span>
                              </button>
                              <div className="flex items-center gap-1 text-gray-400 font-mono pl-0.5">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span>
                                  {audit.updatedAt} ({audit.actionLabel})
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="text-gray-500 italic">
                              Sin cambios registrados en esta sesión
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 pt-2 border-t border-white/10">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSelectSheetTab(sh.name)}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white font-bold text-[11px] border border-white/10 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Ver</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openCsvModalFor(sh.name)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black font-black text-[11px] border border-emerald-400/40 transition-colors cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>CSV</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteModal({
                                kind: 'CLEAR_SHEET',
                                sheetName: sh.name,
                              })
                            }
                            title="Vaciar filas de esta pestaña conservando los encabezados"
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white font-black text-[11px] border border-rose-500/40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Vaciar</span>
                          </button>
                        </div>

                        {isContracts && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDeleteModal({
                                kind: 'DELETE_CE',
                                sheetName: sh.name,
                              })
                            }
                            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-black font-black text-[11px] border border-amber-400/40 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Borrar Cerrados (CE)</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: TABLA DE REGISTROS */}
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
                <strong className="text-emerald-300">{activeSheet.trim()}</strong> • Mostrando{' '}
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
                  placeholder={`Buscar PO, estilo o cliente en ${activeSheet.trim()}...`}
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
                <span>Cargando registros de {activeSheet.trim()}...</span>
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
                        No se encontraron registros en {activeSheet.trim()}.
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
                La pestaña {activeSheet.trim()} está vacía.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: CONFIRMACIÓN DE BORRADO */}
      {confirmDeleteModal && (
        <div className="fixed inset-0 z-[10045] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border-2 border-rose-500/60 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>
                  {confirmDeleteModal.kind === 'DELETE_CE'
                    ? 'Confirmar Borrado de Cerrados (CE)'
                    : `Confirmar Vaciar Pestaña: ${confirmDeleteModal.sheetName.trim()}`}
                </span>
              </span>
              <button
                type="button"
                disabled={executingDelete}
                onClick={() => setConfirmDeleteModal(null)}
                className="text-gray-400 hover:text-white cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-gray-300 leading-relaxed">
              {confirmDeleteModal.kind === 'DELETE_CE' ? (
                <p>
                  Se eliminarán todas las filas cuyo estatus sea{' '}
                  <strong className="text-amber-300">CE (Cerrado)</strong> dentro de{' '}
                  <strong className="text-white">DATABASE DE CONTRATOS</strong>. Los contratos
                  abiertos se conservarán intactos.
                </p>
              ) : confirmDeleteModal.sheetName.trim().toUpperCase() === 'CAPTURA' ? (
                <p>
                  Se borrarán todas las filas de datos (<strong className="text-white">A2:I</strong>
                  ) de <strong className="text-emerald-300">CAPTURA</strong>. La{' '}
                  <strong className="text-amber-300">Fila 1 de encabezados</strong> y la{' '}
                  <strong className="text-[#00f2fe]">fórmula de totales en J1</strong> se
                  conservarán intactas.
                </p>
              ) : (
                <p>
                  Se borrarán todos los registros de la pestaña{' '}
                  <strong className="text-white">{confirmDeleteModal.sheetName.trim()}</strong>{' '}
                  conservando la fila de encabezados.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                disabled={executingDelete}
                onClick={() => setConfirmDeleteModal(null)}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-bold text-gray-300 hover:text-white cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executingDelete}
                onClick={handleConfirmDeleteExecution}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {executingDelete ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Borrando...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sí, Borrar Ahora</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: PREGUNTAR SI DESEA CARGAR UNA ACTUALIZACIÓN DESPUÉS DE BORRAR */}
      {postDeleteUploadPrompt && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border-2 border-emerald-400/60 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                <span>Limpieza Completada</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setNotification({
                    type: 'success',
                    text: postDeleteUploadPrompt.summaryMessage,
                  });
                  setPostDeleteUploadPrompt(null);
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs text-gray-300 leading-relaxed">
              <p className="text-emerald-300 font-bold">
                ✓ {postDeleteUploadPrompt.summaryMessage}
              </p>
              <p>
                ¿Deseas cargar ahora un archivo CSV actualizado para{' '}
                <strong className="text-white">
                  {postDeleteUploadPrompt.sheetName.trim()}
                </strong>
                ?
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setNotification({
                    type: 'success',
                    text: postDeleteUploadPrompt.summaryMessage,
                  });
                  setPostDeleteUploadPrompt(null);
                }}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                No, cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = postDeleteUploadPrompt.sheetName;
                  setPostDeleteUploadPrompt(null);
                  openCsvModalFor(target);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.3)]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Sí, Cargar Actualización (CSV)</span>
              </button>
            </div>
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
          recordSheetAudit(uploadedSheet, 'CSV cargado');
          window.dispatchEvent(
            new CustomEvent('boombah_master_db_updated', {
              detail: { uploadedSheet, message },
            })
          );
          logProductionActivity({
            user: currentUserNorm || authenticatedUser,
            module: 'MASTER_DB',
            action: 'CSV_UPLOAD',
            details: `CSV cargado en ${uploadedSheet.trim()}`,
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
