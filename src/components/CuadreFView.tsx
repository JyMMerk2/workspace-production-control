import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Search,
  RotateCcw,
  Trash2,
  Printer,
  History,
  Lock,
  Calendar,
  BarChart3,
  Layers,
  X,
  Plus,
  Database,
  GitCompare,
  Sparkles,
  Keyboard,
  Send,
  ClipboardList,
  Eye,
  Edit3,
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
  POOccurrenceDetailF,
  POValidationStatusF,
  ModuleMismatchAlertF,
  SupervisorSheetDataF,
  SupervisorSubRowF,
  ParsedSupervisorOrderRowF,
  ParsedSupervisorViewF,
  ScreenshotItem,
  buildModoCuadreOrderKeyF,
  roundCleanF,
  detectsTeamSpiritF,
  detectsSharedCommentF,
  parsePriorWeekCaptureF,
  normalizeModuleCodeF,
  evaluateMasterPoNsF,
  callMasterDbGAS,
  callCuadreFGAS,
} from './cuadreF/cuadreFTypes';
import {
  printCuadreFSupervisor,
  printCuadreFSummaryTab,
} from './cuadreF/cuadreFPrintUtils';
import { CuadreFModoCuadreView } from './cuadreF/CuadreFModoCuadreView';
import { CuadreFModoDigitacionView } from './cuadreF/CuadreFModoDigitacionView';
import { CuadreFMatchView } from './cuadreF/CuadreFMatchView';
import { CuadreFSupervisorPanel } from './cuadreF/CuadreFSupervisorPanel';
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
} from '../utils/productionActivityTracker';
import { renderAvatarContent, openCollaboratorProfile } from './Header';

const WEEK_DATA_CACHE_PREFIX_F = 'boombah_cuadref_week_cache_v1_';
const SUPERVISOR_CACHE_PREFIX_F = 'boombah_cuadref_sup_cache_v1_';
const WIP_BUSCAR_FD_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1w8FY2PMwmNhEi0K9BwUoSoMV-w9EMLHm4njpS3eoi1o/export?format=csv&gid=2100961227';

interface WipModuleOrderF {
  orderNo: string;
  po: string;
  qty: string;
  style: string;
  color: string;
  contrato: string;
  ed: string;
  pc: string;
}

function parseCsvRowsSimpleF(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"' && inQuotes && next === '"') {
      current += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(current.trim());
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '' || row.length > 0) {
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

function mapWipBlockHeaderToLineF(rawHeader: string): LineaCuadreF | null {
  const h = (rawHeader || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!h) return null;
  if (h.includes('CELDA 1')) return 'CELDA 1';
  if (h.includes('CELDA 2')) return 'CELDA 2';
  if (h.includes('CELDA 3') || h === 'C3') return 'C3';
  if (h.includes('CELDA 4') || h === 'C4') return 'C4';
  if (h.includes('PLANCHA 1') || h === 'P1') return 'P1';
  if (h.includes('PLANCHA 2') || h === 'P2') return 'P2';
  if (h.includes('HATS') || h === 'H') return 'H';
  return null;
}

function extractWipOrdersByLineF(csvText: string): Partial<Record<LineaCuadreF, WipModuleOrderF[]>> {
  const grid = parseCsvRowsSimpleF(csvText);
  const result: Partial<Record<LineaCuadreF, WipModuleOrderF[]>> = {};

  for (let r = 0; r < Math.min(12, grid.length); r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] || '').trim();
      const mappedLine = mapWipBlockHeaderToLineF(cell);
      if (!mappedLine) continue;

      // Buscar columnas CONTRATO, ED, PC cerca de la cabecera del bloque y PO/QTY/STYLE/COLOR a la izquierda
      let contratoCol = -1;
      for (let offset = 0; offset <= 2; offset++) {
        const subHdr = (grid[r + 1]?.[c + offset] || '').toUpperCase();
        if (subHdr.includes('CONTRATO')) {
          contratoCol = c + offset;
          break;
        }
      }
      if (contratoCol === -1) continue;

      let poCol = -1;
      for (let back = 1; back <= 7; back++) {
        const leftHdr = (grid[r + 1]?.[contratoCol - back] || '').toUpperCase();
        if (leftHdr === 'PO' || leftHdr.includes('PO')) {
          poCol = contratoCol - back;
          break;
        }
      }
      if (poCol === -1) poCol = Math.max(0, contratoCol - 5);

      const list: WipModuleOrderF[] = [];
      for (let dataR = r + 2; dataR < grid.length; dataR++) {
        const dRow = grid[dataR] || [];
        const orderNo = (dRow[poCol - 1] || '').trim();
        const po = (dRow[poCol] || '').trim();
        const qty = (dRow[poCol + 1] || '').trim();
        const style = (dRow[poCol + 2] || '').trim();
        const color = (dRow[poCol + 3] || '').trim();
        const contrato = (dRow[contratoCol] || '').trim();
        const ed = (dRow[contratoCol + 1] || '').trim();
        const pc = (dRow[contratoCol + 2] || '').trim();

        if (!po && !contrato) {
          if (list.length > 0) break;
          continue;
        }
        if (contrato.toUpperCase().includes('CONTRATO') || po.toUpperCase() === 'PO') continue;

        list.push({
          orderNo: orderNo || String(list.length + 1),
          po,
          qty,
          style,
          color,
          contrato: contrato || po,
          ed,
          pc,
        });
      }

      if (list.length > 0) {
        result[mappedLine] = list;
      }
    }
  }
  return result;
}

function getActiveProductionWeekMeta(): {
  weekLabel: string;
  dayDates: string[];
} {
  const now = new Date();
  const dow = now.getDay();
  const diffToMon = dow === 0 ? 6 : dow - 1;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
  const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);

  const fmt = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
  const dayDates = Array.from({ length: 6 }, (_, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return fmt(dt);
  });

  const jan1 = new Date(monday.getFullYear(), 0, 1);
  const daysSinceJan1 = Math.floor((monday.getTime() - jan1.getTime()) / 86400000);
  const weekNum = Math.ceil((daysSinceJan1 + jan1.getDay() + 1) / 7);

  return {
    weekLabel: `SEMANA ${weekNum} (${fmt(monday)} - ${fmt(saturday)})`,
    dayDates,
  };
}

function enrichDayBlocksWithMasterCatalogF(
  dayBlocks: Record<string, CuadreFLineBlock>,
  catalog: MasterCatalogPayload | null
): Record<string, CuadreFLineBlock> {
  if (!catalog) return dayBlocks;
  const nextBlocks: Record<string, CuadreFLineBlock> = {};

  for (const lineKey of LINEAS_CUADRE_F) {
    const blk = dayBlocks[lineKey];
    if (!blk) continue;

    let sumCapReal = 0;
    let sumPide = 0;
    const nextRows = blk.rows.map((r) => {
      const cleanOrd = (r.orden || '').trim().toUpperCase();
      if (!cleanOrd) {
        sumPide += Number(r.pide) || 0;
        return r;
      }
      const contractInfo = catalog.contracts[cleanOrd];
      const estilo = (contractInfo ? contractInfo[0] : '') || r.estilo;
      const color = (contractInfo ? contractInfo[1] : '') || r.color;
      const pide =
        contractInfo && Number(contractInfo[2]) > 0
          ? Number(contractInfo[2])
          : Number(r.pide) || 0;

      const poEval = evaluateMasterPoNsF(cleanOrd, lineKey, r.comentario, catalog);
      const existsInMasterPoNs = Boolean(catalog.poNsF && catalog.poNsF[cleanOrd]);

      const capturadoEn = existsInMasterPoNs
        ? poEval.capturadoEn || r.capturadoEn
        : r.capturadoEn && r.capturadoEn !== '#N/A' && r.capturadoEn !== '#REF!'
        ? r.capturadoEn
        : '';

      const capturado = existsInMasterPoNs
        ? poEval.capturado
        : Number(r.capturado) || 0;

      sumPide += pide;
      sumCapReal += existsInMasterPoNs
        ? poEval.capturadoRealPoNs
        : Number(r.capturado) || 0;

      return {
        ...r,
        estilo,
        color,
        pide,
        capturadoEn,
        capturado,
      };
    });

    nextBlocks[lineKey] = {
      ...blk,
      rows: nextRows,
      sumPide: roundCleanF(sumPide),
      sumCapturado: roundCleanF(sumCapReal),
    };
  }
  return nextBlocks;
}

function enrichWeekDataWithMasterCatalogF(
  rawWeek: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>,
  catalog: MasterCatalogPayload | null
): Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>> {
  if (!catalog) return rawWeek;
  const nextWeek: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>> = {};

  for (const dayKey of DIAS_SEMANA) {
    const dayBlocks = rawWeek[dayKey];
    if (!dayBlocks) continue;
    nextWeek[dayKey] = enrichDayBlocksWithMasterCatalogF(dayBlocks, catalog);
  }
  return nextWeek;
}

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

  // Escuchar navegación directa desde KPIs (ej. "CUADRE F • LUNES • CELDA 2 (Fila #5)")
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

  // PO seleccionado desde los avisos semanales para edición rápida en paralelo
  const [parallelEditingPo, setParallelEditingPo] = useState<string | null>(null);

  // Modales limpios en inicio
  const [isWeeksModalOpen, setIsWeeksModalOpen] = useState<boolean>(false);
  const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState<boolean>(false);
  const [isFaltaCapturaModalOpen, setIsFaltaCapturaModalOpen] = useState<boolean>(false);

  const [loadingAllSupervisors, setLoadingAllSupervisors] = useState<boolean>(false);
  const [supervisorCacheVersion, setSupervisorCacheVersion] = useState<number>(0);
  const [readyOrderKeys, setReadyOrderKeys] = useState<Record<string, boolean>>({});
  const [excludedOrderKeys, setExcludedOrderKeys] = useState<Record<string, boolean>>({});

  // Órdenes por módulo sincronizadas desde el WIP (BUSCAR FD)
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

  // Presencia en vivo filtrada exclusivamente para usuarios dentro de CUADRE_F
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
        if (parsed && typeof parsed === 'object') {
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
        if (parsed && typeof parsed === 'object') return parsed;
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

  const [selectedRowNumbers, setSelectedRowNumbers] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('below');
  const [insertAnchorRow, setInsertAnchorRow] = useState<number>(2);
  const [isRowActionLoading, setIsRowActionLoading] = useState<boolean>(false);
  const [confirmClearAllArmed, setConfirmClearAllArmed] = useState<boolean>(false);

  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutationF[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inFlightMutationKeysRef = useRef<Set<string>>(new Set());
  const inFlightRowOpsCountRef = useRef<number>(0);
  const lastLocalEditAtRef = useRef<number>(0);
  const skipGlobalBlurKeyRef = useRef<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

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

  // Publicar presencia granular en CUADRE_F y escuchar SOLO a los operadores que están en CUADRE_F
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

    const pulseIv = setInterval(() => {
      publishProductionPresence(authenticatedUser, 'CUADRE_F', selectedDay, sectionLabel);
    }, 8000);

    return () => clearInterval(pulseIv);
  }, [authenticatedUser, activeView, isModoDigitacionOpen, selectedDay, selectedLine]);

  useEffect(() => {
    const syncOnlyCuadreFUsers = async () => {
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

      try {
        if (supabase) {
          const { data: presRows } = await supabase
            .from('boombah_announcements')
            .select('id, message, updated_at')
            .like('id', `${PROD_PRESENCE_PREFIX}%`)
            .eq('active', true);

          if (Array.isArray(presRows)) {
            for (const row of presRows) {
              try {
                const parsed = JSON.parse(row.message) as ExtendedProductionPresence;
                const updatedMs = row.updated_at
                  ? new Date(row.updated_at).getTime()
                  : parsed.updatedAt;
                if (
                  parsed &&
                  String(parsed.module || '').toUpperCase() === 'CUADRE_F' &&
                  now - updatedMs <= PROD_PRESENCE_RETENTION_MS &&
                  now - (parsed.lastInteractionAt || updatedMs) <= PROD_INACTIVITY_THRESHOLD_MS
                ) {
                  const u = normalizeProdUser(parsed.user);
                  if (u !== 'OPERADOR') {
                    mapByUser.set(u, { ...parsed, user: u, updatedAt: updatedMs });
                  }
                }
              } catch {}
            }
          }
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
          syncOnlyCuadreFUsers();
        }
      };
    } catch {}

    const iv = setInterval(() => {
      syncOnlyCuadreFUsers();
    }, 6000);

    return () => {
      clearInterval(iv);
      if (bc) bc.close();
    };
  }, []);

  const persistWeekCache = useCallback(
    (fileId: string, data: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>) => {
      try {
        localStorage.setItem(`${WEEK_DATA_CACHE_PREFIX_F}${fileId || 'active'}`, JSON.stringify(data));
      } catch {}
    },
    []
  );

  const persistSupervisorCache = useCallback((fileId: string) => {
    try {
      const prefix = `${fileId || 'active'}_`;
      const subset: Record<string, SupervisorSheetDataF> = {};
      Object.entries(supervisorCacheRef.current).forEach(([k, v]) => {
        if (k.startsWith(prefix)) subset[k] = v;
      });
      localStorage.setItem(`${SUPERVISOR_CACHE_PREFIX_F}${fileId || 'active'}`, JSON.stringify(subset));
    } catch {}
  }, []);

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
        try {
          localStorage.setItem(MASTER_DB_LOCAL_CACHE_KEY, JSON.stringify(payload));
        } catch {}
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
            Date.now() - lastLocalEditAtRef.current < 5000 ||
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
            const next = { ...prev, [dayKey]: enrichedDay };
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
    [persistWeekCache]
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
            (Date.now() - lastLocalEditAtRef.current < 5000 ||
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
          setWeekData(enriched);
          persistWeekCache(fileId, enriched);
          if (!silent) {
            setDraftCells({});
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
    [persistWeekCache]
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

  // Sincroniza tablas maestras (PO_NS / CAPTURA), WIP (BUSCAR FD) y fuerza recarga inmediata del supervisor y la semana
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

  // Escuchar cargas globales de CSV hechas desde el botón discreto del Header
  useEffect(() => {
    const onGlobalDbUpdated = () => {
      handleSyncAndRefreshSupervisor(selectedLine);
    };
    window.addEventListener('boombah_master_db_updated', onGlobalDbUpdated);
    return () => {
      window.removeEventListener('boombah_master_db_updated', onGlobalDbUpdated);
    };
  }, [handleSyncAndRefreshSupervisor, selectedLine]);

  const loadSummaryTab = useCallback(async (sheetName: string, fileId: string) => {
    setLoadingSummary(true);
    setSummarySearchTerm('');
    try {
      const res = await callCuadreFGAS({ action: 'GET_TAB_DATA', sheetName, fileId });
      if (res && res.success) {
        setSummaryRows(res.rows || []);
        setSummaryBg(res.backgrounds || []);
        setLastSync(new Date().toLocaleTimeString());
      } else if (res?.error) {
        setNotification({ type: 'error', text: res.error });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    try {
      const rawWeek = localStorage.getItem(`${WEEK_DATA_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
      if (rawWeek) {
        const parsed = JSON.parse(rawWeek);
        if (parsed && typeof parsed === 'object') {
          setWeekData(enrichWeekDataWithMasterCatalogF(parsed, masterCatalogRef.current));
        }
      } else if (selectedFileId !== '') {
        setWeekData({});
      }

      const rawSup = localStorage.getItem(`${SUPERVISOR_CACHE_PREFIX_F}${selectedFileId || 'active'}`);
      if (rawSup) {
        const parsedSup = JSON.parse(rawSup);
        if (parsedSup && typeof parsedSup === 'object') {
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
      loadSummaryTab(activeView, selectedFileId);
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

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - lastLocalEditAtRef.current < 5000) return;
      if (pendingSyncCount > 0 || isRowActionLoading || inFlightRowOpsCountRef.current > 0) return;
      if (Object.keys(draftCells).length > 0) return;

      if (activeView === 'DIAS_LINEAS') {
        loadWeekData(selectedFileId, true);
        loadSupervisorSheet(selectedLine, selectedFileId, true);
      } else if (activeView === 'MODO_CUADRE') {
        loadWeekData(selectedFileId, true);
        loadAllSupervisorSheetsForCuadre(selectedFileId, true);
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [
    activeView,
    selectedFileId,
    selectedLine,
    pendingSyncCount,
    isRowActionLoading,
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
              if (task.field === 'orden') merged.orden = task.value;
              else if (task.field === 'comentario') merged.comentario = task.value;
              else if (task.field === 'reportado') merged.reportado = parseFloat(task.value) || 0;
              else if (task.field === 'rev') merged.rev = parseFloat(task.value) || 0;
              else if (task.field === 'fbRev') merged.fbRev = parseFloat(task.value) || 0;
              else if (task.field === 'falditas') merged.falditas = parseFloat(task.value) || 0;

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

  const focusNextField = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario',
    visibleRows: (CuadreFLineRow & { moduleKey: LineaCuadreF })[]
  ) => {
    const currentRow = visibleRows[rowIndex];
    if (!currentRow) return;

    if (currentField === 'orden') {
      const nextEl = inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_reportado`];
      if (nextEl) {
        nextEl.focus();
        nextEl.select();
      }
    } else if (currentField === 'reportado') {
      const nextEl =
        inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_comentario`];
      if (nextEl) {
        nextEl.focus();
        nextEl.select();
      }
    } else {
      const nextRow = visibleRows[rowIndex + 1];
      if (nextRow) {
        const nextEl = inputRefs.current[`${nextRow.moduleKey}_${nextRow.rowNumber}_orden`];
        if (nextEl) {
          nextEl.focus();
          nextEl.select();
        }
      }
    }
  };

  // Inserción optimista en 0 ms + sincronización en segundo plano sin bloquear la UI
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
          setNotification({
            type: 'error',
            text: res.error,
          });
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

  // Borrado optimista en 0 ms + sincronización en segundo plano sin bloquear la UI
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
          setNotification({
            type: 'error',
            text: res.error,
          });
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
        setIsRestartModalOpen(false);
        supervisorCacheRef.current = {};
        try {
          localStorage.removeItem(`${WEEK_DATA_CACHE_PREFIX_F}active`);
          localStorage.removeItem(`${SUPERVISOR_CACHE_PREFIX_F}active`);
        } catch {}
        if (Array.isArray(res.backups)) setBackups(res.backups);
        else await loadBootstrap('');
        setSelectedFileId('');
        await loadMasterCatalog(true);
        await loadWeekData('', false);
        setNotification({
          type: 'success',
          text: res.message || 'Semana reiniciada y backup creado con éxito.',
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

  const parsedSupervisor = useMemo<ParsedSupervisorViewF | null>(() => {
    if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 18) {
      return null;
    }
    const vals = supervisorSheet.values;
    const isDualC1C2 = selectedLine === 'CELDA 1' || selectedLine === 'CELDA 2';
    const title = isDualC1C2
      ? 'CELDA 1 / CELDA 2'
      : (vals[1]?.[0] || supervisorSheet.sheetName || selectedLine).trim();
    const baseSubtitle = (vals[3]?.[0] || 'REPORTE POR SEMANA DE PRODUCCIÓN').trim();

    const activeWeekMeta = selectedFileId === '' ? getActiveProductionWeekMeta() : null;
    const semana = activeWeekMeta ? activeWeekMeta.weekLabel : (vals[4]?.[0] || '').trim();

    const dayColStarts = [2, 4, 6, 8, 10, 12];
    const dayLabels = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
    const dayHeaders = dayColStarts.map((colIdx, idx) => ({
      day: (vals[5]?.[colIdx] || dayLabels[idx]).trim(),
      date: activeWeekMeta ? activeWeekMeta.dayDates[idx] : (vals[6]?.[colIdx] || '').trim(),
    }));

    const liveReportedByContract = new Map<string, number>();
    const diagnosticNotes: string[] = [];

    const calcLineMetrics = (targetL: LineaCuadreF) => {
      return DIAS_SEMANA.map((dayKey) => {
        const blk = weekData[dayKey]?.[targetL];
        if (!blk) return { sup: 0, ns: 0, rev: 0, fbRev: 0, falditas: 0, hasData: false };
        let supSum = 0;
        let nsSum = 0;
        let revSum = 0;
        let fbRevSum = 0;
        let falditasSum = 0;

        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${targetL}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${targetL}_${r.rowNumber}_reportado`;
          const revKey = `${dayKey}_${targetL}_${r.rowNumber}_rev`;
          const fbRevKey = `${dayKey}_${targetL}_${r.rowNumber}_fbRev`;
          const falditasKey = `${dayKey}_${targetL}_${r.rowNumber}_falditas`;
          const comKey = `${dayKey}_${targetL}_${r.rowNumber}_comentario`;

          const effOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effCap = Number(r.capturado) || 0;
          const effRev =
            draftCells[revKey] !== undefined
              ? parseFloat(draftCells[revKey]) || 0
              : Number(r.rev) || 0;
          const effFbRev =
            draftCells[fbRevKey] !== undefined
              ? parseFloat(draftCells[fbRevKey]) || 0
              : Number(r.fbRev) || 0;
          const effFalditas =
            draftCells[falditasKey] !== undefined
              ? parseFloat(draftCells[falditasKey]) || 0
              : Number(r.falditas) || 0;
          const effCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effCom).isPrior) continue;
          if (isOrderExcludedFromReport(targetL, effOrden)) continue;

          supSum += effRep;
          nsSum += effCap;
          revSum += effRev;
          fbRevSum += effFbRev;
          falditasSum += effFalditas;

          if (effOrden && roundCleanF(effRep) !== roundCleanF(effCap) && diagnosticNotes.length < 4) {
            const capWhere = r.capturadoEn ? ` (Cap. en ${r.capturadoEn})` : '';
            diagnosticNotes.push(
              `${dayKey.slice(0, 3)} ${targetL} #${r.rowNumber} [${effOrden}]: Sup=${effRep} vs Cap=${effCap}${capWhere}`
            );
          }

          if (effOrden) {
            liveReportedByContract.set(
              effOrden,
              roundCleanF((liveReportedByContract.get(effOrden) || 0) + effRep)
            );
            const basePo = effOrden.replace(/[A-Z]+$/, '');
            if (basePo && basePo !== effOrden) {
              liveReportedByContract.set(
                basePo,
                roundCleanF((liveReportedByContract.get(basePo) || 0) + effRep)
              );
            }
          }
        }
        return {
          sup: roundCleanF(supSum),
          ns: roundCleanF(nsSum),
          rev: roundCleanF(revSum),
          fbRev: roundCleanF(fbRevSum),
          falditas: roundCleanF(falditasSum),
          hasData: true,
        };
      });
    };

    const summaryRowsList: SupervisorSubRowF[] = [];
    const totalPlusRevHeaderTop = (vals[6]?.[18] || 'TOTAL + REVERSIBLES').trim();
    const sheetS8Raw = (vals[7]?.[18] || '').trim();
    let totalPlusRevHeaderValue = sheetS8Raw !== '' ? sheetS8Raw : '0';

    if (isDualC1C2) {
      const c1Days = calcLineMetrics('CELDA 1');
      const c2Days = calcLineMetrics('CELDA 2');

      const almacenC1 = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 1')] || '0') || 0
      );
      const almacenC2 = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 2')] || '0') || 0
      );

      const r9 = vals[8] || [];
      const r10 = vals[9] || [];
      const r11 = vals[10] || [];
      const r13 = vals[12] || [];
      const r14 = vals[13] || [];
      const r15 = vals[14] || [];
      const r16 = vals[15] || [];

      const supNameC1 = (r9[0] || 'ELVIS').trim();
      const supNameC2 = (r13[0] || supNameC1).trim();

      const metaC1 = roundCleanF(parseFloat(String(r9[14] || '1705').replace(/,/g, '')) || 0);
      const metaC2 = roundCleanF(parseFloat(String(r13[14] || '780').replace(/,/g, '')) || 0);

      const c1Pairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData ? live.sup : parseFloat(String(r9[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(
            live.hasData
              ? live.ns
              : parseFloat(String(r9[colIdx + 1] || '0').replace(/,/g, '')) || 0
          ),
        };
      });
      const c1TotSup = roundCleanF(c1Pairs.reduce((a, b) => a + b.sup, 0));
      const c1TotNs = roundCleanF(c1Pairs.reduce((a, b) => a + b.ns, 0) + almacenC1);

      const revPairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData ? live.rev : parseFloat(String(r10[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: 0,
        };
      });
      const revTotSup = roundCleanF(revPairs.reduce((a, b) => a + b.sup, 0));

      const fbRevPairs = dayColStarts.map((colIdx, idx) => {
        const live = c1Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.fbRev
              : parseFloat(String(r11[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: 0,
        };
      });
      const fbRevTotSup = roundCleanF(fbRevPairs.reduce((a, b) => a + b.sup, 0));

      const c2Pairs = dayColStarts.map((colIdx, idx) => {
        const live = c2Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.sup
              : parseFloat(String(r13[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(
            live.hasData
              ? live.ns
              : parseFloat(String(r13[colIdx + 1] || '0').replace(/,/g, '')) || 0
          ),
        };
      });
      const c2TotSup = roundCleanF(c2Pairs.reduce((a, b) => a + b.sup, 0));
      const c2TotNs = roundCleanF(c2Pairs.reduce((a, b) => a + b.ns, 0) + almacenC2);

      const faldPairs = dayColStarts.map((colIdx, idx) => {
        const live = c2Days[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.falditas
              : parseFloat(String(r14[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: 0,
        };
      });
      const faldTotSup = roundCleanF(faldPairs.reduce((a, b) => a + b.sup, 0));

      const totalRevCelda1 = roundCleanF(revTotSup + fbRevTotSup);
      const totalPlusRevC1 = roundCleanF(c1TotNs + totalRevCelda1);
      totalPlusRevHeaderValue = String(totalPlusRevC1);

      const s9Val = (r9[18] || '').trim();
      const s10Val = String(revTotSup);
      const s11Val = String(fbRevTotSup);
      const s12Val = String(totalRevCelda1);
      const s13Val = (r13[18] || '').trim() || 'REVERSIBLES C2';
      const s14Val = String(faldTotSup);
      const s15Val = (r15[18] || '').trim();
      const s16Val = (r16[18] || '').trim() || '0';

      summaryRowsList.push(
        {
          id: 'c1_main',
          lineKey: 'CELDA 1',
          supervisorName: supNameC1,
          moduleLabel: (r9[1] || 'CELDA 1 - APPAREL').trim(),
          dayPairs: c1Pairs,
          meta: metaC1,
          prodTotalSup: c1TotSup,
          prodTotalNs: c1TotNs,
          diferencia: roundCleanF(c1TotNs - c1TotSup),
          faltaAlmacen: almacenC1,
          extraSVal: s9Val,
        },
        {
          id: 'c1_rev',
          supervisorName: '',
          moduleLabel: 'REVERSIBLE',
          isSubMetric: true,
          dayPairs: revPairs,
          meta: 0,
          prodTotalSup: revTotSup,
          prodTotalNs: 0,
          diferencia: 0,
          faltaAlmacen: 0,
          extraSVal: s10Val,
        },
        {
          id: 'c1_fbrev',
          supervisorName: '',
          moduleLabel: 'FB. REV.',
          isSubMetric: true,
          dayPairs: fbRevPairs,
          meta: 0,
          prodTotalSup: fbRevTotSup,
          prodTotalNs: 0,
          diferencia: 0,
          faltaAlmacen: 0,
          extraSVal: s11Val,
        },
        {
          id: 'c1_subtotal',
          supervisorName: '',
          moduleLabel: 'TOTAL CELDA 1',
          isSubTotal: true,
          dayPairs: c1Pairs,
          meta: metaC1,
          prodTotalSup: c1TotSup,
          prodTotalNs: c1TotNs,
          diferencia: roundCleanF(c1TotNs - c1TotSup),
          faltaAlmacen: almacenC1,
          extraSVal: s12Val,
        },
        {
          id: 'c2_main',
          lineKey: 'CELDA 2',
          supervisorName: supNameC2,
          moduleLabel: (r13[1] || 'CELDA 2 - APPAREL').trim(),
          dayPairs: c2Pairs,
          meta: metaC2,
          prodTotalSup: c2TotSup,
          prodTotalNs: c2TotNs,
          diferencia: roundCleanF(c2TotNs - c2TotSup),
          faltaAlmacen: almacenC2,
          extraSVal: s13Val,
        },
        {
          id: 'c2_falditas',
          supervisorName: '',
          moduleLabel: 'FALDITAS',
          isSubMetric: true,
          dayPairs: faldPairs,
          meta: 0,
          prodTotalSup: faldTotSup,
          prodTotalNs: 0,
          diferencia: 0,
          faltaAlmacen: 0,
          extraSVal: s14Val,
        },
        {
          id: 'c2_subtotal',
          supervisorName: '',
          moduleLabel: 'TOTAL CELDA 2',
          isSubTotal: true,
          dayPairs: c2Pairs,
          meta: metaC2,
          prodTotalSup: c2TotSup,
          prodTotalNs: c2TotNs,
          diferencia: roundCleanF(c2TotNs - c2TotSup),
          faltaAlmacen: almacenC2,
          extraSVal: s15Val,
        }
      );

      const grandPairs = dayColStarts.map((_, idx) => ({
        sup: roundCleanF(c1Pairs[idx].sup + c2Pairs[idx].sup),
        ns: roundCleanF(c1Pairs[idx].ns + c2Pairs[idx].ns),
      }));
      const grandSup = roundCleanF(c1TotSup + c2TotSup);
      const grandNs = roundCleanF(c1TotNs + c2TotNs);
      summaryRowsList.push({
        id: 'c1c2_grand_total',
        supervisorName: 'TOTAL',
        moduleLabel: 'C1 + C2',
        isGrandTotal: true,
        dayPairs: grandPairs,
        meta: roundCleanF(metaC1 + metaC2),
        prodTotalSup: grandSup,
        prodTotalNs: grandNs,
        diferencia: roundCleanF(grandNs - grandSup),
        faltaAlmacen: roundCleanF(almacenC1 + almacenC2),
        extraSVal: s16Val,
      });
    } else {
      const lineDays = calcLineMetrics(selectedLine);
      const almacenSingle = roundCleanF(
        parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine(selectedLine)] || '0') || 0
      );
      const supRow = vals[9] || [];
      const supName = (supRow[0] || '').trim();
      const modNum = (supRow[1] || selectedLine).trim();
      const metaVal = roundCleanF(parseFloat(String(supRow[14] || '0').replace(/,/g, '')) || 0);

      const pairs = dayColStarts.map((colIdx, idx) => {
        const live = lineDays[idx];
        return {
          sup: roundCleanF(
            live.hasData
              ? live.sup
              : parseFloat(String(supRow[colIdx] || '0').replace(/,/g, '')) || 0
          ),
          ns: roundCleanF(
            live.hasData
              ? live.ns
              : parseFloat(String(supRow[colIdx + 1] || '0').replace(/,/g, '')) || 0
          ),
        };
      });
      const totSup = roundCleanF(pairs.reduce((a, b) => a + b.sup, 0));
      const totNs = roundCleanF(pairs.reduce((a, b) => a + b.ns, 0) + almacenSingle);

      summaryRowsList.push(
        {
          id: 'single_main',
          lineKey: selectedLine,
          supervisorName: supName,
          moduleLabel: modNum,
          dayPairs: pairs,
          meta: metaVal,
          prodTotalSup: totSup,
          prodTotalNs: totNs,
          diferencia: roundCleanF(totNs - totSup),
          faltaAlmacen: almacenSingle,
        },
        {
          id: 'single_total',
          supervisorName: 'TOTAL',
          moduleLabel: modNum,
          isGrandTotal: true,
          dayPairs: pairs,
          meta: metaVal,
          prodTotalSup: totSup,
          prodTotalNs: totNs,
          diferencia: roundCleanF(totNs - totSup),
          faltaAlmacen: almacenSingle,
        }
      );
    }

    const subtitle =
      diagnosticNotes.length > 0
        ? `${baseSubtitle} | DIFERENCIA EN CAPTURA: ${diagnosticNotes.join(' • ')}`
        : `${baseSubtitle} | ✓ CUADRADO CON BD CAPTURA`;

    const c1OrdersList: ParsedSupervisorOrderRowF[] = [];
    const c2OrdersList: ParsedSupervisorOrderRowF[] = [];
    const singleOrdersList: ParsedSupervisorOrderRowF[] = [];
    const hasFullWeekLoaded = DIAS_SEMANA.every((d) => Boolean(weekData[d]));

    const lookupLiveReported = (contractRaw: string, poRaw = '') => {
      const cUpper = contractRaw.trim().toUpperCase();
      const pUpper = poRaw.trim().toUpperCase();
      if (cUpper && liveReportedByContract.has(cUpper)) {
        return liveReportedByContract.get(cUpper)!;
      }
      if (pUpper && liveReportedByContract.has(pUpper)) {
        return liveReportedByContract.get(pUpper)!;
      }
      const baseFromContract = cUpper.replace(/[A-Z]+$/, '');
      if (baseFromContract && liveReportedByContract.has(baseFromContract)) {
        return liveReportedByContract.get(baseFromContract)!;
      }
      return undefined;
    };

    const wipC1 = wipOrdersByLine['CELDA 1'] || [];
    const wipC2 = wipOrdersByLine['CELDA 2'] || [];
    const wipSingle = wipOrdersByLine[selectedLine] || [];

    if (isDualC1C2) {
      if (wipC1.length > 0) {
        wipC1.forEach((w, idx) => {
          const liveRep = lookupLiveReported(w.contrato, w.po);
          const repNum = liveRep !== undefined ? liveRep : 0;
          const qtyNum = parseFloat(w.qty.replace(/,/g, '')) || 0;
          const edNum = parseFloat(w.ed.replace(/,/g, '')) || 0;
          const pcNum = qtyNum > 0 ? Math.max(0, roundCleanF(qtyNum - repNum - edNum)) : parseFloat(w.pc.replace(/,/g, '')) || 0;
          c1OrdersList.push({
            id: `wip_c1_${idx}_${w.contrato}`,
            orderNo: w.orderNo,
            shippingPo: w.po,
            shippingQty: w.qty,
            shippingStyle: w.style,
            shippingColor: w.color,
            contrato: w.contrato,
            reportado: String(repNum),
            ed: w.ed || '0',
            pcRaw: String(pcNum),
            pcNum,
            isPcZero: pcNum === 0,
          });
        });
      } else {
        for (let r = 19; r < vals.length; r++) {
          const row = vals[r] || [];
          const c1Ord = (row[0] || '').trim();
          const c1Cont = (row[1] || '').trim();
          const c1RepSheet = (row[2] || '').trim();
          const c1Ed = (row[3] || '').trim();
          const c1PcSheet = (row[4] || '').trim();

          if (c1Cont && c1Cont.toUpperCase() !== 'CONTRATO.') {
            const liveRep = lookupLiveReported(c1Cont);
            const sheetRepNum = parseFloat(c1RepSheet.replace(/,/g, '')) || 0;
            const resolvedRep =
              liveRep !== undefined
                ? liveRep
                : hasFullWeekLoaded
                ? 0
                : sheetRepNum;
            const repStr = String(resolvedRep);
            const pcNum = parseFloat(c1PcSheet.replace(/,/g, ''));
            const isZero = c1PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
            c1OrdersList.push({
              id: `c1_${r}_${c1Cont}`,
              orderNo: c1Ord,
              shippingPo: '',
              shippingQty: '',
              shippingStyle: '',
              shippingColor: '',
              contrato: c1Cont,
              reportado: repStr,
              ed: c1Ed,
              pcRaw: c1PcSheet,
              pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
              isPcZero: isZero,
            });
          }
        }
      }

      if (wipC2.length > 0) {
        wipC2.forEach((w, idx) => {
          const liveRep = lookupLiveReported(w.contrato, w.po);
          const repNum = liveRep !== undefined ? liveRep : 0;
          const qtyNum = parseFloat(w.qty.replace(/,/g, '')) || 0;
          const edNum = parseFloat(w.ed.replace(/,/g, '')) || 0;
          const pcNum = qtyNum > 0 ? Math.max(0, roundCleanF(qtyNum - repNum - edNum)) : parseFloat(w.pc.replace(/,/g, '')) || 0;
          c2OrdersList.push({
            id: `wip_c2_${idx}_${w.contrato}`,
            orderNo: w.orderNo,
            shippingPo: w.po,
            shippingQty: w.qty,
            shippingStyle: w.style,
            shippingColor: w.color,
            contrato: w.contrato,
            reportado: String(repNum),
            ed: w.ed || '0',
            pcRaw: String(pcNum),
            pcNum,
            isPcZero: pcNum === 0,
          });
        });
      } else {
        for (let r = 19; r < vals.length; r++) {
          const row = vals[r] || [];
          const c2Ord = (row[6] || '').trim();
          const c2Cont = (row[7] || '').trim();
          const c2RepSheet = (row[8] || '').trim();
          const c2Ed = (row[9] || '').trim();
          const c2PcSheet = (row[10] || '').trim();

          if (c2Cont && c2Cont.toUpperCase() !== 'CONTRATO.') {
            const liveRep = lookupLiveReported(c2Cont);
            const sheetRepNum = parseFloat(c2RepSheet.replace(/,/g, '')) || 0;
            const resolvedRep =
              liveRep !== undefined
                ? liveRep
                : hasFullWeekLoaded
                ? 0
                : sheetRepNum;
            const repStr = String(resolvedRep);
            const pcNum = parseFloat(c2PcSheet.replace(/,/g, ''));
            const isZero = c2PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
            c2OrdersList.push({
              id: `c2_${r}_${c2Cont}`,
              orderNo: c2Ord,
              shippingPo: '',
              shippingQty: '',
              shippingStyle: '',
              shippingColor: '',
              contrato: c2Cont,
              reportado: repStr,
              ed: c2Ed,
              pcRaw: c2PcSheet,
              pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
              isPcZero: isZero,
            });
          }
        }
      }
    } else if (wipSingle.length > 0) {
      wipSingle.forEach((w, idx) => {
        const liveRepMatch = lookupLiveReported(w.contrato, w.po);
        const effectiveRepNum = liveRepMatch !== undefined ? liveRepMatch : 0;
        const qtyNum = parseFloat(w.qty.replace(/,/g, '')) || 0;
        const edNum = parseFloat(w.ed.replace(/,/g, '')) || 0;
        const effectivePcNum =
          qtyNum > 0
            ? Math.max(0, roundCleanF(qtyNum - effectiveRepNum - edNum))
            : parseFloat(w.pc.replace(/,/g, '')) || 0;

        singleOrdersList.push({
          id: `wip_s_${idx}_${w.po}_${w.contrato}`,
          orderNo: w.orderNo,
          shippingPo: w.po,
          shippingQty: w.qty,
          shippingStyle: w.style,
          shippingColor: w.color,
          contrato: w.contrato,
          reportado: String(effectiveRepNum),
          ed: w.ed || '0',
          pcRaw: String(effectivePcNum),
          pcNum: effectivePcNum,
          isPcZero: effectivePcNum === 0,
        });
      });
    } else {
      for (let r = 16; r < vals.length; r++) {
        const row = vals[r] || [];
        const orderNo = (row[0] || '').trim();
        const shippingPo = (row[1] || '').trim();
        const shippingQty = (row[2] || '').trim();
        const shippingStyle = (row[3] || '').trim();
        const shippingColor = (row[4] || '').trim();
        const contrato = (row[6] || '').trim();
        const reportadoSheet = (row[7] || '').trim();
        const ed = (row[8] || '').trim();
        const pcRawSheet = (row[9] || '').trim();

        if (!shippingPo && !contrato && !shippingStyle) continue;
        if (contrato.toUpperCase() === 'CONTRATO.') continue;

        const qtyNum = parseFloat(shippingQty.replace(/,/g, '')) || 0;
        const edNum = parseFloat(ed.replace(/,/g, '')) || 0;
        const sheetRepNum = parseFloat(reportadoSheet.replace(/,/g, '')) || 0;
        const liveRepMatch = lookupLiveReported(contrato, shippingPo);

        const effectiveRepNum =
          liveRepMatch !== undefined
            ? liveRepMatch
            : hasFullWeekLoaded
            ? 0
            : sheetRepNum;
        const effectiveRepStr = String(effectiveRepNum);

        let effectivePcNum = parseFloat(pcRawSheet.replace(/,/g, ''));
        if ((liveRepMatch !== undefined || hasFullWeekLoaded) && qtyNum > 0) {
          effectivePcNum = Math.max(0, roundCleanF(qtyNum - effectiveRepNum - edNum));
        }
        const effectivePcStr = Number.isNaN(effectivePcNum)
          ? pcRawSheet
          : String(effectivePcNum);
        const isPcZero =
          effectivePcStr !== '' && !Number.isNaN(effectivePcNum) && effectivePcNum === 0;

        singleOrdersList.push({
          id: `s_${r}_${shippingPo}_${contrato}`,
          orderNo,
          shippingPo,
          shippingQty,
          shippingStyle,
          shippingColor,
          contrato,
          reportado: effectiveRepStr,
          ed,
          pcRaw: effectivePcStr,
          pcNum: Number.isNaN(effectivePcNum) ? 0 : effectivePcNum,
          isPcZero,
        });
      }
    }

    return {
      isDualC1C2,
      title,
      subtitle,
      semana,
      dayHeaders,
      totalPlusRevHeaderTop,
      totalPlusRevHeaderValue,
      summaryRows: summaryRowsList,
      singleOrders: singleOrdersList,
      c1Title: (vals[17]?.[1] || 'FULL DYE CELDA 1').trim(),
      c1Orders: c1OrdersList,
      c2Title: (vals[17]?.[7] || 'FULL DYE CELDA 2').trim(),
      c2Orders: c2OrdersList,
    };
  }, [
    supervisorSheet,
    selectedLine,
    selectedFileId,
    weekData,
    draftCells,
    faltaAlmacenByLine,
    getAlmacenKeyForLine,
    isOrderExcludedFromReport,
    wipOrdersByLine,
  ]);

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

  const weeklyValidation = useMemo(() => {
    const poMap = new Map<
      string,
      {
        po: string;
        totalReportadoWeek: number;
        maxPide: number;
        isTeamSpirit: boolean;
        isSharedPO: boolean;
        occurrences: POOccurrenceDetailF[];
      }
    >();

    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;

      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dayBlocks[lineKey];
        if (!blk) continue;

        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();

          if (!effectiveOrden) continue;

          const effectiveRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effectiveCap = Number(r.capturado) || 0;
          const effectivePide = Number(r.pide) || 0;
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
          if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

          const rowIsTS = detectsTeamSpiritF(effectiveOrden, effectiveCom, r.estilo);
          const rowIsShared = detectsSharedCommentF(effectiveCom);

          if (!poMap.has(effectiveOrden)) {
            poMap.set(effectiveOrden, {
              po: effectiveOrden,
              totalReportadoWeek: 0,
              maxPide: 0,
              isTeamSpirit: rowIsTS,
              isSharedPO: rowIsShared,
              occurrences: [],
            });
          }

          const entry = poMap.get(effectiveOrden)!;
          entry.totalReportadoWeek = roundCleanF(entry.totalReportadoWeek + effectiveRep);
          if (rowIsTS) entry.isTeamSpirit = true;
          if (rowIsShared) entry.isSharedPO = true;
          if (effectivePide > entry.maxPide) entry.maxPide = effectivePide;
          entry.occurrences.push({
            day: dayKey,
            line: lineKey,
            rowNumber: r.rowNumber,
            reportado: effectiveRep,
            capturado: effectiveCap,
            capturadoEn: (r.capturadoEn || '').trim(),
            pide: effectivePide,
            isTeamSpirit: rowIsTS,
          });
        }
      }
    }

    const statusByPO = new Map<string, POValidationStatusF>();
    const activeDayAlerts: POValidationStatusF[] = [];
    const allWeekAlerts: POValidationStatusF[] = [];

    poMap.forEach((entry, po) => {
      const countByDay = new Map<DiaSemana, number>();
      for (const occ of entry.occurrences) {
        countByDay.set(occ.day, (countByDay.get(occ.day) || 0) + 1);
      }

      const sameDayDuplicateDays: DiaSemana[] = [];
      countByDay.forEach((cnt, d) => {
        if (cnt > 1) sameDayDuplicateDays.push(d);
      });

      const isSameDayDuplicateInActiveDay =
        !entry.isSharedPO && !entry.isTeamSpirit && (countByDay.get(selectedDay) || 0) > 1;

      const isOverPide =
        !entry.isTeamSpirit && entry.maxPide > 0 && entry.totalReportadoWeek > entry.maxPide;
      const excessAmount = isOverPide
        ? roundCleanF(entry.totalReportadoWeek - entry.maxPide)
        : 0;

      const isMultiDayValidPartial =
        !entry.isTeamSpirit &&
        !entry.isSharedPO &&
        entry.occurrences.length > 1 &&
        sameDayDuplicateDays.length === 0 &&
        !isOverPide;

      const capByModule = new Map<string, number>();
      const activeDayOccs = entry.occurrences.filter((o) => o.day === selectedDay);
      for (const occ of activeDayOccs) {
        capByModule.set(
          occ.line,
          roundCleanF((capByModule.get(occ.line) || 0) + occ.capturado)
        );
        if (occ.capturadoEn) {
          const normCap = normalizeModuleCodeF(occ.capturadoEn);
          if (normCap && normCap !== occ.line && !capByModule.has(normCap)) {
            capByModule.set(normCap, 0);
          }
        }
      }
      const activeDayCapturedBreakdown: { label: string; qty: number }[] = [];
      capByModule.forEach((qty, label) => {
        activeDayCapturedBreakdown.push({ label, qty });
      });

      const status: POValidationStatusF = {
        po,
        totalReportadoWeek: entry.totalReportadoWeek,
        maxPide: entry.maxPide,
        occurrences: entry.occurrences,
        activeDayCapturedBreakdown,
        sameDayDuplicateDays,
        isSameDayDuplicateInActiveDay,
        isTeamSpirit: entry.isTeamSpirit,
        isSharedPO: entry.isSharedPO,
        isOverPide,
        isMultiDayValidPartial,
        excessAmount,
      };

      statusByPO.set(po, status);

      const appearsInActiveDay = entry.occurrences.some((o) => o.day === selectedDay);
      if (appearsInActiveDay && (isSameDayDuplicateInActiveDay || isOverPide)) {
        activeDayAlerts.push(status);
      }
      if (
        (!entry.isSharedPO && !entry.isTeamSpirit && sameDayDuplicateDays.length > 0) ||
        isOverPide
      ) {
        allWeekAlerts.push(status);
      }
    });

    const moduleMismatchAlerts: ModuleMismatchAlertF[] = [];
    const allWeekModuleMismatches: (ModuleMismatchAlertF & { day: DiaSemana })[] = [];
    const alertCountByLine: Record<string, number> = {};

    for (const dayKey of DIAS_SEMANA) {
      const dBlocks = weekData[dayKey];
      if (!dBlocks) continue;
      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dBlocks[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effectiveRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
          if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

          const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
          const rowIsSharedComment =
            detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
          const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
          const hasModuleMismatch = Boolean(
            !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
          );

          if (hasModuleMismatch) {
            allWeekModuleMismatches.push({
              day: dayKey,
              po: effectiveOrden,
              rowNumber: r.rowNumber,
              reportedIn: lineKey,
              capturedIn: r.capturadoEn.trim(),
              reportado: effectiveRep,
            });
            if (dayKey === selectedDay) {
              moduleMismatchAlerts.push({
                po: effectiveOrden,
                rowNumber: r.rowNumber,
                reportedIn: lineKey,
                capturedIn: r.capturadoEn.trim(),
                reportado: effectiveRep,
              });
            }
          }
        }
      }
    }

    for (const lineKey of LINEAS_CUADRE_F) {
      let count = 0;
      const blk = linesData[lineKey];
      if (blk) {
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;

          const effectiveOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          const effectiveCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
          if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

          const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
          const hasDupOrExcess = Boolean(
            st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
          );

          const rowIsSharedComment =
            detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
          const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
          const hasModuleMismatch = Boolean(
            !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
          );

          if (hasDupOrExcess || hasModuleMismatch) count++;
        }
      }
      alertCountByLine[lineKey] = count;
    }

    return {
      statusByPO,
      activeDayAlerts,
      moduleMismatchAlerts,
      allWeekAlerts,
      allWeekModuleMismatches,
      alertCountByLine,
    };
  }, [weekData, linesData, draftCells, selectedDay, isOrderExcludedFromReport]);

  // Todas las filas de la semana correspondientes al PO seleccionado en el panel paralelo
  const parallelPoRows = useMemo(() => {
    if (!parallelEditingPo) return [];
    const targetPo = parallelEditingPo.trim().toUpperCase();
    const list: { day: DiaSemana; line: LineaCuadreF; row: CuadreFLineRow }[] = [];

    for (const dayKey of DIAS_SEMANA) {
      const dBlocks = weekData[dayKey];
      if (!dBlocks) continue;
      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dBlocks[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const effOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          if (effOrden === targetPo) {
            list.push({ day: dayKey, line: lineKey, row: r });
          }
        }
      }
    }
    return list;
  }, [parallelEditingPo, weekData, draftCells]);

  const faltaPorCapturarByModule = useMemo(() => {
    const orderMap = new Map<
      string,
      {
        module: LineaCuadreF;
        orden: string;
        estilo: string;
        color: string;
        reportado: number;
        capturado: number;
        falta: number;
        days: string[];
        isTS: boolean;
      }
    >();

    for (const dayKey of DIAS_SEMANA) {
      const dayBlocks = weekData[dayKey];
      if (!dayBlocks) continue;
      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dayBlocks[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

          const effOrden = (
            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
          )
            .trim()
            .toUpperCase();
          if (!effOrden) continue;
          const effCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;
          if (parsePriorWeekCaptureF(effCom).isPrior) continue;
          if (isOrderExcludedFromReport(lineKey, effOrden)) continue;

          const effRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effCap = Number(r.capturado) || 0;
          const isTS = detectsTeamSpiritF(effOrden, effCom, r.estilo);
          const k = `${lineKey}::${effOrden}`;

          if (!orderMap.has(k)) {
            orderMap.set(k, {
              module: lineKey,
              orden: effOrden,
              estilo: r.estilo || '',
              color: r.color || '',
              reportado: 0,
              capturado: 0,
              falta: 0,
              days: [],
              isTS,
            });
          }
          const item = orderMap.get(k)!;
          item.reportado = roundCleanF(item.reportado + effRep);
          item.capturado = roundCleanF(item.capturado + effCap);
          if (!item.days.includes(dayKey.slice(0, 3))) item.days.push(dayKey.slice(0, 3));
        }
      }
    }

    const byModule: Record<
      LineaCuadreF,
      {
        module: LineaCuadreF;
        items: {
          orden: string;
          estilo: string;
          color: string;
          reportado: number;
          capturado: number;
          falta: number;
          days: string[];
        }[];
        totalFalta: number;
      }
    > = {} as any;

    for (const m of LINEAS_CUADRE_F) {
      byModule[m] = { module: m, items: [], totalFalta: 0 };
    }

    let grandFaltaPcs = 0;
    let grandFaltaOrders = 0;

    orderMap.forEach((item) => {
      if (item.isTS && item.capturado > 0) return;
      const gap = roundCleanF(item.reportado - item.capturado);
      if (gap > 0 || (item.reportado > 0 && item.capturado === 0)) {
        const pendingPcs = gap > 0 ? gap : item.reportado;
        byModule[item.module].items.push({
          orden: item.orden,
          estilo: item.estilo,
          color: item.color,
          reportado: item.reportado,
          capturado: item.capturado,
          falta: pendingPcs,
          days: item.days,
        });
        byModule[item.module].totalFalta = roundCleanF(
          byModule[item.module].totalFalta + pendingPcs
        );
        grandFaltaPcs = roundCleanF(grandFaltaPcs + pendingPcs);
        grandFaltaOrders++;
      }
    });

    return {
      modules: LINEAS_CUADRE_F.map((m) => byModule[m]),
      grandFaltaPcs,
      grandFaltaOrders,
    };
  }, [weekData, draftCells, isOrderExcludedFromReport]);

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

  const filteredSummaryRows = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    if (!q) return summaryRows;
    return summaryRows.filter((rowVals, rIdx) => {
      if (rIdx < 2) return true;
      return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
    });
  }, [summaryRows, summarySearchTerm]);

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
                ) : pendingSyncCount > 0 || isRowActionLoading ? (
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

                {/* Solo mostrar usuarios que están trabajando en vivo dentro de CUADRE F (abre ficha global al clic) */}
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
                  loadSummaryTab(activeView, selectedFileId);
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

      {/* PANTALLA COMPLETA: MODO DIGITACIÓN */}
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

      {/* VISTA ESPECIAL EN PANTALLA COMPLETA: MODO CUADRE */}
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

      {/* VISTA 1: INICIO / AVISOS (RESUMEN SEMANAL COMPLETO + EDICIÓN EN PARALELO AL HACER CLIC) */}
      {activeView === 'DIAS_LINEAS' && (
        <div className="space-y-4">
          <div
            className={`grid grid-cols-1 ${
              parallelEditingPo ? 'xl:grid-cols-12 gap-4 items-start' : ''
            }`}
          >
            {/* COLUMNA IZQUIERDA (O COMPLETA): RESUMEN SEMANAL DE ERRORES CLICABLES */}
            <div className={parallelEditingPo ? 'xl:col-span-6 space-y-3' : 'space-y-3'}>
              {weeklyValidation.allWeekAlerts.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-500/60 text-rose-100 text-xs space-y-2 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
                  <div className="flex items-center justify-between gap-2 font-black uppercase text-rose-300">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 animate-pulse" />
                      <span>
                        ¡Revisar y Corregir PO en Toda la Semana ({weeklyValidation.allWeekAlerts.length})!
                      </span>
                    </div>
                    <span className="text-[10px] font-normal text-rose-200">
                      Haz clic en un aviso para editarlo en paralelo
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                    {weeklyValidation.allWeekAlerts.map((alert) => {
                      const locationsText = alert.occurrences
                        .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado} pcs]`)
                        .join(' + ');
                      const isEditingThis = parallelEditingPo === alert.po;

                      return (
                        <button
                          key={alert.po}
                          type="button"
                          onClick={() => setParallelEditingPo(alert.po)}
                          className={`w-full text-left flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                            isEditingThis
                              ? 'bg-rose-600/45 border-white ring-2 ring-white/60'
                              : 'bg-rose-950/65 hover:bg-rose-900/70 border-rose-500/40'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-black text-white bg-rose-600 px-2 py-0.5 rounded">
                              {alert.po}
                            </span>

                            {alert.isOverPide && (
                              <span className="font-bold text-rose-200">
                                Excede Pide{alert.isSharedPO ? ' (Compartido)' : ''}:{' '}
                                <strong className="text-white">{alert.totalReportadoWeek}</strong> vs{' '}
                                <strong className="text-amber-300">{alert.maxPide}</strong> (
                                <strong className="text-rose-300">+{alert.excessAmount}</strong>)
                              </span>
                            )}

                            {alert.sameDayDuplicateDays.length > 0 && !alert.isOverPide && (
                              <span className="font-bold text-rose-200">
                                Repetido en {alert.sameDayDuplicateDays.join(', ')}
                              </span>
                            )}

                            <span className="text-gray-300 font-mono text-[11px]">
                              → <strong>{locationsText}</strong>
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 text-white text-[10px] font-black shrink-0">
                            <Edit3 className="w-3 h-3" />
                            <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {weeklyValidation.allWeekModuleMismatches.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/60 text-amber-100 text-xs space-y-2 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
                  <div className="flex items-center justify-between gap-2 font-black uppercase text-amber-300">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                      <span>
                        ¡Diferencias de Módulo en Toda la Semana ({weeklyValidation.allWeekModuleMismatches.length})!
                      </span>
                    </div>
                    <span className="text-[10px] font-normal text-amber-200">
                      Clic para editar en paralelo
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                    {weeklyValidation.allWeekModuleMismatches.map((m, idx) => {
                      const isEditingThis = parallelEditingPo === m.po;
                      return (
                        <button
                          key={`${m.day}_${m.po}_${m.reportedIn}_${m.rowNumber}_${idx}`}
                          type="button"
                          onClick={() => setParallelEditingPo(m.po)}
                          className={`w-full text-left flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                            isEditingThis
                              ? 'bg-amber-500/35 border-white ring-2 ring-white/60'
                              : 'bg-amber-950/65 hover:bg-amber-900/70 border-amber-500/40'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-[10px] font-black">
                              {m.day}
                            </span>
                            <span className="font-mono font-black text-black bg-amber-400 px-2 py-0.5 rounded">
                              {m.po}
                            </span>
                            <span>
                              Reportado en <strong className="text-[#00f2fe]">{m.reportedIn}</strong>{' '}
                              (Fila <strong>#{m.rowNumber}</strong>, {m.reportado} pcs), capturado en{' '}
                              <strong className="text-amber-300">{m.capturedIn}</strong>.
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 text-white text-[10px] font-black shrink-0">
                            <Edit3 className="w-3 h-3" />
                            <span>{isEditingThis ? 'Editando' : 'Editar'}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {weeklyValidation.allWeekAlerts.length === 0 &&
                weeklyValidation.allWeekModuleMismatches.length === 0 && (
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2 font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Sin errores de PO ni diferencias de módulo en toda la semana. Todo cuadrado.
                    </span>
                  </div>
                )}
            </div>

            {/* COLUMNA DERECHA PARALELA: EDITOR INSTANTÁNEO DE TODAS LAS APARICIONES DEL PO SELECCIONADO */}
            {parallelEditingPo && (
              <div className="xl:col-span-6 bg-[#12161f] border-2 border-[#00f2fe]/60 rounded-2xl p-4 shadow-2xl space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe]">
                      <Edit3 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-xs font-black uppercase text-white flex items-center gap-2">
                        <span>Edición en Paralelo • PO</span>
                        <span className="px-2 py-0.5 rounded bg-[#00f2fe] text-black font-mono">
                          {parallelEditingPo}
                        </span>
                      </h3>
                      <p className="text-[11px] text-gray-400">
                        {parallelPoRows.length} aparición(es) en toda la semana • Edita directo y presiona Enter
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setParallelEditingPo(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-gray-200 hover:text-white text-xs font-black cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cerrar</span>
                  </button>
                </div>

                {parallelPoRows.length === 0 ? (
                  <div className="py-8 text-center text-xs text-emerald-300 font-bold">
                    ✓ Este PO ya fue corregido o no tiene filas pendientes.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[340px] custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-[#161b26] text-[10px] font-black uppercase text-gray-400 border-b border-white/10">
                        <tr>
                          <th className="py-2 px-2.5">Día / Mód</th>
                          <th className="py-2 px-2">Cap. PO_NS</th>
                          <th className="py-2 px-2 text-[#00f2fe]">Orden</th>
                          <th className="py-2 px-2 text-right text-emerald-400">Reportado</th>
                          <th className="py-2 px-2 text-right">Pide / Cap</th>
                          <th className="py-2 px-2 text-purple-300">Comentario</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {parallelPoRows.map(({ day, line, row }) => {
                          const ordenKey = `${day}_${line}_${row.rowNumber}_orden`;
                          const repKey = `${day}_${line}_${row.rowNumber}_reportado`;
                          const comKey = `${day}_${line}_${row.rowNumber}_comentario`;

                          const ordenVal =
                            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                          const repVal =
                            draftCells[repKey] !== undefined
                              ? draftCells[repKey]
                              : String(row.reportado);
                          const comVal =
                            draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                          return (
                            <tr
                              key={`${day}_${line}_${row.rowNumber}`}
                              className="hover:bg-white/5"
                            >
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedDay(day);
                                    setSelectedLine(line);
                                    setIsModoDigitacionOpen(true);
                                  }}
                                  title="Abrir esta fila en Modo Digitación"
                                  className="px-2 py-1 rounded bg-slate-800 hover:bg-[#00f2fe] text-amber-300 hover:text-black font-mono text-[10px] font-black transition-colors cursor-pointer"
                                >
                                  {day.slice(0, 3)} • {line} #{row.rowNumber}
                                </button>
                              </td>

                              <td className="py-2 px-2 font-mono text-[11px] font-bold text-amber-300">
                                {row.capturadoEn || '—'}
                              </td>

                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  disabled={isReadOnlyBackup}
                                  value={ordenVal}
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({
                                      ...prev,
                                      [ordenKey]: e.target.value.toUpperCase(),
                                    }))
                                  }
                                  onBlur={(e) => {
                                    const val = e.target.value.toUpperCase();
                                    if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                      commitCellChange(row, 'orden', val, line, day);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-28 px-2 py-1 rounded bg-[#12161f] border border-white/15 focus:border-[#00f2fe] font-mono text-xs font-bold text-[#00f2fe] uppercase outline-none"
                                />
                              </td>

                              <td className="py-2 px-2 text-right">
                                <input
                                  type="number"
                                  disabled={isReadOnlyBackup}
                                  value={repVal}
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({
                                      ...prev,
                                      [repKey]: e.target.value,
                                    }))
                                  }
                                  onBlur={(e) => {
                                    const val = e.target.value;
                                    if (
                                      roundCleanF(Number(val) || 0) !==
                                      roundCleanF(Number(row.reportado) || 0)
                                    ) {
                                      commitCellChange(row, 'reportado', val, line, day);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-20 px-2 py-1 text-right rounded bg-[#12161f] border border-emerald-500/40 focus:border-emerald-400 font-mono text-xs font-black text-emerald-300 outline-none"
                                />
                              </td>

                              <td className="py-2 px-2 text-right font-mono text-[11px] whitespace-nowrap">
                                <span className="text-amber-300">{row.pide}</span> /{' '}
                                <span className="text-white font-bold">{row.capturado}</span>
                              </td>

                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  disabled={isReadOnlyBackup}
                                  value={comVal}
                                  placeholder="Nota..."
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({
                                      ...prev,
                                      [comKey]: e.target.value,
                                    }))
                                  }
                                  onBlur={(e) => {
                                    const val = e.target.value;
                                    if (val.trim() !== String(row.comentario || '').trim()) {
                                      commitCellChange(row, 'comentario', val, line, day);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  className="w-32 px-2 py-1 rounded bg-[#12161f] border border-white/15 focus:border-purple-400 text-[11px] text-gray-200 outline-none"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-gray-400">
                Total Reportado ({selectedDay})
              </div>
              <div className="text-xl font-black font-mono text-pink-400 mt-1">
                {dayTotals.reportado.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-gray-400">
                Total Pide ({selectedDay})
              </div>
              <div className="text-xl font-black font-mono text-amber-300 mt-1">
                {dayTotals.pide.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-gray-400">
                Total Capturado N/S ({selectedDay})
              </div>
              <div className="text-xl font-black font-mono text-emerald-400 mt-1">
                {dayTotals.capturado.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-3.5">
              <div className="text-[10px] font-bold uppercase text-gray-400">
                Diferencia (Capturado - Reportado)
              </div>
              <div
                className={`text-xl font-black font-mono mt-1 ${
                  dayTotals.diferencia === 0
                    ? 'text-emerald-400'
                    : dayTotals.diferencia > 0
                    ? 'text-[#00f2fe]'
                    : 'text-rose-400'
                }`}
              >
                {dayTotals.diferencia > 0 ? `+${dayTotals.diferencia}` : dayTotals.diferencia}
              </div>
            </div>
          </div>

          <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center bg-[#0d1017] p-1 rounded-xl border border-white/10 gap-1">
                {DIAS_SEMANA.map((dia) => (
                  <button
                    key={dia}
                    type="button"
                    onClick={() => setSelectedDay(dia)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      selectedDay === dia
                        ? 'bg-[#00f2fe] text-[#0b0e14]'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {dia}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsSupervisorModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-400/50 text-xs font-black transition-all cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Hoja Supervisor ({supervisorTabName})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsPrintModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-xs font-black transition-all cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Imprimir {supervisorTabName}</span>
                </button>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar PO en todos los módulos..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className={`pl-8 pr-7 py-1.5 rounded-xl bg-[#0d1017] border text-xs text-white placeholder-gray-500 outline-none w-64 transition-colors ${
                      isGlobalSearchActive
                        ? 'border-[#00f2fe] shadow-[0_0_12px_rgba(0,242,254,0.2)]'
                        : 'border-white/10 focus:border-[#00f2fe]'
                    }`}
                  />
                  {isGlobalSearchActive && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      title="Limpiar búsqueda"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!isGlobalSearchActive ? (
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-gray-400 mr-1">
                      <Layers className="w-3.5 h-3.5 text-[#39ff14]" />
                      <span>Módulo:</span>
                    </div>

                    {LINEAS_CUADRE_F.map((lineKey) => {
                      const blk = linesData[lineKey];
                      const totalCap = blk ? Number(blk.sumCapturado) || 0 : 0;
                      const totalRep = effectiveSumReportadoByLine[lineKey] || 0;
                      const isSelected = selectedLine === lineKey;
                      const lineAlertCount = weeklyValidation.alertCountByLine[lineKey] || 0;

                      return (
                        <button
                          key={lineKey}
                          type="button"
                          onClick={() => setSelectedLine(lineKey)}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                            lineAlertCount > 0
                              ? isSelected
                                ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                                : 'bg-rose-500/15 border-rose-500/50 text-rose-300 hover:border-rose-400'
                              : isSelected
                              ? 'bg-[#39ff14]/20 border-[#39ff14]/60 text-[#39ff14]'
                              : 'bg-[#0d1017] border-white/10 text-gray-300 hover:border-white/30'
                          }`}
                        >
                          <span>{lineKey}</span>
                          <span className="px-1.5 py-0.5 rounded bg-black/40 font-mono text-[10px] text-white">
                            Cap: {totalCap} / Rep: {totalRep}
                          </span>
                          {lineAlertCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[9px] font-black">
                              {lineAlertCount} REV
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {!isReadOnlyBackup && moduleSubMode === 'CAPTURA' && (
                    <div className="flex flex-wrap items-center gap-2 bg-[#0d1017] px-3 py-1.5 rounded-xl border border-white/10">
                      <span className="text-[10px] font-bold uppercase text-gray-400">Insertar</span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={insertCount}
                        onChange={(e) =>
                          setInsertCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                        }
                        className="w-11 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-[#00f2fe] outline-none"
                      />

                      <select
                        value={insertPosition}
                        onChange={(e) => setInsertPosition(e.target.value as 'above' | 'below')}
                        className="px-2 py-0.5 rounded bg-[#12161f] border border-white/15 text-[11px] font-bold text-amber-300 outline-none cursor-pointer"
                      >
                        <option value="below">Abajo de</option>
                        <option value="above">Arriba de</option>
                      </select>

                      <span className="text-[10px] font-bold uppercase text-gray-400">fila #</span>
                      <input
                        type="number"
                        min={2}
                        max={500}
                        value={effectiveAnchorRow}
                        onChange={(e) => {
                          const val = Math.max(2, Math.min(500, Number(e.target.value) || 2));
                          setInsertAnchorRow(val);
                          setSelectedRowNumbers([]);
                        }}
                        className="w-12 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-white outline-none"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          handleInsertRows(effectiveAnchorRow, insertPosition, insertCount)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar</span>
                      </button>

                      {selectedRowNumbers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRows(selectedRowNumbers)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar ({selectedRowNumbers.length})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleClearAllInLine}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                          confirmClearAllArmed
                            ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-300 animate-pulse'
                            : 'bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>
                          {confirmClearAllArmed
                            ? `¿Confirmar Borrar Todo ${selectedLine}?`
                            : 'Borrar Todo'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0d1017] p-1.5 rounded-xl border border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setModuleSubMode('CAPTURA');
                        setIsModoDigitacionOpen(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'CAPTURA'
                          ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                          : 'bg-emerald-500/15 hover:bg-emerald-400 text-emerald-300 hover:text-slate-950 border border-emerald-400/35'
                      }`}
                    >
                      <Keyboard className="w-3.5 h-3.5" />
                      <span>Modo Digitación ({selectedLine})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModuleSubMode('MATCH')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'MATCH'
                          ? 'bg-[#00f2fe] text-[#0b0e14] shadow-[0_0_12px_rgba(0,242,254,0.3)]'
                          : 'text-emerald-300/80 hover:text-emerald-200 hover:bg-emerald-500/10 border border-emerald-500/25'
                      }`}
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      <span>
                        Auditoría / Match ({supervisorTabName}: Capturado vs Reportado)
                      </span>
                    </button>
                  </div>

                  <span className="text-[11px] text-gray-400 px-2">
                    Módulo activo: <strong className="text-[#00f2fe]">{selectedLine}</strong> (Hoja{' '}
                    <strong className="text-white">{supervisorTabName}</strong>)
                  </span>
                </div>
              </div>
            ) : (
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#00f2fe] font-black">
                  <Search className="w-4 h-4" />
                  <span>
                    Búsqueda Global en todos los módulos de {selectedDay} ({visibleLineRows.length}{' '}
                    coincidencias)
                  </span>
                </div>
              </div>
            )}

            {/* RESULTADOS DE BÚSQUEDA GLOBAL */}
            {isGlobalSearchActive && (
              <div className="overflow-x-auto max-h-[52vh] custom-scrollbar border border-white/10 rounded-xl">
                {loadingDay ? (
                  <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                    <span>Buscando en Cuadre F...</span>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#0d1017] z-10">
                      <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                        <th className="py-3 px-2.5 text-center w-14">Fila</th>
                        <th className="py-3 px-3">Reportado En</th>
                        <th className="py-3 px-3 text-amber-300">Capturado En (PO_NS)</th>
                        <th className="py-3 px-3 text-[#00f2fe]">Orden</th>
                        <th className="py-3 px-3">Estilo</th>
                        <th className="py-3 px-3">Color</th>
                        <th className="py-3 px-3 text-right text-emerald-400">Reportado</th>
                        <th className="py-3 px-3 text-right">Pide</th>
                        <th className="py-3 px-3 text-right">Capturado</th>
                        <th className="py-3 px-3 text-purple-300">Comentario</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {visibleLineRows.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-12 text-center text-xs text-gray-500">
                            No se encontró "{searchTerm}" en ninguno de los 7 módulos de {selectedDay}.
                          </td>
                        </tr>
                      ) : (
                        visibleLineRows.map((row, rowIndex) => {
                          const rowModule = row.moduleKey;
                          const ordenKey = `${selectedDay}_${rowModule}_${row.rowNumber}_orden`;
                          const repKey = `${selectedDay}_${rowModule}_${row.rowNumber}_reportado`;
                          const comKey = `${selectedDay}_${rowModule}_${row.rowNumber}_comentario`;

                          const ordenDisplay =
                            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                          const repDisplay =
                            draftCells[repKey] !== undefined
                              ? draftCells[repKey]
                              : row.reportado === 0 && row.orden === ''
                              ? ''
                              : String(row.reportado);
                          const comDisplay =
                            draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                          const priorWeekInfo = parsePriorWeekCaptureF(comDisplay);
                          const normalizedOrden = ordenDisplay.trim().toUpperCase();
                          const isExcludedInCuadre = isOrderExcludedFromReport(
                            rowModule,
                            normalizedOrden
                          );
                          const poStatus = normalizedOrden
                            ? weeklyValidation.statusByPO.get(normalizedOrden)
                            : undefined;

                          const isRowTS = Boolean(
                            poStatus?.isTeamSpirit ||
                              detectsTeamSpiritF(ordenDisplay, comDisplay, row.estilo)
                          );
                          const isRowSharedPO = Boolean(
                            detectsSharedCommentF(comDisplay) || poStatus?.isSharedPO
                          );

                          const missingInContractsDb = Boolean(
                            normalizedOrden &&
                              !priorWeekInfo.isPrior &&
                              !isExcludedInCuadre &&
                              !isRowTS &&
                              Number(row.pide) === 0
                          );

                          const capturedNorm = row.capturadoEn
                            ? normalizeModuleCodeF(row.capturadoEn)
                            : '';
                          const hasModuleMismatch = Boolean(
                            !priorWeekInfo.isPrior &&
                              !isExcludedInCuadre &&
                              !isRowSharedPO &&
                              normalizedOrden &&
                              capturedNorm &&
                              capturedNorm !== rowModule
                          );

                          const hasRedAlert = Boolean(
                            !priorWeekInfo.isPrior &&
                              !isExcludedInCuadre &&
                              poStatus &&
                              (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                          );

                          return (
                            <tr
                              key={`${rowModule}_${row.rowNumber}`}
                              className={`transition-colors ${
                                hasRedAlert
                                  ? 'bg-rose-500/20'
                                  : hasModuleMismatch
                                  ? 'bg-amber-500/15'
                                  : 'hover:bg-white/5'
                              }`}
                            >
                              <td className="py-1.5 px-2.5 text-center font-mono text-gray-400">
                                #{row.rowNumber}
                              </td>
                              <td className="py-1.5 px-3 font-mono font-black">
                                <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/35 text-[#00f2fe] text-[10px]">
                                  {rowModule}
                                </span>
                              </td>
                              <td className="py-1.5 px-3 font-mono font-bold">
                                {row.capturadoEn || '—'}
                              </td>
                              <td className="py-1.5 px-3 font-mono font-bold">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${rowModule}_${row.rowNumber}_orden`] = el;
                                  }}
                                  type="text"
                                  disabled={isReadOnlyBackup}
                                  value={ordenDisplay}
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({
                                      ...prev,
                                      [ordenKey]: e.target.value.toUpperCase(),
                                    }))
                                  }
                                  onBlur={(e) => {
                                    if (skipGlobalBlurKeyRef.current === ordenKey) {
                                      skipGlobalBlurKeyRef.current = null;
                                      return;
                                    }
                                    const val = e.target.value.toUpperCase();
                                    if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                      setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                      commitCellChange(row, 'orden', val, rowModule);
                                    } else {
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[ordenKey];
                                        return next;
                                      });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      skipGlobalBlurKeyRef.current = ordenKey;
                                      const val = (e.target as HTMLInputElement).value.toUpperCase();
                                      if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                        setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                        commitCellChange(row, 'orden', val, rowModule);
                                      } else {
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[ordenKey];
                                          return next;
                                        });
                                      }
                                      focusNextField(rowIndex, 'orden', visibleLineRows);
                                    }
                                  }}
                                  className="w-32 px-2.5 py-1 rounded-lg border bg-[#0d1017]/80 border-white/10 focus:border-[#00f2fe] text-[#00f2fe] font-mono font-bold uppercase outline-none"
                                />
                              </td>
                              <td className="py-1.5 px-3 font-bold text-white">
                                {row.estilo || '—'}
                              </td>
                              <td className="py-1.5 px-3 font-mono text-gray-300">
                                {row.color || '—'}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono font-bold">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${rowModule}_${row.rowNumber}_reportado`] =
                                      el;
                                  }}
                                  type="number"
                                  disabled={isReadOnlyBackup}
                                  value={repDisplay}
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({ ...prev, [repKey]: e.target.value }))
                                  }
                                  onBlur={(e) => {
                                    if (skipGlobalBlurKeyRef.current === repKey) {
                                      skipGlobalBlurKeyRef.current = null;
                                      return;
                                    }
                                    const val = e.target.value;
                                    if (roundCleanF(Number(val) || 0) !== roundCleanF(Number(row.reportado) || 0)) {
                                      setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                      commitCellChange(row, 'reportado', val, rowModule);
                                    } else {
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[repKey];
                                        return next;
                                      });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      skipGlobalBlurKeyRef.current = repKey;
                                      const val = (e.target as HTMLInputElement).value;
                                      if (roundCleanF(Number(val) || 0) !== roundCleanF(Number(row.reportado) || 0)) {
                                        setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                        commitCellChange(row, 'reportado', val, rowModule);
                                      } else {
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[repKey];
                                          return next;
                                        });
                                      }
                                      focusNextField(rowIndex, 'reportado', visibleLineRows);
                                    }
                                  }}
                                  className="w-20 px-2 py-1 text-right rounded-lg border bg-[#0d1017]/80 border-white/10 focus:border-emerald-400 text-emerald-300 font-mono font-bold outline-none"
                                />
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                                {missingInContractsDb ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase">
                                    <Database className="w-3 h-3" />
                                    <span>Actualizar DATABASE</span>
                                  </span>
                                ) : (
                                  row.pide.toLocaleString()
                                )}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono font-black text-white">
                                {row.capturado.toLocaleString()}
                              </td>
                              <td className="py-1.5 px-3">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${rowModule}_${row.rowNumber}_comentario`] =
                                      el;
                                  }}
                                  type="text"
                                  disabled={isReadOnlyBackup}
                                  value={comDisplay}
                                  onChange={(e) =>
                                    setDraftCells((prev) => ({ ...prev, [comKey]: e.target.value }))
                                  }
                                  onBlur={(e) => {
                                    if (skipGlobalBlurKeyRef.current === comKey) {
                                      skipGlobalBlurKeyRef.current = null;
                                      return;
                                    }
                                    const val = e.target.value;
                                    if (val.trim() !== String(row.comentario || '').trim()) {
                                      setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                      commitCellChange(row, 'comentario', val, rowModule);
                                    } else {
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[comKey];
                                        return next;
                                      });
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      skipGlobalBlurKeyRef.current = comKey;
                                      const val = (e.target as HTMLInputElement).value;
                                      if (val.trim() !== String(row.comentario || '').trim()) {
                                        setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                        commitCellChange(row, 'comentario', val, rowModule);
                                      } else {
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[comKey];
                                          return next;
                                        });
                                      }
                                      focusNextField(rowIndex, 'comentario', visibleLineRows);
                                    }
                                  }}
                                  className="w-36 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-purple-400 text-gray-200 text-[11px] outline-none"
                                />
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* SUB-VISTA B: AUDITORÍA / MATCH */}
            {!isGlobalSearchActive && moduleSubMode === 'MATCH' && (
              <CuadreFMatchView
                supervisorSheet={supervisorSheet}
                supervisorTabName={supervisorTabName}
                selectedLine={selectedLine}
                selectedDay={selectedDay}
                weekData={weekData}
                loadingSupervisor={loadingSupervisor}
                authenticatedUser={authenticatedUser}
                onBlockedPopup={handleBlockedPopup}
              />
            )}
          </div>
        </div>
      )}

      {/* VISTA 2: PESTAÑAS DE RESUMEN */}
      {activeView !== 'DIAS_LINEAS' && activeView !== 'MODO_CUADRE' && (
        <div className="bg-[#12161f] border border-[#00f2fe]/25 rounded-2xl p-4 md:p-5 shadow-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide">
                  {activeView}
                </h3>
                <p className="text-[11px] text-gray-400">
                  {filteredSummaryRows.filter((r) => r.some((c) => String(c || '').trim() !== '')).length}{' '}
                  filas visibles • Vista nativa lista para impresión
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={`Buscar en ${activeView}...`}
                  value={summarySearchTerm}
                  onChange={(e) => setSummarySearchTerm(e.target.value)}
                  className="pl-8 pr-7 py-1.5 rounded-xl bg-[#0d1017] border border-white/10 focus:border-[#00f2fe] text-xs text-white placeholder-gray-500 outline-none w-56"
                />
                {summarySearchTerm && (
                  <button
                    type="button"
                    onClick={() => setSummarySearchTerm('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  printCuadreFSummaryTab({
                    filteredSummaryRows,
                    activeView,
                    activeFileName,
                    authenticatedUser,
                    onBlockedPopup: handleBlockedPopup,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(0,242,254,0.25)]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir {activeView}</span>
              </button>

              <button
                type="button"
                onClick={() => loadSummaryTab(activeView, selectedFileId)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 text-xs font-bold border border-white/10 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingSummary ? 'animate-spin text-amber-400' : ''
                  }`}
                />
                <span>Refrescar</span>
              </button>
            </div>
          </div>

          <div className="overflow-auto max-h-[68vh] custom-scrollbar border border-white/10 rounded-xl bg-[#0d1017]">
            {loadingSummary ? (
              <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span>Cargando hoja {activeView}...</span>
              </div>
            ) : filteredSummaryRows.length > 0 ? (
              <table className="w-full text-center text-xs border-collapse font-mono">
                <tbody>
                  {filteredSummaryRows.map((rowVals, rIdx) => {
                    const hasContent = rowVals.some((cell) => String(cell || '').trim() !== '');
                    if (!hasContent) return null;
                    const isTotalRow = rowVals.some((cell) =>
                      String(cell || '').toUpperCase().includes('TOTAL')
                    );
                    return (
                      <tr
                        key={rIdx}
                        className={`border-b border-white/10 ${
                          isTotalRow ? 'bg-white/[0.05] font-black' : 'hover:bg-white/5'
                        }`}
                      >
                        {rowVals.map((cellVal, cIdx) => {
                          const bg = (summaryBg[rIdx]?.[cIdx] || '').toLowerCase();
                          const isGreen = bg === '#00ff00' || bg === '#d4edda' || bg === '#b7e1cd';
                          const isRed = bg === '#ff0000' || bg === '#f8d7da' || bg === '#f4cccc';
                          const isBlueHeader = bg === '#1155cc' || bg === '#1c4587' || rIdx < 2;

                          return (
                            <td
                              key={cIdx}
                              className={`py-2 px-2.5 border-r border-white/5 whitespace-nowrap ${
                                isBlueHeader
                                  ? 'bg-[#161c28] text-[#00f2fe] font-black uppercase text-[10px]'
                                  : isGreen
                                  ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                                  : isRed
                                  ? 'bg-rose-500/20 text-rose-300 font-bold'
                                  : 'text-gray-200'
                              }`}
                            >
                              {cellVal}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="py-16 text-center text-xs text-gray-500">
                Sin datos disponibles en la pestaña {activeView}.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: HOJA DEL SUPERVISOR */}
      {isSupervisorModalOpen && (
        <div className="fixed inset-0 z-[10020] flex items-center justify-center p-3 md:p-5 bg-black/85 backdrop-blur-md">
          <div className="bg-[#0d1017] border border-amber-400/50 rounded-2xl w-full max-w-[1550px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-[#12161f] px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5">
                  <Eye className="w-4 h-4" /> Hoja del Supervisor • {supervisorTabName}
                </span>
                <div className="flex flex-wrap items-center gap-1 ml-2">
                  {LINEAS_CUADRE_F.map((lKey) => (
                    <button
                      key={lKey}
                      type="button"
                      onClick={() => setSelectedLine(lKey)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer transition-all ${
                        selectedLine === lKey
                          ? 'bg-amber-400 text-black'
                          : 'bg-white/5 text-gray-300 hover:bg-white/10'
                      }`}
                    >
                      {lKey}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsSupervisorModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
              <CuadreFSupervisorPanel
                parsedSupervisor={parsedSupervisor}
                supervisorTabName={supervisorTabName}
                selectedLine={selectedLine}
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
                onRefreshSupervisor={() =>
                  handleSyncAndRefreshSupervisor(selectedLine)
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: FALTA POR CAPTURAR */}
      {isFaltaCapturaModalOpen && (
        <div className="fixed inset-0 z-[10025] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-white text-slate-950 border-2 border-rose-500 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-rose-500 shrink-0">
              <div className="flex items-center gap-2.5">
                <ClipboardList className="w-5 h-5 text-rose-400" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wide">
                    Falta por Capturar por Módulo • Semana Completa
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Total pendiente:{' '}
                    <strong className="text-rose-400">
                      {faltaPorCapturarByModule.grandFaltaPcs.toLocaleString()} piezas
                    </strong>{' '}
                    en{' '}
                    <strong className="text-amber-300">
                      {faltaPorCapturarByModule.grandFaltaOrders} órdenes
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsFaltaCapturaModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50">
              {faltaPorCapturarByModule.grandFaltaOrders === 0 ? (
                <div className="py-12 text-center space-y-1">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <div className="text-sm font-black text-slate-900">
                    ¡No hay piezas pendientes por capturar en ningún módulo!
                  </div>
                </div>
              ) : (
                faltaPorCapturarByModule.modules
                  .filter((m) => m.items.length > 0)
                  .map((mGroup) => (
                    <div
                      key={mGroup.module}
                      className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs"
                    >
                      <div className="bg-slate-900 text-white px-3.5 py-2 flex items-center justify-between text-xs font-black">
                        <span className="text-emerald-400">{mGroup.module}</span>
                        <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-mono">
                          {mGroup.items.length} orden(es) • Falta: {mGroup.totalFalta.toLocaleString()} pcs
                        </span>
                      </div>
                      <table className="w-full text-left text-xs border-collapse font-mono">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-300 text-[10px] font-sans font-black uppercase text-slate-700">
                            <th className="py-2 px-3">PO / Contrato</th>
                            <th className="py-2 px-3">Estilo</th>
                            <th className="py-2 px-3">Color</th>
                            <th className="py-2 px-3">Días</th>
                            <th className="py-2 px-3 text-right">Reportado</th>
                            <th className="py-2 px-3 text-right">Capturado</th>
                            <th className="py-2 px-3 text-right text-rose-700">Falta</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {mGroup.items.map((it) => (
                            <tr key={it.orden} className="hover:bg-slate-50">
                              <td className="py-1.5 px-3 font-black text-slate-950">{it.orden}</td>
                              <td className="py-1.5 px-3 font-sans font-bold text-slate-700">
                                {it.estilo || '—'}
                              </td>
                              <td className="py-1.5 px-3 text-slate-600">{it.color || '—'}</td>
                              <td className="py-1.5 px-3 font-sans text-[11px] font-bold text-slate-600">
                                {it.days.join(', ')}
                              </td>
                              <td className="py-1.5 px-3 text-right font-bold text-blue-800">
                                {it.reportado.toLocaleString()}
                              </td>
                              <td className="py-1.5 px-3 text-right font-bold text-emerald-700">
                                {it.capturado.toLocaleString()}
                              </td>
                              <td className="py-1.5 px-3 text-right font-black text-rose-700 bg-rose-50">
                                {it.falta.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: SEMANA ACTUAL Y HISTORIAL DE SEMANAS */}
      {isWeeksModalOpen && (
        <div className="fixed inset-0 z-[10030] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-white text-slate-950 border-2 border-emerald-500 rounded-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-slate-950 text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-emerald-500 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wide">
                    Semanas de Producción • Cuadre F (6.1)
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Selecciona la semana activa o consulta copias cerradas en modo lectura
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsWeeksModalOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>Cerrar</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-100">
              <button
                type="button"
                onClick={() => {
                  setSelectedFileId('');
                  setIsWeeksModalOpen(false);
                }}
                className={`w-full p-4 rounded-xl border-2 text-left flex items-center justify-between transition-all cursor-pointer ${
                  selectedFileId === ''
                    ? 'bg-emerald-50 border-emerald-600 shadow-sm'
                    : 'bg-white border-slate-300 hover:border-slate-900'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px] font-black uppercase">
                      EN VIVO
                    </span>
                    <span className="text-sm font-black text-slate-950">
                      Semana Actual (Activa)
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Libro maestro editable en tiempo real (Lunes a Sábado)
                  </p>
                </div>
                {selectedFileId === '' && (
                  <span className="px-3 py-1 rounded-lg bg-slate-900 text-emerald-400 font-mono text-xs font-black">
                    ✓ Seleccionada
                  </span>
                )}
              </button>

              {backups.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-white border border-slate-300 text-xs text-slate-500">
                  No hay copias de semanas anteriores registradas aún.
                </div>
              ) : (
                backups.map((b, idx) => {
                  const isSel = selectedFileId === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedFileId(b.id);
                        setIsWeeksModalOpen(false);
                      }}
                      className={`w-full p-3.5 rounded-xl border-2 text-left flex items-center justify-between transition-all cursor-pointer ${
                        isSel
                          ? 'bg-amber-50 border-amber-500 shadow-sm'
                          : 'bg-white border-slate-300 hover:border-slate-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-[10px] font-black">
                            #{backups.length - idx}
                          </span>
                          <span className="text-xs font-black text-slate-950">{b.shortLabel}</span>
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold">
                            <Lock className="w-2.5 h-2.5" /> Solo Lectura
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-1">
                          {b.name} {b.updatedAt ? `• Guardado: ${b.updatedAt}` : ''}
                        </div>
                      </div>
                      {isSel && (
                        <span className="px-3 py-1 rounded-lg bg-amber-500 text-black font-mono text-xs font-black">
                          ✓ Activa
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL COMPARTIDO SUBIR CSV */}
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

      {/* MODAL DE IMPRESIÓN */}
      {isPrintModalOpen && parsedSupervisor && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-[#00f2fe]/45 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-[#00f2fe] flex items-center gap-2">
                <Printer className="w-4 h-4" /> IMPRIMIR HOJA SUPERVISOR: {supervisorTabName}
              </span>
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Selecciona qué órdenes deseas incluir en la hoja de impresión (incluye resumen semanal,
              Falta por Almacén y las {activeScreenshotsList.length} captura(s) pegada(s)):
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setIsPrintModalOpen(false);
                  printCuadreFSupervisor({
                    mode: 'filtered',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleC1Orders,
                    visibleC2Orders,
                    visibleSingleOrders,
                    visibleOrdersCount,
                    totalOrdersCount,
                    activeScreenshotsList,
                    onBlockedPopup: handleBlockedPopup,
                  });
                }}
                className="w-full p-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-emerald-300">
                    Solo las Órdenes Seleccionadas / Visibles
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Excluye las filas ocultas o con PC = 0 desmarcadas
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-black font-mono font-black text-xs">
                  {visibleOrdersCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsPrintModalOpen(false);
                  printCuadreFSupervisor({
                    mode: 'all',
                    parsedSupervisor,
                    supervisorTabName,
                    selectedDay,
                    authenticatedUser,
                    visibleC1Orders,
                    visibleC2Orders,
                    visibleSingleOrders,
                    visibleOrdersCount,
                    totalOrdersCount,
                    activeScreenshotsList,
                    onBlockedPopup: handleBlockedPopup,
                  });
                }}
                className="w-full p-3.5 rounded-xl bg-[#0d1017] hover:bg-white/5 border border-white/15 text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-white">
                    Todas las Órdenes del Módulo ({supervisorTabName})
                  </div>
                  <div className="text-[11px] text-gray-400 mt-0.5">
                    Listado completo incluyendo las que tienen PC = 0
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe] text-[#0b0e14] font-mono font-black text-xs">
                  {totalOrdersCount}
                </span>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Reiniciar Semana */}
      {isRestartModalOpen && (
        <div className="fixed inset-0 z-[10040] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <RotateCcw className="w-4 h-4" /> Confirmar Reinicio de Semana (Cuadre F)
              </span>
              <button
                type="button"
                onClick={() => setIsRestartModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Primero se creará automáticamente una <strong>copia de seguridad completa</strong> en
              Google Drive, luego se restaurarán los días de <strong>Lunes a Sábado</strong> desde{' '}
              <strong>FORMATO 7.1</strong> y se vaciarán <strong>CAPTURA</strong> y{' '}
              <strong>PO_NS</strong>.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsRestartModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restartingWeek}
                onClick={handleRestartWeek}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-50"
              >
                {restartingWeek ? 'Creando Backup y Reiniciando...' : 'Confirmar y Reiniciar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
