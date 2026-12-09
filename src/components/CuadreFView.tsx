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
  Upload,
  ChevronDown,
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

const WEEK_DATA_CACHE_PREFIX_F = 'boombah_cuadref_week_cache_v1_';
const SUPERVISOR_CACHE_PREFIX_F = 'boombah_cuadref_sup_cache_v1_';

interface MasterSheetMeta {
  name: string;
  gid: number;
  rowCount: number;
}

function bytesToBase64UrlSafe(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function compressCsvForUpload(
  text: string
): Promise<{ encoded: string; isGzip: boolean }> {
  const rawBytes = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return {
        encoded: bytesToBase64UrlSafe(new Uint8Array(buf)),
        isGzip: true,
      };
    } catch {}
  }
  return {
    encoded: bytesToBase64UrlSafe(rawBytes),
    isGzip: false,
  };
}

async function postToMasterDbNoCors(payload: Record<string, any>): Promise<void> {
  await fetch(MASTER_DB_APPS_SCRIPT_URL, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
}

function splitCsvIntoRowBatches(csvText: string, rowsPerBatch = 8000): string[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  if (lines.length <= rowsPerBatch) return [lines.join('\n')];

  const batches: string[] = [];
  for (let i = 0; i < lines.length; i += rowsPerBatch) {
    batches.push(lines.slice(i, i + rowsPerBatch).join('\n'));
  }
  return batches;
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

  const [loadingAllSupervisors, setLoadingAllSupervisors] = useState<boolean>(false);
  const [supervisorCacheVersion, setSupervisorCacheVersion] = useState<number>(0);
  const [readyOrderKeys, setReadyOrderKeys] = useState<Record<string, boolean>>({});
  const [excludedOrderKeys, setExcludedOrderKeys] = useState<Record<string, boolean>>({});

  const [searchTerm, setSearchTerm] = useState<string>('');

  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [activeFileName, setActiveFileName] = useState<string>('6.1 CUADRE F - SEMANA ACTUAL');
  const [activeFileUrl, setActiveFileUrl] = useState<string>(MASTER_CUADRE_F_SHEET_URL);
  const [isReadOnlyBackup, setIsReadOnlyBackup] = useState<boolean>(false);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);

  const masterCatalogRef = useRef<MasterCatalogPayload | null>((() => {
    try {
      const raw = localStorage.getItem(MASTER_DB_LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as MasterCatalogPayload;
        if (parsed && parsed.contracts) return parsed;
      }
    } catch {}
    return null;
  })());

  // Hidratación instantánea (0 ms) desde localStorage al abrir Cuadre F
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
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('above');
  const [insertAnchorRow, setInsertAnchorRow] = useState<number>(2);
  const [isRowActionLoading, setIsRowActionLoading] = useState<boolean>(false);
  const [confirmClearAllArmed, setConfirmClearAllArmed] = useState<boolean>(false);

  const [draftCells, setDraftCells] = useState<Record<string, string>>({});
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const mutationQueueRef = useRef<PendingCellMutationF[]>([]);
  const isProcessingQueueRef = useRef<boolean>(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [isRestartModalOpen, setIsRestartModalOpen] = useState<boolean>(false);
  const [restartingWeek, setRestartingWeek] = useState<boolean>(false);
  const [deletingClosed, setDeletingClosed] = useState<boolean>(false);
  const [sendingToWip, setSendingToWip] = useState<boolean>(false);

  // Estado del Menú Desplegable + Modal de Carga CSV a BOOMBAH_DB_MAESTRA_PRODUCCION
  const [isDbDropdownOpen, setIsDbDropdownOpen] = useState<boolean>(false);
  const dbDropdownRef = useRef<HTMLDivElement | null>(null);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState<boolean>(false);
  const [masterSheetsList, setMasterSheetsList] = useState<MasterSheetMeta[]>([
    { name: 'PO_NS FullDye & Apparel', gid: 0, rowCount: 0 },
    { name: 'DATABASE DE CONTRATOS', gid: 0, rowCount: 0 },
    { name: 'CAPTURA', gid: 0, rowCount: 0 },
    { name: 'PO_NS Mochilas', gid: 0, rowCount: 0 },
    { name: 'BDSIZES', gid: 0, rowCount: 0 },
    { name: 'MASTER', gid: 0, rowCount: 0 },
    { name: 'CustomizationQueue2Results', gid: 0, rowCount: 0 },
    { name: 'META', gid: 0, rowCount: 0 },
  ]);
  const [loadingMasterSheets, setLoadingMasterSheets] = useState<boolean>(false);
  const [csvTargetSheet, setCsvTargetSheet] = useState<string>('PO_NS FullDye & Apparel');
  const [csvUploadMode, setCsvUploadMode] = useState<'REPLACE' | 'APPEND'>('REPLACE');
  const [csvFileName, setCsvFileName] = useState<string>('');
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [csvPreviewLines, setCsvPreviewLines] = useState<string[]>([]);
  const [uploadingCsv, setUploadingCsv] = useState<boolean>(false);
  const [uploadProgressText, setUploadProgressText] = useState<string>('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (dbDropdownRef.current && !dbDropdownRef.current.contains(ev.target as Node)) {
        setIsDbDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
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
        setWeekData((prev) => enrichWeekDataWithMasterCatalogF(prev, payload));
        try {
          localStorage.setItem(MASTER_DB_LOCAL_CACHE_KEY, JSON.stringify(payload));
        } catch {}
      }
    } catch {}
  }, []);

  const fetchMasterSheetsList = useCallback(async () => {
    setLoadingMasterSheets(true);
    try {
      const res = await callMasterDbGAS({ action: 'GET_SHEETS_LIST' });
      if (res && res.success && Array.isArray(res.sheets) && res.sheets.length > 0) {
        setMasterSheetsList(res.sheets);
        setCsvTargetSheet((prev) =>
          res.sheets.some((s: MasterSheetMeta) => s.name === prev)
            ? prev
            : res.sheets[0].name
        );
      }
    } catch {} finally {
      setLoadingMasterSheets(false);
    }
  }, []);

  const openCsvUploadModal = useCallback(
    (preselectedSheet?: string) => {
      setIsDbDropdownOpen(false);
      if (preselectedSheet) setCsvTargetSheet(preselectedSheet);
      setCsvFileName('');
      setCsvRawText('');
      setCsvPreviewLines([]);
      setUploadProgressText('');
      setIsCsvModalOpen(true);
      fetchMasterSheetsList();
    },
    [fetchMasterSheetsList]
  );

  const handleCsvFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const buffer = ev.target?.result;
      if (!(buffer instanceof ArrayBuffer)) return;
      let decoded = new TextDecoder('utf-8').decode(buffer);
      if (decoded.includes('\uFFFD')) {
        decoded = new TextDecoder('windows-1252').decode(buffer);
      }
      setCsvRawText(decoded);
      const lines = decoded
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 6);
      setCsvPreviewLines(lines);
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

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

  // Paso 1 rápido: carga únicamente el día activo (~6x más veloz que toda la semana)
  const loadSingleDayData = useCallback(
    async (fileId: string, dayKey: DiaSemana, silent = false) => {
      const hasCached = Object.keys(weekDataRef.current).length > 0;
      if (!silent && !hasCached) setLoadingDay(true);
      try {
        const res = await callCuadreFGAS({ action: 'GET_DAY_DATA', fileId, day: dayKey });
        if (res && res.success && res.lines) {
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

  // Paso 2 completo: descarga los 6 días de la semana en bloque
  const loadWeekData = useCallback(
    async (fileId: string, silent = false) => {
      const hasCached = Object.keys(weekDataRef.current).length > 0;
      if (!silent && !hasCached) setLoadingDay(true);
      try {
        const res = await callCuadreFGAS({ action: 'GET_WEEK_DATA', fileId });
        if (res && res.success && res.weekLines) {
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

          setFaltaAlmacenByLine((prev) => {
            const next = { ...prev };
            if (res.faltaAlmacenC1 !== undefined) {
              const k1 = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_CELDA 1`;
              if (!next[k1]) next[k1] = res.faltaAlmacenC1 ? String(res.faltaAlmacenC1) : '';
            }
            if (res.faltaAlmacenC2 !== undefined) {
              const k2 = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_CELDA 2`;
              if (!next[k2]) next[k2] = res.faltaAlmacenC2 ? String(res.faltaAlmacenC2) : '';
            }
            if (res.faltaAlmacen !== undefined) {
              const k = `${ALMACEN_STORAGE_PREFIX_F}${fileId || 'active'}_${line}`;
              if (!next[k]) next[k] = res.faltaAlmacen ? String(res.faltaAlmacen) : '';
            }
            return next;
          });

          if (!silent && !cached) setHiddenOrderIds({});
        } else if (!silent && !cached) {
          setSupervisorSheet(null);
        }
      } catch {
        if (!silent && !cached) setSupervisorSheet(null);
      } finally {
        setLoadingSupervisor(false);
      }
    },
    [persistSupervisorCache]
  );

  const handleConfirmUploadCsv = async () => {
    if (!csvTargetSheet || !csvRawText.trim() || uploadingCsv) return;
    setUploadingCsv(true);
    setNotification(null);
    setUploadProgressText('Preparando lotes de filas...');

    try {
      const rowBatches = splitCsvIntoRowBatches(csvRawText, 8000);
      let totalRowsWritten = 0;

      for (let bIdx = 0; bIdx < rowBatches.length; bIdx++) {
        const batchMode = bIdx === 0 ? csvUploadMode : 'APPEND';
        const batchPrefix =
          rowBatches.length > 1 ? `Lote ${bIdx + 1}/${rowBatches.length} • ` : '';

        setUploadProgressText(`${batchPrefix}Comprimiendo GZIP...`);
        const { encoded, isGzip } = await compressCsvForUpload(rowBatches[bIdx]);
        const chunkSize = 400000;
        const chunks: string[] = [];
        for (let i = 0; i < encoded.length; i += chunkSize) {
          chunks.push(encoded.slice(i, i + chunkSize));
        }

        const uploadId = `csv_${Date.now()}_${bIdx}_${Math.random().toString(36).slice(2, 6)}`;

        for (let c = 0; c < chunks.length; c++) {
          setUploadProgressText(
            `${batchPrefix}Enviando paquete ${c + 1}/${chunks.length}...`
          );
          await postToMasterDbNoCors({
            action: 'UPLOAD_CSV_CHUNK',
            uploadId,
            idx: c,
            data: chunks[c],
          });
          if (c < chunks.length - 1) {
            await new Promise((r) => setTimeout(r, 350));
          }
        }

        setUploadProgressText(`${batchPrefix}Escribiendo filas en Google Sheets...`);
        await postToMasterDbNoCors({
          action: 'UPLOAD_CSV_COMMIT',
          uploadId,
          totalChunks: chunks.length,
          sheetName: csvTargetSheet,
          mode: batchMode,
          gzip: isGzip,
        });

        let commitRes: any = null;
        for (let attempt = 0; attempt < 25; attempt++) {
          await new Promise((r) => setTimeout(r, 800));
          try {
            const st = await callMasterDbGAS({
              action: 'UPLOAD_CSV_STATUS',
              uploadId,
            });
            if (st && !st.pending) {
              commitRes = st;
              break;
            }
          } catch {}
        }

        if (!commitRes) {
          throw new Error(
            `Tiempo de espera agotado en ${batchPrefix.replace(' • ', '')}. Verifica tu conexión e intenta nuevamente.`
          );
        }
        if (!commitRes.success) {
          throw new Error(commitRes.error || 'No se pudo guardar el CSV en DB Maestra.');
        }

        totalRowsWritten += Number(commitRes.rowsUploaded) || 0;
      }

      const uploadedSheet = csvTargetSheet;
      setIsCsvModalOpen(false);
      setCsvRawText('');
      setCsvFileName('');
      setCsvPreviewLines([]);
      setUploadProgressText('');
      setNotification({
        type: 'success',
        text: `Pestaña '${uploadedSheet}' actualizada correctamente con ${totalRowsWritten.toLocaleString()} filas en DB Maestra.`,
      });

      // Sincronizar catálogo maestro y pestañas locales en segundo plano sin bloquear la UI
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
        await loadMasterCatalog(true);
        await loadWeekData(selectedFileId, true);
        if (activeView === 'DIAS_LINEAS') {
          loadSupervisorSheet(selectedLine, selectedFileId, true);
        }
      })();
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: 'Error al subir CSV a DB Maestra: ' + (err.message || String(err)),
      });
    } finally {
      setUploadingCsv(false);
      setUploadProgressText('');
    }
  };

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

  // Restaurar caché local al cambiar de archivo/backup y diferir GET_BOOTSTRAP para no competir al abrir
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

  // Carga prioritaria en 2 pasos: 1) Día activo al instante -> 2) Semana completa en segundo plano
  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
    if (activeView === 'DIAS_LINEAS') {
      loadSingleDayData(selectedFileId, selectedDay, false);
      const t = setTimeout(() => {
        loadWeekData(selectedFileId, true);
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

  // Cuando cambia el día seleccionado, refrescar ese día si no hay ediciones pendientes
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
      if (pendingSyncCount > 0 || isRowActionLoading) return;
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

        if (res && res.success && res.row) {
          setWeekData((prev) => {
            const dayBlocks = prev[task.day] || {};
            const currentBlock = dayBlocks[task.line];
            if (!currentBlock) return prev;
            const catalog = masterCatalogRef.current;

            const nextRows = currentBlock.rows.map((r) => {
              if (r.rowNumber !== task.rowNumber) return r;
              const merged = { ...r, ...res.row, isEmpty: false };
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

  const handleInsertRows = async (
    anchorRowNumber: number,
    position: 'above' | 'below',
    countToInsert: number
  ) => {
    if (isReadOnlyBackup || isRowActionLoading) return;
    setIsRowActionLoading(true);
    setNotification(null);

    const targetStartRow =
      position === 'below'
        ? Math.min(98, anchorRowNumber + 1)
        : Math.max(2, anchorRowNumber);

    try {
      const res = await callCuadreFGAS({
        action: 'INSERT_ROWS',
        fileId: selectedFileId,
        day: selectedDay,
        line: selectedLine,
        atRow: String(targetStartRow),
        count: String(countToInsert),
      });

      if (res && res.success && res.lines) {
        setWeekData((prev) => {
          const next = enrichWeekDataWithMasterCatalogF(
            { ...prev, [selectedDay]: res.lines },
            masterCatalogRef.current
          );
          persistWeekCache(selectedFileId, next);
          return next;
        });
        setDraftCells({});
        setSelectedRowNumbers([]);
        setLastSync(new Date().toLocaleTimeString());
        loadSupervisorSheet(selectedLine, selectedFileId, true);
        setNotification({
          type: 'success',
          text: `Se insertaron ${countToInsert} fila(s) ${
            position === 'above' ? 'arriba' : 'abajo'
          } de la fila #${anchorRowNumber} en ${selectedLine}.`,
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron insertar filas.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setIsRowActionLoading(false);
    }
  };

  const handleDeleteRows = async (rowsToRemove: number[]) => {
    if (isReadOnlyBackup || isRowActionLoading || rowsToRemove.length === 0) return;
    setIsRowActionLoading(true);
    setNotification(null);

    try {
      const res = await callCuadreFGAS({
        action: 'DELETE_ROWS',
        fileId: selectedFileId,
        day: selectedDay,
        line: selectedLine,
        rows: rowsToRemove.join(','),
      });

      if (res && res.success && res.lines) {
        setWeekData((prev) => {
          const next = enrichWeekDataWithMasterCatalogF(
            { ...prev, [selectedDay]: res.lines },
            masterCatalogRef.current
          );
          persistWeekCache(selectedFileId, next);
          return next;
        });
        setDraftCells({});
        setSelectedRowNumbers([]);
        setLastSync(new Date().toLocaleTimeString());
        loadSupervisorSheet(selectedLine, selectedFileId, true);
        setNotification({
          type: 'success',
          text: `Se eliminaron ${rowsToRemove.length} fila(s) en ${selectedLine} (${selectedDay}).`,
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron eliminar las filas.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: err.message });
    } finally {
      setIsRowActionLoading(false);
    }
  };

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

  // Parseo nativo de la Hoja del Supervisor (respeta "No Sumar / Quitar")
  const parsedSupervisor = useMemo<ParsedSupervisorViewF | null>(() => {
    if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 18) {
      return null;
    }
    const vals = supervisorSheet.values;
    const isDualC1C2 = selectedLine === 'CELDA 1' || selectedLine === 'CELDA 2';
    const title = isDualC1C2
      ? 'CELDA 1 / CELDA 2'
      : (vals[1]?.[0] || supervisorSheet.sheetName || selectedLine).trim();
    const subtitle = (vals[3]?.[0] || 'REPORTE POR SEMANA DE PRODUCCIÓN').trim();
    const semana = (vals[4]?.[0] || '').trim();

    const dayColStarts = [2, 4, 6, 8, 10, 12];
    const dayLabels = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
    const dayHeaders = dayColStarts.map((colIdx, idx) => ({
      day: (vals[5]?.[colIdx] || dayLabels[idx]).trim(),
      date: (vals[6]?.[colIdx] || '').trim(),
    }));

    const liveReportedByContract = new Map<string, number>();
    const calcLineMetrics = (targetL: LineaCuadreF) => {
      return DIAS_SEMANA.map((dayKey) => {
        const blk = weekData[dayKey]?.[targetL];
        if (!blk) return { sup: 0, rev: 0, fbRev: 0, falditas: 0, hasData: false };
        let supSum = 0;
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
          revSum += effRev;
          fbRevSum += effFbRev;
          falditasSum += effFalditas;

          if (effOrden) {
            liveReportedByContract.set(
              effOrden,
              roundCleanF((liveReportedByContract.get(effOrden) || 0) + effRep)
            );
          }
        }
        return {
          sup: roundCleanF(supSum),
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
          ns: roundCleanF(parseFloat(String(r9[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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
          ns: roundCleanF(parseFloat(String(r10[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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
          ns: roundCleanF(parseFloat(String(r11[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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
          ns: roundCleanF(parseFloat(String(r13[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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
          ns: roundCleanF(parseFloat(String(r14[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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
          ns: roundCleanF(parseFloat(String(supRow[colIdx + 1] || '0').replace(/,/g, '')) || 0),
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

    const c1OrdersList: ParsedSupervisorOrderRowF[] = [];
    const c2OrdersList: ParsedSupervisorOrderRowF[] = [];
    const singleOrdersList: ParsedSupervisorOrderRowF[] = [];
    const hasWeekLoaded = Object.keys(weekData).length > 0;

    if (isDualC1C2) {
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];
        const c1Ord = (row[0] || '').trim();
        const c1Cont = (row[1] || '').trim();
        const c1RepSheet = (row[2] || '').trim();
        const c1Ed = (row[3] || '').trim();
        const c1PcSheet = (row[4] || '').trim();

        if (c1Cont && c1Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = liveReportedByContract.get(c1Cont.toUpperCase()) || 0;
          const repStr = hasWeekLoaded ? String(liveRep) : c1RepSheet || '0';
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

        const c2Ord = (row[6] || '').trim();
        const c2Cont = (row[7] || '').trim();
        const c2RepSheet = (row[8] || '').trim();
        const c2Ed = (row[9] || '').trim();
        const c2PcSheet = (row[10] || '').trim();

        if (c2Cont && c2Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = liveReportedByContract.get(c2Cont.toUpperCase()) || 0;
          const repStr = hasWeekLoaded ? String(liveRep) : c2RepSheet || '0';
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

        const contractUpper = contrato.toUpperCase();
        const qtyNum = parseFloat(shippingQty.replace(/,/g, '')) || 0;
        const edNum = parseFloat(ed.replace(/,/g, '')) || 0;
        const liveRepNum = liveReportedByContract.get(contractUpper) || 0;
        const effectiveRepStr = hasWeekLoaded ? String(liveRepNum) : reportadoSheet || '0';

        let effectivePcNum = parseFloat(pcRawSheet.replace(/,/g, ''));
        if (hasWeekLoaded && qtyNum > 0) {
          effectivePcNum = Math.max(0, roundCleanF(qtyNum - liveRepNum - edNum));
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
    weekData,
    draftCells,
    faltaAlmacenByLine,
    getAlmacenKeyForLine,
    isOrderExcludedFromReport,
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
    });

    const moduleMismatchAlerts: ModuleMismatchAlertF[] = [];
    const alertCountByLine: Record<string, number> = {};

    for (const lineKey of LINEAS_CUADRE_F) {
      let count = 0;
      const blk = linesData[lineKey];
      if (blk) {
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const repKey = `${selectedDay}_${lineKey}_${r.rowNumber}_reportado`;
          const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;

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
          const hasDupOrExcess = Boolean(
            st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
          );

          const rowIsSharedComment =
            detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
          const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
          const hasModuleMismatch = Boolean(
            !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
          );

          if (hasModuleMismatch) {
            moduleMismatchAlerts.push({
              po: effectiveOrden,
              rowNumber: r.rowNumber,
              reportedIn: lineKey,
              capturedIn: r.capturadoEn.trim(),
              reportado: effectiveRep,
            });
          }

          if (hasDupOrExcess || hasModuleMismatch) count++;
        }
      }
      alertCountByLine[lineKey] = count;
    }

    return { statusByPO, activeDayAlerts, moduleMismatchAlerts, alertCountByLine };
  }, [weekData, linesData, draftCells, selectedDay, isOrderExcludedFromReport]);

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

  const effectiveAnchorRow =
    selectedRowNumbers.length > 0
      ? selectedRowNumbers[selectedRowNumbers.length - 1]
      : insertAnchorRow;

  const filteredSummaryRows = useMemo(() => {
    const q = summarySearchTerm.trim().toLowerCase();
    if (!q) return summaryRows;
    return summaryRows.filter((rowVals, rIdx) => {
      if (rIdx < 2) return true;
      return rowVals.some((cell) => String(cell || '').toLowerCase().includes(q));
    });
  }, [summaryRows, summarySearchTerm]);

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

      {/* Encabezado Principal + Herramientas de Control de Producción */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#ff007f]/15 border border-[#ff007f]/40 text-[#ff007f]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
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
                    En Vivo
                  </span>
                )}
              </h2>
              <span className="text-xs text-gray-400">
                Archivo: <strong className="text-white">{activeFileName}</strong>
                {lastSync ? ` • Sincronizado: ${lastSync}` : ''}
                {authenticatedUser ? ` • Usuario: ${authenticatedUser}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Menú Desplegable: Actualizar Base de Datos (CSV) */}
            <div className="relative" ref={dbDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !isDbDropdownOpen;
                  setIsDbDropdownOpen(next);
                  if (next) fetchMasterSheetsList();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(16,185,129,0.2)]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Actualizar Base de Datos</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {isDbDropdownOpen && (
                <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 mt-1.5 sm:w-72 rounded-2xl bg-[#12161f] border border-emerald-400/40 shadow-2xl z-40 p-2 space-y-1">
                  <div className="px-2.5 py-1.5 text-[10px] font-black uppercase text-emerald-300 border-b border-white/10 flex items-center justify-between">
                    <span>Subir CSV a Pestaña Maestra</span>
                    {loadingMasterSheets && <RefreshCw className="w-3 h-3 animate-spin" />}
                  </div>
                  <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-0.5">
                    {masterSheetsList.map((sh) => (
                      <button
                        key={sh.name}
                        type="button"
                        onClick={() => openCsvUploadModal(sh.name)}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-emerald-500/15 text-xs text-gray-200 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span className="font-bold truncate">{sh.name}</span>
                        <span className="text-[10px] font-mono text-gray-400 ml-2 shrink-0">
                          {sh.rowCount > 0 ? `${sh.rowCount} filas` : 'CSV'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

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
                try {
                  await callCuadreFGAS({
                    action: 'SYNC_MASTER_TABLES',
                    syncLocalTabs: selectedFileId === '' ? 'true' : 'false',
                  });
                } catch {}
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

        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase text-gray-400 mr-1">
            <History className="w-3.5 h-3.5 text-[#00f2fe]" />
            <span>Semanas / Backups:</span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedFileId('')}
            className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
              selectedFileId === ''
                ? 'bg-[#39ff14]/20 text-[#39ff14] border border-[#39ff14]/50'
                : 'bg-[#0d1017] text-gray-400 hover:text-white border border-white/10'
            }`}
          >
            Semana Actual (Activa)
          </button>

          {backups.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedFileId(b.id)}
              title={`Consultar copia cerrada: ${b.name} (${b.updatedAt})`}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedFileId === b.id
                  ? 'bg-amber-500/25 text-amber-300 border border-amber-400/60'
                  : 'bg-[#0d1017] text-gray-300 hover:text-amber-300 border border-white/10'
              }`}
            >
              {b.shortLabel}
            </button>
          ))}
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

      {/* Selector de Módulo / Pestaña Principal del Libro + Botón Modo Digitación + Botón Modo Cuadre */}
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
          <span>Panel Supervisor (7 Módulos)</span>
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
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          selectedLine={selectedLine}
          onSelectLine={setSelectedLine}
          draftCells={draftCells}
          setDraftCells={setDraftCells}
          isReadOnlyBackup={isReadOnlyBackup}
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
            setActiveView('DIAS_LINEAS');
          }}
          commitCellChange={commitCellChange}
        />
      )}

      {/* VISTA 1: PANEL DE DÍAS / MÓDULOS + HOJA DEL SUPERVISOR */}
      {activeView === 'DIAS_LINEAS' && (
        <div className="space-y-4">
          {weeklyValidation.activeDayAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-500/60 text-rose-100 text-xs space-y-2 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
              <div className="flex items-center gap-2 font-black uppercase text-rose-300">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 animate-pulse" />
                <span>¡Revisar y Corregir PO en {selectedDay}!</span>
              </div>

              <div className="space-y-1.5 pl-7">
                {weeklyValidation.activeDayAlerts.map((alert) => {
                  const locationsText = alert.occurrences
                    .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado} pcs]`)
                    .join(' + ');

                  return (
                    <div
                      key={alert.po}
                      className="flex flex-wrap items-center gap-2 bg-rose-950/60 px-2.5 py-1.5 rounded-xl border border-rose-500/40"
                    >
                      <span className="font-mono font-black text-white bg-rose-600 px-2 py-0.5 rounded">
                        {alert.po}
                      </span>

                      {alert.isOverPide && (
                        <span className="font-bold text-rose-200">
                          Excede cantidad pedida{alert.isSharedPO ? ' (PO Compartido)' : ''}:
                          Reportado{' '}
                          <strong className="text-white">{alert.totalReportadoWeek}</strong> vs Pide{' '}
                          <strong className="text-amber-300">{alert.maxPide}</strong> (
                          <strong className="text-rose-300">+{alert.excessAmount} de más</strong>)
                        </span>
                      )}

                      {alert.isSameDayDuplicateInActiveDay && !alert.isOverPide && (
                        <span className="font-bold text-rose-200">
                          Repetido dentro de {selectedDay}
                        </span>
                      )}

                      <span className="text-gray-300 font-mono text-[11px]">
                        → Ubicación: <strong>{locationsText}</strong>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {weeklyValidation.moduleMismatchAlerts.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/60 text-amber-100 text-xs space-y-2 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
              <div className="flex items-center gap-2 font-black uppercase text-amber-300">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                <span>¡Diferencia de Módulo en {selectedDay} — Revisar y Corregir!</span>
              </div>

              <div className="space-y-1.5 pl-7">
                {weeklyValidation.moduleMismatchAlerts.map((m, idx) => (
                  <div
                    key={`${m.po}_${m.reportedIn}_${m.rowNumber}_${idx}`}
                    className="flex flex-wrap items-center gap-2 bg-amber-950/60 px-2.5 py-1.5 rounded-xl border border-amber-500/40"
                  >
                    <span className="font-mono font-black text-black bg-amber-400 px-2 py-0.5 rounded">
                      {m.po}
                    </span>
                    <span>
                      Reportado en <strong className="text-[#00f2fe]">{m.reportedIn}</strong> (Fila{' '}
                      <strong>#{m.rowNumber}</strong>, {m.reportado} pcs), pero figura capturado en{' '}
                      <strong className="text-amber-300">{m.capturedIn}</strong>.
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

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
                        <option value="above">Arriba de</option>
                        <option value="below">Abajo de</option>
                      </select>

                      <span className="text-[10px] font-bold uppercase text-gray-400">fila #</span>
                      <input
                        type="number"
                        min={2}
                        max={98}
                        value={effectiveAnchorRow}
                        onChange={(e) => {
                          const val = Math.max(2, Math.min(98, Number(e.target.value) || 2));
                          setInsertAnchorRow(val);
                          setSelectedRowNumbers([]);
                        }}
                        className="w-11 px-1.5 py-0.5 text-center rounded bg-[#12161f] border border-white/15 text-xs font-mono font-bold text-white outline-none"
                      />

                      <button
                        type="button"
                        disabled={isRowActionLoading}
                        onClick={() =>
                          handleInsertRows(effectiveAnchorRow, insertPosition, insertCount)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar</span>
                      </button>

                      {selectedRowNumbers.length > 0 && (
                        <button
                          type="button"
                          disabled={isRowActionLoading}
                          onClick={() => handleDeleteRows(selectedRowNumbers)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar ({selectedRowNumbers.length})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isRowActionLoading}
                        onClick={handleClearAllInLine}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer disabled:opacity-40 ${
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
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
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

            {/* RESULTADOS DE BÚSQUEDA GLOBAL (solo cuando escribes en el buscador) */}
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
                                    const val = e.target.value;
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[ordenKey];
                                      return next;
                                    });
                                    commitCellChange(row, 'orden', val, rowModule);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const val = (e.target as HTMLInputElement).value;
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[ordenKey];
                                        return next;
                                      });
                                      commitCellChange(row, 'orden', val, rowModule);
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
                                    const val = e.target.value;
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[repKey];
                                      return next;
                                    });
                                    commitCellChange(row, 'reportado', val, rowModule);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const val = (e.target as HTMLInputElement).value;
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[repKey];
                                        return next;
                                      });
                                      commitCellChange(row, 'reportado', val, rowModule);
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
                                    const val = e.target.value;
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[comKey];
                                      return next;
                                    });
                                    commitCellChange(row, 'comentario', val, rowModule);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      const val = (e.target as HTMLInputElement).value;
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[comKey];
                                        return next;
                                      });
                                      commitCellChange(row, 'comentario', val, rowModule);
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

          {/* PANEL DE HOJA DEL SUPERVISOR + CAPTURAS CTRL+V */}
          <CuadreMSupervisorPanel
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
            visibleSupervisorOrders={visibleSupervisorOrders}
            zeroPcCount={zeroPcCount}
            almacenKey={almacenKey}
            activeFaltaAlmacenStr={activeFaltaAlmacenStr}
            activeFaltaAlmacenNum={activeFaltaAlmacenNum}
            setFaltaAlmacenByLine={setFaltaAlmacenByLine}
            commitFaltaAlmacen={commitFaltaAlmacen}
            activeScreenshotsList={activeScreenshotsList}
            onPasteScreenshot={handlePasteScreenshot}
            onFileUploadScreenshot={handleFileUploadScreenshot}
            onUpdateScreenshotLabel={updateScreenshotLabel}
            onRemoveSingleScreenshot={removeSingleScreenshot}
            onClearAllScreenshots={handleClearAllScreenshots}
            onOpenPrintModal={() => setIsPrintModalOpen(true)}
            onRefreshSupervisor={() =>
              loadSupervisorSheet(selectedLine, selectedFileId, false)
            }
          />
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

      {/* MODAL SUBIR CSV A BASE DE DATOS MAESTRA */}
      {isCsvModalOpen && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-emerald-400/50 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-emerald-300 flex items-center gap-2">
                <Database className="w-4 h-4" /> Actualizar Pestaña en BOOMBAH_DB_MAESTRA_PRODUCCION
              </span>
              <button
                type="button"
                onClick={() => setIsCsvModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  1. Pestaña destino de la Base de Datos Maestra
                </label>
                <select
                  value={csvTargetSheet}
                  onChange={(e) => setCsvTargetSheet(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none focus:border-emerald-400"
                >
                  {masterSheetsList.map((sh) => (
                    <option key={sh.name} value={sh.name}>
                      {sh.name} {sh.rowCount > 0 ? `(${sh.rowCount} filas actuales)` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  2. Modo de actualización{' '}
                  {csvTargetSheet.toUpperCase() === 'CAPTURA'
                    ? '(en CAPTURA preserva Fila 1 y fórmula J1)'
                    : '(reemplaza toda la pestaña desde Fila 1)'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvUploadMode('REPLACE')}
                    className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                      csvUploadMode === 'REPLACE'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    {csvTargetSheet.toUpperCase() === 'CAPTURA'
                      ? 'Reemplazar Filas (2+)'
                      : 'Reemplazar Hoja Completa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCsvUploadMode('APPEND')}
                    className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                      csvUploadMode === 'APPEND'
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    Agregar Filas al Final
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 mb-1">
                  3. Seleccionar archivo CSV
                </label>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="w-full p-4 rounded-xl border-2 border-dashed border-white/20 hover:border-emerald-400 bg-[#0d1017] text-center transition-all cursor-pointer space-y-1"
                >
                  <Upload className="w-5 h-5 text-emerald-400 mx-auto" />
                  <div className="font-black text-white">
                    {csvFileName || 'Haz clic aquí para elegir el archivo .CSV'}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    Soporta delimitador por coma (,) o punto y coma (;) • Compresión GZIP rápida
                  </div>
                </button>
              </div>

              {csvPreviewLines.length > 0 && (
                <div className="bg-[#0d1017] border border-white/10 rounded-xl p-2.5 space-y-1">
                  <div className="text-[10px] font-black uppercase text-emerald-300">
                    Vista previa ({csvRawText.split(/\r?\n/).filter(Boolean).length} líneas detectadas):
                  </div>
                  <pre className="text-[10px] font-mono text-gray-300 overflow-x-auto max-h-28">
                    {csvPreviewLines.join('\n')}
                  </pre>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsCsvModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={uploadingCsv || !csvRawText.trim()}
                onClick={handleConfirmUploadCsv}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer disabled:opacity-40"
              >
                <Upload className={`w-3.5 h-3.5 ${uploadingCsv ? 'animate-bounce' : ''}`} />
                <span>
                  {uploadingCsv ? uploadProgressText || 'Subiendo...' : 'Subir CSV Ahora'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE IMPRESIÓN */}
      {isPrintModalOpen && parsedSupervisor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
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
