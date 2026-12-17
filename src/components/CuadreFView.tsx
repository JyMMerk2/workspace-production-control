import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  Trash2,
  History,
  Lock,
  Calendar,
  BarChart3,
  X,
  Sparkles,
  Keyboard,
  Send,
  ClipboardList,
  Radio,
} from 'lucide-react';
import {
  MASTER_CUADRE_F_SHEET_URL,
  MASTER_DB_LOCAL_CACHE_KEY,
  MASTER_DB_APPS_SCRIPT_URL,
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  SUPERVISOR_TAB_BY_LINE_F,
  VISTAS_RESUMEN_F,
  SCREENSHOT_STORAGE_PREFIX_F,
  ALMACEN_STORAGE_PREFIX_F,
  MODO_CUADRE_READY_PREFIX_F,
  MODO_CUADRE_EXCLUDED_PREFIX_F,
  DiaSemana,
  LineaCuadreF,
  VistaCuadreF,
  SubModoModuloF,
  MasterCatalogPayload,
  CuadreFLineRow,
  CuadreFLineBlock,
  BackupFileItem,
  PendingCellMutationF,
  SupervisorSheetDataF,
  ScreenshotItem,
  buildModoCuadreOrderKeyF,
  roundCleanF,
  parsePriorWeekCaptureF,
  evaluateMasterPoNsF,
  callMasterDbGAS,
  callCuadreFGAS,
} from './cuadreF/cuadreFTypes';
import {
  CUADRE_M_APPS_SCRIPT_URL,
  MASTER_DB_LOCAL_CACHE_KEY_M,
} from './cuadreM/cuadreMTypes';
import {
  WIP_BUSCAR_FD_CSV_URL,
  WipModuleOrderF,
  extractWipOrdersByLineF,
  enrichDayBlocksWithMasterCatalogF,
  enrichWeekDataWithMasterCatalogF,
} from './cuadreF/cuadreFHelpers';
import {
  computeParsedSupervisorF,
  computeWeeklyValidationF,
  computeFaltaPorCapturarF,
  computeParallelPoRowsF,
} from './cuadreF/cuadreFAnalytics';
import { CuadreFAvisosInicioView } from './cuadreF/CuadreFAvisosInicioView';
import { CuadreFSummaryTabView } from './cuadreF/CuadreFSummaryTabView';
import { CuadreFModoCuadreView } from './cuadreF/CuadreFModoCuadreView';
import { CuadreFModoDigitacionView } from './cuadreF/CuadreFModoDigitacionView';
import {
  CuadreFSupervisorModal,
  CuadreFFaltaCapturaModal,
  CuadreFWeeksModal,
  CuadreFActionModals,
} from './cuadreF/CuadreFModals';
import { MasterDbCsvDropdown, MasterDbCsvModal } from './MasterDbCsvModal';
import { supabase } from '../data/supabaseClient';
import {
  PROD_PRESENCE_PREFIX,
  PROD_PRESENCE_LOCAL_CACHE,
  PROD_BROADCAST_CHANNEL,
  PROD_INACTIVITY_THRESHOLD_MS,
  PROD_PRESENCE_RETENTION_MS,
  ExtendedProductionPresence,
  normalizeProdUser,
  getProdUserFullName,
  getStoredUserProfile,
  publishProductionPresence,
  logProductionActivity,
  subscribeAlignedSyncTick,
  claimSharedSyncSlot,
  notifySharedDataUpdated,
  getCurrentProdTabId,
} from '../utils/productionActivityTracker';
import { renderAvatarContent, openCollaboratorProfile } from './Header';

const WEEK_DATA_CACHE_PREFIX_F = 'boombah_cuadref_week_cache_v1_';
const SUPERVISOR_CACHE_PREFIX_F = 'boombah_cuadref_sup_cache_v1_';
const RECENT_EDIT_PROTECTION_MS = 30000;

interface CuadreFViewProps {
  authenticatedUser?: string | null;
}

export const CuadreFView: React.FC<CuadreFViewProps> = ({ authenticatedUser }) => {
  const [activeView, setActiveView] = useState<VistaCuadreF>('DIAS_LINEAS');
  const [isModoDigitacionOpen, setIsModoDigitacionOpen] = useState<boolean>(false);
  const [selectedDay, setSelectedDay] = useState<DiaSemana>('LUNES');
  const [selectedLine, setSelectedLine] = useState<LineaCuadreF>('CELDA 1');
  const [moduleSubMode, setModuleSubMode] = useState<SubModoModuloF>('CAPTURA');
  const [avatarVersion, setAvatarVersion] = useState<number>(0);

  useEffect(() => {
    const onAvatarsUpdated = () => setAvatarVersion((v) => v + 1);
    window.addEventListener('boombah_avatars_updated', onAvatarsUpdated);
    return () => window.removeEventListener('boombah_avatars_updated', onAvatarsUpdated);
  }, []);

  useEffect(() => {
    const handleNavigateDetail = (e: Event) => {
      const customEv = e as CustomEvent<{ module?: string; sectionText?: string }>;
      if (customEv.detail?.module !== 'CUADRE_F') return;
      const raw = String(customEv.detail.sectionText || '').toUpperCase();

      const foundDay = DIAS_SEMANA.find((d) => raw.includes(d));
      if (foundDay) setSelectedDay(foundDay);

      const foundLine = [...LINEAS_CUADRE_F]
        .sort((a, b) => b.length - a.length)
        .find((l) => raw.includes(l));
      if (foundLine) setSelectedLine(foundLine);

      setActiveView('DIAS_LINEAS');
      if (foundDay || foundLine) {
        setModuleSubMode('CAPTURA');
        setIsModoDigitacionOpen(true);
      }
    };
    window.addEventListener('boombah_navigate_cuadre_detail', handleNavigateDetail);
    return () => window.removeEventListener('boombah_navigate_cuadre_detail', handleNavigateDetail);
  }, []);

  const [parallelEditingPo, setParallelEditingPo] = useState<string | null>(null);
  const [isWeeksModalOpen, setIsWeeksModalOpen] = useState<boolean>(false);
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState<boolean>(false);
  const [isFaltaCapturaModalOpen, setIsFaltaCapturaModalOpen] = useState<boolean>(false);

  const [loadingAllSupervisors, setLoadingAllSupervisors] = useState<boolean>(false);
  const [supervisorCacheVersion, setSupervisorCacheVersion] = useState<number>(0);
  const [readyOrderKeys, setReadyOrderKeys] = useState<Record<string, boolean>>({});
  const [excludedOrderKeys, setExcludedOrderKeys] = useState<Record<string, boolean>>({});

  const [wipOrdersByLine, setWipOrdersByLine] = useState<
    Partial<Record<LineaCuadreF, WipModuleOrderF[]>>
  >({});

  const loadWipBuscarFdOrders = useCallback(async () => {
    try {
      const res = await fetch(`${WIP_BUSCAR_FD_CSV_URL}&t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const csvText = await res.text();
      if (!csvText || csvText.trim().startsWith('<')) return;
      const parsed = extractWipOrdersByLineF(csvText);
      if (Object.keys(parsed).length > 0) {
        setWipOrdersByLine(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadWipBuscarFdOrders();
  }, [loadWipBuscarFdOrders]);

  const [cuadreFLiveUsers, setCuadreFLiveUsers] = useState<ExtendedProductionPresence[]>(() => {
    try {
      const saved = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, ExtendedProductionPresence>;
        const now = Date.now();
        return Object.values(parsed).filter(
          (p) =>
            p &&
            String(p.module || '').toUpperCase() === 'CUADRE_F' &&
            now - p.updatedAt <= PROD_PRESENCE_RETENTION_MS &&
            now - (p.lastInteractionAt || p.updatedAt) <= PROD_INACTIVITY_THRESHOLD_MS
        );
      }
    } catch {}
    return [];
  });

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [activeFileName, setActiveFileName] = useState<string>('6.1 CUADRE F - SEMANA ACTUAL');
  const [activeFileUrl, setActiveFileUrl] = useState<string>(MASTER_CUADRE_F_SHEET_URL);
  const [isReadOnlyBackup, setIsReadOnlyBackup] = useState<boolean>(false);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);

  const [masterCatalogState, setMasterCatalogState] = useState<MasterCatalogPayload | null>(() => {
    try {
      const raw = localStorage.getItem(MASTER_DB_LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MasterCatalogPayload;
        if (parsed && parsed.contracts) return parsed;
      }
    } catch {}
    return null;
  });
  const masterCatalogRef = useRef<MasterCatalogPayload | null>(masterCatalogState);
  useEffect(() => {
    masterCatalogRef.current = masterCatalogState;
  }, [masterCatalogState]);

  const [weekData, setWeekData] = useState<
    Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>
  >(() => {
    try {
      const raw = localStorage.getItem(`${WEEK_DATA_CACHE_PREFIX_F}active`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return enrichWeekDataWithMasterCatalogF(parsed, masterCatalogRef.current);
        }
      }
    } catch {}
    return {};
  });
  const weekDataRef = useRef(weekData);
  useEffect(() => {
    weekDataRef.current = weekData;
  }, [weekData]);

  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  const supervisorCacheRef = useRef<Record<string, SupervisorSheetDataF>>((() => {
    try {
      const raw = localStorage.getItem(`${SUPERVISOR_CACHE_PREFIX_F}active`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return {};
  })());
  const supervisorReqSeqRef = useRef<number>(0);

  const [supervisorSheet, setSupervisorSheet] = useState<SupervisorSheetDataF | null>(() => {
    const initialTab = SUPERVISOR_TAB_BY_LINE_F['CELDA 1'];
    return supervisorCacheRef.current[`active_${initialTab}`] || null;
  });
  const [loadingSupervisor, setLoadingSupervisor] = useState<boolean>(false);
  const [hideZeroPcRows, setHideZeroPcRows] = useState<boolean>(false);
  const [hiddenOrderIds, setHiddenOrderIds] = useState<Record<string, boolean>>({});
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [pastedScreenshotsMap, setPastedScreenshotsMap] = useState<
    Record<string, ScreenshotItem[]>
  >({});
  const [faltaAlmacenByLine, setFaltaAlmacenByLine] = useState<Record<string, string>>({});

  const [summaryRows, setSummaryRows] = useState<string[][]>([]);
  const [summaryBg, setSummaryBg] = useState<string[][]>([]);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(false);
  const [summarySearchTerm, setSummarySearchTerm] = useState<string>('');
  const [savingSummaryCell, setSavingSummaryCell] = useState<boolean>(false);

  const [selectedRowNumbers, setSelectedRowNumbers] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('below');
  const [insertAnchorRow, setInsertAnchorRow] = useState<number>(2);
  const [isRowActionLoading, setIsRowActionLoading] = useState<boolean>(false);
  const [confirmClearAllArmed, setConfirmClearAllArmed] = useState<boolean>(false);

  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const draftCellsRef = useRef<Record<string, string>>({});
  useEffect(() => {
    draftCellsRef.current = draftCells;
  }, [draftCells]);

  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutationF[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inFlightMutationKeysRef = useRef<Set<string>>(new Set());
  const recentEditsRef = useRef>(new Map());
  const inFlightRowOpsCountRef = useRef<number>(0);
  const lastLocalEditAtRef = useRef<number>(0);

  const [isRestartModalOpen, setIsRestartModalOpen] = useState<boolean>(false);
  const [restartingWeek, setRestartingWeek] = useState<boolean>(false);
  const [deletingClosed, setDeletingClosed] = useState<boolean>(false);
  const [sendingToWip, setSendingToWip] = useState<boolean>(false);

  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [csvTargetSheet, setCsvTargetSheet] = useState<string>('PO_NS FullDye & Apparel');

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const persistWeekCache = useCallback(
    (fileId: string, data: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>) => {
      setTimeout(() => {
        try {
          localStorage.setItem(
            `${WEEK_DATA_CACHE_PREFIX_F}${fileId || 'active'}`,
            JSON.stringify(data)
          );
          notifySharedDataUpdated('CUADRE_F_WEEK', fileId || 'active');
        } catch {}
      }, 0);
    },
    []
  );

  const persistSupervisorCache = useCallback((fileId: string) => {
    setTimeout(() => {
      try {
        const prefix = `${fileId || 'active'}_`;
        const subset: Record<string, SupervisorSheetDataF> = {};
        Object.entries(supervisorCacheRef.current).forEach(([k, v]) => {
          if (k.startsWith(prefix)) subset[k] = v;
        });
        localStorage.setItem(
          `${SUPERVISOR_CACHE_PREFIX_F}${fileId || 'active'}`,
          JSON.stringify(subset)
        );
        notifySharedDataUpdated('CUADRE_F_SUP', fileId || 'active');
      } catch {}
    }, 0);
  }, []);

  // Fusiona los datos recién llegados del servidor respetando cualquier edición local reciente, en vuelo o en cola
  const mergeServerDayWithLocalProtection = useCallback(
    (
      dayKey: DiaSemana,
      serverDayBlocks: Record<string, CuadreFLineBlock>,
      prevDayBlocks?: Record<string, CuadreFLineBlock>
    ): Record<string, CuadreFLineBlock> => {
      const now = Date.now();
      if (!recentEditsRef.current) {
        recentEditsRef.current = new Map();
      }
      // Limpiar ediciones expiradas de recentEditsRef
      recentEditsRef.current.forEach((entry, key) => {
        if (now - entry.ts > RECENT_EDIT_PROTECTION_MS) {
          recentEditsRef.current.delete(key);
        }
      });

      const mergedDay: Record<string, CuadreFLineBlock> = {};
      const catalog = masterCatalogRef.current;

      for (const lineKey of Object.keys(serverDayBlocks)) {
        const serverBlock = serverDayBlocks[lineKey];
        const prevBlock = prevDayBlocks?.[lineKey];
        if (!serverBlock || !Array.isArray(serverBlock.rows)) continue;

        let anyProtected = false;
        const nextRows = serverBlock.rows.map((sRow) => {
          const pRow = prevBlock?.rows?.find((r) => r.rowNumber === sRow.rowNumber);
          const fields: ('orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario')[] = [
            'orden',
            'reportado',
            'rev',
            'fbRev',
            'falditas',
            'comentario',
          ];

          let mergedRow: CuadreFLineRow = { ...sRow };
          let rowProtected = false;

          for (const field of fields) {
            const mutKey = `${dayKey}_${lineKey}_${sRow.rowNumber}_${field}`;
            const isQueued = mutationQueueRef.current.some(
              (m) =>
                m.day === dayKey &&
                m.line === lineKey &&
                m.rowNumber === sRow.rowNumber &&
                m.field === field
            );
            const isInFlight = inFlightMutationKeysRef.current.has(mutKey);
            const hasDraft = draftCellsRef.current[mutKey] !== undefined;
            const recent = recentEditsRef.current.get(mutKey);
            const isRecent = recent && now - recent.ts <= RECENT_EDIT_PROTECTION_MS;

            if (isQueued || isInFlight || hasDraft || isRecent) {
              rowProtected = true;
              anyProtected = true;
              if (hasDraft) {
                const dVal = draftCellsRef.current[mutKey];
                if (field === 'orden') mergedRow.orden = dVal.trim().toUpperCase();
                else if (field === 'comentario') mergedRow.comentario = dVal;
                else mergedRow[field] = parseFloat(dVal) || 0;
              } else if (recent) {
                if (field === 'orden') {
                  mergedRow.orden = recent.value;
                } else if (field === 'comentario') {
                  mergedRow.comentario = recent.value;
                } else {
                  mergedRow[field] = parseFloat(recent.value) || 0;
                }
              } else if (pRow) {
                if (field === 'orden') mergedRow.orden = pRow.orden;
                else if (field === 'comentario') mergedRow.comentario = pRow.comentario;
                else mergedRow[field] = pRow[field];
              }
            }
          }

          if (rowProtected && mergedRow.orden && catalog) {
            const cleanOrd = mergedRow.orden.trim().toUpperCase();
            const cHit = catalog.contracts[cleanOrd];
            if (cHit) {
              if (cHit[0]) mergedRow.estilo = cHit[0];
              if (cHit[1]) mergedRow.color = cHit[1];
              if (Number(cHit[2]) > 0) mergedRow.pide = Number(cHit[2]);
            }
            const existsInMasterPoNs = Boolean(catalog.poNsF && catalog.poNsF[cleanOrd]);
            if (existsInMasterPoNs) {
              const poHit = evaluateMasterPoNsF(
                cleanOrd,
                lineKey as LineaCuadreF,
                mergedRow.comentario,
                catalog
              );
              mergedRow.capturadoEn = poHit.capturadoEn || mergedRow.capturadoEn;
              mergedRow.capturado = poHit.capturado;
            }
            mergedRow.isEmpty = false;
          }

          return mergedRow;
        });

        if (anyProtected) {
          const sumReportado = roundCleanF(
            nextRows.reduce((acc, r) => {
              if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
              return acc + (Number(r.reportado) || 0);
            }, 0)
          );
          const sumPide = roundCleanF(
            nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
          );
          const sumCapturado = roundCleanF(
            nextRows.reduce((acc, r) => {
              const ord = (r.orden || '').trim().toUpperCase();
              if (!ord) return acc;
              const existsInMasterPoNs = Boolean(catalog && catalog.poNsF && catalog.poNsF[ord]);
              if (existsInMasterPoNs) {
                const poHit = evaluateMasterPoNsF(
                  ord,
                  lineKey as LineaCuadreF,
                  r.comentario,
                  catalog
                );
                return acc + poHit.capturadoRealPoNs;
              }
              return acc + (Number(r.capturado) || 0);
            }, 0)
          );
          const sumRev = roundCleanF(
            nextRows.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
          );
          const sumFbRev = roundCleanF(
            nextRows.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
          );
          const sumFalditas = roundCleanF(
            nextRows.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
          );
          mergedDay[lineKey] = {
            ...serverBlock,
            rows: nextRows,
            sumReportado,
            sumPide,
            sumCapturado,
            sumRev,
            sumFbRev,
            sumFalditas,
          };
        } else {
          mergedDay[lineKey] = serverBlock;
        }
      }

      return mergedDay;
    },
    []
  );

  // Presencia alineada al reloj global de 15s (solo una pestaña consulta Supabase en cada corte)
  useEffect(() => {
    if (!authenticatedUser) return;
    const sectionLabel = isModoDigitacionOpen
      ? `Modo Digitación • ${selectedLine}`
      : activeView === 'MODO_CUADRE'
      ? 'Modo Cuadre'
      : activeView === 'DIAS_LINEAS'
      ? `Inicio / Avisos (${selectedDay})`
      : String(activeView);

    publishProductionPresence(authenticatedUser, 'CUADRE_F', selectedDay, sectionLabel);

    return subscribeAlignedSyncTick(15000, () => {
      if (document.hidden) return;
      publishProductionPresence(authenticatedUser, 'CUADRE_F', selectedDay, sectionLabel);
    });
  }, [authenticatedUser, activeView, isModoDigitacionOpen, selectedDay, selectedLine]);

  useEffect(() => {
    const readCachedCuadreFUsers = () => {
      const now = Date.now();
      const mapByUser = new Map<string, ExtendedProductionPresence>();
      try {
        const saved = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
        if (saved) {
          const parsed = JSON.parse(saved) as Record<string, ExtendedProductionPresence>;
          Object.values(parsed).forEach((p) => {
            if (
              p &&
              String(p.module || '').toUpperCase() === 'CUADRE_F' &&
              now - p.updatedAt <= PROD_PRESENCE_RETENTION_MS &&
              now - (p.lastInteractionAt || p.updatedAt) <= PROD_INACTIVITY_THRESHOLD_MS
            ) {
              const u = normalizeProdUser(p.user);
              if (u !== 'OPERADOR') mapByUser.set(u, { ...p, user: u });
            }
          });
        }
      } catch {}
      setCuadreFLiveUsers(
        Array.from(mapByUser.values()).sort((a, b) =>
          getProdUserFullName(a.user).localeCompare(getProdUserFullName(b.user))
        )
      );
    };

    const syncOnlyCuadreFUsers = async (slotTs?: number) => {
      readCachedCuadreFUsers();
      if (document.hidden || !supabase) return;
      if (slotTs !== undefined && !claimSharedSyncSlot('PROD_PRESENCE_READ', slotTs, 12000)) {
        return;
      }

      const now = Date.now();
      const mapByUser = new Map<string, ExtendedProductionPresence>();
      try {
        const saved = localStorage.getItem(PROD_PRESENCE_LOCAL_CACHE);
        if (saved) {
          const parsed = JSON.parse(saved) as Record<string, ExtendedProductionPresence>;
          Object.values(parsed).forEach((p) => {
            if (
              p &&
              now - p.updatedAt <= PROD_PRESENCE_RETENTION_MS &&
              now - (p.lastInteractionAt || p.updatedAt) <= PROD_INACTIVITY_THRESHOLD_MS
            ) {
              const u = normalizeProdUser(p.user);
              if (u !== 'OPERADOR' && String(p.module || '').toUpperCase() === 'CUADRE_F') {
                mapByUser.set(u, { ...p, user: u });
              }
            }
          });
        }

        const { data: presRows } = await supabase
          .from('boombah_announcements')
          .select('id, message, updated_at')
          .like('id', `${PROD_PRESENCE_PREFIX}%`)
          .eq('active', true);

        if (Array.isArray(presRows)) {
          const fullMap: Record<string, ExtendedProductionPresence> = {};
          for (const row of presRows) {
            try {
              const parsed = JSON.parse(row.message) as ExtendedProductionPresence;
              const updatedMs = row.updated_at
                ? new Date(row.updated_at).getTime()
                : parsed.updatedAt;
              if (
                parsed &&
                now - updatedMs <= PROD_PRESENCE_RETENTION_MS &&
                now - (parsed.lastInteractionAt || updatedMs) <= PROD_INACTIVITY_THRESHOLD_MS
              ) {
                const u = normalizeProdUser(parsed.user);
                if (u !== 'OPERADOR') {
                  const key = `${u}__${parsed.tabId || 'default'}`;
                  fullMap[key] = { ...parsed, user: u, updatedAt: updatedMs };
                  if (String(parsed.module || '').toUpperCase() === 'CUADRE_F') {
                    mapByUser.set(u, fullMap[key]);
                  }
                }
              }
            } catch {}
          }
          localStorage.setItem(PROD_PRESENCE_LOCAL_CACHE, JSON.stringify(fullMap));
          notifySharedDataUpdated('PROD_PRESENCE_READ');
        }
      } catch {}

      setCuadreFLiveUsers(
        Array.from(mapByUser.values()).sort((a, b) =>
          getProdUserFullName(a.user).localeCompare(getProdUserFullName(b.user))
        )
      );
    };

    syncOnlyCuadreFUsers();
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.type === 'PRESENCE_PING') {
          readCachedCuadreFUsers();
        } else if (
          ev?.data?.type === 'SHARED_DATA_SYNCED' &&
          ev?.data?.fromTabId !== getCurrentProdTabId()
        ) {
          if (ev.data.channelKey === 'PROD_PRESENCE_READ') {
            readCachedCuadreFUsers();
          } else if (
            ev.data.channelKey === 'CUADRE_F_WEEK' &&
            ev.data.fileId === (selectedFileId || 'active')
          ) {
            try {
              const raw = localStorage.getItem(
                `${WEEK_DATA_CACHE_PREFIX_F}${selectedFileId || 'active'}`
              );
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                  setWeekData(enrichWeekDataWithMasterCatalogF(parsed, masterCatalogRef.current));
                  setLastSync(new Date().toLocaleTimeString());
                }
              }
            } catch {}
          } else if (
            ev.data.channelKey === 'CUADRE_F_SUP' &&
            ev.data.fileId === (selectedFileId || 'active')
          ) {
            try {
              const raw = localStorage.getItem(
                `${SUPERVISOR_CACHE_PREFIX_F}${selectedFileId || 'active'}`
              );
              if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                  supervisorCacheRef.current = { ...supervisorCacheRef.current, ...parsed };
                  setSupervisorCacheVersion((v) => v + 1);
                  const tabName = SUPERVISOR_TAB_BY_LINE_F[selectedLine];
                  const hit = supervisorCacheRef.current[`${selectedFileId || 'active'}_${tabName}`];
                  if (hit) setSupervisorSheet(hit);
                }
              }
            } catch {}
          }
        }
      };
    } catch {}

    const unsubAligned = subscribeAlignedSyncTick(15000, (slotTs) => {
      syncOnlyCuadreFUsers(slotTs);
    });

    return () => {
      unsubAligned();
      if (bc) bc.close();
    };
  }, [selectedFileId, selectedLine]);

  const loadMasterCatalog = useCallback(async (forceRefresh = false) => {
    try {
      const res = await callMasterDbGAS({
        action: 'GET_MASTER_CATALOG',
        forceRefresh: forceRefresh ? 'true' : 'false',
      });
      if (res && res.success && res.contracts) {
        const payload: MasterCatalogPayload = {
          updatedAt: res.updatedAt || Date.now(),
          contracts: res.contracts || {},
          poNsF: res.poNsF || {},
          poNsM: res.poNsM || {},
        };
        masterCatalogRef.current = payload;
        setMasterCatalogState(payload);
        setWeekData((prev) => enrichWeekDataWithMasterCatalogF(prev, payload));
        setTimeout(() => {
          try {
            localStorage.setItem(MASTER_DB_LOCAL_CACHE_KEY, JSON.stringify(payload));
          } catch {}
        }, 0);
      }
    } catch {}
  }, []);

  const openCsvUploadModal = useCallback((preselectedSheet?: string) => {
    if (preselectedSheet) setCsvTargetSheet(preselectedSheet);
    setIsCsvModalOpen(true);
  }, []);

  useEffect(() => {
    loadMasterCatalog(false);
  }, [loadMasterCatalog]);

  const linesData = useMemo(() => weekData[selectedDay] || {}, [weekData, selectedDay]);
  const supervisorTabName = SUPERVISOR_TAB_BY_LINE_F[selectedLine];
  const screenshotKey = useMemo(
    () => `${SCREENSHOT_STORAGE_PREFIX_F}${selectedFileId || 'active'}_${supervisorTabName}`,
    [selectedFileId, supervisorTabName]
  );

  const readyStorageKey = `${MODO_CUADRE_READY_PREFIX_F}${selectedFileId || 'active'}`;
  const excludedStorageKey = `${MODO_CUADRE_EXCLUDED_PREFIX_F}${selectedFileId || 'active'}`;

  useEffect(() => {
    try {
      const savedReady = localStorage.getItem(readyStorageKey);
      setReadyOrderKeys(savedReady ? JSON.parse(savedReady) : {});
      const savedExcl = localStorage.getItem(excludedStorageKey);
      setExcludedOrderKeys(savedExcl ? JSON.parse(savedExcl) : {});
    } catch {
      setReadyOrderKeys({});
      setExcludedOrderKeys({});
    }
  }, [readyStorageKey, excludedStorageKey]);

  const handleToggleReadyOrder = useCallback(
    (orderKey: string) => {
      setReadyOrderKeys((prev) => {
        const next = { ...prev };
        if (next[orderKey]) delete next[orderKey];
        else next[orderKey] = true;
        try {
          localStorage.setItem(readyStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [readyStorageKey]
  );

  const handleToggleExcludedOrder = useCallback(
    (orderKey: string) => {
      setExcludedOrderKeys((prev) => {
        const next = { ...prev };
        if (next[orderKey]) delete next[orderKey];
        else next[orderKey] = true;
        try {
          localStorage.setItem(excludedStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [excludedStorageKey]
  );

  const isOrderExcludedFromReport = useCallback(
    (lineKey: LineaCuadreF, ordenRaw: string) => {
      const clean = ordenRaw.trim().toUpperCase();
      if (!clean) return false;
      return Boolean(excludedOrderKeys[buildModoCuadreOrderKeyF(lineKey, clean)]);
    },
    [excludedOrderKeys]
  );

  const getAlmacenKeyForLine = useCallback(
    (line: LineaCuadreF) => `${ALMACEN_STORAGE_PREFIX_F}${selectedFileId || 'active'}_${line}`,
    [selectedFileId]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(screenshotKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setPastedScreenshotsMap((prev) => ({ ...prev, [screenshotKey]: parsed }));
        }
      }
      const nextAlmacen: Record<string, string> = {};
      LINEAS_CUADRE_F.forEach((l) => {
        const k = getAlmacenKeyForLine(l);
        const v = localStorage.getItem(k);
        if (v !== null) nextAlmacen[k] = v;
      });
      if (Object.keys(nextAlmacen).length > 0) {
        setFaltaAlmacenByLine((prev) => ({ ...prev, ...nextAlmacen }));
      }
    } catch {}
  }, [screenshotKey, getAlmacenKeyForLine]);

  const commitFaltaAlmacenForLine = useCallback(
    async (targetLine: LineaCuadreF, rawVal: string) => {
      const clean = rawVal.trim();
      const k = getAlmacenKeyForLine(targetLine);
      setFaltaAlmacenByLine((prev) => ({ ...prev, [k]: clean }));
      try {
        localStorage.setItem(k, clean);
      } catch {}
      if (isReadOnlyBackup) return;
      try {
        await callCuadreFGAS({
          action: 'UPDATE_SUPERVISOR_ALMACEN',
          fileId: selectedFileId,
          line: targetLine,
          value: clean === '' ? '0' : clean,
        });
      } catch {}
    },
    [getAlmacenKeyForLine, isReadOnlyBackup, selectedFileId]
  );

  const addScreenshotItem = useCallback(
    (dataUrl: string, customLabel?: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const defaultLabel =
          customLabel ||
          (supervisorTabName === 'C1 y C2'
            ? currentList.length === 0
              ? 'CELDA 1'
              : currentList.length === 1
              ? 'CELDA 2'
              : `${selectedLine} #${currentList.length + 1}`
            : `${supervisorTabName} #${currentList.length + 1}`);

        const nextList: ScreenshotItem[] = [
          ...currentList,
          {
            id: `img_${Date.now()}_${Math.round(Math.random() * 10000)}`,
            label: defaultLabel,
            dataUrl,
          },
        ];

        try {
          localStorage.setItem(screenshotKey, JSON.stringify(nextList));
        } catch {
          setNotification({
            type: 'error',
            text: 'Las imágenes superan el límite de caché local, pero se muestran y se imprimen correctamente.',
          });
        }

        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey, supervisorTabName, selectedLine]
  );

  const updateScreenshotLabel = useCallback(
    (itemId: string, newLabel: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const nextList = currentList.map((it) =>
          it.id === itemId ? { ...it, label: newLabel } : it
        );
        try {
          localStorage.setItem(screenshotKey, JSON.stringify(nextList));
        } catch {}
        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey]
  );

  const removeSingleScreenshot = useCallback(
    (itemId: string) => {
      setPastedScreenshotsMap((prev) => {
        const currentList = prev[screenshotKey] || [];
        const nextList = currentList.filter((it) => it.id !== itemId);
        try {
          if (nextList.length === 0) localStorage.removeItem(screenshotKey);
          else localStorage.setItem(screenshotKey, JSON.stringify(nextList));
        } catch {}
        return { ...prev, [screenshotKey]: nextList };
      });
    },
    [screenshotKey]
  );

  const handleClearAllScreenshots = () => {
    setPastedScreenshotsMap((prev) => {
      const next = { ...prev };
      delete next[screenshotKey];
      return next;
    });
    try {
      localStorage.removeItem(screenshotKey);
    } catch {}
  };

  const handlePasteScreenshot = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    let pastedAny = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        const file = items[i].getAsFile();
        if (!file) continue;
        pastedAny = true;
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === 'string') {
            addScreenshotItem(ev.target.result);
            setNotification({
              type: 'success',
              text: `Captura agregada en la Hoja del Supervisor (${supervisorTabName}).`,
            });
          }
        };
        reader.readAsDataURL(file);
      }
    }
    if (pastedAny) e.preventDefault();
  };

  const handleFileUploadScreenshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (typeof ev.target?.result === 'string') addScreenshotItem(ev.target.result);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const loadBootstrap = useCallback(async (targetFileId = '') => {
    try {
      const res = await callCuadreFGAS({ action: 'GET_BOOTSTRAP', fileId: targetFileId });
      if (res && res.success) {
        setActiveFileName(res.activeFileName || '6.1 CUADRE F');
        setActiveFileUrl(res.activeFileUrl || MASTER_CUADRE_F_SHEET_URL);
        setIsReadOnlyBackup(Boolean(res.isReadOnlyBackup));
        if (Array.isArray(res.backups)) setBackups(res.backups);
      }
    } catch {}
  }, []);

  const loadSingleDayData = useCallback(
    async (fileId: string, dayKey: DiaSemana, silent = false) => {
      const hasCached = Object.keys(weekDataRef.current).length > 0;
      if (!silent && !hasCached) setLoadingDay(true);
      try {
        const res = await callCuadreFGAS({ action: 'GET_DAY_DATA', fileId, day: dayKey });
        if (res && res.success && res.lines) {
          if (
            inFlightRowOpsCountRef.current > 0 ||
            inFlightMutationKeysRef.current.size > 0 ||
            mutationQueueRef.current.some((m) => m.day === dayKey)
          ) {
            return;
          }
          const enrichedDay = enrichDayBlocksWithMasterCatalogF(
            res.lines,
            masterCatalogRef.current
          );
          setWeekData((prev) => {
            const safeDay = mergeServerDayWithLocalProtection(
              dayKey,
              enrichedDay,
              prev[dayKey]
            );
            const next = { ...prev, [dayKey]: safeDay };
            persistWeekCache(fileId, next);
            return next;
          });
          setLastSync(new Date().toLocaleTimeString());
        } else if (!silent && !hasCached && res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        if (!silent && !hasCached) setNotification({ type: 'error', text: err.message });
      } finally {
        if (!silent) setLoadingDay(false);
      }
    },
    [persistWeekCache, mergeServerDayWithLocalProtection]
  );

  const loadWeekData = useCallback(
    async (fileId: string, silent = false) => {
      const hasCached = Object.keys(weekDataRef.current).length > 0;
      if (!silent && !hasCached) setLoadingDay(true);
      try {
        const res = await callCuadreFGAS({ action: 'GET_WEEK_DATA', fileId });
        if (res && res.success && res.weekLines) {
          if (
            silent &&
            (Date.now() - lastLocalEditAtRef.current < 10000 ||
              inFlightRowOpsCountRef.current > 0 ||
              inFlightMutationKeysRef.current.size > 0 ||
              mutationQueueRef.current.length > 0)
          ) {
            return;
          }
          const enriched = enrichWeekDataWithMasterCatalogF(
            res.weekLines,
            masterCatalogRef.current
          );
          setWeekData((prev) => {
            const next: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>> = {
              ...prev,
            };
            for (const dayKey of Object.keys(enriched) as DiaSemana[]) {
              const sDay = enriched[dayKey];
              if (sDay) {
                next[dayKey] = mergeServerDayWithLocalProtection(
                  dayKey,
                  sDay,
                  prev[dayKey]
                );
              }
            }
            persistWeekCache(fileId, next);
            return next;
          });
          if (!silent) {
            setSelectedRowNumbers([]);
          }
          setLastSync(new Date().toLocaleTimeString());
        } else if (!silent && !hasCached && res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        if (!silent && !hasCached) setNotification({ type: 'error', text: err.message });
      } finally {
        if (!silent) setLoadingDay(false);
      }
    },
    [persistWeekCache, mergeServerDayWithLocalProtection]
  );

  const loadSupervisorSheet = useCallback(
    async (line: LineaCuadreF, fileId: string, silent = false) => {
      const reqId = ++supervisorReqSeqRef.current;
      const tabName = SUPERVISOR_TAB_BY_LINE_F[line];
      const cacheKey = `${fileId || 'active'}_${tabName}`;
      const cached = supervisorCacheRef.current[cacheKey];

      if (cached) {
        setSupervisorSheet(cached);
        setLoadingSupervisor(false);
      } else if (!silent) {
        setLoadingSupervisor(true);
      }

      try {
        const res = await callCuadreFGAS({ action: 'GET_SUPERVISOR_SHEET', line, fileId });
        if (reqId !== supervisorReqSeqRef.current) return;

        if (res && res.success) {
          const parsedData: SupervisorSheetDataF = {
            sheetName: res.sheetName || tabName,
            faltaAlmacen: Number(res.faltaAlmacen) || 0,
            faltaAlmacenC1: Number(res.faltaAlmacenC1) || 0,
            faltaAlmacenC2: Number(res.faltaAlmacenC2) || 0,
            values: res.values || [],
            backgrounds: res.backgrounds || [],
            fontColors: res.fontColors || [],
            fontWeights: res.fontWeights || [],
            merged: res.merged || [],
          };
          supervisorCacheRef.current[cacheKey] = parsedData;
          persistSupervisorCache(fileId);
          setSupervisorCacheVersion((v) => v + 1);
          setSupervisorSheet(parsedData);

          if (!silent && !cached) setHiddenOrderIds({});
        } else if (!silent && !cached) {
          setSupervisorSheet(null);
        }
      } catch {
        if (reqId === supervisorReqSeqRef.current && !silent && !cached) {
          setSupervisorSheet(null);
        }
      } finally {
        if (reqId === supervisorReqSeqRef.current) {
          setLoadingSupervisor(false);
        }
      }
    },
    [persistSupervisorCache]
  );

  const loadAllSupervisorSheetsForCuadre = useCallback(
    async (fileId: string, forceRefresh = false) => {
      const representativeLines: LineaCuadreF[] = ['CELDA 1', 'C3', 'C4', 'P1', 'P2', 'H'];
      setLoadingAllSupervisors(true);
      try {
        await Promise.all(
          representativeLines.map(async (lineKey) => {
            const tabName = SUPERVISOR_TAB_BY_LINE_F[lineKey];
            const cacheKey = `${fileId || 'active'}_${tabName}`;
            if (!forceRefresh && supervisorCacheRef.current[cacheKey]) return;
            try {
              const res = await callCuadreFGAS({
                action: 'GET_SUPERVISOR_SHEET',
                line: lineKey,
                fileId,
              });
              if (res && res.success) {
                supervisorCacheRef.current[cacheKey] = {
                  sheetName: res.sheetName || tabName,
                  faltaAlmacen: Number(res.faltaAlmacen) || 0,
                  faltaAlmacenC1: Number(res.faltaAlmacenC1) || 0,
                  faltaAlmacenC2: Number(res.faltaAlmacenC2) || 0,
                  values: res.values || [],
                  backgrounds: res.backgrounds || [],
                  fontColors: res.fontColors || [],
                  fontWeights: res.fontWeights || [],
                  merged: res.merged || [],
                };
              }
            } catch {}
          })
        );
        persistSupervisorCache(fileId);
        setSupervisorCacheVersion((v) => v + 1);
      } finally {
        setLoadingAllSupervisors(false);
      }
    },
    [persistSupervisorCache]
  );

  const handleSyncAndRefreshSupervisor = useCallback(
    async (targetLine: LineaCuadreF = selectedLine) => {
      setLoadingSupervisor(true);
      try {
        await loadMasterCatalog(true);
        try {
          await callCuadreFGAS({
            action: 'SYNC_MASTER_TABLES',
            syncLocalTabs: selectedFileId === '' ? 'true' : 'false',
          });
        } catch {}
        supervisorCacheRef.current = {};
        try {
          localStorage.removeItem(`${SUPERVISOR_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
        } catch {}
        await Promise.all([
          loadWipBuscarFdOrders(),
          loadWeekData(selectedFileId, true),
          loadSupervisorSheet(targetLine, selectedFileId, false),
        ]);
      } finally {
        setLoadingSupervisor(false);
      }
    },
    [
      selectedLine,
      selectedFileId,
      loadMasterCatalog,
      loadWipBuscarFdOrders,
      loadWeekData,
      loadSupervisorSheet,
    ]
  );

  useEffect(() => {
    const onGlobalDbUpdated = () => {
      handleSyncAndRefreshSupervisor(selectedLine);
    };
    window.addEventListener('boombah_master_db_updated', onGlobalDbUpdated);
    return () => {
      window.removeEventListener('boombah_master_db_updated', onGlobalDbUpdated);
    };
  }, [handleSyncAndRefreshSupervisor, selectedLine]);

  const loadSummaryTab = useCallback(
    async (sheetName: string, fileId: string, silent = false) => {
      if (!silent) {
        setLoadingSummary(true);
        setSummarySearchTerm('');
      }
      try {
        const res = await callCuadreFGAS({ action: 'GET_TAB_DATA', sheetName, fileId });
        if (res && res.success) {
          setSummaryRows(res.rows || []);
          setSummaryBg(res.backgrounds || []);
          setLastSync(new Date().toLocaleTimeString());
        } else if (!silent && res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        if (!silent) setNotification({ type: 'error', text: err.message });
      } finally {
        if (!silent) setLoadingSummary(false);
      }
    },
    []
  );

  const commitSummaryCellChange = useCallback(
    async (rIdx: number, cIdx: number, rawInputValue: string) => {
      if (isReadOnlyBackup || activeView !== 'IMPORTE DE META') return;

      const currentVal = String(summaryRows[rIdx]?.[cIdx] ?? '').trim();
      const cleanVal = rawInputValue.trim();
      if (cleanVal === currentVal) return;

      setSummaryRows((prev) =>
        prev.map((row, idx) =>
          idx === rIdx ? row.map((cell, col) => (col === cIdx ? cleanVal : cell)) : row
        )
      );

      setSavingSummaryCell(true);
      try {
        const res = await callCuadreFGAS({
          action: 'UPDATE_TAB_CELL',
          fileId: selectedFileId,
          sheetName: activeView,
          rowNumber: String(rIdx + 1),
          colNumber: String(cIdx + 1),
          value: cleanVal,
        });

        if (res && res.success && Array.isArray(res.rows)) {
          setSummaryRows(res.rows);
          if (Array.isArray(res.backgrounds)) setSummaryBg(res.backgrounds);
          setLastSync(new Date().toLocaleTimeString());
          supervisorCacheRef.current = {};
          logProductionActivity({
            user: authenticatedUser,
            module: 'CUADRE_F',
            action: 'EDICION_META',
            details: `Importe de Meta fila #${rIdx + 1}: ${cleanVal}`,
          });
        } else if (res?.error) {
          setNotification({ type: 'error', text: res.error });
          await loadSummaryTab(activeView, selectedFileId, true);
        }
      } catch (err: any) {
        setNotification({ type: 'error', text: 'Error al guardar meta: ' + err.message });
      } finally {
        setSavingSummaryCell(false);
      }
    },
    [isReadOnlyBackup, activeView, summaryRows, selectedFileId, loadSummaryTab, authenticatedUser]
  );

  useEffect(() => {
    try {
      const rawWeek = localStorage.getItem(`${WEEK_DATA_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
      if (rawWeek) {
        const parsed = JSON.parse(rawWeek);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          setWeekData(enrichWeekDataWithMasterCatalogF(parsed, masterCatalogRef.current));
        }
      } else if (selectedFileId !== '') {
        setWeekData({});
      }

      const rawSup = localStorage.getItem(`${SUPERVISOR_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
      if (rawSup) {
        const parsedSup = JSON.parse(rawSup);
        if (parsedSup && typeof parsedSup === 'object' && !Array.isArray(parsedSup)) {
          supervisorCacheRef.current = { ...supervisorCacheRef.current, ...parsedSup };
        }
      }
    } catch {}

    const t = setTimeout(() => {
      loadBootstrap(selectedFileId);
    }, 350);
    return () => clearTimeout(t);
  }, [loadBootstrap, selectedFileId]);

  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
    if (activeView === 'DIAS_LINEAS') {
      loadSingleDayData(selectedFileId, selectedDay, false);
      const t = setTimeout(() => {
        loadWeekData(selectedFileId, true);
        loadAllSupervisorSheetsForCuadre(selectedFileId, false);
      }, 600);
      return () => clearTimeout(t);
    } else if (activeView === 'MODO_CUADRE') {
      loadWeekData(selectedFileId, false);
      loadAllSupervisorSheetsForCuadre(selectedFileId, false);
    } else {
      loadSummaryTab(activeView, selectedFileId, false);
    }
  }, [
    activeView,
    selectedFileId,
    loadSingleDayData,
    loadWeekData,
    loadSummaryTab,
    loadAllSupervisorSheetsForCuadre,
  ]);

  useEffect(() => {
    if (activeView === 'DIAS_LINEAS' && pendingSyncCount === 0 && Object.keys(draftCells).length === 0) {
      loadSingleDayData(selectedFileId, selectedDay, true);
    }
  }, [activeView, selectedDay, selectedFileId, pendingSyncCount, draftCells, loadSingleDayData]);

  useEffect(() => {
    if (activeView === 'DIAS_LINEAS') {
      loadSupervisorSheet(selectedLine, selectedFileId, false);
    }
  }, [activeView, selectedLine, selectedFileId, loadSupervisorSheet]);

  // Sincronización programada al reloj global (:00 y :30) con candado maestro entre pestañas
  useEffect(() => {
    return subscribeAlignedSyncTick(30000, (slotTs) => {
      if (document.hidden || isModoDigitacionOpen) return;
      if (Date.now() - lastLocalEditAtRef.current < 10000) return;
      if (pendingSyncCount > 0 || isRowActionLoading || inFlightRowOpsCountRef.current > 0 || savingSummaryCell) return;
      if (Object.keys(draftCells).length > 0) return;

      const lockChannel = `CUADRE_F_WEEK_${selectedFileId || 'active'}`;
      if (!claimSharedSyncSlot(lockChannel, slotTs, 25000)) return;

      if (activeView === 'DIAS_LINEAS') {
        loadWeekData(selectedFileId, true);
        if (isSupervisorModalOpen) {
          loadSupervisorSheet(selectedLine, selectedFileId, true);
        }
      } else if (activeView === 'MODO_CUADRE') {
        loadWeekData(selectedFileId, true);
        loadAllSupervisorSheetsForCuadre(selectedFileId, true);
      }
    });
  }, [
    activeView,
    isModoDigitacionOpen,
    isSupervisorModalOpen,
    selectedFileId,
    selectedLine,
    pendingSyncCount,
    isRowActionLoading,
    savingSummaryCell,
    draftCells,
    loadWeekData,
    loadSupervisorSheet,
    loadAllSupervisorSheetsForCuadre,
  ]);

  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
  }, [selectedDay, selectedLine]);

  useEffect(() => {
    if (!confirmClearAllArmed) return;
    const timer = setTimeout(() => setConfirmClearAllArmed(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClearAllArmed]);

  const processMutationQueue = useCallback(async () => {
    if (isProcessingQueueRef.current) return;
    isProcessingQueueRef.current = true;

    while (mutationQueueRef.current.length > 0) {
      const task = mutationQueueRef.current.shift();
      setPendingSyncCount(mutationQueueRef.current.length + 1);
      if (!task) continue;

      const mutKey = `${task.day}_${task.line}_${task.rowNumber}_${task.field}`;
      inFlightMutationKeysRef.current.add(mutKey);
      lastLocalEditAtRef.current = Date.now();

      try {
        const res = await callCuadreFGAS({
          action: 'UPDATE_CELL',
          fileId: task.fileId,
          day: task.day,
          line: task.line,
          rowNumber: String(task.rowNumber),
          field: task.field,
          value: task.value,
        });

        const hasNewerQueuedEdit = mutationQueueRef.current.some(
          (m) =>
            m.day === task.day &&
            m.line === task.line &&
            m.rowNumber === task.rowNumber &&
            m.field === task.field
        );

        if (res && res.success && res.row && !hasNewerQueuedEdit) {
          setWeekData((prev) => {
            const dayBlocks = prev[task.day] || {};
            const currentBlock = dayBlocks[task.line];
            if (!currentBlock) return prev;
            const catalog = masterCatalogRef.current;

            const nextRows = currentBlock.rows.map((r) => {
              if (r.rowNumber !== task.rowNumber) return r;
              const merged = { ...r, ...res.row, isEmpty: false };

              // Blindaje: nunca permitir que una respuesta atrasada borre un PO o campo recién escrito
              if (task.field === 'orden') {
                merged.orden =
                  task.value !== '' && !String(res.row.orden || '').trim()
                    ? task.value
                    : task.value;
              } else if (task.field === 'comentario') {
                merged.comentario = task.value;
              } else if (task.field === 'reportado') {
                merged.reportado = parseFloat(task.value) || 0;
              } else if (task.field === 'rev') {
                merged.rev = parseFloat(task.value) || 0;
              } else if (task.field === 'fbRev') {
                merged.fbRev = parseFloat(task.value) || 0;
              } else if (task.field === 'falditas') {
                merged.falditas = parseFloat(task.value) || 0;
              }

              // Blindaje extra: si el servidor devolvió orden vacío en otro campo, preservar el PO local
              if (!merged.orden && r.orden) {
                merged.orden = r.orden;
              }

              const cleanOrd = (merged.orden || '').trim().toUpperCase();
              if (cleanOrd && catalog) {
                const cHit = catalog.contracts[cleanOrd];
                if (cHit) {
                  if (cHit[0]) merged.estilo = cHit[0];
                  if (cHit[1]) merged.color = cHit[1];
                  if (Number(cHit[2]) > 0) merged.pide = Number(cHit[2]);
                }
                const existsInMasterPoNs = Boolean(catalog.poNsF && catalog.poNsF[cleanOrd]);
                if (existsInMasterPoNs) {
                  const poHit = evaluateMasterPoNsF(cleanOrd, task.line, merged.comentario, catalog);
                  merged.capturadoEn = poHit.capturadoEn || merged.capturadoEn;
                  merged.capturado = poHit.capturado;
                }
              }
              return merged;
            });

            const sumReportado = roundCleanF(
              nextRows.reduce((acc, r) => {
                if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
                return acc + (Number(r.reportado) || 0);
              }, 0)
            );
            const sumPide = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
            );
            const sumCapturado = roundCleanF(
              nextRows.reduce((acc, r) => {
                const ord = (r.orden || '').trim().toUpperCase();
                if (!ord) return acc;
                const existsInMasterPoNs = Boolean(catalog && catalog.poNsF && catalog.poNsF[ord]);
                if (existsInMasterPoNs) {
                  const poHit = evaluateMasterPoNsF(ord, task.line, r.comentario, catalog);
                  return acc + poHit.capturadoRealPoNs;
                }
                return acc + (Number(r.capturado) || 0);
              }, 0)
            );
            const sumRev = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
            );
            const sumFbRev = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
            );
            const sumFalditas = roundCleanF(
              nextRows.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
            );
            const nextState = {
              ...prev,
              [task.day]: {
                ...dayBlocks,
                [task.line]: {
                  ...currentBlock,
                  rows: nextRows,
                  sumReportado,
                  sumPide,
                  sumCapturado,
                  sumRev,
                  sumFbRev,
                  sumFalditas,
                },
              },
            };
            persistWeekCache(task.fileId, nextState);
            return nextState;
          });
          setLastSync(new Date().toLocaleTimeString());
          loadSupervisorSheet(task.line, task.fileId, true);
        } else if (res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        setNotification({
          type: 'error',
          text: 'Error al sincronizar fila #' + task.rowNumber + ': ' + err.message,
        });
      } finally {
        inFlightMutationKeysRef.current.delete(mutKey);
        lastLocalEditAtRef.current = Date.now();
      }
    }

    isProcessingQueueRef.current = false;
    setPendingSyncCount(0);
  }, [loadSupervisorSheet, persistWeekCache]);

  const commitCellChange = useCallback(
    (
      row: CuadreFLineRow,
      field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario',
      rawInputValue: string,
      targetLine: LineaCuadreF = selectedLine,
      targetDay: DiaSemana = selectedDay
    ) => {
      if (isReadOnlyBackup) return;

      const cleanVal =
        field === 'orden' ? rawInputValue.trim().toUpperCase() : rawInputValue.trim();

      if (field === 'orden' && cleanVal === row.orden) return;
      if (field === 'comentario' && cleanVal === row.comentario) return;
      if (
        field === 'reportado' ||
        field === 'rev' ||
        field === 'fbRev' ||
        field === 'falditas'
      ) {
        const numNew = cleanVal === '' ? 0 : parseFloat(cleanVal) || 0;
        const prevVal = Number(row[field]) || 0;
        if (numNew === prevVal && !(cleanVal === '' && prevVal !== 0)) return;
      }

      const editKey = `${targetDay}_${targetLine}_${row.rowNumber}_${field}`;
      if (!recentEditsRef.current) {
        recentEditsRef.current = new Map();
      }
      recentEditsRef.current.set(editKey, { value: cleanVal, ts: Date.now() });
      lastLocalEditAtRef.current = Date.now();
      const catalog = masterCatalogRef.current;

      setWeekData((prev) => {
        const dayBlocks = prev[targetDay] || {};
        const currentBlock = dayBlocks[targetLine];
        if (!currentBlock) return prev;
        const nextRows = currentBlock.rows.map((r) => {
          if (r.rowNumber !== row.rowNumber) return r;
          const updatedOrden = field === 'orden' ? cleanVal : r.orden;
          const updatedRep =
            field === 'reportado'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.reportado;
          const updatedRev =
            field === 'rev'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.rev;
          const updatedFbRev =
            field === 'fbRev'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.fbRev;
          const updatedFalditas =
            field === 'falditas'
              ? cleanVal === ''
                ? 0
                : parseFloat(cleanVal) || 0
              : r.falditas;
          const updatedCom = field === 'comentario' ? cleanVal : r.comentario;

          let instantEstilo = r.estilo;
          let instantColor = r.color;
          let instantPide = r.pide;
          let instantCapEn = r.capturadoEn;
          let instantCap = r.capturado;

          if (field === 'orden') {
            if (updatedOrden === '') {
              instantEstilo = '';
              instantColor = '';
              instantPide = 0;
              instantCapEn = '';
              instantCap = 0;
            } else if (catalog) {
              const cHit = catalog.contracts[updatedOrden];
              if (cHit) {
                instantEstilo = cHit[0] || '';
                instantColor = cHit[1] || '';
                instantPide = Number(cHit[2]) || 0;
              }
              const poHit = evaluateMasterPoNsF(updatedOrden, targetLine, updatedCom, catalog);
              instantCapEn = poHit.capturadoEn;
              instantCap = poHit.capturado;
            }
          } else if (field === 'comentario' && updatedOrden !== '' && catalog) {
            const poHit = evaluateMasterPoNsF(updatedOrden, targetLine, updatedCom, catalog);
            instantCapEn = poHit.capturadoEn || instantCapEn;
            instantCap = poHit.capturado;
          }

          return {
            ...r,
            orden: updatedOrden,
            estilo: instantEstilo,
            color: instantColor,
            pide: instantPide,
            capturadoEn: instantCapEn,
            capturado: instantCap,
            reportado: updatedRep,
            rev: updatedRev,
            fbRev: updatedFbRev,
            falditas: updatedFalditas,
            comentario: updatedCom,
            isEmpty:
              updatedOrden === '' &&
              updatedRep === 0 &&
              instantPide === 0 &&
              instantCap === 0 &&
              updatedRev === 0 &&
              updatedFbRev === 0 &&
              updatedFalditas === 0 &&
              updatedCom === '',
          };
        });

        const sumReportado = roundCleanF(
          nextRows.reduce((acc, r) => {
            if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
            return acc + (Number(r.reportado) || 0);
          }, 0)
        );
        const sumPide = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
        );
        const sumCapturado = roundCleanF(
          nextRows.reduce((acc, r) => {
            const ord = (r.orden || '').trim().toUpperCase();
            if (!ord) return acc;
            const existsInMasterPoNs = Boolean(catalog && catalog.poNsF && catalog.poNsF[ord]);
            if (existsInMasterPoNs) {
              const poHit = evaluateMasterPoNsF(ord, targetLine, r.comentario, catalog);
              return acc + poHit.capturadoRealPoNs;
            }
            return acc + (Number(r.capturado) || 0);
          }, 0)
        );
        const sumRev = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
        );
        const sumFbRev = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
        );
        const sumFalditas = roundCleanF(
          nextRows.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
        );

        const nextState = {
          ...prev,
          [targetDay]: {
            ...dayBlocks,
            [targetLine]: {
              ...currentBlock,
              rows: nextRows,
              sumReportado,
              sumPide,
              sumCapturado,
              sumRev,
              sumFbRev,
              sumFalditas,
            },
          },
        };
        persistWeekCache(selectedFileId, nextState);
        return nextState;
      });

      mutationQueueRef.current = mutationQueueRef.current.filter(
        (m) =>
          !(
            m.day === targetDay &&
            m.line === targetLine &&
            m.rowNumber === row.rowNumber &&
            m.field === field
          )
      );
      mutationQueueRef.current.push({
        fileId: selectedFileId,
        day: targetDay,
        line: targetLine,
        rowNumber: row.rowNumber,
        field,
        value: cleanVal,
      });

      setPendingSyncCount(mutationQueueRef.current.length + (isProcessingQueueRef.current ? 1 : 0));
      processMutationQueue();
    },
    [isReadOnlyBackup, selectedLine, selectedDay, selectedFileId, processMutationQueue, persistWeekCache]
  );

  const handleInsertRows = useCallback(
    async (
      anchorRowNumber: number,
      position: 'above' | 'below',
      countToInsert: number
    ) => {
      if (isReadOnlyBackup) return;
      lastLocalEditAtRef.current = Date.now();
      const safeCount = Math.max(1, Math.min(50, Number(countToInsert) || 1));
      const targetStartRow =
        position === 'below'
          ? Math.max(2, anchorRowNumber + 1)
          : Math.max(2, anchorRowNumber);

      setWeekData((prev) => {
        const dayBlocks = prev[selectedDay] || {};
        const currentBlock = dayBlocks[selectedLine];
        if (!currentBlock) return prev;

        const existingRows = currentBlock.rows;
        const insertIdx = existingRows.findIndex((r) => r.rowNumber >= targetStartRow);
        const actualIdx = insertIdx === -1 ? existingRows.length : insertIdx;

        const blankRows: CuadreFLineRow[] = Array.from({ length: safeCount }, (_, i) => ({
          rowNumber: targetStartRow + i,
          orden: '',
          estilo: '',
          color: '',
          pide: 0,
          capturadoEn: '',
          capturado: 0,
          reportado: 0,
          rev: 0,
          fbRev: 0,
          falditas: 0,
          comentario: '',
          isEmpty: true,
        }));

        const before = existingRows.slice(0, actualIdx);
        const after = existingRows.slice(actualIdx).map((r) => ({
          ...r,
          rowNumber: r.rowNumber + safeCount,
        }));

        const mergedRows = [...before, ...blankRows, ...after];
        const nextState = {
          ...prev,
          [selectedDay]: {
            ...dayBlocks,
            [selectedLine]: {
              ...currentBlock,
              rows: mergedRows,
            },
          },
        };
        persistWeekCache(selectedFileId, nextState);
        return nextState;
      });

      setDraftCells((prev) => {
        const prefix = `${selectedDay}_${selectedLine}_`;
        const next: Record<string, string> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (!k.startsWith(prefix)) {
            next[k] = v;
            return;
          }
          const rest = k.slice(prefix.length);
          const sepIdx = rest.indexOf('_');
          const rNum = parseInt(rest.slice(0, sepIdx), 10);
          const fieldPart = rest.slice(sepIdx + 1);
          if (!isNaN(rNum) && rNum >= targetStartRow) {
            next[`${prefix}${rNum + safeCount}_${fieldPart}`] = v;
          } else {
            next[k] = v;
          }
        });
        return next;
      });

      setSelectedRowNumbers([]);
      setNotification(null);
      inFlightRowOpsCountRef.current += 1;
      setIsRowActionLoading(true);

      try {
        const res = await callCuadreFGAS({
          action: 'INSERT_ROWS',
          fileId: selectedFileId,
          day: selectedDay,
          line: selectedLine,
          atRow: String(targetStartRow),
          count: String(safeCount),
        });

        if (res && res.success && res.lines) {
          if (inFlightRowOpsCountRef.current === 1) {
            setWeekData((prev) => {
              const next = enrichWeekDataWithMasterCatalogF(
                { ...prev, [selectedDay]: res.lines },
                masterCatalogRef.current
              );
              persistWeekCache(selectedFileId, next);
              return next;
            });
          }
          setLastSync(new Date().toLocaleTimeString());
          loadSupervisorSheet(selectedLine, selectedFileId, true);
        } else if (res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        setNotification({ type: 'error', text: err.message });
      } finally {
        inFlightRowOpsCountRef.current = Math.max(0, inFlightRowOpsCountRef.current - 1);
        lastLocalEditAtRef.current = Date.now();
        if (inFlightRowOpsCountRef.current === 0) {
          setIsRowActionLoading(false);
        }
      }
    },
    [isReadOnlyBackup, selectedDay, selectedLine, selectedFileId, persistWeekCache, loadSupervisorSheet]
  );

  const handleDeleteRows = useCallback(
    async (rowsToRemove: number[]) => {
      if (isReadOnlyBackup || rowsToRemove.length === 0) return;
      lastLocalEditAtRef.current = Date.now();
      const removeSet = new Set(rowsToRemove);
      const sortedRemoved = Array.from(removeSet).sort((a, b) => a - b);

      setWeekData((prev) => {
        const dayBlocks = prev[selectedDay] || {};
        const currentBlock = dayBlocks[selectedLine];
        if (!currentBlock) return prev;
        const catalog = masterCatalogRef.current;

        const remaining = currentBlock.rows
          .filter((r) => !removeSet.has(r.rowNumber))
          .map((r) => {
            const shiftedCount = sortedRemoved.filter((rem) => rem < r.rowNumber).length;
            return shiftedCount > 0 ? { ...r, rowNumber: r.rowNumber - shiftedCount } : r;
          });

        const sumReportado = roundCleanF(
          remaining.reduce((acc, r) => {
            if (parsePriorWeekCaptureF(r.comentario).isPrior) return acc;
            return acc + (Number(r.reportado) || 0);
          }, 0)
        );
        const sumPide = roundCleanF(
          remaining.reduce((acc, r) => acc + (Number(r.pide) || 0), 0)
        );
        const sumCapturado = roundCleanF(
          remaining.reduce((acc, r) => {
            const ord = (r.orden || '').trim().toUpperCase();
            if (!ord) return acc;
            const existsInMasterPoNs = Boolean(catalog && catalog.poNsF && catalog.poNsF[ord]);
            if (existsInMasterPoNs) {
              const poHit = evaluateMasterPoNsF(ord, selectedLine, r.comentario, catalog);
              return acc + poHit.capturadoRealPoNs;
            }
            return acc + (Number(r.capturado) || 0);
          }, 0)
        );
        const sumRev = roundCleanF(
          remaining.reduce((acc, r) => acc + (Number(r.rev) || 0), 0)
        );
        const sumFbRev = roundCleanF(
          remaining.reduce((acc, r) => acc + (Number(r.fbRev) || 0), 0)
        );
        const sumFalditas = roundCleanF(
          remaining.reduce((acc, r) => acc + (Number(r.falditas) || 0), 0)
        );

        const nextState = {
          ...prev,
          [selectedDay]: {
            ...dayBlocks,
            [selectedLine]: {
              ...currentBlock,
              rows: remaining,
              sumReportado,
              sumPide,
              sumCapturado,
              sumRev,
              sumFbRev,
              sumFalditas,
            },
          },
        };
        persistWeekCache(selectedFileId, nextState);
        return nextState;
      });

      setDraftCells((prev) => {
        const prefix = `${selectedDay}_${selectedLine}_`;
        const next: Record<string, string> = {};
        Object.entries(prev).forEach(([k, v]) => {
          if (!k.startsWith(prefix)) {
            next[k] = v;
            return;
          }
          const rest = k.slice(prefix.length);
          const sepIdx = rest.indexOf('_');
          const rNum = parseInt(rest.slice(0, sepIdx), 10);
          const fieldPart = rest.slice(sepIdx + 1);
          if (!isNaN(rNum)) {
            if (removeSet.has(rNum)) return;
            const shiftedCount = sortedRemoved.filter((rem) => rem < rNum).length;
            next[`${prefix}${rNum - shiftedCount}_${fieldPart}`] = v;
          } else {
            next[k] = v;
          }
        });
        return next;
      });

      setSelectedRowNumbers([]);
      setNotification(null);
      inFlightRowOpsCountRef.current += 1;
      setIsRowActionLoading(true);

      try {
        const res = await callCuadreFGAS({
          action: 'DELETE_ROWS',
          fileId: selectedFileId,
          day: selectedDay,
          line: selectedLine,
          rows: sortedRemoved.join(','),
        });

        if (res && res.success && res.lines) {
          if (inFlightRowOpsCountRef.current === 1) {
            setWeekData((prev) => {
              const next = enrichWeekDataWithMasterCatalogF(
                { ...prev, [selectedDay]: res.lines },
                masterCatalogRef.current
              );
              persistWeekCache(selectedFileId, next);
              return next;
            });
          }
          setLastSync(new Date().toLocaleTimeString());
          loadSupervisorSheet(selectedLine, selectedFileId, true);
        } else if (res?.error) {
          setNotification({ type: 'error', text: res.error });
        }
      } catch (err: any) {
        setNotification({ type: 'error', text: err.message });
      } finally {
        inFlightRowOpsCountRef.current = Math.max(0, inFlightRowOpsCountRef.current - 1);
        lastLocalEditAtRef.current = Date.now();
        if (inFlightRowOpsCountRef.current === 0) {
          setIsRowActionLoading(false);
        }
      }
    },
    [isReadOnlyBackup, selectedDay, selectedLine, selectedFileId, persistWeekCache, loadSupervisorSheet]
  );

  const handleClearAllInLine = async () => {
    if (isReadOnlyBackup || isRowActionLoading) return;
    const block = linesData[selectedLine];
    if (!block) return;

    const allRowNumbers = block.rows
      .filter((r) => !r.isEmpty || r.orden !== '' || r.reportado !== 0 || r.comentario !== '')
      .map((r) => r.rowNumber);

    if (allRowNumbers.length === 0) {
      setConfirmClearAllArmed(false);
      setNotification({
        type: 'error',
        text: `La línea ${selectedLine} (${selectedDay}) ya está vacía.`,
      });
      return;
    }

    if (!confirmClearAllArmed) {
      setConfirmClearAllArmed(true);
      return;
    }

    setConfirmClearAllArmed(false);
    await handleDeleteRows(allRowNumbers);
  };

  const handleRestartWeek = async () => {
    setRestartingWeek(true);
    setNotification(null);
    try {
      const res = await callCuadreFGAS({ action: 'RESTART_WEEK' });
      if (res && res.success) {
        // Vaciar CAPTURA, PO_NS FullDye & Apparel y PO_NS Mochilas en Base de Datos Maestra
        await Promise.allSettled([
          callMasterDbGAS({ action: 'CLEAR_SHEET_DATA', sheetName: 'CAPTURA' }),
          callMasterDbGAS({ action: 'CLEAR_SHEET_DATA', sheetName: 'PO_NS FullDye & Apparel' }),
          callMasterDbGAS({ action: 'CLEAR_SHEET_DATA', sheetName: 'PO_NS Mochilas' }),
        ]);

        // Sincronizar pestañas locales de Cuadre F y Cuadre M ya vacías
        await Promise.allSettled([
          callCuadreFGAS({ action: 'SYNC_MASTER_TABLES', syncLocalTabs: 'true' }),
          fetch(`${CUADRE_M_APPS_SCRIPT_URL}?action=SYNC_MASTER_TABLES&syncLocalTabs=true`, {
            method: 'GET',
            cache: 'no-store',
          }),
        ]);

        setIsRestartModalOpen(false);
        recentEditsRef.current?.clear();
        supervisorCacheRef.current = {};
        try {
          localStorage.removeItem(`${WEEK_DATA_CACHE_PREFIX_F}active`);
          localStorage.removeItem(`${SUPERVISOR_CACHE_PREFIX_F}active`);
          localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY);
          localStorage.removeItem(MASTER_DB_LOCAL_CACHE_KEY_M);
        } catch {}

        window.dispatchEvent(
          new CustomEvent('boombah_master_db_updated', {
            detail: {
              uploadedSheet: 'CAPTURA',
              message: 'CAPTURA y PO_NS vaciados por reinicio de semana.',
            },
          })
        );

        logProductionActivity({
          user: authenticatedUser,
          module: 'CUADRE_F',
          action: 'REINICIO_SEMANA',
          details: 'Semana reiniciada (CAPTURA y PO_NS vaciados en DB Maestra)',
        });

        if (Array.isArray(res.backups)) setBackups(res.backups);
        else await loadBootstrap('');
        setSelectedFileId('');
        await loadMasterCatalog(true);
        await loadWeekData('', false);
        setNotification({
          type: 'success',
          text:
            (res.message || 'Semana reiniciada y backup creado con éxito.') +
            ' (CAPTURA y PO_NS vaciados en DB Maestra).',
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo reiniciar la semana.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setRestartingWeek(false);
    }
  };

  const handleDeleteClosedContracts = async () => {
    if (isReadOnlyBackup) return;
    setDeletingClosed(true);
    setNotification(null);
    try {
      const res = await callMasterDbGAS({ action: 'DELETE_CLOSED_CONTRACTS' });
      if (res && res.success) {
        setNotification({
          type: 'success',
          text: res.message || 'Contratos cerrados (CE) eliminados.',
        });
        await loadMasterCatalog(true);
        await loadWeekData(selectedFileId, false);
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'Error al borrar contratos cerrados.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setDeletingClosed(false);
    }
  };

  const handleSendPendingZeroToWip = async () => {
    if (sendingToWip) return;
    setSendingToWip(true);
    setNotification(null);
    try {
      const res = await callCuadreFGAS({
        action: 'SEND_TO_WIP',
        fileId: selectedFileId,
      });
      if (res && res.success) {
        logProductionActivity({
          user: authenticatedUser,
          module: 'WIP',
          action: 'ENVIO_WIP',
          details: 'Órdenes en 0 enviadas al WIP (BUSCAR FD)',
        });
        setNotification({
          type: 'success',
          text: res.message || 'Órdenes en 0 enviadas al WIP (BUSCAR FD).',
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron enviar las órdenes pendientes al WIP.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setSendingToWip(false);
    }
  };

  const parsedSupervisor = useMemo(
    () =>
      computeParsedSupervisorF({
        supervisorSheet,
        selectedLine,
        selectedFileId,
        weekData,
        draftCells,
        faltaAlmacenByLine,
        getAlmacenKeyForLine,
        isOrderExcludedFromReport,
        wipOrdersByLine,
      }),
    [
      supervisorSheet,
      selectedLine,
      selectedFileId,
      weekData,
      draftCells,
      faltaAlmacenByLine,
      getAlmacenKeyForLine,
      isOrderExcludedFromReport,
      wipOrdersByLine,
    ]
  );

  const visibleC1Orders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.c1Orders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const visibleC2Orders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.c2Orders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const visibleSingleOrders = useMemo(() => {
    if (!parsedSupervisor) return [];
    return parsedSupervisor.singleOrders.filter((r) => {
      if (hideZeroPcRows && r.isPcZero) return false;
      if (hiddenOrderIds[r.id]) return false;
      return true;
    });
  }, [parsedSupervisor, hideZeroPcRows, hiddenOrderIds]);

  const totalOrdersCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? parsedSupervisor.c1Orders.length + parsedSupervisor.c2Orders.length
      : parsedSupervisor.singleOrders.length
    : 0;

  const visibleOrdersCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? visibleC1Orders.length + visibleC2Orders.length
      : visibleSingleOrders.length
    : 0;

  const zeroPcCount = parsedSupervisor
    ? parsedSupervisor.isDualC1C2
      ? parsedSupervisor.c1Orders.filter((r) => r.isPcZero).length +
        parsedSupervisor.c2Orders.filter((r) => r.isPcZero).length
      : parsedSupervisor.singleOrders.filter((r) => r.isPcZero).length
    : 0;

  const activeScreenshotsList = pastedScreenshotsMap[screenshotKey] || [];

  const handleBlockedPopup = useCallback(() => {
    setNotification({
      type: 'error',
      text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes para este sitio.',
    });
  }, []);

  const weeklyValidation = useMemo(
    () =>
      computeWeeklyValidationF({
        weekData,
        linesData,
        draftCells,
        selectedDay,
        isOrderExcludedFromReport,
      }),
    [weekData, linesData, draftCells, selectedDay, isOrderExcludedFromReport]
  );

  const parallelPoRows = useMemo(
    () => computeParallelPoRowsF(parallelEditingPo, weekData, draftCells),
    [parallelEditingPo, weekData, draftCells]
  );

  const faltaPorCapturarByModule = useMemo(
    () =>
      computeFaltaPorCapturarF({
        weekData,
        draftCells,
        isOrderExcludedFromReport,
      }),
    [weekData, draftCells, isOrderExcludedFromReport]
  );

  const effectiveSumReportadoByLine = useMemo(() => {
    const sums: Record<string, number> = {};
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = linesData[lineKey];
      if (!blk) {
        sums[lineKey] = 0;
        continue;
      }
      let total = 0;
      for (const r of blk.rows) {
        const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
        const repKey = `${selectedDay}_${lineKey}_${r.rowNumber}_reportado`;
        const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;
        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        const effRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;
        if (parsePriorWeekCaptureF(effCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effOrden)) continue;
        total += effRep;
      }
      sums[lineKey] = roundCleanF(total);
    }
    return sums;
  }, [linesData, draftCells, selectedDay, isOrderExcludedFromReport]);

  const dayTotals = useMemo(() => {
    let reportado = 0;
    let pide = 0;
    let capturado = 0;
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = linesData[lineKey];
      if (!blk) continue;
      reportado += effectiveSumReportadoByLine[lineKey] || 0;
      pide += Number(blk.sumPide) || 0;
      capturado += Number(blk.sumCapturado) || 0;
    }
    const cleanRep = roundCleanF(reportado);
    const cleanPide = roundCleanF(pide);
    const cleanCap = roundCleanF(capturado);
    return {
      reportado: cleanRep,
      pide: cleanPide,
      capturado: cleanCap,
      diferencia: roundCleanF(cleanCap - cleanRep),
    };
  }, [linesData, effectiveSumReportadoByLine]);

  const isGlobalSearchActive = searchTerm.trim().length > 0;

  const visibleLineRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];

    const matches: (CuadreFLineRow & { moduleKey: LineaCuadreF })[] = [];
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = linesData[lineKey];
      if (!blk) continue;
      for (const r of blk.rows) {
        const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
        const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;
        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        ).trim();
        const effectiveCom = (
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario
        ).trim();

        if (
          effectiveOrden === '' &&
          r.estilo === '' &&
          r.color === '' &&
          r.reportado === 0 &&
          r.capturado === 0 &&
          effectiveCom === ''
        ) {
          continue;
        }

        if (
          effectiveOrden.toLowerCase().includes(q) ||
          r.estilo.toLowerCase().includes(q) ||
          r.color.toLowerCase().includes(q) ||
          effectiveCom.toLowerCase().includes(q) ||
          lineKey.toLowerCase().includes(q) ||
          (r.capturadoEn || '').toLowerCase().includes(q)
        ) {
          matches.push({ ...r, moduleKey: lineKey });
        }
      }
    }
    return matches;
  }, [linesData, searchTerm, draftCells, selectedDay]);

  const effectiveAnchorRow = useMemo(() => {
    if (selectedRowNumbers.length > 0) {
      return selectedRowNumbers[selectedRowNumbers.length - 1];
    }
    const activeRows = linesData[selectedLine]?.rows || [];
    const lastNonEmpty = [...activeRows].reverse().find((r) => !r.isEmpty || r.orden !== '');
    if (lastNonEmpty) return lastNonEmpty.rowNumber;
    return insertAnchorRow;
  }, [selectedRowNumbers, linesData, selectedLine, insertAnchorRow]);

  const activeWeekBadgeLabel = useMemo(() => {
    if (selectedFileId === '') return 'Semana Actual (Activa)';
    const found = backups.find((b) => b.id === selectedFileId);
    return found ? found.shortLabel : activeFileName;
  }, [selectedFileId, backups, activeFileName]);

  const totalWeeklyErrorCount =
    weeklyValidation.allWeekAlerts.length + weeklyValidation.allWeekModuleMismatches.length;

  void avatarVersion;

  return (
    <div className="space-y-4 pb-12">
      <style>{`
        @keyframes cuadreLedFrameCycle {
          0%, 100% {
            border-color: #ef4444;
            box-shadow: inset 0 0 0 4px rgba(239, 68, 68, 0.45), 0 0 28px rgba(239, 68, 68, 0.65);
          }
          25% {
            border-color: #22c55e;
            box-shadow: inset 0 0 0 4px rgba(34, 197, 94, 0.45), 0 0 28px rgba(34, 197, 94, 0.65);
          }
          50% {
            border-color: #eab308;
            box-shadow: inset 0 0 0 4px rgba(234, 179, 8, 0.45), 0 0 28px rgba(234, 179, 8, 0.65);
          }
          75% {
            border-color: #f97316;
            box-shadow: inset 0 0 0 4px rgba(249, 115, 22, 0.45), 0 0 28px rgba(249, 115, 22, 0.65);
          }
        }
        .cuadre-led-frame {
          border-width: 5px;
          border-style: solid;
          animation: cuadreLedFrameCycle 4.8s linear infinite;
        }
      `}</style>

      {/* Encabezado Principal */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#ff007f]/15 border border-[#ff007f]/40 text-[#ff007f]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex flex-wrap items-center gap-2">
                <span>CUADRE F (6.1) • CONTROL DE PRODUCCIÓN</span>
                {isReadOnlyBackup ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-500/35">
                    <Lock className="w-3 h-3" /> Backup Solo Lectura
                  </span>
                ) : pendingSyncCount > 0 || isRowActionLoading || savingSummaryCell ? (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-0.5 rounded-full border border-amber-500/35">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Guardando{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}...
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    En Vivo ({cuadreFLiveUsers.length} en Cuadre F)
                  </span>
                )}

                {cuadreFLiveUsers.map((uPres) => {
                  const fullName = getProdUserFullName(uPres.user);
                  const stored = getStoredUserProfile(uPres.user);
                  const pic = stored.picture || uPres.picture;
                  const email = stored.email || uPres.email;
                  const phone = stored.phone || uPres.phone;
                  return (
                    <button
                      key={uPres.user}
                      type="button"
                      onClick={() =>
                        openCollaboratorProfile({
                          fullName,
                          userId: uPres.user,
                          picture: pic,
                          email,
                          phone,
                          location: `Cuadre F • ${uPres.line}`,
                        })
                      }
                      title="Haz clic para abrir su ficha completa"
                      className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold text-pink-200 bg-pink-500/15 hover:bg-pink-500/25 px-2 py-0.5 rounded-full border border-pink-400/40 cursor-pointer transition-colors"
                    >
                      {renderAvatarContent(pic, fullName, 'w-4 h-4 text-[8px]')}
                      <Radio className="w-3 h-3 text-pink-400 animate-pulse" />
                      <span>{fullName}</span>
                      <span className="text-pink-300/80">• {uPres.line}</span>
                    </button>
                  );
                })}
              </h2>
              <span className="text-xs text-gray-400">
                Archivo: <strong className="text-white">{activeFileName}</strong>
                {lastSync ? ` • Sincronizado: ${lastSync}` : ''}
                {authenticatedUser ? ` • Usuario: ${authenticatedUser}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsWeeksModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                selectedFileId === ''
                  ? 'bg-[#39ff14]/15 hover:bg-[#39ff14]/25 text-[#39ff14] border-[#39ff14]/45'
                  : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/50'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{activeWeekBadgeLabel}</span>
              {backups.length > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-black/40 font-mono text-[10px] text-white">
                  {backups.length + 1} sem
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsFaltaCapturaModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-black text-xs border transition-all cursor-pointer ${
                faltaPorCapturarByModule.grandFaltaPcs > 0
                  ? 'bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white border-rose-400/50 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-400/40'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Falta por Capturar:</span>
              <span className="px-1.5 py-0.2 rounded bg-black/40 font-mono text-[11px] text-white">
                {faltaPorCapturarByModule.grandFaltaPcs.toLocaleString()} pcs
              </span>
            </button>

            <MasterDbCsvDropdown
              appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
              defaultPrioritySheet="PO_NS FullDye & Apparel"
              onSelectSheet={(sheetName) => openCsvUploadModal(sheetName)}
            />

            <button
              type="button"
              disabled={sendingToWip}
              onClick={handleSendPendingZeroToWip}
              title="Enviar al WIP (BUSCAR FD) las órdenes con Capturado = 0 para seguimiento"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500 text-purple-300 hover:text-white border border-purple-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <Send className={`w-3.5 h-3.5 ${sendingToWip ? 'animate-pulse' : ''}`} />
              <span>{sendingToWip ? 'Enviando al WIP...' : 'Mandar al WIP (0)'}</span>
            </button>

            <button
              type="button"
              disabled={isReadOnlyBackup || deletingClosed}
              onClick={handleDeleteClosedContracts}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingClosed ? 'Borrando...' : 'Borrar Contratos (CE)'}</span>
            </button>

            <button
              type="button"
              disabled={isReadOnlyBackup}
              onClick={() => setIsRestartModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar Semana</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                loadMasterCatalog(true);
                loadWipBuscarFdOrders();
                try {
                  await callCuadreFGAS({
                    action: 'SYNC_MASTER_TABLES',
                    syncLocalTabs: selectedFileId === '' ? 'true' : 'false',
                  });
                } catch {}
                logProductionActivity({
                  user: authenticatedUser,
                  module: 'CUADRE_F',
                  action: 'ACTUALIZACION',
                  details: 'Sincronización manual de tablas maestras y Cuadre F',
                });
                if (activeView === 'DIAS_LINEAS') {
                  loadWeekData(selectedFileId, false);
                  loadSupervisorSheet(selectedLine, selectedFileId, false);
                } else if (activeView === 'MODO_CUADRE') {
                  loadWeekData(selectedFileId, false);
                  loadAllSupervisorSheetsForCuadre(selectedFileId, true);
                } else {
                  loadSummaryTab(activeView, selectedFileId, false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingDay || loadingSummary || loadingSupervisor || loadingAllSupervisors
                    ? 'animate-spin text-[#00f2fe]'
                    : ''
                }`}
              />
              <span>Actualizar</span>
            </button>

            <a
              href={activeFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 font-bold text-xs border border-white/10 transition-all"
            >
              <span>Abrir Sheet</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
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

      {/* Selector de Pestaña Principal */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#12161f] p-2 rounded-2xl border border-white/10">
        <button
          type="button"
          onClick={() => setActiveView('DIAS_LINEAS')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeView === 'DIAS_LINEAS'
              ? 'bg-[#00f2fe]/20 text-[#00f2fe] border border-[#00f2fe]/45'
              : 'text-gray-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Inicio / Avisos</span>
          {totalWeeklyErrorCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white font-mono text-[10px]">
              {totalWeeklyErrorCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsModoDigitacionOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 shadow-[0_0_15px_rgba(16,185,129,0.2)]"
        >
          <Keyboard className="w-3.5 h-3.5" />
          <span>Modo Digitación</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('MODO_CUADRE')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer ${
            activeView === 'MODO_CUADRE'
              ? 'bg-white text-slate-950 border-2 border-emerald-500 shadow-[0_0_18px_rgba(34,197,94,0.45)]'
              : 'bg-gradient-to-r from-rose-500/20 via-amber-500/20 to-emerald-500/20 text-white border border-amber-400/50 hover:border-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Modo Cuadre</span>
        </button>

        {VISTAS_RESUMEN_F.map((vista) => (
          <button
            key={vista}
            type="button"
            onClick={() => setActiveView(vista)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeView === vista
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-black'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>{vista}</span>
          </button>
        ))}
      </div>

      {isModoDigitacionOpen && (
        <CuadreFModoDigitacionView
          weekData={weekData}
          masterCatalog={masterCatalogState}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          selectedLine={selectedLine}
          onSelectLine={setSelectedLine}
          draftCells={draftCells}
          setDraftCells={setDraftCells}
          isReadOnlyBackup={isReadOnlyBackup}
          authenticatedUser={authenticatedUser}
          loadingDay={loadingDay}
          pendingSyncCount={pendingSyncCount}
          isRowActionLoading={isRowActionLoading}
          effectiveSumReportadoByLine={effectiveSumReportadoByLine}
          weeklyValidation={weeklyValidation}
          isOrderExcludedFromReport={isOrderExcludedFromReport}
          commitCellChange={commitCellChange}
          onInsertRows={handleInsertRows}
          onDeleteRows={handleDeleteRows}
          onRefresh={() => loadWeekData(selectedFileId, false)}
          onOpenCsvUpload={(preselectedSheet) =>
            openCsvUploadModal(preselectedSheet || 'PO_NS FullDye & Apparel')
          }
          onOpenSupervisorModal={() => setIsSupervisorModalOpen(true)}
          onClose={() => setIsModoDigitacionOpen(false)}
        />
      )}

      {activeView === 'MODO_CUADRE' && (
        <CuadreFModoCuadreView
          weekData={weekData}
          draftCells={draftCells}
          setDraftCells={setDraftCells}
          supervisorCache={supervisorCacheRef.current}
          supervisorCacheVersion={supervisorCacheVersion}
          selectedFileId={selectedFileId}
          activeFileName={activeFileName}
          isReadOnlyBackup={isReadOnlyBackup}
          authenticatedUser={authenticatedUser}
          loadingDay={loadingDay}
          loadingAllSupervisors={loadingAllSupervisors}
          readyOrderKeys={readyOrderKeys}
          excludedOrderKeys={excludedOrderKeys}
          weeklyValidation={weeklyValidation}
          onToggleReadyOrder={handleToggleReadyOrder}
          onToggleExcludedOrder={handleToggleExcludedOrder}
          onRefreshAll={() => {
            loadWeekData(selectedFileId, false);
            loadAllSupervisorSheetsForCuadre(selectedFileId, true);
          }}
          onClose={() => setActiveView('DIAS_LINEAS')}
          onNavigateToCell={(day, line) => {
            setSelectedDay(day);
            setSelectedLine(line);
            setModuleSubMode('CAPTURA');
            setIsModoDigitacionOpen(true);
            setActiveView('DIAS_LINEAS');
          }}
          commitCellChange={commitCellChange}
        />
      )}

      {activeView === 'DIAS_LINEAS' && (
        <CuadreFAvisosInicioView
          weeklyValidation={weeklyValidation}
          parallelEditingPo={parallelEditingPo}
          setParallelEditingPo={setParallelEditingPo}
          parallelPoRows={parallelPoRows}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          selectedLine={selectedLine}
          onSelectLine={setSelectedLine}
          moduleSubMode={moduleSubMode}
          setModuleSubMode={setModuleSubMode}
          onOpenModoDigitacion={() => setIsModoDigitacionOpen(true)}
          onOpenSupervisorModal={() => setIsSupervisorModalOpen(true)}
          onOpenPrintModal={() => setIsPrintModalOpen(true)}
          supervisorTabName={supervisorTabName}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          isGlobalSearchActive={isGlobalSearchActive}
          dayTotals={dayTotals}
          linesData={linesData}
          effectiveSumReportadoByLine={effectiveSumReportadoByLine}
          isReadOnlyBackup={isReadOnlyBackup}
          insertCount={insertCount}
          setInsertCount={setInsertCount}
          insertPosition={insertPosition}
          setInsertPosition={setInsertPosition}
          effectiveAnchorRow={effectiveAnchorRow}
          setInsertAnchorRow={setInsertAnchorRow}
          setSelectedRowNumbers={setSelectedRowNumbers}
          selectedRowNumbers={selectedRowNumbers}
          onInsertRows={handleInsertRows}
          onDeleteRows={handleDeleteRows}
          confirmClearAllArmed={confirmClearAllArmed}
          onClearAllInLine={handleClearAllInLine}
          loadingDay={loadingDay}
          visibleLineRows={visibleLineRows}
          draftCells={draftCells}
          setDraftCells={setDraftCells}
          isOrderExcludedFromReport={isOrderExcludedFromReport}
          commitCellChange={commitCellChange}
          supervisorSheet={supervisorSheet}
          weekData={weekData}
          loadingSupervisor={loadingSupervisor}
          authenticatedUser={authenticatedUser}
          onBlockedPopup={handleBlockedPopup}
        />
      )}

      {activeView !== 'DIAS_LINEAS' && activeView !== 'MODO_CUADRE' && (
        <CuadreFSummaryTabView
          activeView={activeView}
          summaryRows={summaryRows}
          summaryBg={summaryBg}
          loadingSummary={loadingSummary}
          summarySearchTerm={summarySearchTerm}
          setSummarySearchTerm={setSummarySearchTerm}
          isReadOnlyBackup={isReadOnlyBackup}
          activeFileName={activeFileName}
          authenticatedUser={authenticatedUser}
          onBlockedPopup={handleBlockedPopup}
          onRefresh={() => loadSummaryTab(activeView, selectedFileId, false)}
          commitSummaryCellChange={commitSummaryCellChange}
        />
      )}

      <CuadreFSupervisorModal
        isOpen={isSupervisorModalOpen}
        onClose={() => setIsSupervisorModalOpen(false)}
        parsedSupervisor={parsedSupervisor}
        supervisorTabName={supervisorTabName}
        selectedLine={selectedLine}
        onSelectLine={setSelectedLine}
        selectedFileId={selectedFileId}
        isReadOnlyBackup={isReadOnlyBackup}
        loadingSupervisor={loadingSupervisor}
        hideZeroPcRows={hideZeroPcRows}
        setHideZeroPcRows={setHideZeroPcRows}
        hiddenOrderIds={hiddenOrderIds}
        setHiddenOrderIds={setHiddenOrderIds}
        visibleC1Orders={visibleC1Orders}
        visibleC2Orders={visibleC2Orders}
        visibleSingleOrders={visibleSingleOrders}
        totalOrdersCount={totalOrdersCount}
        visibleOrdersCount={visibleOrdersCount}
        zeroPcCount={zeroPcCount}
        faltaAlmacenByLine={faltaAlmacenByLine}
        setFaltaAlmacenByLine={setFaltaAlmacenByLine}
        getAlmacenKeyForLine={getAlmacenKeyForLine}
        commitFaltaAlmacenForLine={commitFaltaAlmacenForLine}
        activeScreenshotsList={activeScreenshotsList}
        onPasteScreenshot={handlePasteScreenshot}
        onFileUploadScreenshot={handleFileUploadScreenshot}
        onUpdateScreenshotLabel={updateScreenshotLabel}
        onRemoveSingleScreenshot={removeSingleScreenshot}
        onClearAllScreenshots={handleClearAllScreenshots}
        onOpenPrintModal={() => setIsPrintModalOpen(true)}
        onRefreshSupervisor={() => handleSyncAndRefreshSupervisor(selectedLine)}
      />

      <CuadreFFaltaCapturaModal
        isOpen={isFaltaCapturaModalOpen}
        onClose={() => setIsFaltaCapturaModalOpen(false)}
        data={faltaPorCapturarByModule}
      />

      <CuadreFWeeksModal
        isOpen={isWeeksModalOpen}
        onClose={() => setIsWeeksModalOpen(false)}
        selectedFileId={selectedFileId}
        onSelectFileId={setSelectedFileId}
        backups={backups}
      />

      <MasterDbCsvModal
        isOpen={isCsvModalOpen}
        initialSheet={csvTargetSheet}
        appsScriptUrl={MASTER_DB_APPS_SCRIPT_URL}
        onClose={() => setIsCsvModalOpen(false)}
        onUploadSuccess={(uploadedSheet, message) => {
          setNotification({ type: 'success', text: message });
          logProductionActivity({
            user: authenticatedUser,
            module: 'MASTER_DB',
            action: 'CSV_UPLOAD',
            details: `CSV cargado en ${uploadedSheet} desde Cuadre F`,
          });
          (async () => {
            const targetUpper = uploadedSheet.toUpperCase();
            if (targetUpper === 'PO_NS FULLDYE & APPAREL' || targetUpper === 'CAPTURA') {
              try {
                await callCuadreFGAS({
                  action: 'SYNC_MASTER_TABLES',
                  syncLocalTabs: selectedFileId === '' ? 'true' : 'false',
                });
              } catch {}
            }
            supervisorCacheRef.current = {};
            try {
              localStorage.removeItem(`${SUPERVISOR_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
            } catch {}
            await loadMasterCatalog(true);
            await loadWipBuscarFdOrders();
            await loadWeekData(selectedFileId, true);
            if (activeView === 'DIAS_LINEAS') {
              loadSupervisorSheet(selectedLine, selectedFileId, false);
            }
          })();
        }}
        onUploadError={(errMsg) => setNotification({ type: 'error', text: errMsg })}
      />

      <CuadreFActionModals
        isPrintOpen={isPrintModalOpen}
        onClosePrint={() => setIsPrintModalOpen(false)}
        parsedSupervisor={parsedSupervisor}
        supervisorTabName={supervisorTabName}
        selectedDay={selectedDay}
        authenticatedUser={authenticatedUser}
        visibleC1Orders={visibleC1Orders}
        visibleC2Orders={visibleC2Orders}
        visibleSingleOrders={visibleSingleOrders}
        visibleOrdersCount={visibleOrdersCount}
        totalOrdersCount={totalOrdersCount}
        activeScreenshotsList={activeScreenshotsList}
        onBlockedPopup={handleBlockedPopup}
        isRestartOpen={isRestartModalOpen}
        onCloseRestart={() => setIsRestartModalOpen(false)}
        restartingWeek={restartingWeek}
        onConfirmRestart={handleRestartWeek}
      />
    </div>
  );
};
