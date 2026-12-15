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

interface MasterDbViewProps {
  authenticatedUser?: string | null;
}

export const MasterDbView: React.FC<MasterDbViewProps> = ({ authenticatedUser }) => {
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

  // Reportar presencia en vivo indicando la pestaña activa de Base de Datos Maestra
  useEffect(() => {
    if (!currentUserNorm || currentUserNorm === 'OPERADOR') return;
    const label = `Base de Datos Maestra • ${activeSheet}`;
    publishProductionPresence(currentUserNorm, 'MASTER_DB', 'EN_LINEA', label);
    const iv = setInterval(() => {
      publishProductionPresence(currentUserNorm, 'MASTER_DB', 'EN_LINEA', label);
    }, 8000);
    return () => clearInterval(iv);
  }, [currentUserNorm, activeSheet]);

  const fetchSheetsList = useCallback(async (preferredSheet?: string) => {
    setLoadingSheets(true);
    try {
      const res = await fetch(`${MASTER_DB_APPS_SCRIPT_URL}?action=GET_SHEETS_LIST`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.sheets)) {
          setSheetsList(data.sheets);
          const target = preferredSheet;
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
    const timer = setTimeout(() => {
      fetchSheetRows(activeSheet, searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [activeSheet, searchTerm, fetchSheetRows]);

  // Refrescar automáticamente si se subió un CSV desde el botón discreto del Header
  useEffect(() => {
    const handleGlobalMasterDbUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ uploadedSheet?: string; message?: string }>;
      const uploadedSheet = customEvent.detail?.uploadedSheet || activeSheet;
      if (customEvent.detail?.message) {
        setNotification({ type: 'success', text: customEvent.detail.message });
      }
      setRows([]);
      setTotalRows(0);
      setActiveSheet(uploadedSheet);
      fetchSheetsList(uploadedSheet);
      fetchSheetRows(uploadedSheet, searchTerm);
    };

    window.addEventListener('boombah_master_db_updated', handleGlobalMasterDbUpdated);
    return () => {
      window.removeEventListener('boombah_master_db_updated', handleGlobalMasterDbUpdated);
    };
  }, [activeSheet, searchTerm, fetchSheetsList, fetchSheetRows]);

  const handleSelectSheetTab = (sheetName: string) => {
    if (sheetName === activeSheet) return;
    setRows([]);
    setTotalRows(0);
    setPage(1);
    setActiveSheet(sheetName);
  };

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
            <MasterDbCsvDropdown
              appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
              defaultPrioritySheet={activeSheet}
              onSelectSheet={openCsvModalFor}
            />

            <button
              type="button"
              onClick={() => openCsvModalFor(activeSheet)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-400 text-cyan-300 hover:text-black border border-cyan-400/40 font-black text-xs transition-all cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Subir CSV a {activeSheet}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                fetchSheetsList();
                fetchSheetRows(activeSheet, searchTerm);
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

        {/* Selector de Pestañas del Libro Maestro */}
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pestañas:</span>
          </div>

          {sheetsList.map((sh) => {
            const isSel = sh.name === activeSheet;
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
                    {sh.rowCount.toLocaleString()}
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

      {/* Barra de Búsqueda y Paginación */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-gray-300">
            <Table2 className="w-4 h-4 text-emerald-400" />
            <span>
              Mostrando <strong className="text-white">{paginatedRows.length}</strong> de{' '}
              <strong className="text-emerald-300">{dataRows.length.toLocaleString()}</strong>{' '}
              registros filtrados (Total en hoja:{' '}
              <strong className="text-amber-300">{Math.max(0, totalRows - 1).toLocaleString()}</strong>)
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

        {/* Tabla de Datos */}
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
          setRows([]);
          setTotalRows(0);
          setActiveSheet(uploadedSheet);
          fetchSheetsList(uploadedSheet);
          fetchSheetRows(uploadedSheet, searchTerm);
        }}
        onUploadError={(errMsg) => setNotification({ type: 'error', text: errMsg })}
      />
    </div>
  );
};
