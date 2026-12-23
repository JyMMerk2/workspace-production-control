import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  FileSpreadsheet,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Lock,
  ExternalLink,
  X,
  AlertCircle,
  ShieldCheck,
  Edit2,
  AlertTriangle,
  Download,
  Send,
  Archive,
  Trash2,
  PackagePlus,
  Printer,
  MapPin,
  History,
  Loader2,
  Copy,
  Check,
  MonitorCheck,
  Eraser,
} from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import { NAVE6_KPI_TABLE } from '../utils/productionActivityTracker';
import {
  NewsoftCsvBatchModals,
  NewsoftCsvCandidateItem,
  NewsoftCsvClosedBatchLog,
  NewsoftCsvFailedItem,
  NewsoftCsvScopeChoice,
  openNewsoftBatchPreviewWindow,
} from './inventory/NewsoftCsvBatchModals';
import {
  SheetRowItem,
  ArchivedZeroItem,
  DigitadoMeta,
  Nave6ActivityEvent,
  InventoryDesgloseViewProps,
  LoteActivo,
  UserColorTheme,
  OverridesCacheMap,
  DeletedCodesCacheMap,
  DesgloseFilterTab,
  USER_COLOR_PALETTE,
  GOOGLE_SHEETS_URL,
  CSV_URL,
  MASTER_PIN,
  MAX_ARCHIVE_BATCH,
  MAX_NEWSOFT_CSV_BATCH,
  NEWSOFT_CLOSED_BATCHES_CACHE_KEY,
  DIGITADO_META_CACHE_KEY,
  ACTIVITY_LOG_CACHE_KEY,
  LOTES_CACHE_KEY,
  LOTES_BAR_POS_KEY,
  BROADCAST_CHANNEL_NAME,
  NETSUITE_SYNC_LOCK_ID,
} from './inventory/desgloseTypes';
import {
  broadcastSyncMessage,
  getInitials,
  toBoolFlag,
  toCleanNumber,
  parseLoteTarget,
  limpiarEtiquetaRevision,
  tieneDiferenciaCero,
  parseCSVExact,
  updateSheetRowGAS,
  postSheetRowGAS,
} from './inventory/desgloseHelpers';
import {
  exportToExcelXML,
  downloadTrashExcel,
  triggerNewsoftCsvFileDownload,
  openDesglosePrintWindow,
} from './inventory/desgloseExportUtils';
import { DesgloseLotesBar, ParsedLoteActivo } from './inventory/DesgloseLotesBar';
import {
  DesglosePrintModal,
  DesgloseNewItemModal,
  DesgloseTrashModal,
  DesgloseSecurityModals,
} from './inventory/DesgloseModals';

export type { Nave6ActivityEvent };

type EditableColKey = 'ns' | 'almacen' | 'salida' | 'nave7' | 'ubicacion' | 'comentario';
const EDITABLE_COL_ORDER: EditableColKey[] = [
  'ns',
  'almacen',
  'salida',
  'nave7',
  'ubicacion',
  'comentario',
];

const esCantidadActualizada = (comentario: string): boolean => {
  const c = String(comentario || '');
  return (
    /\[CANTIDAD\s+(ACTUALIZAD|SUMAD)/i.test(c) ||
    /\[NETSUITE\s+ACTUALIZAD/i.test(c) ||
    /(?:cantid[a-z]{1,4}|qty)\s*(?:actualizad[oa]s?|sumad[oa]s?)/i.test(c) ||
    /\bactualizad[oa]s?\b/i.test(c)
  );
};

const limpiarEtiquetaActualizado = (comentario: string): string => {
  return String(comentario || '')
    .replace(/\[CANTIDAD\s+(ACTUALIZAD|SUMAD)[^\]]*\]/gi, '')
    .replace(/\[NETSUITE\s+ACTUALIZAD[^\]]*\]/gi, '')
    .replace(/(?:cantid[a-z]{1,4}|qty)\s*(?:actualizad[oa]s?|sumad[oa]s?)/gi, '')
    .replace(/\bactualizad[oa]s?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-•,|/]+|[\s\-•,|/]+$/g, '')
    .trim();
};

const tieneMarcaRevision = (comentario: string): boolean => {
  return /\[?revisi[óo]n/i.test(String(comentario || ''));
};

const esSoloEnNetSuite = (comentario: string): boolean => {
  return /\[?solo\s+en\s+netsuite\]?/i.test(String(comentario || ''));
};

const SYNC_LOCK_MAX_AGE_MS = 5 * 60 * 1000;

let cachedDesgloseItems: SheetRowItem[] = [];
let cachedDesgloseVersion = '';
let cachedDesgloseSyncTime = '';

export const InventoryDesgloseView: React.FC<InventoryDesgloseViewProps> = ({
  authenticatedUser,
}) => {
  const [items, setItems] = useState<SheetRowItem[]>(cachedDesgloseItems);
  const [loading, setLoading] = useState(cachedDesgloseItems.length === 0);
  const [lastSync, setLastSync] = useState<string>(cachedDesgloseSyncTime);
  const [updatingRow, setUpdatingRow] = useState<number | null>(null);
  const [updatingDigitadoRow, setUpdatingDigitadoRow] = useState<number | null>(null);
  const [sendingSlackRow, setSendingSlackRow] = useState<number | null>(null);
  const [archivingZeroRows, setArchivingZeroRows] = useState<boolean>(false);
  const [clearingActualizado, setClearingActualizado] = useState<boolean>(false);
  const [bulkActionLabel, setBulkActionLabel] = useState<string>('');
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [exportingNewsoftCsv, setExportingNewsoftCsv] = useState<boolean>(false);
  const [isNewsoftCsvModalOpen, setIsNewsoftCsvModalOpen] = useState<boolean>(false);
  const [newsoftProgressState, setNewsoftProgressState] = useState<{
    active: boolean;
    done: boolean;
    processed: number;
    total: number;
    closedCount: number;
    failedCount: number;
    alcanceLabel: string;
    fileName: string;
  } | null>(null);
  const [newsoftFailedItemsModal, setNewsoftFailedItemsModal] = useState<
    NewsoftCsvFailedItem[] | null
  >(null);
  const [isNewsoftHistoryModalOpen, setIsNewsoftHistoryModalOpen] = useState<boolean>(false);
  const [reopeningBatchId, setReopeningBatchId] = useState<string | null>(null);
  const [closedCsvBatches, setClosedCsvBatches] = useState<NewsoftCsvClosedBatchLog[]>(() => {
    try {
      const saved = localStorage.getItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // === Bloqueo global en vivo solo para Inventario durante actualización NetSuite ===
  const [syncLockState, setSyncLockState] = useState<{
    active: boolean;
    message: string;
    updatedBy: string;
  }>({ active: false, message: '', updatedBy: '' });
  const [showUnlockSyncPin, setShowUnlockSyncPin] = useState(false);
  const [unlockSyncPinInput, setUnlockSyncPinInput] = useState('');
  const [unlockSyncPinError, setUnlockSyncPinError] = useState(false);
  const prevSyncLockActiveRef = useRef(false);

  // === Navegación con teclado y copia rápida (Ctrl+C) en Código / Item ===
  const [selectedCell, setSelectedCell] = useState<{
    rowNumber: number;
    col: 'codigo' | 'item';
  } | null>(null);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [digitadoMetaMap, setDigitadoMetaMap] = useState<Record<string, DigitadoMeta>>(() => {
    try {
      const saved = localStorage.getItem(DIGITADO_META_CACHE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });

  const [lotesActivos, setLotesActivos] = useState<LoteActivo[]>(() => {
    try {
      const saved = localStorage.getItem(LOTES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [operadorNombre, setOperadorNombre] = useState<string>(() => {
    try {
      return authenticatedUser || localStorage.getItem('nave6_operador_lote') || '';
    } catch {
      return authenticatedUser || '';
    }
  });
  const [loteInput, setLoteInput] = useState<string>('');
  const [claimingLote, setClaimingLote] = useState<boolean>(false);
  const [releasingLoteId, setReleasingLoteId] = useState<string | null>(null);

  const [showTopBars, setShowTopBars] = useState<boolean>(false);

  const [lotesBarPosition, setLotesBarPosition] = useState<'top' | 'bottom'>(() => {
    try {
      const saved = localStorage.getItem(LOTES_BAR_POS_KEY);
      if (saved === 'bottom' || saved === 'top') return saved;
    } catch {}
    return 'top';
  });

  const handleToggleLotesBarPosition = () => {
    setLotesBarPosition((prev) => {
      const next = prev === 'top' ? 'bottom' : 'top';
      try {
        localStorage.setItem(LOTES_BAR_POS_KEY, next);
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (authenticatedUser && !operadorNombre) {
      setOperadorNombre(authenticatedUser);
    }
  }, [authenticatedUser, operadorNombre]);

  const activeUserLabel = (
    authenticatedUser ||
    operadorNombre ||
    sessionStorage.getItem('authenticated_user') ||
    localStorage.getItem('authenticated_user') ||
    'OPERADOR'
  )
    .trim()
    .toUpperCase();

  const [activeMatchIndices, setActiveMatchIndices] = useState<Record<string, number>>({});
  const [highlightedRowNum, setHighlightedRowNum] = useState<number | null>(null);
  const rowRefs = useRef<Record<number, HTMLTableRowElement | null>>({});

  const [editingNsRow, setEditingNsRow] = useState<number | null>(null);
  const [editingNsValue, setEditingNsValue] = useState<string>('');
  const [editingAlmacenRow, setEditingAlmacenRow] = useState<number | null>(null);
  const [editingAlmacenValue, setEditingAlmacenValue] = useState<string>('');
  const [editingSalidaRow, setEditingSalidaRow] = useState<number | null>(null);
  const [editingSalidaValue, setEditingSalidaValue] = useState<string>('');
  const [editingNave7Row, setEditingNave7Row] = useState<number | null>(null);
  const [editingNave7Value, setEditingNave7Value] = useState<string>('');
  const [editingUbicacionRow, setEditingUbicacionRow] = useState<number | null>(null);
  const [editingUbicacionValue, setEditingUbicacionValue] = useState<string>('');
  const [editingCommentRow, setEditingCommentRow] = useState<number | null>(null);
  const [editingCommentValue, setEditingCommentValue] = useState<string>('');

  // === Edición rápida por fila en borrador (guarda todo junto al cambiar de ítem o llegar a la última columna) ===
  const [activeEditRowNum, setActiveEditRowNum] = useState<number | null>(null);
  const [rowDraft, setRowDraft] = useState<Partial<SheetRowItem>>({});
  const [savingRowNums, setSavingRowNums] = useState<number[]>([]);
  const activeEditRowRef = useRef<number | null>(null);
  const rowDraftRef = useRef<Partial<SheetRowItem>>({});

  useEffect(() => {
    activeEditRowRef.current = activeEditRowNum;
  }, [activeEditRowNum]);

  useEffect(() => {
    rowDraftRef.current = rowDraft;
  }, [rowDraft]);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<DesgloseFilterTab>('ALL');
  const [revisionUbicacionesSelected, setRevisionUbicacionesSelected] = useState<string[]>([]);
  const [revisionUbiDropdownOpen, setRevisionUbiDropdownOpen] = useState<boolean>(false);
  const [revisionUbiSearch, setRevisionUbiSearch] = useState<string>('');
  const revisionUbiDropdownRef = useRef<HTMLDivElement | null>(null);
  const [showTabPrintPrompt, setShowTabPrintPrompt] = useState<boolean>(false);
  const [isTabPrintModalOpen, setIsTabPrintModalOpen] = useState<boolean>(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [inputPage, setInputPage] = useState('1');

  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [unlockTargetRow, setUnlockTargetRow] = useState<SheetRowItem | null>(null);
  const [unlockPinInput, setUnlockPinInput] = useState('');
  const [unlockPinError, setUnlockPinError] = useState(false);

  const [archiveZeroTargets, setArchiveZeroTargets] = useState<SheetRowItem[] | null>(null);
  const [archiveZeroPinInput, setArchiveZeroPinInput] = useState('');
  const [archiveZeroPinError, setArchiveZeroPinError] = useState(false);

  const [isTrashModalOpen, setIsTrashModalOpen] = useState(false);
  const [trashItems, setTrashItems] = useState<ArchivedZeroItem[]>([]);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [trashSearchTerm, setTrashSearchTerm] = useState('');
  const [restoringTrashItem, setRestoringTrashItem] = useState<ArchivedZeroItem | null>(null);
  const [restorePinInput, setRestorePinInput] = useState('');
  const [restorePinError, setRestorePinError] = useState(false);
  const [restoringInProgress, setRestoringInProgress] = useState(false);

  const [isNewItemModalOpen, setIsNewItemModalOpen] = useState(false);
  const [newCodigo, setNewCodigo] = useState('');
  const [newItemDesc, setNewItemDesc] = useState('');
  const [newNs, setNewNs] = useState('0');
  const [newAlmacen, setNewAlmacen] = useState('0');
  const [newSalida, setNewSalida] = useState('0');
  const [newNave7, setNewNave7] = useState('0');
  const [newUbicacion, setNewUbicacion] = useState('');
  const [newComentario, setNewComentario] = useState('');
  const [newValidado, setNewValidado] = useState(false);
  const [savingNewItem, setSavingNewItem] = useState(false);
  const [newItemServerError, setNewItemServerError] = useState<string | null>(null);

  const isFetchingCsvRef = useRef(false);
  const isPulseInFlightRef = useRef(false);
  const isBusyRef = useRef(false);
  const initialLoadDoneRef = useRef(cachedDesgloseItems.length > 0);
  const serverVersionRef = useRef<string>(cachedDesgloseVersion);
  const lastCsvFetchAtRef = useRef<number>(0);
  const deferredCsvTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentOverridesRef = useRef<OverridesCacheMap>(new Map());
  const recentDeletedCodesRef = useRef<DeletedCodesCacheMap>(new Map());

  const getOverridesMap = (): OverridesCacheMap => {
    if (!recentOverridesRef.current || typeof recentOverridesRef.current.set !== 'function') {
      recentOverridesRef.current = new Map();
    }
    return recentOverridesRef.current;
  };

  const getDeletedMap = (): DeletedCodesCacheMap => {
    if (!recentDeletedCodesRef.current || typeof recentDeletedCodesRef.current.set !== 'function') {
      recentDeletedCodesRef.current = new Map();
    }
    return recentDeletedCodesRef.current;
  };

  const itemsRef = useRef<SheetRowItem[]>(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const setAndCacheItems = useCallback(
    (updater: SheetRowItem[] | ((prev: SheetRowItem[]) => SheetRowItem[])) => {
      setItems((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next.length > 0) cachedDesgloseItems = next;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        revisionUbiDropdownRef.current &&
        !revisionUbiDropdownRef.current.contains(e.target as Node)
      ) {
        setRevisionUbiDropdownOpen(false);
      }
    };
    if (revisionUbiDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [revisionUbiDropdownOpen]);

  useEffect(() => {
    isBusyRef.current = Boolean(
      activeEditRowNum !== null ||
        savingRowNums.length > 0 ||
        editingNsRow !== null ||
        editingAlmacenRow !== null ||
        editingSalidaRow !== null ||
        editingNave7Row !== null ||
        editingUbicacionRow !== null ||
        editingCommentRow !== null ||
        updatingRow !== null ||
        updatingDigitadoRow !== null ||
        sendingSlackRow !== null ||
        archivingZeroRows ||
        clearingActualizado ||
        exportingNewsoftCsv ||
        newsoftProgressState !== null ||
        unlockTargetRow !== null ||
        archiveZeroTargets !== null ||
        restoringInProgress ||
        isNewItemModalOpen ||
        isTabPrintModalOpen ||
        isNewsoftCsvModalOpen ||
        isNewsoftHistoryModalOpen ||
        claimingLote ||
        releasingLoteId !== null ||
        syncLockState.active
    );
  }, [
    activeEditRowNum,
    savingRowNums.length,
    editingNsRow,
    editingAlmacenRow,
    editingSalidaRow,
    editingNave7Row,
    editingUbicacionRow,
    editingCommentRow,
    updatingRow,
    updatingDigitadoRow,
    sendingSlackRow,
    archivingZeroRows,
    clearingActualizado,
    exportingNewsoftCsv,
    newsoftProgressState,
    unlockTargetRow,
    archiveZeroTargets,
    restoringInProgress,
    isNewItemModalOpen,
    isTabPrintModalOpen,
    isNewsoftCsvModalOpen,
    isNewsoftHistoryModalOpen,
    claimingLote,
    releasingLoteId,
    syncLockState.active,
  ]);

  const recordOperatorActivity = useCallback(
    async (
      accion: Nave6ActivityEvent['accion'],
      row: SheetRowItem,
      cantidadOverride?: number
    ) => {
      const nuevoEvento: Nave6ActivityEvent = {
        id: `${Date.now()}_${activeUserLabel}_${Math.random().toString(36).slice(2, 7)}`,
        usuario: activeUserLabel,
        accion,
        codigo: row.codigo,
        item: row.item,
        ubicacion: row.ubicacion,
        cantidad: cantidadOverride !== undefined ? cantidadOverride : Number(row.newsoft) || 0,
        fecha: new Date().toLocaleString('es-DO', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        timestamp: Date.now(),
      };

      const mergeById = (lists: Nave6ActivityEvent[][]): Nave6ActivityEvent[] => {
        const map = new Map<string, Nave6ActivityEvent>();
        for (const list of lists) {
          for (const ev of list) {
            if (ev && ev.id) map.set(ev.id, ev);
          }
        }
        return Array.from(map.values())
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
          .slice(0, 5000);
      };

      let listaLocal: Nave6ActivityEvent[] = [];
      try {
        const saved = localStorage.getItem(ACTIVITY_LOG_CACHE_KEY);
        if (saved) listaLocal = JSON.parse(saved);
      } catch {}

      const actualizadaLocal = mergeById([[nuevoEvento], listaLocal]);
      try {
        localStorage.setItem(ACTIVITY_LOG_CACHE_KEY, JSON.stringify(actualizadaLocal));
      } catch {}

      broadcastSyncMessage({ type: 'ACTIVITY_UPDATED', event: nuevoEvento });

      try {
        if (supabase) {
          // 1) Guardado permanente e ilimitado en nave6_kpi_activity
          const { error: kpiErr } = await supabase.from(NAVE6_KPI_TABLE).upsert(
            {
              id: nuevoEvento.id,
              usuario: nuevoEvento.usuario,
              accion: nuevoEvento.accion,
              codigo: nuevoEvento.codigo,
              item: nuevoEvento.item,
              ubicacion: nuevoEvento.ubicacion,
              cantidad: nuevoEvento.cantidad,
              fecha: nuevoEvento.fecha,
              timestamp: nuevoEvento.timestamp,
            },
            { onConflict: 'id' }
          );
          if (kpiErr) {
            console.warn('[KPI] Error guardando en nave6_kpi_activity:', kpiErr.message);
          }

          // 2) Respaldo en boombah_announcements (global_nave6_season_activity)
          const { data } = await supabase
            .from('boombah_announcements')
            .select('message')
            .eq('id', 'global_nave6_season_activity')
            .maybeSingle();

          let remota: Nave6ActivityEvent[] = [];
          if (data?.message) {
            const parsed = JSON.parse(data.message);
            if (Array.isArray(parsed)) remota = parsed;
          }

          const merged = mergeById([[nuevoEvento], remota, listaLocal]);
          try {
            localStorage.setItem(ACTIVITY_LOG_CACHE_KEY, JSON.stringify(merged));
          } catch {}

          await supabase.from('boombah_announcements').upsert({
            id: 'global_nave6_season_activity',
            message: JSON.stringify(merged),
            active: true,
            priority: 'AVISO',
            updated_by: activeUserLabel,
            updated_at: new Date().toISOString(),
          });
        }
      } catch (err) {
        console.warn('[KPI] Excepción guardando actividad de operador:', err);
      }
    },
    [activeUserLabel]
  );

  const newItemDuplicateMatch = useMemo(() => {
    const codeNorm = newCodigo.trim().toLowerCase();
    const descNorm = newItemDesc.trim().toLowerCase();
    const ubiNorm = newUbicacion.trim().toLowerCase();
    if (!codeNorm && !descNorm) return null;

    for (const it of items) {
      if (codeNorm && it.codigo.trim().toLowerCase() === codeNorm) {
        return {
          reason: `El código "${it.codigo}" ya existe en la fila #${it.rowNumber} (${it.item} • Ubi: ${it.ubicacion}).`,
          item: it,
        };
      }
      if (
        descNorm &&
        ubiNorm &&
        it.item.trim().toLowerCase() === descNorm &&
        it.ubicacion.trim().toLowerCase() === ubiNorm
      ) {
        return {
          reason: `El ítem "${it.item}" en ubicación "${it.ubicacion}" ya existe en la fila #${it.rowNumber} (Cód: ${it.codigo}).`,
          item: it,
        };
      }
    }
    return null;
  }, [newCodigo, newItemDesc, newUbicacion, items]);

  const handleOpenNewItemModal = () => {
    setNewCodigo('');
    setNewItemDesc('');
    setNewNs('0');
    setNewAlmacen('0');
    setNewSalida('0');
    setNewNave7('0');
    setNewUbicacion('');
    setNewComentario('');
    setNewValidado(false);
    setNewItemServerError(null);
    setIsNewItemModalOpen(true);
  };

  const fetchSheetData = useCallback(async (silent = false, forceNow = false) => {
    if (isFetchingCsvRef.current) return;
    if (silent && itemsRef.current.length > 0 && (isBusyRef.current || document.hidden)) return;

    const now = Date.now();
    if (!forceNow && silent && itemsRef.current.length > 0 && now - lastCsvFetchAtRef.current < 6000)
      return;

    isFetchingCsvRef.current = true;
    lastCsvFetchAtRef.current = now;
    if (!silent || itemsRef.current.length === 0) setLoading(true);

    try {
      const parsedItems: SheetRowItem[] = [];
      const currentTs = Date.now();
      const overridesMap = getOverridesMap();
      const deletedMap = getDeletedMap();

      overridesMap.forEach((val, key) => {
        if (currentTs > val.expiresAt) overridesMap.delete(key);
      });
      deletedMap.forEach((exp, key) => {
        if (currentTs > exp) deletedMap.delete(key);
      });

      let fallbackErrorMsg = '';

      try {
        const res = await fetch(`${CSV_URL}&t=${now}`, { cache: 'no-store' });
        if (res.ok) {
          const csvText = await res.text();
          if (csvText && !csvText.trim().startsWith('<')) {
            const allRows = parseCSVExact(csvText);
            for (let i = 3; i < allRows.length; i++) {
              const cols = allRows[i];
              if (!cols || cols.length < 3) continue;

              const isValid = toBoolFlag(cols[0]);
              const isLocked = toBoolFlag(cols[8]);
              const isDigitado = toBoolFlag(cols[14]);
              const codigo = (cols[1] || '').trim();
              const itemName = (cols[2] || '').trim();
              if (!itemName && !codigo) continue;
              if (codigo.toUpperCase() === 'COMENTARIO' || itemName.toUpperCase() === 'COMENTARIO')
                continue;

              const codeKey = codigo.toUpperCase();
              if (codeKey && deletedMap.has(codeKey)) continue;

              const nsVal = toCleanNumber(cols[3]);
              const almacenEVal = toCleanNumber(cols[4]);
              const salidaGVal = toCleanNumber(cols[6]);
              const nave7NVal = toCleanNumber(cols[13]);
              const rawNewsoft =
                cols[10] !== undefined && cols[10] !== ''
                  ? parseFloat(cols[10].replace(/[^0-9.-]+/g, ''))
                  : NaN;
              const finalNewsoftVal = !isNaN(rawNewsoft)
                ? rawNewsoft
                : almacenEVal - salidaGVal + nave7NVal;
              const difVal = cols[5] !== undefined && cols[5] !== '' ? cols[5] : finalNewsoftVal - nsVal;
              const ubicacion = cols[7] || cols[6] || '-';
              const comentario = cols[11] || '';
              const soloEnNetSuite = esSoloEnNetSuite(comentario);
              const enRevision = isValid && !isLocked && tieneMarcaRevision(comentario);
              const cantidadActualizada = esCantidadActualizada(comentario);

              let builtItem: SheetRowItem = {
                rowNumber: i + 1,
                validado: isValid,
                candado: isLocked,
                digitado: isDigitado,
                enRevision,
                cantidadActualizada,
                soloEnNetSuite,
                codigo,
                item: itemName,
                ns: nsVal,
                almacen: almacenEVal,
                salida: salidaGVal,
                nave7: nave7NVal,
                newsoft: finalNewsoftVal,
                dif: difVal,
                ubicacion,
                comentario,
              };

              const override = codeKey ? overridesMap.get(codeKey) : undefined;
              if (override && currentTs <= override.expiresAt) {
                builtItem = { ...override.item, rowNumber: builtItem.rowNumber };
              }
              parsedItems.push(builtItem);
            }
          }
        }
      } catch {}

      if (parsedItems.length === 0) {
        try {
          const gasRes = await updateSheetRowGAS({ action: 'GET_ALL_ITEMS_COMPACT' });
          const rawRows: any[] | null =
            gasRes && Array.isArray(gasRes.rows)
              ? gasRes.rows
              : gasRes && Array.isArray(gasRes.items)
              ? gasRes.items
              : gasRes && Array.isArray(gasRes.data)
              ? gasRes.data
              : null;

          if (gasRes && gasRes.success !== false && rawRows) {
            if (gasRes.version) {
              serverVersionRef.current = String(gasRes.version);
              cachedDesgloseVersion = String(gasRes.version);
            }

            for (let idx = 0; idx < rawRows.length; idx++) {
              const entry = rawRows[idx];
              if (!entry) continue;
              let builtItem: SheetRowItem | null = null;

              if (Array.isArray(entry)) {
                const r = entry;
                const codigo = String(r[1] ?? '').trim();
                const itemName = String(r[2] ?? '').trim();
                if (!codigo && !itemName) continue;
                if (codigo.toUpperCase() === 'COMENTARIO' || itemName.toUpperCase() === 'COMENTARIO')
                  continue;
                const codeKey = codigo.toUpperCase();
                if (codeKey && deletedMap.has(codeKey)) continue;

                const isFull = r.length >= 15;
                const isValid = toBoolFlag(r[0]);
                const isLocked = toBoolFlag(r[8]);
                const isDigitado = toBoolFlag(isFull ? r[14] : r[11]);
                const comentario = String(isFull ? r[11] ?? '' : r[9] ?? '');
                const soloEnNetSuite = esSoloEnNetSuite(comentario);
                const enRevision = isValid && !isLocked && tieneMarcaRevision(comentario);
                const cantidadActualizada = esCantidadActualizada(comentario);
                const nsVal = toCleanNumber(r[3]);
                const almacenEVal = toCleanNumber(r[4]);
                const salidaGVal = toCleanNumber(r[6]);
                const nave7NVal = toCleanNumber(isFull ? r[13] : r[10]);
                const finalNewsoftVal = almacenEVal - salidaGVal + nave7NVal;
                const explicitRowNum =
                  !isFull && typeof r[12] === 'number' && r[12] >= 4 ? r[12] : idx + 4;

                builtItem = {
                  rowNumber: explicitRowNum,
                  validado: isValid,
                  candado: isLocked,
                  digitado: isDigitado,
                  enRevision,
                  cantidadActualizada,
                  soloEnNetSuite,
                  codigo,
                  item: itemName,
                  ns: nsVal,
                  almacen: almacenEVal,
                  salida: salidaGVal,
                  nave7: nave7NVal,
                  newsoft: finalNewsoftVal,
                  dif: r[5] !== undefined && r[5] !== '' ? r[5] : finalNewsoftVal - nsVal,
                  ubicacion: String(r[7] || '-'),
                  comentario,
                };
              } else if (typeof entry === 'object') {
                const codigo = String(entry.codigo ?? entry.colB_Codigo ?? '').trim();
                const itemName = String(entry.item ?? entry.colC_Item ?? '').trim();
                if (!codigo && !itemName) continue;
                if (codigo.toUpperCase() === 'COMENTARIO' || itemName.toUpperCase() === 'COMENTARIO')
                  continue;
                const codeKey = codigo.toUpperCase();
                if (codeKey && deletedMap.has(codeKey)) continue;

                const isValid = toBoolFlag(entry.validado ?? entry.colA_Validado);
                const isLocked = toBoolFlag(entry.candado ?? entry.colI_Candado);
                const isDigitado = toBoolFlag(entry.digitado ?? entry.colO_Digitado);
                const comentario = String(entry.comentario ?? entry.colL_Comentario ?? '');
                const soloEnNetSuite = esSoloEnNetSuite(comentario);
                const enRevision = isValid && !isLocked && tieneMarcaRevision(comentario);
                const cantidadActualizada = esCantidadActualizada(comentario);
                const nsVal = toCleanNumber(entry.ns ?? entry.colD_NetSuite);
                const almacenEVal = toCleanNumber(entry.almacen ?? entry.colE_Newsoft);
                const salidaGVal = toCleanNumber(entry.salida ?? entry.colG_Salida);
                const nave7NVal = toCleanNumber(entry.nave7 ?? entry.colN_Nave7);
                const finalNewsoftVal =
                  entry.newsoft !== undefined
                    ? toCleanNumber(entry.newsoft)
                    : almacenEVal - salidaGVal + nave7NVal;
                const rawDif = entry.dif ?? entry.colF_Diferencia;

                builtItem = {
                  rowNumber: Number(entry.rowNumber) || idx + 4,
                  validado: isValid,
                  candado: isLocked,
                  digitado: isDigitado,
                  enRevision,
                  cantidadActualizada,
                  soloEnNetSuite,
                  codigo,
                  item: itemName,
                  ns: nsVal,
                  almacen: almacenEVal,
                  salida: salidaGVal,
                  nave7: nave7NVal,
                  newsoft: finalNewsoftVal,
                  dif: rawDif !== undefined && rawDif !== '' ? rawDif : finalNewsoftVal - nsVal,
                  ubicacion: String(entry.ubicacion ?? entry.colH_Ubicacion ?? '-'),
                  comentario,
                };
              }

              if (builtItem) {
                const codeKey = builtItem.codigo.trim().toUpperCase();
                const override = codeKey ? overridesMap.get(codeKey) : undefined;
                if (override && currentTs <= override.expiresAt) {
                  builtItem = { ...override.item, rowNumber: builtItem.rowNumber };
                }
                parsedItems.push(builtItem);
              }
            }
          } else if (gasRes?.error) {
            fallbackErrorMsg = String(gasRes.error);
          }
        } catch (gasErr: any) {
          fallbackErrorMsg = gasErr?.message || 'No se pudo obtener respuesta de Apps Script.';
        }
      }

      if (parsedItems.length > 0 && (!silent || itemsRef.current.length === 0 || !isBusyRef.current)) {
        const syncLabel = new Date().toLocaleTimeString();
        cachedDesgloseItems = parsedItems;
        cachedDesgloseSyncTime = syncLabel;
        itemsRef.current = parsedItems;
        setItems(parsedItems);
        setLastSync(syncLabel);
      } else if (!silent && itemsRef.current.length === 0 && fallbackErrorMsg) {
        setNotification({
          type: 'error',
          text: `No se pudieron cargar los registros de PROGRESO: ${fallbackErrorMsg}`,
        });
      }
    } catch (err: any) {
      if (!silent && itemsRef.current.length === 0) {
        setNotification({
          type: 'error',
          text: 'Error al cargar datos del Desglose Operativo: ' + (err?.message || 'Error inesperado.'),
        });
      }
    } finally {
      isFetchingCsvRef.current = false;
      initialLoadDoneRef.current = true;
      setLoading(false);
    }
  }, []);

  // Escuchar el bloqueo global en vivo solo para Inventario (global_nave6_netsuite_sync_lock)
  useEffect(() => {
    const applyLockRow = (row: any) => {
      if (!row || !row.active) {
        if (prevSyncLockActiveRef.current) {
          prevSyncLockActiveRef.current = false;
          setSyncLockState({ active: false, message: '', updatedBy: '' });
          fetchSheetData(true, true);
        } else {
          setSyncLockState({ active: false, message: '', updatedBy: '' });
        }
        return;
      }
      const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
      if (updatedMs > 0 && Date.now() - updatedMs > SYNC_LOCK_MAX_AGE_MS) {
        prevSyncLockActiveRef.current = false;
        setSyncLockState({ active: false, message: '', updatedBy: '' });
        return;
      }
      prevSyncLockActiveRef.current = true;
      setSyncLockState({
        active: true,
        message:
          row.message ||
          'Actualización de cantidades de NetSuite en proceso. Edición pausada temporalmente...',
        updatedBy: row.updated_by || 'ADMIN',
      });
    };

    const loadLockStatus = async () => {
      try {
        if (!supabase) return;
        const { data } = await supabase
          .from('boombah_announcements')
          .select('active, message, updated_by, updated_at')
          .eq('id', NETSUITE_SYNC_LOCK_ID)
          .maybeSingle();
        applyLockRow(data);
      } catch {}
    };

    loadLockStatus();
    let lockChannel: any = null;
    try {
      if (supabase) {
        lockChannel = supabase
          .channel('nave6-netsuite-sync-lock-channel')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'boombah_announcements',
              filter: `id=eq.${NETSUITE_SYNC_LOCK_ID}`,
            },
            (payload) => applyLockRow(payload.new)
          )
          .subscribe();
      }
    } catch {}

    return () => {
      if (lockChannel && supabase) supabase.removeChannel(lockChannel);
    };
  }, [fetchSheetData]);

  const handleForceUnlockSyncLock = async () => {
    if (unlockSyncPinInput.trim() !== MASTER_PIN) {
      setUnlockSyncPinError(true);
      return;
    }
    try {
      if (supabase) {
        await supabase.from('boombah_announcements').upsert({
          id: NETSUITE_SYNC_LOCK_ID,
          message: 'Desbloqueado manualmente',
          active: false,
          priority: 'AVISO',
          updated_by: activeUserLabel,
          updated_at: new Date().toISOString(),
        });
      }
    } catch {}
    prevSyncLockActiveRef.current = false;
    setSyncLockState({ active: false, message: '', updatedBy: '' });
    setShowUnlockSyncPin(false);
    setUnlockSyncPinInput('');
    setUnlockSyncPinError(false);
    fetchSheetData(true, true);
  };

  const handleCreateNewItem = async () => {
    const codigoClean = newCodigo.trim();
    const descClean = newItemDesc.trim();
    if (!codigoClean || !descClean) {
      setNewItemServerError('El Código Componente y la Descripción del Ítem son obligatorios.');
      return;
    }
    if (newItemDuplicateMatch) {
      setNewItemServerError(newItemDuplicateMatch.reason);
      return;
    }

    const nsNum = parseFloat(newNs) || 0;
    const almNum = parseFloat(newAlmacen) || 0;
    const salNum = parseFloat(newSalida) || 0;
    const nav7Num = parseFloat(newNave7) || 0;
    const ubiClean = newUbicacion.trim().toUpperCase() || '-';
    const comClean = newComentario.trim();

    setSavingNewItem(true);
    setNewItemServerError(null);

    try {
      const res = await postSheetRowGAS('CREATE_ITEM', {
        codigo: codigoClean,
        item: descClean,
        ns: nsNum,
        almacen: almNum,
        salida: salNum,
        nave7: nav7Num,
        ubicacion: ubiClean,
        comentario: comClean,
        validado: newValidado,
        usuario: activeUserLabel,
      });

      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        const balNewsoft = Number(res.newsoft ?? almNum - salNum + nav7Num);
        const difVal = Number(res.dif ?? balNewsoft - nsNum);
        const newRowNum = Number(res.rowNumber) || items.length + 4;

        const createdItem: SheetRowItem = {
          rowNumber: newRowNum,
          validado: newValidado,
          candado: false,
          digitado: false,
          enRevision: false,
          cantidadActualizada: false,
          soloEnNetSuite: esSoloEnNetSuite(comClean),
          codigo: codigoClean,
          item: descClean,
          ns: nsNum,
          almacen: almNum,
          salida: salNum,
          nave7: nav7Num,
          newsoft: balNewsoft,
          dif: difVal,
          ubicacion: ubiClean,
          comentario: comClean,
        };

        getOverridesMap().set(codigoClean.toUpperCase(), {
          item: createdItem,
          expiresAt: Date.now() + 12000,
        });

        setAndCacheItems((prev) => [createdItem, ...prev]);
        setIsNewItemModalOpen(false);
        setHighlightedRowNum(newRowNum);
        setFilterStatus('ALL');
        setRevisionUbicacionesSelected([]);
        setCurrentPage(1);
        recordOperatorActivity(newValidado ? 'VALIDADO' : 'EDICION', createdItem, balNewsoft);
        setNotification({
          type: 'success',
          text:
            res.message ||
            `Artículo nuevo "${codigoClean} - ${descClean}" guardado en Google Sheets (Fila #${newRowNum}).`,
        });
        setTimeout(() => fetchSheetData(true, true), 1800);
      } else {
        setNewItemServerError(res?.error || 'No se pudo guardar el artículo nuevo.');
      }
    } catch (err: any) {
      setNewItemServerError('Error de conexión con Google Sheets: ' + err.message);
    } finally {
      setSavingNewItem(false);
    }
  };

  const fetchTrashItems = useCallback(async (silent = false) => {
    if (!silent) setLoadingTrash(true);
    try {
      const params: Record<string, string> = { action: 'GET_ARCHIVED_ZERO' };
      if (!silent && serverVersionRef.current) params.v = serverVersionRef.current;
      const res = await updateSheetRowGAS(params);
      if (res && res.success && !res.notModified && Array.isArray(res.items)) {
        setTrashItems(res.items);
      }
    } catch {} finally {
      if (!silent) setLoadingTrash(false);
    }
  }, []);

  const handleOpenTrashModal = () => {
    setIsTrashModalOpen(true);
    setTrashSearchTerm('');
    setRestoringTrashItem(null);
    setRestorePinInput('');
    setRestorePinError(false);
    fetchTrashItems(false);
  };

  const loadDigitadoMeta = useCallback(async () => {
    try {
      if (!supabase) return;
      const { data, error } = await supabase
        .from('boombah_announcements')
        .select('message')
        .eq('id', 'global_nave6_digitado_meta')
        .maybeSingle();

      if (!error && data?.message) {
        const parsed = JSON.parse(data.message);
        if (parsed && typeof parsed === 'object') {
          setDigitadoMetaMap(parsed);
          localStorage.setItem(DIGITADO_META_CACHE_KEY, JSON.stringify(parsed));
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadDigitadoMeta();
    let channel: any = null;
    try {
      if (supabase) {
        channel = supabase
          .channel('nave6-digitado-meta-channel')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'boombah_announcements',
              filter: 'id=eq.global_nave6_digitado_meta',
            },
            (payload) => {
              const row = payload.new as any;
              if (row?.message) {
                try {
                  const parsed = JSON.parse(row.message);
                  if (parsed && typeof parsed === 'object') {
                    setDigitadoMetaMap(parsed);
                    localStorage.setItem(DIGITADO_META_CACHE_KEY, JSON.stringify(parsed));
                  }
                } catch {}
              }
            }
          )
          .subscribe();
      }
    } catch {}

    const backupInterval = setInterval(() => {
      if (!document.hidden) loadDigitadoMeta();
    }, 300000);

    return () => {
      if (channel && supabase) supabase.removeChannel(channel);
      clearInterval(backupInterval);
    };
  }, [loadDigitadoMeta]);

  const persistDigitadoMeta = async (nextMap: Record<string, DigitadoMeta>) => {
    setDigitadoMetaMap(nextMap);
    try {
      localStorage.setItem(DIGITADO_META_CACHE_KEY, JSON.stringify(nextMap));
    } catch {}
    try {
      if (supabase) {
        await supabase.from('boombah_announcements').upsert({
          id: 'global_nave6_digitado_meta',
          message: JSON.stringify(nextMap),
          active: true,
          priority: 'AVISO',
          updated_by: activeUserLabel,
          updated_at: new Date().toISOString(),
        });
      }
    } catch {}
  };

  const handleToggleDigitado = async (row: SheetRowItem) => {
    const nuevoEstado = !row.digitado;
    const fechaHora = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    setUpdatingDigitadoRow(row.rowNumber);
    setNotification(null);
    setAndCacheItems((prev) =>
      prev.map((it) => (it.rowNumber === row.rowNumber ? { ...it, digitado: nuevoEstado } : it))
    );

    const nextMetaMap = { ...digitadoMetaMap };
    const metaKey = `${row.rowNumber}_${row.codigo}`;
    if (nuevoEstado) {
      nextMetaMap[metaKey] = { usuario: activeUserLabel, fechaHora, timestamp: Date.now() };
    } else {
      delete nextMetaMap[metaKey];
    }
    persistDigitadoMeta(nextMetaMap);

    try {
      const res = await postSheetRowGAS('TOGGLE_DIGITADO', {
        rowNumber: row.rowNumber,
        codigo: row.codigo,
        digitado: nuevoEstado,
        usuario: activeUserLabel,
      });

      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        if (row.codigo) {
          getOverridesMap().set(row.codigo.trim().toUpperCase(), {
            item: { ...row, digitado: nuevoEstado },
            expiresAt: Date.now() + 12000,
          });
        }
        if (nuevoEstado) recordOperatorActivity('DIGITADO', row);
      } else {
        setAndCacheItems((prev) =>
          prev.map((it) => (it.rowNumber === row.rowNumber ? { ...it, digitado: !nuevoEstado } : it))
        );
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo actualizar Digitado (Col O) en Google Sheets.',
        });
      }
    } catch (err: any) {
      setAndCacheItems((prev) =>
        prev.map((it) => (it.rowNumber === row.rowNumber ? { ...it, digitado: !nuevoEstado } : it))
      );
      setNotification({ type: 'error', text: 'Error de conexión: ' + err.message });
    } finally {
      setUpdatingDigitadoRow(null);
    }
  };

  const getStableUserTheme = (userKey: string): UserColorTheme => {
    let hash = 0;
    for (let i = 0; i < userKey.length; i++) {
      hash = (hash * 31 + userKey.charCodeAt(i)) >>> 0;
    }
    return USER_COLOR_PALETTE[hash % USER_COLOR_PALETTE.length];
  };

  const parsedLotesActivos: ParsedLoteActivo[] = useMemo(() => {
    const mapped = lotesActivos.map((itemLote, originalIndex) => {
      const userKey = itemLote.usuario.trim().toLowerCase();
      const theme = getStableUserTheme(userKey);

      const { qty, locationFilter } = parseLoteTarget(itemLote.lote);
      const matchedRows: SheetRowItem[] = [];
      if (qty !== null) {
        for (const row of items) {
          if (row.soloEnNetSuite) continue;
          if (!row.validado || row.candado || row.enRevision) continue;
          if (Number(row.newsoft) !== qty) continue;
          if (locationFilter) {
            const rowUbi = row.ubicacion.trim().toUpperCase();
            if (rowUbi !== locationFilter && !rowUbi.startsWith(`${locationFilter}-`)) continue;
          }
          matchedRows.push(row);
        }
      }

      return {
        originalIndex,
        data: {
          ...itemLote,
          theme,
          initials: getInitials(itemLote.usuario),
          targetQty: qty,
          targetLocation: locationFilter,
          matchedRows,
          matchCount: matchedRows.length,
        },
      };
    });

    mapped.sort((a, b) => {
      const userA = a.data.usuario.trim().toUpperCase();
      const userB = b.data.usuario.trim().toUpperCase();
      const cmp = userA.localeCompare(userB, 'es', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      return a.originalIndex - b.originalIndex;
    });

    return mapped.map((entry) => entry.data);
  }, [lotesActivos, items]);

  const getMatchLoteForRow = useCallback(
    (row: SheetRowItem) => {
      if (row.soloEnNetSuite) return null;
      if (row.validado && row.candado) return null;
      const sesionActiva = operadorNombre.trim().toLowerCase();
      if (!sesionActiva) return null;
      const rowUbi = row.ubicacion.trim().toUpperCase();

      for (const lote of parsedLotesActivos) {
        if (lote.usuario.trim().toLowerCase() !== sesionActiva) continue;
        if (lote.targetQty === null) continue;
        if (Number(row.newsoft) !== lote.targetQty) continue;
        if (lote.targetLocation) {
          if (rowUbi !== lote.targetLocation && !rowUbi.startsWith(`${lote.targetLocation}-`))
            continue;
        }
        return lote;
      }
      return null;
    },
    [parsedLotesActivos, operadorNombre]
  );

  const findConflictingLote = useCallback(
    (loteStr: string, ignoreId?: string): ParsedLoteActivo | null => {
      const rawNorm = loteStr.trim().toUpperCase();
      const { qty, locationFilter } = parseLoteTarget(loteStr);

      for (const existing of parsedLotesActivos) {
        if (ignoreId && existing.id === ignoreId) continue;

        if (existing.lote.trim().toUpperCase() === rawNorm) {
          return existing;
        }

        if (qty !== null && existing.targetQty !== null && qty === existing.targetQty) {
          if (!locationFilter || !existing.targetLocation) {
            return existing;
          }
          if (
            locationFilter === existing.targetLocation ||
            locationFilter.startsWith(`${existing.targetLocation}-`) ||
            existing.targetLocation.startsWith(`${locationFilter}-`)
          ) {
            return existing;
          }
        }
      }
      return null;
    },
    [parsedLotesActivos]
  );

  const syncLotesToLocalAndBroadcast = useCallback((nextLotes: LoteActivo[]) => {
    setLotesActivos(nextLotes);
    try {
      localStorage.setItem(LOTES_CACHE_KEY, JSON.stringify(nextLotes));
    } catch {}
    broadcastSyncMessage({ type: 'LOTES_UPDATED', lotes: nextLotes });
  }, []);

  const handleClaimLote = async () => {
    const user = operadorNombre.trim();
    const lote = loteInput.trim();
    if (!user || !lote) {
      setNotification({
        type: 'error',
        text: 'Escribe tu nombre y el grupo o cantidad fija que vas a trabajar.',
      });
      return;
    }

    const conflict = findConflictingLote(lote);
    if (conflict) {
      setNotification({
        type: 'error',
        text: `El lote "${lote}" ya está tomado por ${conflict.usuario} (${conflict.lote}). Elige otro o usa "Cambiar Lote".`,
      });
      return;
    }

    try {
      localStorage.setItem('nave6_operador_lote', user);
    } catch {}

    setClaimingLote(true);
    setNotification(null);
    try {
      const res = await updateSheetRowGAS({ action: 'CLAIM_LOTE', usuario: user, lote });
      if (res && res.success && Array.isArray(res.lotes)) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        syncLotesToLocalAndBroadcast(res.lotes);
        setLoteInput('');
      } else {
        setNotification({ type: 'error', text: res?.error || 'No se pudo registrar el lote.' });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al registrar lote: ' + err.message });
    } finally {
      setClaimingLote(false);
    }
  };

  const handleReplaceLote = async (oldId: string, newLote: string): Promise<boolean> => {
    const user = operadorNombre.trim();
    const lote = newLote.trim();
    if (!user || !lote) {
      setNotification({
        type: 'error',
        text: 'Escribe tu nombre y el nuevo grupo o cantidad para cambiar el lote.',
      });
      return false;
    }

    const conflict = findConflictingLote(lote, oldId);
    if (conflict) {
      setNotification({
        type: 'error',
        text: `El lote "${lote}" ya está tomado por ${conflict.usuario} (${conflict.lote}).`,
      });
      return false;
    }

    try {
      localStorage.setItem('nave6_operador_lote', user);
    } catch {}

    setClaimingLote(true);
    setReleasingLoteId(oldId);
    setNotification(null);
    try {
      await updateSheetRowGAS({ action: 'RELEASE_LOTE', id: oldId });
      const res = await updateSheetRowGAS({ action: 'CLAIM_LOTE', usuario: user, lote });
      if (res && res.success && Array.isArray(res.lotes)) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        syncLotesToLocalAndBroadcast(res.lotes);
        setLoteInput('');
        setNotification({
          type: 'success',
          text: `Lote actualizado a "${lote}" correctamente.`,
        });
        return true;
      } else {
        setNotification({ type: 'error', text: res?.error || 'No se pudo cambiar el lote.' });
        return false;
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al cambiar lote: ' + err.message });
      return false;
    } finally {
      setClaimingLote(false);
      setReleasingLoteId(null);
    }
  };

  const handleReleaseLote = async (id: string) => {
    setReleasingLoteId(id);
    try {
      const res = await updateSheetRowGAS({ action: 'RELEASE_LOTE', id });
      if (res && res.success && Array.isArray(res.lotes)) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        syncLotesToLocalAndBroadcast(res.lotes);
      }
    } catch {} finally {
      setReleasingLoteId(null);
    }
  };

  const syncVisibleRowsFromFastCache = useCallback(async () => {
    if (isBusyRef.current || itemsRef.current.length === 0) return;
    const startIdx = (currentPage - 1) * pageSize;
    const sampleRows = itemsRef.current.slice(startIdx, startIdx + Math.min(pageSize, 15));
    const codesToCheck = Array.from(
      new Set(sampleRows.map((r) => r.codigo.trim()).filter(Boolean))
    ).slice(0, 8);
    if (codesToCheck.length === 0) return;

    const overridesMap = getOverridesMap();
    const patchMap = new Map<string, any>();
    const nowExp = Date.now() + 12000;

    await Promise.all(
      codesToCheck.map(async (code) => {
        try {
          const res = await updateSheetRowGAS({ action: 'SEARCH_ITEM', query: code });
          if (res && res.success) {
            const list: any[] = Array.isArray(res.items) ? res.items : res.item ? [res.item] : [];
            const match = list.find(
              (m) => String(m.colB_Codigo || '').trim().toLowerCase() === code.toLowerCase()
            );
            if (match) patchMap.set(code.toUpperCase(), match);
          }
        } catch {}
      })
    );
    if (patchMap.size === 0) return;

    setAndCacheItems((prev) =>
      prev.map((row) => {
        const m = patchMap.get(row.codigo.trim().toUpperCase());
        if (!m) return row;

        const isColA = Boolean(m.colA_Validado);
        const isColI = Boolean(m.colI_Candado);
        const isColO = m.colO_Digitado !== undefined ? Boolean(m.colO_Digitado) : row.digitado;
        const alm = Number(m.colE_Newsoft) || 0;
        const sal = Number(m.colG_Salida) || 0;
        const nav7 = Number(m.colN_Nave7) || 0;
        const ns = Number(m.colD_NetSuite) || 0;
        const bal = alm - sal + nav7;
        const difNum = bal - ns;
        const com = m.colL_Comentario !== undefined ? String(m.colL_Comentario) : row.comentario;
        const soloEnNetSuite = esSoloEnNetSuite(com);
        const enRev = isColA && !isColI && tieneMarcaRevision(com);
        const cantidadActualizada = esCantidadActualizada(com);

        const patched: SheetRowItem = {
          ...row,
          validado: isColA,
          candado: isColI,
          digitado: isColO,
          enRevision: enRev,
          cantidadActualizada,
          soloEnNetSuite,
          codigo: String(m.colB_Codigo || row.codigo),
          item: String(m.colC_Item || row.item),
          ns,
          almacen: alm,
          salida: sal,
          nave7: nav7,
          newsoft: bal,
          dif: difNum === 0 ? 0 : m.colF_Diferencia !== undefined ? m.colF_Diferencia : difNum,
          ubicacion: m.colH_Ubicacion !== undefined ? String(m.colH_Ubicacion) : row.ubicacion,
          comentario: com,
        };

        overridesMap.set(patched.codigo.trim().toUpperCase(), { item: patched, expiresAt: nowExp });
        return patched;
      })
    );
    setLastSync(new Date().toLocaleTimeString());
  }, [currentPage, pageSize, setAndCacheItems]);

  useEffect(() => {
    let cancelled = false;
    let pulseTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleDeferredCsv = (delayMs = 3000) => {
      if (deferredCsvTimerRef.current) clearTimeout(deferredCsvTimerRef.current);
      deferredCsvTimerRef.current = setTimeout(() => {
        if (!cancelled && !document.hidden && !isBusyRef.current) fetchSheetData(true, true);
      }, delayMs);
    };

    const runPulse = async () => {
      if (cancelled) return;
      if (
        !isPulseInFlightRef.current &&
        !isBusyRef.current &&
        !document.hidden &&
        initialLoadDoneRef.current
      ) {
        isPulseInFlightRef.current = true;
        try {
          const params: Record<string, string> = { action: 'GET_SYNC_PULSE' };
          if (serverVersionRef.current) params.v = serverVersionRef.current;
          const res = await updateSheetRowGAS(params);

          if (!cancelled && res && res.success) {
            const hadPreviousVersion = Boolean(serverVersionRef.current);
            const incomingVersion = String(res.version || '').trim();
            if (Array.isArray(res.lotes)) syncLotesToLocalAndBroadcast(res.lotes);
            if (incomingVersion) {
              serverVersionRef.current = incomingVersion;
              cachedDesgloseVersion = incomingVersion;
            }
            if (itemsRef.current.length === 0 && !isFetchingCsvRef.current) {
              await fetchSheetData(true, true);
            } else if (!res.notModified && hadPreviousVersion) {
              await syncVisibleRowsFromFastCache();
              scheduleDeferredCsv(3000);
            }
          }
        } catch {} finally {
          isPulseInFlightRef.current = false;
        }
      }
      if (!cancelled) pulseTimer = setTimeout(runPulse, 2000);
    };

    const startSequence = async () => {
      if (itemsRef.current.length === 0) await fetchSheetData(false, true);
      else initialLoadDoneRef.current = true;
      if (!cancelled) runPulse();
    };

    startSequence();

    const onVisibilityOrFocus = () => {
      if (!document.hidden && !cancelled) {
        if (pulseTimer) clearTimeout(pulseTimer);
        if (itemsRef.current.length === 0 && !isFetchingCsvRef.current) fetchSheetData(true, true);
        runPulse();
      }
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (msg?.type === 'LOTES_UPDATED' && Array.isArray(msg.lotes)) setLotesActivos(msg.lotes);
      };
    } catch {}

    return () => {
      cancelled = true;
      if (pulseTimer) clearTimeout(pulseTimer);
      if (deferredCsvTimerRef.current) clearTimeout(deferredCsvTimerRef.current);
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      if (bc) bc.close();
    };
  }, [fetchSheetData, syncLotesToLocalAndBroadcast, syncVisibleRowsFromFastCache]);

  const handleSendSlackAlert = async (row: SheetRowItem) => {
    setSendingSlackRow(row.rowNumber);
    setNotification(null);
    try {
      const res = await postSheetRowGAS('SEND_SLACK_ALERT', {
        rowNumber: row.rowNumber,
        codigo: row.codigo,
        item: row.item,
        ubicacion: row.ubicacion,
        ns: row.ns,
        almacen: row.almacen,
        salida: row.salida,
        nave7: row.nave7,
        newsoft: row.newsoft,
        dif: row.dif,
        comentario: row.comentario,
      });

      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        const comentarioActualizado =
          res.nuevoComentario ||
          (tieneMarcaRevision(row.comentario)
            ? row.comentario
            : `[REVISIÓN SLACK] ${row.comentario}`.trim());
        const patched: SheetRowItem = {
          ...row,
          validado: true,
          candado: false,
          enRevision: true,
          soloEnNetSuite: esSoloEnNetSuite(comentarioActualizado),
          comentario: comentarioActualizado,
        };
        if (row.codigo) {
          getOverridesMap().set(row.codigo.trim().toUpperCase(), {
            item: patched,
            expiresAt: Date.now() + 12000,
          });
        }
        setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === row.rowNumber ? patched : it)));
        recordOperatorActivity('SLACK', row);
        setNotification({
          type: 'success',
          text: res.message || `Alerta del ítem ${row.codigo} enviada a Slack y movida a Revisión.`,
        });
      } else {
        setNotification({ type: 'error', text: res?.error || 'No se pudo enviar la alerta a Slack.' });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error de conexión con Slack: ' + err.message });
    } finally {
      setSendingSlackRow(null);
    }
  };

  const handleDownloadCerradosExcel = () => {
    const cerradosList = items.filter((it) => !it.soloEnNetSuite && it.validado && it.candado);
    if (cerradosList.length === 0) {
      setNotification({
        type: 'error',
        text: 'No hay artículos cerrados con candado disponibles para descargar.',
      });
      return;
    }
    exportToExcelXML(cerradosList, 'Cerrados Nave 6', 'Inventario_Cerrados_Nave6', () => 'Cerrado');
    setNotification({
      type: 'success',
      text: `Se descargó el Excel con ${cerradosList.length.toLocaleString()} artículo(s) cerrado(s).`,
    });
  };

  const handleDownloadNave7Excel = () => {
    const nave7List = items.filter((it) => !it.soloEnNetSuite && (Number(it.nave7) || 0) > 0);
    if (nave7List.length === 0) {
      setNotification({
        type: 'error',
        text: 'No hay artículos con unidades en Nave 7 (Col N) disponibles para descargar.',
      });
      return;
    }
    exportToExcelXML(nave7List, 'Inventario Nave 7', 'Inventario_Nave7');
    setNotification({
      type: 'success',
      text: `Se descargó el Excel de Nave 7 con ${nave7List.length.toLocaleString()} artículo(s).`,
    });
  };

  // === Guarda en una sola petición todos los cambios acumulados de una fila sin bloquear la pantalla ===
  const flushRowDraft = useCallback(
    async (targetRowNumber?: number) => {
      const rn = targetRowNumber ?? activeEditRowRef.current;
      if (rn === null) return;

      const draft = { ...rowDraftRef.current };
      setActiveEditRowNum(null);
      setRowDraft({});
      activeEditRowRef.current = null;
      rowDraftRef.current = {};

      const baseRow = itemsRef.current.find((it) => it.rowNumber === rn);
      if (!baseRow) return;

      const payload: Record<string, any> = {};
      let hasChanges = false;

      if (draft.ns !== undefined && draft.ns !== baseRow.ns) {
        payload.colD = draft.ns;
        hasChanges = true;
      }
      if (draft.almacen !== undefined && draft.almacen !== baseRow.almacen) {
        payload.colE = draft.almacen;
        hasChanges = true;
      }
      if (draft.salida !== undefined && draft.salida !== baseRow.salida) {
        payload.colG = draft.salida;
        hasChanges = true;
      }
      if (draft.nave7 !== undefined && draft.nave7 !== baseRow.nave7) {
        payload.colN = draft.nave7;
        hasChanges = true;
      }
      if (
        draft.ubicacion !== undefined &&
        draft.ubicacion.trim().toUpperCase() !== baseRow.ubicacion.trim().toUpperCase()
      ) {
        payload.colH = draft.ubicacion.trim().toUpperCase();
        hasChanges = true;
      }
      if (
        draft.comentario !== undefined &&
        draft.comentario.trim() !== baseRow.comentario.trim()
      ) {
        payload.colL = draft.comentario.trim();
        if (baseRow.candado) payload.forceUnlock = true;
        hasChanges = true;
      }

      if (!hasChanges) return;

      const nextNs = draft.ns ?? baseRow.ns;
      const nextAlm = draft.almacen ?? baseRow.almacen;
      const nextSal = draft.salida ?? baseRow.salida;
      const nextNav7 = draft.nave7 ?? baseRow.nave7;
      const nextBal = nextAlm - nextSal + nextNav7;
      const nextUbi =
        draft.ubicacion !== undefined
          ? draft.ubicacion.trim().toUpperCase()
          : baseRow.ubicacion;
      const nextCom =
        draft.comentario !== undefined ? draft.comentario.trim() : baseRow.comentario;

      const optimisticRow: SheetRowItem = {
        ...baseRow,
        ns: nextNs,
        almacen: nextAlm,
        salida: nextSal,
        nave7: nextNav7,
        newsoft: nextBal,
        dif: nextBal - nextNs,
        ubicacion: nextUbi,
        comentario: nextCom,
        soloEnNetSuite: esSoloEnNetSuite(nextCom),
        enRevision: baseRow.validado && !baseRow.candado && tieneMarcaRevision(nextCom),
        cantidadActualizada: esCantidadActualizada(nextCom),
      };

      // Actualización optimista inmediata + guardado en segundo plano sin overlay
      setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? optimisticRow : it)));
      setSavingRowNums((prev) => (prev.includes(rn) ? prev : [...prev, rn]));

      try {
        const res = await postSheetRowGAS('UPDATE_ITEM', {
          rowNumber: baseRow.rowNumber,
          codigo: baseRow.codigo,
          ...payload,
        });

        if (res && res.success) {
          if (res.version) {
            serverVersionRef.current = res.version;
            cachedDesgloseVersion = res.version;
          }
          if (baseRow.codigo) {
            getOverridesMap().set(baseRow.codigo.trim().toUpperCase(), {
              item: optimisticRow,
              expiresAt: Date.now() + 12000,
            });
          }
          recordOperatorActivity('EDICION', optimisticRow, nextAlm);
        } else {
          setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? baseRow : it)));
          setNotification({
            type: 'error',
            text: res?.error || `No se pudieron guardar los cambios en ${baseRow.codigo}.`,
          });
        }
      } catch (err: any) {
        setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? baseRow : it)));
        setNotification({
          type: 'error',
          text: `Error de conexión al guardar ${baseRow.codigo}: ${err.message}`,
        });
      } finally {
        setSavingRowNums((prev) => prev.filter((id) => id !== rn));
      }
    },
    [recordOperatorActivity, setAndCacheItems]
  );

  // Asegura que si se hace clic en una nueva fila, se guarde el borrador de la fila anterior al instante
  const activateRowForEdit = useCallback(
    (rowNumber: number) => {
      if (activeEditRowRef.current !== null && activeEditRowRef.current !== rowNumber) {
        flushRowDraft(activeEditRowRef.current);
      }
      if (activeEditRowRef.current !== rowNumber) {
        setActiveEditRowNum(rowNumber);
        setRowDraft({});
        activeEditRowRef.current = rowNumber;
        rowDraftRef.current = {};
      }
    },
    [flushRowDraft]
  );

  const openColForEdit = useCallback(
    (row: SheetRowItem, col: EditableColKey) => {
      if (col !== 'comentario' && row.candado) return;
      activateRowForEdit(row.rowNumber);

      const isSameDraft = activeEditRowRef.current === row.rowNumber;
      const d = isSameDraft ? rowDraftRef.current : {};

      setEditingNsRow(col === 'ns' ? row.rowNumber : null);
      setEditingAlmacenRow(col === 'almacen' ? row.rowNumber : null);
      setEditingSalidaRow(col === 'salida' ? row.rowNumber : null);
      setEditingNave7Row(col === 'nave7' ? row.rowNumber : null);
      setEditingUbicacionRow(col === 'ubicacion' ? row.rowNumber : null);
      setEditingCommentRow(col === 'comentario' ? row.rowNumber : null);

      if (col === 'ns') setEditingNsValue(String(d.ns ?? row.ns));
      if (col === 'almacen') setEditingAlmacenValue(String(d.almacen ?? row.almacen));
      if (col === 'salida') setEditingSalidaValue(String(d.salida ?? row.salida));
      if (col === 'nave7') setEditingNave7Value(String(d.nave7 ?? row.nave7));
      if (col === 'ubicacion') {
        const u = d.ubicacion ?? row.ubicacion;
        setEditingUbicacionValue(u === '-' ? '' : u);
      }
      if (col === 'comentario') setEditingCommentValue(String(d.comentario ?? row.comentario));
    },
    [activateRowForEdit]
  );

  const moveEditableCol = useCallback(
    (row: SheetRowItem, currentCol: EditableColKey, direction: 1 | -1) => {
      const idx = EDITABLE_COL_ORDER.indexOf(currentCol);
      const nextIdx = idx + direction;

      if (nextIdx >= 0 && nextIdx < EDITABLE_COL_ORDER.length) {
        openColForEdit(row, EDITABLE_COL_ORDER[nextIdx]);
      } else if (nextIdx >= EDITABLE_COL_ORDER.length) {
        flushRowDraft(row.rowNumber);
      }
    },
    [openColForEdit, flushRowDraft]
  );

  const stageNsDraft = (row: SheetRowItem) => {
    setEditingNsRow(null);
    const val = parseFloat(editingNsValue);
    if (row.candado || isNaN(val)) return;
    setRowDraft((prev) => {
      const next = { ...prev, ns: val };
      rowDraftRef.current = next;
      return next;
    });
  };

  const stageAlmacenDraft = (row: SheetRowItem) => {
    setEditingAlmacenRow(null);
    const val = parseFloat(editingAlmacenValue);
    if (row.candado || isNaN(val)) return;
    setRowDraft((prev) => {
      const next = { ...prev, almacen: val };
      rowDraftRef.current = next;
      return next;
    });
  };

  const stageSalidaDraft = (row: SheetRowItem) => {
    setEditingSalidaRow(null);
    const val = parseFloat(editingSalidaValue);
    if (row.candado || isNaN(val)) return;
    setRowDraft((prev) => {
      const next = { ...prev, salida: val };
      rowDraftRef.current = next;
      return next;
    });
  };

  const stageNave7Draft = (row: SheetRowItem) => {
    setEditingNave7Row(null);
    const val = parseFloat(editingNave7Value);
    if (row.candado || isNaN(val)) return;
    setRowDraft((prev) => {
      const next = { ...prev, nave7: val };
      rowDraftRef.current = next;
      return next;
    });
  };

  const stageUbicacionDraft = (row: SheetRowItem) => {
    setEditingUbicacionRow(null);
    const val = editingUbicacionValue.trim().toUpperCase();
    if (row.candado || !val) return;
    setRowDraft((prev) => {
      const next = { ...prev, ubicacion: val };
      rowDraftRef.current = next;
      return next;
    });
  };

  const stageCommentDraft = (row: SheetRowItem, saveNow = false) => {
    setEditingCommentRow(null);
    const val = editingCommentValue.trim();
    const nextDraft = { ...rowDraftRef.current, comentario: val };
    rowDraftRef.current = nextDraft;
    setRowDraft(nextDraft);
    if (saveNow) {
      flushRowDraft(row.rowNumber);
    }
  };

  // === Acciones masivas globales (secuenciales 1 en 1 para evitar colisiones en GAS) ===
  const executeBulkAction = async (
    actionType:
      | 'CLEAR_REVISION'
      | 'CLEAR_ACTUALIZADO'
      | 'CLEAR_COMMENT'
      | 'SEND_SLACK'
      | 'MARK_VALIDADO'
      | 'MARK_CERRADO'
      | 'MARK_DIGITADO'
  ) => {
    if (selectedRows.length === 0 || clearingActualizado) return;
    const rowSet = new Set(selectedRows);
    const targets = items.filter((it) => rowSet.has(it.rowNumber));
    if (targets.length === 0) return;

    const labelMap: Record<typeof actionType, string> = {
      CLEAR_REVISION: 'Quitando marca de Revisión (manteniendo el resto)...',
      CLEAR_ACTUALIZADO: 'Quitando marca "Actualizado"...',
      CLEAR_COMMENT: 'Borrando comentarios...',
      SEND_SLACK: 'Enviando alertas a Slack...',
      MARK_VALIDADO: 'Marcando como Validado (Col A)...',
      MARK_CERRADO: 'Cerrando con candado (Col I)...',
      MARK_DIGITADO: 'Marcando como Digitado (Col O)...',
    };

    setClearingActualizado(true);
    setBulkActionLabel(labelMap[actionType]);
    setNotification(null);

    let updatedCount = 0;
    let skippedCount = 0;
    const failedCodes: string[] = [];
    const overridesMap = getOverridesMap();
    const overrideExpires = Date.now() + 15000;
    const updatedMap = new Map<number, SheetRowItem>();
    const nextMetaMap = { ...digitadoMetaMap };
    let metaChanged = false;
    const fechaHora = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    try {
      for (const row of targets) {
        if (actionType === 'MARK_CERRADO' && !tieneDiferenciaCero(row)) {
          skippedCount++;
          continue;
        }

        try {
          if (actionType === 'SEND_SLACK') {
            const res = await postSheetRowGAS('SEND_SLACK_ALERT', {
              rowNumber: row.rowNumber,
              codigo: row.codigo,
              item: row.item,
              ubicacion: row.ubicacion,
              ns: row.ns,
              almacen: row.almacen,
              salida: row.salida,
              nave7: row.nave7,
              newsoft: row.newsoft,
              dif: row.dif,
              comentario: row.comentario,
            });
            if (res && res.success) {
              if (res.version) {
                serverVersionRef.current = res.version;
                cachedDesgloseVersion = res.version;
              }
              const comentarioActualizado =
                res.nuevoComentario ||
                (tieneMarcaRevision(row.comentario)
                  ? row.comentario
                  : `[REVISIÓN SLACK] ${row.comentario}`.trim());
              const patched: SheetRowItem = {
                ...row,
                validado: true,
                candado: false,
                enRevision: true,
                soloEnNetSuite: esSoloEnNetSuite(comentarioActualizado),
                comentario: comentarioActualizado,
              };
              updatedMap.set(row.rowNumber, patched);
              if (row.codigo) {
                overridesMap.set(row.codigo.trim().toUpperCase(), {
                  item: patched,
                  expiresAt: overrideExpires,
                });
              }
              recordOperatorActivity('SLACK', patched);
              updatedCount++;
            } else {
              failedCodes.push(row.codigo || `Fila ${row.rowNumber}`);
            }
          } else if (actionType === 'MARK_DIGITADO') {
            const res = await postSheetRowGAS('TOGGLE_DIGITADO', {
              rowNumber: row.rowNumber,
              codigo: row.codigo,
              digitado: true,
              usuario: activeUserLabel,
            });
            if (res && res.success) {
              if (res.version) {
                serverVersionRef.current = res.version;
                cachedDesgloseVersion = res.version;
              }
              const patched: SheetRowItem = { ...row, digitado: true };
              updatedMap.set(row.rowNumber, patched);
              if (row.codigo) {
                overridesMap.set(row.codigo.trim().toUpperCase(), {
                  item: patched,
                  expiresAt: overrideExpires,
                });
              }
              nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
                usuario: activeUserLabel,
                fechaHora,
                timestamp: Date.now(),
              };
              metaChanged = true;
              recordOperatorActivity('DIGITADO', patched);
              updatedCount++;
            } else {
              failedCodes.push(row.codigo || `Fila ${row.rowNumber}`);
            }
          } else {
            let payload: Record<string, any> = {
              rowNumber: row.rowNumber,
              codigo: row.codigo,
            };
            let patched: SheetRowItem = { ...row };
            let activityType: Nave6ActivityEvent['accion'] = 'EDICION';

            if (actionType === 'CLEAR_REVISION') {
              const nuevoComentario = limpiarEtiquetaRevision(row.comentario);
              payload = {
                ...payload,
                colL: nuevoComentario,
                ...(row.candado ? { forceUnlock: true } : {}),
              };
              patched = {
                ...row,
                comentario: nuevoComentario,
                enRevision: false,
                soloEnNetSuite: esSoloEnNetSuite(nuevoComentario),
                cantidadActualizada: esCantidadActualizada(nuevoComentario),
              };
              activityType = 'REVISADO';
            } else if (actionType === 'CLEAR_ACTUALIZADO') {
              const nuevoComentario = limpiarEtiquetaActualizado(row.comentario);
              payload = {
                ...payload,
                colL: nuevoComentario,
                ...(row.candado ? { forceUnlock: true } : {}),
              };
              patched = {
                ...row,
                comentario: nuevoComentario,
                soloEnNetSuite: esSoloEnNetSuite(nuevoComentario),
                cantidadActualizada: esCantidadActualizada(nuevoComentario),
              };
              activityType = 'ACTUALIZADO';
            } else if (actionType === 'CLEAR_COMMENT') {
              payload = {
                ...payload,
                colL: '',
                ...(row.candado ? { forceUnlock: true } : {}),
              };
              patched = {
                ...row,
                comentario: '',
                soloEnNetSuite: false,
                enRevision: false,
                cantidadActualizada: false,
              };
              activityType = 'EDICION';
            } else if (actionType === 'MARK_VALIDADO') {
              payload = {
                ...payload,
                colA: true,
                ...(row.candado ? { forceUnlock: true } : {}),
              };
              patched = { ...row, validado: true };
              activityType = 'VALIDADO';
            } else if (actionType === 'MARK_CERRADO') {
              const comentarioFinal = limpiarEtiquetaRevision(row.comentario);
              payload = {
                ...payload,
                colA: true,
                colI: true,
                colO: true,
                usuario: activeUserLabel,
                ...(comentarioFinal !== row.comentario ? { colL: comentarioFinal } : {}),
              };
              patched = {
                ...row,
                validado: true,
                candado: true,
                digitado: true,
                enRevision: false,
                soloEnNetSuite: esSoloEnNetSuite(comentarioFinal),
                comentario: comentarioFinal,
              };
              nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
                usuario: activeUserLabel,
                fechaHora,
                timestamp: Date.now(),
              };
              metaChanged = true;
              activityType = 'CERRADO';
            }

            const res = await postSheetRowGAS('UPDATE_ITEM', payload);
            if (res && res.success) {
              if (res.version) {
                serverVersionRef.current = res.version;
                cachedDesgloseVersion = res.version;
              }
              updatedMap.set(row.rowNumber, patched);
              if (row.codigo) {
                overridesMap.set(row.codigo.trim().toUpperCase(), {
                  item: patched,
                  expiresAt: overrideExpires,
                });
              }
              recordOperatorActivity(activityType, patched);
              updatedCount++;
            } else {
              failedCodes.push(row.codigo || `Fila ${row.rowNumber}`);
            }
          }
        } catch {
          failedCodes.push(row.codigo || `Fila ${row.rowNumber}`);
        }
      }

      if (metaChanged) {
        persistDigitadoMeta(nextMetaMap);
      }

      if (updatedMap.size > 0) {
        setAndCacheItems((prev) => prev.map((it) => updatedMap.get(it.rowNumber) || it));
        setSelectedRows((prev) => prev.filter((rn) => !updatedMap.has(rn)));
      }

      const skipNote =
        skippedCount > 0 ? ` (${skippedCount} omitida(s) porque su DIF ≠ 0)` : '';

      if (failedCodes.length === 0 && updatedCount > 0) {
        setNotification({
          type: 'success',
          text: `Listo: ${updatedCount} artículo(s) actualizado(s)${skipNote}.`,
        });
      } else if (updatedCount > 0 && failedCodes.length > 0) {
        setNotification({
          type: 'error',
          text: `Se actualizó ${updatedCount} artículo(s)${skipNote}, pero falló: ${failedCodes.join(', ')}. Siguen seleccionados.`,
        });
      } else {
        setNotification({
          type: 'error',
          text: `No se pudo completar la acción${skipNote}${failedCodes.length ? ` (${failedCodes.join(', ')})` : ''}.`,
        });
      }
    } finally {
      setClearingActualizado(false);
      setBulkActionLabel('');
    }
  };

  const handleToggleSelectRow = (rowNumber: number) => {
    setSelectedRows((prev) =>
      prev.includes(rowNumber) ? prev.filter((n) => n !== rowNumber) : [...prev, rowNumber]
    );
  };

  const handlePromptArchiveZero = (targets: SheetRowItem[]) => {
    const validTargets = targets.slice(0, MAX_ARCHIVE_BATCH);
    if (validTargets.length === 0) {
      setNotification({
        type: 'error',
        text: 'No hay artículos seleccionados para mover a la papelera.',
      });
      return;
    }
    setArchiveZeroTargets(validTargets);
    setArchiveZeroPinInput('');
    setArchiveZeroPinError(false);
  };

  const handleConfirmArchiveZero = async () => {
    if (archiveZeroPinInput.trim() !== MASTER_PIN || !archiveZeroTargets) {
      setArchiveZeroPinError(true);
      return;
    }

    const targetsToMove = archiveZeroTargets.slice(0, MAX_ARCHIVE_BATCH);
    const targetRowSet = new Set<number>(targetsToMove.map((t) => t.rowNumber));
    const deletedMap = getDeletedMap();
    for (const t of targetsToMove) {
      if (t.codigo) deletedMap.set(t.codigo.trim().toUpperCase(), Date.now() + 15000);
    }

    setAndCacheItems((prev) => prev.filter((it) => !targetRowSet.has(it.rowNumber)));
    setSelectedRows((prev) => prev.filter((rn) => !targetRowSet.has(rn)));
    setArchiveZeroTargets(null);
    setArchiveZeroPinInput('');
    setArchiveZeroPinError(false);
    setArchivingZeroRows(true);
    setNotification({
      type: 'success',
      text: `Moviendo ${targetsToMove.length} artículo(s) a la Papelera externa...`,
    });

    try {
      const res = await postSheetRowGAS('ARCHIVE_ZERO_ITEMS', {
        usuario: activeUserLabel,
        items: targetsToMove.map((it) => ({ rowNumber: it.rowNumber, codigo: it.codigo })),
      });
      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        const movedCount = Number(res.deletedCount) || targetsToMove.length;
        for (const movedItem of targetsToMove.slice(0, 10)) {
          recordOperatorActivity('ELIMINADO', movedItem, 0);
        }
        setNotification({
          type: 'success',
          text: `${movedCount} artículo(s) movido(s) al documento externo de Papelera.`,
        });
        setTimeout(() => {
          fetchSheetData(true, true);
          fetchTrashItems(true);
        }, 1500);
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudieron mover los artículos a la papelera.',
        });
        await fetchSheetData(true, true);
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al mover artículos a la papelera: ' + err.message });
      await fetchSheetData(true, true);
    } finally {
      setArchivingZeroRows(false);
    }
  };

  const handleConfirmRestoreTrash = async () => {
    if (restorePinInput.trim() !== MASTER_PIN || !restoringTrashItem) {
      setRestorePinError(true);
      return;
    }

    const target = restoringTrashItem;
    setRestoringInProgress(true);
    setRestorePinError(false);

    try {
      const res = await postSheetRowGAS('RESTORE_ARCHIVED_ZERO', {
        trashRowNumber: target.trashRowNumber,
        usuario: activeUserLabel,
      });

      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        if (target.codigo) getDeletedMap().delete(target.codigo.trim().toUpperCase());
        recordOperatorActivity(
          'RESTAURADO',
          {
            rowNumber: target.filaOriginal,
            validado: false,
            candado: false,
            digitado: false,
            enRevision: false,
            cantidadActualizada: false,
            soloEnNetSuite: esSoloEnNetSuite(target.comentario),
            codigo: target.codigo,
            item: target.item,
            ns: target.ns,
            almacen: target.almacen,
            salida: 0,
            nave7: 0,
            newsoft: target.almacen,
            dif: target.almacen - target.ns,
            ubicacion: target.ubicacion,
            comentario: target.comentario,
          },
          target.almacen
        );
        setRestoringTrashItem(null);
        setRestorePinInput('');
        setNotification({
          type: 'success',
          text: res.message || `Artículo ${target.codigo} restaurado a PROGRESO.`,
        });
        await fetchTrashItems(true);
        setTimeout(() => fetchSheetData(true, true), 1500);
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo restaurar el artículo desde la papelera.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al restaurar artículo: ' + err.message });
    } finally {
      setRestoringInProgress(false);
    }
  };

  const toggleCandadoFila = async (
    row: SheetRowItem,
    nuevoEstadoCandado: boolean,
    conPinAutorizado = false
  ) => {
    if (nuevoEstadoCandado && !tieneDiferenciaCero(row)) {
      setNotification({
        type: 'error',
        text: `No se puede cerrar el ítem ${row.codigo}: La diferencia debe ser 0 para activar el candado.`,
      });
      return;
    }
    if (!nuevoEstadoCandado && row.candado && !conPinAutorizado) {
      setUnlockTargetRow(row);
      setUnlockPinInput('');
      setUnlockPinError(false);
      return;
    }

    setUpdatingRow(row.rowNumber);
    setNotification(null);
    const comentarioFinal = nuevoEstadoCandado
      ? limpiarEtiquetaRevision(row.comentario)
      : row.comentario;
    const payload: Record<string, any> = {
      rowNumber: row.rowNumber,
      codigo: row.codigo,
      colI: nuevoEstadoCandado,
      forceUnlock: conPinAutorizado,
    };
    if (nuevoEstadoCandado) {
      payload.colO = true;
      payload.usuario = activeUserLabel;
    }
    if (nuevoEstadoCandado && comentarioFinal !== row.comentario) payload.colL = comentarioFinal;

    try {
      const res = await postSheetRowGAS('UPDATE_ITEM', payload);
      if (res && res.success) {
        if (res.version) {
          serverVersionRef.current = res.version;
          cachedDesgloseVersion = res.version;
        }
        const fechaHora = new Date().toLocaleString('es-DO', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        const patched: SheetRowItem = {
          ...row,
          candado: nuevoEstadoCandado,
          digitado: nuevoEstadoCandado ? true : row.digitado,
          comentario: comentarioFinal,
          soloEnNetSuite: esSoloEnNetSuite(comentarioFinal),
          enRevision: nuevoEstadoCandado ? false : row.enRevision,
        };
        if (row.codigo) {
          getOverridesMap().set(row.codigo.trim().toUpperCase(), {
            item: patched,
            expiresAt: Date.now() + 12000,
          });
        }
        setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === row.rowNumber ? patched : it)));

        if (nuevoEstadoCandado) {
          const nextMetaMap = { ...digitadoMetaMap };
          nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
            usuario: activeUserLabel,
            fechaHora,
            timestamp: Date.now(),
          };
          persistDigitadoMeta(nextMetaMap);
          recordOperatorActivity('CERRADO', row);
        } else {
          recordOperatorActivity('EDICION', row);
        }

        setNotification({
          type: 'success',
          text: nuevoEstadoCandado
            ? `Ítem ${row.codigo} cerrado con candado y marcado como Digitado (Col O).`
            : `Candado desbloqueado para el ítem ${row.codigo}.`,
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'Error al actualizar el candado en Google Sheets.',
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error de conexión: ' + err.message });
    } finally {
      setUpdatingRow(null);
    }
  };

  const handleConfirmarDesbloqueo = () => {
    if (unlockPinInput.trim() === MASTER_PIN && unlockTargetRow) {
      const target = unlockTargetRow;
      setUnlockTargetRow(null);
      setUnlockPinInput('');
      setUnlockPinError(false);
      toggleCandadoFila(target, false, true);
    } else {
      setUnlockPinError(true);
    }
  };

  const counts = useMemo(() => {
    let totalSinSoloNs = 0;
    let pendientes = 0;
    let validadosOk = 0;
    let revision = 0;
    let actualizadas = 0;
    let cerrados = 0;
    let nave7 = 0;
    let enCero = 0;
    let soloNetSuite = 0;

    for (const it of items) {
      if (it.soloEnNetSuite) {
        soloNetSuite++;
        continue;
      }
      totalSinSoloNs++;
      if ((Number(it.nave7) || 0) > 0) nave7++;
      if ((Number(it.ns) || 0) === 0 && (Number(it.newsoft) || 0) === 0) enCero++;
      // Prioridad: Revisión siempre por encima de Cantidades Actualizadas
      if (it.cantidadActualizada && !it.enRevision) actualizadas++;
      if (it.validado && it.candado) cerrados++;
      else if (it.enRevision) revision++;
      else if (it.cantidadActualizada) {
        // Ya se contabilizó arriba en actualizadas++; no se duplica en validadosOk
      } else if (it.validado && !it.candado) validadosOk++;
      else pendientes++;
    }
    return {
      totalSinSoloNs,
      pendientes,
      validadosOk,
      revision,
      actualizadas,
      cerrados,
      nave7,
      enCero,
      soloNetSuite,
    };
  }, [items]);

  const revisionUbicaciones = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) {
      if (it.soloEnNetSuite || !it.enRevision) continue;
      const ubi = (it.ubicacion || '-').trim().toUpperCase() || '-';
      map.set(ubi, (map.get(ubi) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([ubicacion, count]) => ({ ubicacion, count }))
      .sort((a, b) =>
        a.ubicacion.localeCompare(b.ubicacion, undefined, { numeric: true, sensitivity: 'base' })
      );
  }, [items]);

  const filteredRevisionUbicaciones = useMemo(() => {
    const q = revisionUbiSearch.trim().toUpperCase();
    if (!q) return revisionUbicaciones;
    return revisionUbicaciones.filter((u) => u.ubicacion.includes(q));
  }, [revisionUbicaciones, revisionUbiSearch]);

  const handleToggleRevisionUbicacion = (ubi: string) => {
    setRevisionUbicacionesSelected((prev) => {
      const exists = prev.includes(ubi);
      const next = exists ? prev.filter((item) => item !== ubi) : [...prev, ubi];
      return next.sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
      );
    });
    setCurrentPage(1);
    setShowTabPrintPrompt(true);
  };

  const filteredItems = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const list = items.filter((it) => {
      const matchSearch =
        it.item.toLowerCase().includes(q) ||
        it.codigo.toLowerCase().includes(q) ||
        it.ubicacion.toLowerCase().includes(q) ||
        it.comentario.toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (filterStatus === 'SOLO_NETSUITE') return Boolean(it.soloEnNetSuite);
      if (it.soloEnNetSuite) return false;
      if (filterStatus === 'PENDIENTE') return !it.validado && !it.candado;
      if (filterStatus === 'OK')
        return it.validado && !it.candado && !it.enRevision && !it.cantidadActualizada;
      if (filterStatus === 'ACTUALIZADA') return it.cantidadActualizada && !it.enRevision;
      if (filterStatus === 'REVISION') {
        if (!it.enRevision) return false;
        if (revisionUbicacionesSelected.length > 0) {
          const itemUbi = (it.ubicacion || '-').trim().toUpperCase() || '-';
          if (!revisionUbicacionesSelected.includes(itemUbi)) return false;
        }
        return true;
      }
      if (filterStatus === 'CERRADO') return it.validado && it.candado;
      if (filterStatus === 'NAVE7') return (Number(it.nave7) || 0) > 0;
      if (filterStatus === 'ENCERO') return (Number(it.ns) || 0) === 0 && (Number(it.newsoft) || 0) === 0;
      return true;
    });

    if (filterStatus === 'REVISION' && revisionUbicacionesSelected.length > 0) {
      return [...list].sort((a, b) => {
        const cmpUbi = (a.ubicacion || '-').toUpperCase().localeCompare((b.ubicacion || '-').toUpperCase(), undefined, { numeric: true, sensitivity: 'base' });
        return cmpUbi !== 0 ? cmpUbi : a.codigo.localeCompare(b.codigo, undefined, { numeric: true, sensitivity: 'base' });
      });
    }
    return list;
  }, [items, searchTerm, filterStatus, revisionUbicacionesSelected]);

  const filteredTrashItems = useMemo(() => {
    const q = trashSearchTerm.trim().toLowerCase();
    if (!q) return trashItems;
    return trashItems.filter(
      (t) =>
        t.codigo.toLowerCase().includes(q) ||
        t.item.toLowerCase().includes(q) ||
        t.ubicacion.toLowerCase().includes(q) ||
        t.eliminadoPor.toLowerCase().includes(q)
    );
  }, [trashItems, trashSearchTerm]);

  const handleJumpToMatch = useCallback(
    (loteId: string, matchedRows: SheetRowItem[], direction: -1 | 1) => {
      if (matchedRows.length === 0) return;
      const currentIdx = activeMatchIndices[loteId] ?? 0;
      const nextIdx = (currentIdx + direction + matchedRows.length) % matchedRows.length;
      setActiveMatchIndices((prev) => ({ ...prev, [loteId]: nextIdx }));
      const targetRow = matchedRows[nextIdx];
      if (!targetRow) return;

      const effectiveFilter = filterStatus !== 'ALL' && filterStatus !== 'OK' ? 'OK' : filterStatus;
      if (effectiveFilter !== filterStatus) setFilterStatus(effectiveFilter);

      const q = searchTerm.toLowerCase();
      const targetList = items.filter((it) => {
        if (it.soloEnNetSuite) return false;
        const matchSearch =
          it.item.toLowerCase().includes(q) ||
          it.codigo.toLowerCase().includes(q) ||
          it.ubicacion.toLowerCase().includes(q) ||
          it.comentario.toLowerCase().includes(q);
        if (!matchSearch) return false;
        return effectiveFilter === 'OK'
          ? it.validado && !it.candado && !it.enRevision && !it.cantidadActualizada
          : true;
      });

      const targetIndex = targetList.findIndex((it) => it.rowNumber === targetRow.rowNumber);
      if (targetIndex !== -1) {
        const targetPage = Math.floor(targetIndex / pageSize) + 1;
        if (targetPage !== currentPage) setCurrentPage(targetPage);
      }
      setHighlightedRowNum(targetRow.rowNumber);
      setTimeout(() => {
        rowRefs.current[targetRow.rowNumber]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
    },
    [activeMatchIndices, filterStatus, items, searchTerm, pageSize, currentPage]
  );

  const totalPages = Math.ceil(filteredItems.length / pageSize) || 1;
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);
  useEffect(() => {
    setInputPage(String(currentPage));
  }, [currentPage]);

  const paginatedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredItems.slice(start, start + pageSize);
  }, [filteredItems, currentPage, pageSize]);

  // Helper para copiar texto al portapapeles y mostrar confirmación breve
  const copyTextToClipboard = useCallback(
    async (text: string, cellKey: string) => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopiedCellKey(cellKey);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopiedCellKey(null), 1100);
      } catch {}
    },
    []
  );

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Navegación con Enter / Flechas / Tab y copia con Ctrl+C en Código e Item
  useEffect(() => {
    const handleGridKeyDown = (e: KeyboardEvent) => {
      if (!selectedCell || paginatedItems.length === 0) return;

      if (
        isPinModalOpen ||
        isNewItemModalOpen ||
        isTrashModalOpen ||
        isTabPrintModalOpen ||
        isNewsoftCsvModalOpen ||
        isNewsoftHistoryModalOpen ||
        Boolean(unlockTargetRow) ||
        Boolean(archiveZeroTargets) ||
        syncLockState.active
      ) {
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')
      ) {
        return;
      }

      const currentIdx = paginatedItems.findIndex((r) => r.rowNumber === selectedCell.rowNumber);
      if (currentIdx === -1) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const selection = window.getSelection()?.toString() || '';
        if (selection.length > 0) return;
        const currentRow = paginatedItems[currentIdx];
        const valueToCopy =
          selectedCell.col === 'codigo' ? currentRow.codigo : currentRow.item;
        e.preventDefault();
        copyTextToClipboard(valueToCopy, `${selectedCell.rowNumber}_${selectedCell.col}`);
        return;
      }

      if (e.key === 'Tab' && !e.shiftKey) {
        const currentRow = paginatedItems[currentIdx];
        if (currentRow && !currentRow.candado) {
          e.preventDefault();
          openColForEdit(currentRow, 'ns');
          return;
        }
      }

      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        const nextIdx = Math.min(paginatedItems.length - 1, currentIdx + 1);
        const nextRow = paginatedItems[nextIdx];
        if (nextRow) {
          setSelectedCell({ rowNumber: nextRow.rowNumber, col: selectedCell.col });
          rowRefs.current[nextRow.rowNumber]?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          });
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = Math.max(0, currentIdx - 1);
        const prevRow = paginatedItems[prevIdx];
        if (prevRow) {
          setSelectedCell({ rowNumber: prevRow.rowNumber, col: selectedCell.col });
          rowRefs.current[prevRow.rowNumber]?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          });
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedCell({ rowNumber: selectedCell.rowNumber, col: 'item' });
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedCell({ rowNumber: selectedCell.rowNumber, col: 'codigo' });
        return;
      }

      if (e.key === 'Escape') {
        setSelectedCell(null);
      }
    };

    window.addEventListener('keydown', handleGridKeyDown);
    return () => window.removeEventListener('keydown', handleGridKeyDown);
  }, [
    selectedCell,
    paginatedItems,
    copyTextToClipboard,
    openColForEdit,
    isPinModalOpen,
    isNewItemModalOpen,
    isTrashModalOpen,
    isTabPrintModalOpen,
    isNewsoftCsvModalOpen,
    isNewsoftHistoryModalOpen,
    unlockTargetRow,
    archiveZeroTargets,
    syncLockState.active,
  ]);

  const allPageRowsSelected = useMemo(() => {
    if (paginatedItems.length === 0) return false;
    return paginatedItems.every((r) => selectedRows.includes(r.rowNumber));
  }, [paginatedItems, selectedRows]);

  const handleToggleSelectAllPageRows = () => {
    const pageRowNumbers = paginatedItems.map((r) => r.rowNumber);
    if (allPageRowsSelected) {
      const pageSet = new Set(pageRowNumbers);
      setSelectedRows((prev) => prev.filter((rn) => !pageSet.has(rn)));
    } else {
      setSelectedRows((prev) => Array.from(new Set([...prev, ...pageRowNumbers])));
    }
  };

  const hasSelectedActualizado = useMemo(() => {
    if (selectedRows.length === 0) return false;
    const setSel = new Set(selectedRows);
    return items.some((it) => setSel.has(it.rowNumber) && it.cantidadActualizada);
  }, [selectedRows, items]);

  const hasSelectedRevision = useMemo(() => {
    if (selectedRows.length === 0) return false;
    const setSel = new Set(selectedRows);
    return items.some((it) => setSel.has(it.rowNumber) && it.enRevision);
  }, [selectedRows, items]);

  const persistClosedCsvBatches = useCallback(
    async (nextBatches: NewsoftCsvClosedBatchLog[]) => {
      const trimmed = nextBatches.slice(0, 60);
      setClosedCsvBatches(trimmed);
      try {
        localStorage.setItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY, JSON.stringify(trimmed));
      } catch {}
      try {
        if (supabase) {
          await supabase.from('boombah_announcements').upsert({
            id: 'global_nave6_newsoft_csv_batches',
            message: JSON.stringify(trimmed),
            active: true,
            priority: 'AVISO',
            updated_by: activeUserLabel,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {}
    },
    [activeUserLabel]
  );

  useEffect(() => {
    (async () => {
      try {
        if (!supabase) return;
        const { data } = await supabase
          .from('boombah_announcements')
          .select('message')
          .eq('id', 'global_nave6_newsoft_csv_batches')
          .maybeSingle();
        if (data?.message) {
          const parsed = JSON.parse(data.message);
          if (Array.isArray(parsed)) {
            setClosedCsvBatches(parsed);
            localStorage.setItem(NEWSOFT_CLOSED_BATCHES_CACHE_KEY, JSON.stringify(parsed));
          }
        }
      } catch {}
    })();
  }, []);

  const userActiveLotesForCsv = useMemo(() => {
    const sesionActiva = operadorNombre.trim().toLowerCase();
    return parsedLotesActivos
      .filter((l) => l.usuario.trim().toLowerCase() === sesionActiva)
      .map((l) => ({
        id: l.id,
        lote: l.lote,
        eligibleCount: l.matchedRows.filter(
          (r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== ''
        ).length,
      }));
  }, [parsedLotesActivos, operadorNombre]);

  const availableLocationsForCsv = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of items) {
      if (r.soloEnNetSuite) continue;
      if (!r.validado || r.candado || r.enRevision) continue;
      if (!tieneDiferenciaCero(r) || !r.codigo.trim()) continue;
      const ubi = (r.ubicacion || '-').trim().toUpperCase() || '-';
      map.set(ubi, (map.get(ubi) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([ubicacion, eligibleCount]) => ({ ubicacion, eligibleCount }))
      .sort((a, b) =>
        a.ubicacion.localeCompare(b.ubicacion, undefined, { numeric: true, sensitivity: 'base' })
      );
  }, [items]);

  const eligibleNewsoftPageRows = useMemo(() => {
    if (filterStatus !== 'OK') return [];
    return paginatedItems
      .filter((r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== '')
      .slice(0, MAX_NEWSOFT_CSV_BATCH);
  }, [filterStatus, paginatedItems]);

  const totalEligibleNewsoftInTab = useMemo(() => {
    if (filterStatus !== 'OK') return 0;
    return filteredItems.filter(
      (r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== ''
    ).length;
  }, [filterStatus, filteredItems]);

  const executeCloseAndDownloadCandidates = async (
    candidates: SheetRowItem[],
    alcanceLabel: string
  ) => {
    if (exportingNewsoftCsv || candidates.length === 0) return;
    setExportingNewsoftCsv(true);
    setNewsoftProgressState({
      active: true,
      done: false,
      processed: 0,
      total: candidates.length,
      closedCount: 0,
      failedCount: 0,
      alcanceLabel,
      fileName: '',
    });

    const confirmedClosed: SheetRowItem[] = [];
    const failedList: NewsoftCsvFailedItem[] = [];
    const chunkSize = 3;

    try {
      for (let i = 0; i < candidates.length; i += chunkSize) {
        const chunk = candidates.slice(i, i + chunkSize);
        const results = await Promise.all(
          chunk.map(async (row) => {
            const comentarioFinal = limpiarEtiquetaRevision(row.comentario);
            const payload: Record<string, any> = {
              rowNumber: row.rowNumber,
              codigo: row.codigo,
              colI: true,
              colO: true,
              usuario: activeUserLabel,
            };
            if (comentarioFinal !== row.comentario) payload.colL = comentarioFinal;
            try {
              const res = await postSheetRowGAS('UPDATE_ITEM', payload);
              if (res && res.success) {
                if (res.version) {
                  serverVersionRef.current = res.version;
                  cachedDesgloseVersion = res.version;
                }
                return { ok: true as const, row };
              }
              return {
                ok: false as const,
                row,
                motivo: String(res?.error || 'No respondió o ya estaba cerrado'),
              };
            } catch (err: any) {
              return { ok: false as const, row, motivo: err?.message || 'Timeout de red al cerrar' };
            }
          })
        );

        results.forEach((r) => {
          if (r.ok) confirmedClosed.push(r.row);
          else
            failedList.push({
              rowNumber: r.row.rowNumber,
              codigo: r.row.codigo,
              item: r.row.item,
              ubicacion: r.row.ubicacion,
              cantidad: Number(r.row.newsoft) || 0,
              motivo: r.motivo,
            });
        });

        setNewsoftProgressState((prev) =>
          prev
            ? {
                ...prev,
                processed: Math.min(i + chunk.length, candidates.length),
                closedCount: confirmedClosed.length,
                failedCount: failedList.length,
              }
            : null
        );
      }

      const now = new Date();
      const fechaStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(
        2,
        '0'
      )}${String(now.getMinutes()).padStart(2, '0')}`;
      const fileName = `carga_inventario_${fechaStr}.csv`;

      if (confirmedClosed.length > 0) {
        const fechaHoraLabel = now.toLocaleString('es-DO', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        });
        const closedMap = new Map<number, SheetRowItem>();
        const overridesMap = getOverridesMap();
        const overrideExpires = Date.now() + 25000;

        confirmedClosed.forEach((row) => {
          const closedRow: SheetRowItem = {
            ...row,
            candado: true,
            digitado: true,
            enRevision: false,
            soloEnNetSuite: esSoloEnNetSuite(limpiarEtiquetaRevision(row.comentario)),
            comentario: limpiarEtiquetaRevision(row.comentario),
          };
          closedMap.set(row.rowNumber, closedRow);
          if (row.codigo) {
            overridesMap.set(row.codigo.trim().toUpperCase(), {
              item: closedRow,
              expiresAt: overrideExpires,
            });
          }
        });

        setAndCacheItems((prev) => prev.map((it) => closedMap.get(it.rowNumber) || it));

        const nextMetaMap = { ...digitadoMetaMap };
        confirmedClosed.forEach((row) => {
          nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
            usuario: activeUserLabel,
            fechaHora: fechaHoraLabel,
            timestamp: Date.now(),
          };
        });
        persistDigitadoMeta(nextMetaMap);

        triggerNewsoftCsvFileDownload(
          confirmedClosed.map((r) => ({ codigo: r.codigo.trim(), cantidad: Number(r.newsoft) || 0 })),
          fileName
        );

        persistClosedCsvBatches([
          {
            id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            fechaHora: fechaHoraLabel,
            timestamp: Date.now(),
            usuario: activeUserLabel,
            alcanceLabel,
            fileName,
            totalItems: confirmedClosed.length,
            totalCantidad: confirmedClosed.reduce((acc, r) => acc + (Number(r.newsoft) || 0), 0),
            items: confirmedClosed.map((r) => ({
              rowNumber: r.rowNumber,
              codigo: r.codigo,
              item: r.item,
              cantidad: Number(r.newsoft) || 0,
              ubicacion: r.ubicacion,
            })),
          },
          ...closedCsvBatches,
        ]);

        recordOperatorActivity('CERRADO', confirmedClosed[0], confirmedClosed.length);
        openNewsoftBatchPreviewWindow({
          closedRows: confirmedClosed as NewsoftCsvCandidateItem[],
          usuario: activeUserLabel,
          alcanceLabel,
          fileName,
        });
      }

      setNewsoftProgressState({
        active: true,
        done: true,
        processed: candidates.length,
        total: candidates.length,
        closedCount: confirmedClosed.length,
        failedCount: failedList.length,
        alcanceLabel,
        fileName: confirmedClosed.length > 0 ? fileName : '',
      });
      if (failedList.length > 0) setNewsoftFailedItemsModal(failedList);
    } finally {
      setExportingNewsoftCsv(false);
    }
  };

  const handleConfirmNewsoftChoice = async (choice: NewsoftCsvScopeChoice) => {
    setIsNewsoftCsvModalOpen(false);
    let candidates: SheetRowItem[] = [];
    let alcanceLabel = '';

    if (choice.type === 'ACTIVE_LOTE') {
      const loteObj = parsedLotesActivos.find((l) => l.id === choice.loteId);
      candidates = (loteObj?.matchedRows || [])
        .filter((r) => r.validado && !r.candado && tieneDiferenciaCero(r) && r.codigo.trim() !== '')
        .slice(0, MAX_NEWSOFT_CSV_BATCH);
      alcanceLabel = `Lote: ${choice.loteLabel}`;
    } else if (choice.type === 'LOCATION') {
      const targetUbi = choice.ubicacion.trim().toUpperCase();
      candidates = items
        .filter(
          (r) =>
            !r.soloEnNetSuite &&
            r.validado &&
            !r.candado &&
            !r.enRevision &&
            tieneDiferenciaCero(r) &&
            r.codigo.trim() !== '' &&
            ((r.ubicacion || '-').trim().toUpperCase() || '-') === targetUbi
        )
        .slice(0, MAX_NEWSOFT_CSV_BATCH);
      alcanceLabel = `Ubicación: ${targetUbi}`;
    } else {
      candidates = eligibleNewsoftPageRows;
      alcanceLabel = `Página ${currentPage} de ${totalPages} (${pageSize} por pág.)`;
    }

    await executeCloseAndDownloadCandidates(candidates, alcanceLabel);
  };

  const handleReopenBatchWithPin = async (
    batch: NewsoftCsvClosedBatchLog,
    pin: string
  ): Promise<boolean> => {
    if (pin.trim() !== MASTER_PIN) return false;
    setReopeningBatchId(batch.id);
    try {
      const rowSet = new Set(batch.items.map((it) => it.rowNumber));
      for (let i = 0; i < batch.items.length; i += 3) {
        await Promise.all(
          batch.items.slice(i, i + 3).map((it) =>
            postSheetRowGAS('UPDATE_ITEM', {
              rowNumber: it.rowNumber,
              codigo: it.codigo,
              colI: false,
              forceUnlock: true,
            }).catch(() => null)
          )
        );
      }
      setAndCacheItems((prev) =>
        prev.map((row) => (rowSet.has(row.rowNumber) ? { ...row, candado: false } : row))
      );
      setNotification({
        type: 'success',
        text: `Se reabrieron ${batch.totalItems} artículo(s) del lote ${batch.fileName}.`,
      });
      return true;
    } finally {
      setReopeningBatchId(null);
    }
  };

  const handleSelectFilterTab = (tab: DesgloseFilterTab) => {
    flushRowDraft();
    setFilterStatus(tab);
    if (tab !== 'REVISION') {
      setRevisionUbicacionesSelected([]);
      setRevisionUbiDropdownOpen(false);
    }
    setSelectedRows([]);
    setCurrentPage(1);
    setSelectedCell(null);
    setShowTabPrintPrompt(true);
  };

  const revisionUbicacionesLabel = useMemo(() => {
    if (revisionUbicacionesSelected.length === 0) return '';
    if (revisionUbicacionesSelected.length <= 3) return revisionUbicacionesSelected.join(', ');
    return `${revisionUbicacionesSelected.slice(0, 2).join(', ')} +${
      revisionUbicacionesSelected.length - 2
    }`;
  }, [revisionUbicacionesSelected]);

  const activeTabLabel = useMemo(() => {
    switch (filterStatus) {
      case 'PENDIENTE':
        return 'Pendientes';
      case 'OK':
        return 'Validados OK';
      case 'ACTUALIZADA':
        return 'Cantidades Actualizadas';
      case 'REVISION':
        return revisionUbicacionesSelected.length > 0
          ? `Revisión • ${revisionUbicacionesLabel}`
          : 'Revisión';
      case 'CERRADO':
        return 'Cerrados';
      case 'NAVE7':
        return 'Nave 7';
      case 'ENCERO':
        return 'En Cero';
      case 'SOLO_NETSUITE':
        return 'Solo en NetSuite';
      default:
        return 'Todos';
    }
  }, [filterStatus, revisionUbicacionesSelected, revisionUbicacionesLabel]);

  const handlePrintDesgloseTab = (scope: 'CURRENT_PAGE' | 'FULL_TAB') => {
    setIsTabPrintModalOpen(false);
    const targetRows = scope === 'CURRENT_PAGE' ? paginatedItems : filteredItems;
    if (targetRows.length === 0) {
      setNotification({
        type: 'error',
        text: 'No hay artículos en la vista seleccionada para imprimir.',
      });
      return;
    }

    const ok = openDesglosePrintWindow({
      targetRows,
      activeTabLabel,
      scopeLabel:
        scope === 'CURRENT_PAGE'
          ? `PÁGINA ${currentPage} DE ${totalPages} (${targetRows.length} ARTÍCULOS)`
          : `TODA LA PESTAÑA (${targetRows.length.toLocaleString()} ARTÍCULOS)`,
      activeUserLabel,
      ubiNote:
        filterStatus === 'REVISION' && revisionUbicacionesSelected.length > 0
          ? ` • Ubicaciones: ${revisionUbicacionesSelected.join(', ')}`
          : '',
      searchNote: searchTerm.trim() ? ` • Búsqueda: "${searchTerm.trim()}"` : '',
    });

    if (!ok) {
      setNotification({
        type: 'error',
        text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes e inténtalo de nuevo.',
      });
    }
  };

  const handlePageJump = () => {
    flushRowDraft();
    const pageNum = parseInt(inputPage, 10);
    if (!isNaN(pageNum)) {
      const validPage = Math.max(1, Math.min(pageNum, totalPages));
      setCurrentPage(validPage);
      setInputPage(String(validPage));
    } else {
      setInputPage(String(currentPage));
    }
  };

  const handleVerifyPin = () => {
    if (pinInput.trim() === '1501') {
      setIsPinModalOpen(false);
      setPinInput('');
      setPinError(false);
      window.open(GOOGLE_SHEETS_URL, '_blank', 'noopener,noreferrer');
    } else {
      setPinError(true);
    }
  };

  const safeBatchCount = Math.min(filteredItems.length, MAX_ARCHIVE_BATCH);

  const isSavingOverlayActive = Boolean(
    updatingRow !== null ||
      updatingDigitadoRow !== null ||
      sendingSlackRow !== null ||
      archivingZeroRows ||
      clearingActualizado ||
      savingNewItem ||
      restoringInProgress ||
      claimingLote ||
      releasingLoteId !== null
  );

  const savingOverlayLabel = archivingZeroRows
    ? 'Moviendo artículo(s) a Papelera...'
    : clearingActualizado
    ? bulkActionLabel || 'Procesando acción masiva en Google Sheets...'
    : restoringInProgress
    ? 'Restaurando artículo desde Papelera...'
    : savingNewItem
    ? 'Guardando nuevo ítem en Google Sheets...'
    : sendingSlackRow !== null
    ? 'Enviando alerta a Slack...'
    : updatingDigitadoRow !== null
    ? 'Actualizando Digitado (Col O)...'
    : claimingLote
    ? 'Registrando lote activo...'
    : releasingLoteId !== null
    ? 'Liberando lote activo...'
    : 'Guardando cambios en Google Sheets...';

  return (
    <div
      className={`relative w-full space-y-2.5 ${
        lotesBarPosition === 'bottom' && parsedLotesActivos.length > 0 ? 'pb-24' : 'pb-4'
      }`}
    >
      {/* Overlay bloqueante global SOLO en Inventario durante actualización de NetSuite */}
      {syncLockState.active && (
        <div className="fixed inset-0 z-[130] bg-[#0b0e14]/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="p-6 rounded-2xl bg-[#12161f] border border-amber-400/50 shadow-[0_0_40px_rgba(245,158,11,0.3)] flex flex-col items-center gap-4 max-w-md w-full text-center">
            <div className="p-3 rounded-full bg-amber-500/15 border border-amber-400/40">
              <Loader2 className="w-9 h-9 text-amber-400 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-black uppercase text-amber-300 tracking-wide">
                Actualización de NetSuite en Curso
              </h3>
              <p className="text-xs text-gray-200 leading-relaxed">{syncLockState.message}</p>
              <p className="text-[11px] text-gray-400">
                Iniciado por: <strong className="text-white">{syncLockState.updatedBy}</strong>. La edición se reactivará automáticamente al finalizar.
              </p>
            </div>

            {!showUnlockSyncPin ? (
              <button
                type="button"
                onClick={() => setShowUnlockSyncPin(true)}
                className="text-[10px] font-bold text-gray-500 hover:text-amber-300 underline cursor-pointer"
              >
                Desbloqueo manual de emergencia (PIN)
              </button>
            ) : (
              <div className="w-full space-y-2 pt-2 border-t border-white/10">
                <input
                  type="password"
                  maxLength={6}
                  value={unlockSyncPinInput}
                  onChange={(e) => {
                    setUnlockSyncPinInput(e.target.value);
                    setUnlockSyncPinError(false);
                  }}
                  placeholder="PIN Maestro"
                  className="w-full text-center tracking-[0.35em] py-1.5 rounded-xl bg-[#0d1017] border border-amber-400/40 text-white text-xs font-mono outline-none"
                  onKeyDown={(e) => e.key === 'Enter' && handleForceUnlockSyncLock()}
                />
                {unlockSyncPinError && (
                  <p className="text-[10px] text-rose-400 font-bold">PIN incorrecto.</p>
                )}
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUnlockSyncPin(false);
                      setUnlockSyncPinInput('');
                      setUnlockSyncPinError(false);
                    }}
                    className="px-3 py-1 rounded-lg border border-white/10 text-[10px] text-gray-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleForceUnlockSyncLock}
                    className="px-3 py-1 rounded-lg bg-amber-500 text-black text-[10px] font-black cursor-pointer"
                  >
                    Desbloquear
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Overlay bloqueante de carga mientras se guarda en Google Sheets (no bloquea edición por fila) */}
      {isSavingOverlayActive && (
        <div className="fixed inset-0 z-[120] bg-[#0b0e14]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="p-5 rounded-2xl bg-[#12161f] border border-emerald-500/40 shadow-[0_0_30px_rgba(16,185,129,0.25)] flex flex-col items-center gap-3 max-w-xs w-full text-center">
            <Loader2 className="w-9 h-9 text-emerald-400 animate-spin" />
            <div className="space-y-1">
              <p className="text-sm font-black text-white">{savingOverlayLabel}</p>
              <p className="text-[11px] text-gray-400">
                No cierres ni hagas clic hasta que termine.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Barra Superior con Controles */}
      {showTopBars && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#12161f] p-3.5 rounded-2xl border border-white/10 shadow-lg">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase text-white tracking-wide flex items-center gap-2">
                <span>DESGLOSE OPERATIVO COMPLETO (NAVE 6)</span>
                <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                  En Vivo (2s)
                </span>
              </h2>
              <span className="text-xs text-gray-400">
                Registros Totales: {counts.totalSinSoloNs.toLocaleString()} artículos
                {counts.soloNetSuite > 0
                  ? ` (+${counts.soloNetSuite.toLocaleString()} Solo en NetSuite)`
                  : ''}
                {lastSync ? ` • Sincronizado: ${lastSync}` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenNewItemModal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-[#0b0e14] font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(0,242,254,0.25)]"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Nuevo Ítem</span>
            </button>

            <button
              onClick={handleDownloadNave7Excel}
              disabled={counts.nave7 === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500 hover:text-white text-purple-300 font-black text-xs border border-purple-500/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar Nave 7 ({counts.nave7.toLocaleString()})</span>
            </button>

            <button
              onClick={handleDownloadCerradosExcel}
              disabled={counts.cerrados === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 hover:text-black text-emerald-300 font-black text-xs border border-emerald-500/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar Cerrados ({counts.cerrados.toLocaleString()})</span>
            </button>

            <button
              onClick={() => fetchSheetData(false, true)}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-xs border border-white/10 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#00f2fe]' : ''}`} />
              <span>Actualizar</span>
            </button>

            <button
              onClick={() => setIsPinModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500 hover:text-black font-black text-xs transition-all cursor-pointer shadow-[0_0_15px_rgba(245,158,11,0.2)]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Abrir Sheet (1501)</span>
              <ExternalLink className="w-3.5 h-3.5 ml-0.5" />
            </button>
          </div>
        </div>
      )}

      {/* Lotes en Proceso (componente modular) */}
      <DesgloseLotesBar
        parsedLotesActivos={parsedLotesActivos}
        operadorNombre={operadorNombre}
        onOperadorNombreChange={setOperadorNombre}
        loteInput={loteInput}
        onLoteInputChange={setLoteInput}
        claimingLote={claimingLote}
        onClaimLote={handleClaimLote}
        onReplaceLote={handleReplaceLote}
        releasingLoteId={releasingLoteId}
        onReleaseLote={handleReleaseLote}
        activeMatchIndices={activeMatchIndices}
        onJumpToMatch={handleJumpToMatch}
        lotesBarPosition={lotesBarPosition}
        onToggleLotesBarPosition={handleToggleLotesBarPosition}
        showControlsBar={showTopBars}
      />

      {/* Notificaciones */}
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

      {/* Tabla Completa */}
      <div className="w-full bg-[#12161f] border border-white/10 rounded-xl p-2.5 sm:p-3 shadow-lg flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2 mb-2.5">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center bg-[#0d1017] rounded-xl border border-white/10 p-1 text-xs gap-1">
                <button
                  onClick={() => handleSelectFilterTab('ALL')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    filterStatus === 'ALL' ? 'bg-white/15 text-white' : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Todos ({counts.totalSinSoloNs.toLocaleString()})
                </button>
                <button
                  onClick={() => handleSelectFilterTab('PENDIENTE')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    filterStatus === 'PENDIENTE'
                      ? 'bg-amber-500/20 text-amber-400'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Pendientes ({counts.pendientes.toLocaleString()})
                </button>
                <button
                  onClick={() => handleSelectFilterTab('OK')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                    filterStatus === 'OK'
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  Validados OK ({counts.validadosOk.toLocaleString()})
                </button>
                <button
                  onClick={() => handleSelectFilterTab('REVISION')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'REVISION'
                      ? 'bg-orange-500/25 text-orange-300 border border-orange-500/40'
                      : counts.revision > 0
                      ? 'text-orange-400 hover:bg-orange-500/10'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Revisión ({counts.revision.toLocaleString()})</span>
                </button>
                <button
                  onClick={() => handleSelectFilterTab('ACTUALIZADA')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'ACTUALIZADA'
                      ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-500/40'
                      : counts.actualizadas > 0
                      ? 'text-cyan-400 hover:bg-cyan-500/10'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Cantidades Actualizadas ({counts.actualizadas.toLocaleString()})</span>
                </button>
                <button
                  onClick={() => handleSelectFilterTab('CERRADO')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'CERRADO'
                      ? 'bg-rose-500/20 text-rose-400'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>Cerrados ({counts.cerrados.toLocaleString()})</span>
                </button>
                <button
                  onClick={() => handleSelectFilterTab('NAVE7')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'NAVE7'
                      ? 'bg-purple-500/25 text-purple-300 border border-purple-500/40'
                      : counts.nave7 > 0
                      ? 'text-purple-400 hover:bg-purple-500/10'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <span>Nave 7 ({counts.nave7.toLocaleString()})</span>
                </button>
                <button
                  onClick={() => handleSelectFilterTab('ENCERO')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'ENCERO'
                      ? 'bg-slate-600/40 text-slate-200 border border-slate-400/50'
                      : counts.enCero > 0
                      ? 'text-slate-300 hover:bg-white/10'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5 text-slate-300" />
                  <span>En Cero ({counts.enCero.toLocaleString()})</span>
                </button>
                <button
                  onClick={() => handleSelectFilterTab('SOLO_NETSUITE')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    filterStatus === 'SOLO_NETSUITE'
                      ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/50'
                      : counts.soloNetSuite > 0
                      ? 'text-indigo-300 hover:bg-indigo-500/10'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <PackagePlus className="w-3.5 h-3.5" />
                  <span>Solo en NetSuite ({counts.soloNetSuite.toLocaleString()})</span>
                </button>
              </div>

              <select
                value={pageSize}
                onChange={(e) => {
                  flushRowDraft();
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-[#0d1017] border border-white/10 text-xs text-gray-300 rounded-xl px-2.5 py-1.5 outline-none font-bold cursor-pointer"
              >
                <option value={25}>25 por pág.</option>
                <option value={50}>50 por pág.</option>
                <option value={100}>100 por pág.</option>
                <option value={200}>200 por pág.</option>
              </select>

              <button
                type="button"
                onClick={() => setShowTopBars((prev) => !prev)}
                title={
                  showTopBars
                    ? 'Ocultar barras superiores para ver en pantalla completa'
                    : 'Mostrar barras superiores de controles y lotes'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0d1017] hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-300 transition-all cursor-pointer"
              >
                {showTopBars ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Ocultar barras</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Mostrar barras</span>
                  </>
                )}
              </button>

              {filterStatus === 'ENCERO' && filteredItems.length > 0 && (
                <button
                  type="button"
                  disabled={archivingZeroRows}
                  onClick={() => handlePromptArchiveZero(filteredItems)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 font-black text-xs transition-all cursor-pointer disabled:opacity-50"
                >
                  {archivingZeroRows ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {archivingZeroRows
                      ? 'Moviendo lote...'
                      : `Mover lote seguro de ${safeBatchCount} a Papelera (Total: ${filteredItems.length.toLocaleString()})`}
                  </span>
                </button>
              )}
            </div>

            {(filterStatus === 'REVISION' || (showTabPrintPrompt && filteredItems.length > 0)) && (
              <div className="flex flex-wrap items-center gap-2 pl-1">
                {filterStatus === 'REVISION' && (
                  <div ref={revisionUbiDropdownRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setRevisionUbiDropdownOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 bg-[#0d1017] hover:bg-orange-500/10 border border-orange-500/45 rounded-lg px-2.5 py-1 text-[11px] cursor-pointer transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                      <span className="text-gray-400 font-bold">Ubicaciones:</span>
                      <span className="text-orange-300 font-mono font-black">
                        {revisionUbicacionesSelected.length === 0
                          ? `Todas (${counts.revision})`
                          : `${revisionUbicacionesSelected.length} sel. (${revisionUbicacionesLabel})`}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5 text-orange-300" />
                    </button>

                    {revisionUbiDropdownOpen && (
                      <div className="absolute left-0 top-full mt-1.5 w-64 bg-[#0d1017] border border-orange-500/45 rounded-xl shadow-2xl z-40 overflow-hidden">
                        <div className="p-2 border-b border-white/10 bg-[#12161f] space-y-1.5">
                          <div className="relative">
                            <Search className="w-3 h-3 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              placeholder="Filtrar ubicación..."
                              value={revisionUbiSearch}
                              onChange={(e) => setRevisionUbiSearch(e.target.value)}
                              className="w-full pl-7 pr-2 py-1 rounded-lg bg-[#0d1017] border border-white/15 text-[11px] text-white font-mono uppercase placeholder:normal-case placeholder:font-sans focus:border-orange-400 outline-none"
                              autoFocus
                            />
                          </div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-gray-400 font-bold">Marca una o varias:</span>
                            {revisionUbicacionesSelected.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRevisionUbicacionesSelected([]);
                                  setCurrentPage(1);
                                }}
                                className="text-orange-300 hover:underline font-black cursor-pointer"
                              >
                                Limpiar ({revisionUbicacionesSelected.length})
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                          {filteredRevisionUbicaciones.length > 0 ? (
                            filteredRevisionUbicaciones.map((u) => {
                              const checked = revisionUbicacionesSelected.includes(u.ubicacion);
                              return (
                                <label
                                  key={u.ubicacion}
                                  className={`px-3 py-1.5 text-xs font-mono flex items-center justify-between gap-2 cursor-pointer select-none transition-colors ${
                                    checked
                                      ? 'bg-orange-500/20 text-orange-200 font-bold'
                                      : 'text-gray-300 hover:bg-white/5'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 truncate">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => handleToggleRevisionUbicacion(u.ubicacion)}
                                      className="w-3.5 h-3.5 accent-orange-400 rounded cursor-pointer shrink-0"
                                    />
                                    <span className="truncate">{u.ubicacion}</span>
                                  </div>
                                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-gray-300 shrink-0">
                                    {u.count}
                                  </span>
                                </label>
                              );
                            })
                          ) : (
                            <div className="px-3 py-3 text-center text-[11px] text-gray-500">
                              Sin coincidencias
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {filterStatus === 'REVISION' &&
                  revisionUbicacionesSelected.map((ubi) => (
                    <span
                      key={ubi}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/15 border border-orange-400/40 text-[10px] font-mono font-bold text-orange-300"
                    >
                      <span>{ubi}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleRevisionUbicacion(ubi)}
                        className="hover:text-white cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}

                {showTabPrintPrompt && filteredItems.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsTabPrintModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[11px] font-black transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>
                        Imprimir {activeTabLabel} ({filteredItems.length.toLocaleString()})
                      </span>
                    </button>

                    {filterStatus === 'OK' && (
                      <>
                        <button
                          type="button"
                          disabled={exportingNewsoftCsv || totalEligibleNewsoftInTab === 0}
                          onClick={() => setIsNewsoftCsvModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 text-[11px] font-black transition-all cursor-pointer disabled:opacity-40"
                        >
                          {exportingNewsoftCsv ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {exportingNewsoftCsv
                              ? 'Cerrando en Sheets...'
                              : `Descargar CSV NewSoft y Cerrar (${totalEligibleNewsoftInTab.toLocaleString()})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsNewsoftHistoryModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500 text-cyan-300 hover:text-black border border-cyan-400/45 text-[11px] font-black transition-all cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>Lotes CSV Cerrados ({closedCsvBatches.length})</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowTabPrintPrompt(false)}
                      className="p-1 rounded-md text-gray-500 hover:text-gray-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar SKU, código, ubicación o comentario..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="pl-9 pr-4 py-2 rounded-xl bg-[#0d1017] border border-white/10 text-xs text-white placeholder-gray-500 focus:border-amber-400 outline-none w-64 sm:w-80"
            />
          </div>
        </div>

        {/* BARRA DE ACCIONES MASIVAS GLOBAL (visible en todas las pestañas cuando hay filas marcadas) */}
        {selectedRows.length > 0 && (
          <div className="mb-2.5 p-2.5 rounded-xl bg-[#0d1017] border border-[#00f2fe]/40 flex flex-wrap items-center justify-between gap-2 shadow-lg">
            <div className="flex items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe] font-mono font-black">
                {selectedRows.length} seleccionada{selectedRows.length > 1 ? 's' : ''}
              </span>
              <span className="text-gray-400 hidden sm:inline">Elige qué acción aplicar:</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(filterStatus === 'REVISION' || hasSelectedRevision) && (
                <button
                  type="button"
                  disabled={clearingActualizado}
                  onClick={() => executeBulkAction('CLEAR_REVISION')}
                  title="Borra únicamente la etiqueta de Revisión y deja el resto del comentario"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500 text-orange-200 hover:text-black border border-orange-400/50 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Revisado</span>
                </button>
              )}

              {(filterStatus === 'ACTUALIZADA' || hasSelectedActualizado) && (
                <button
                  type="button"
                  disabled={clearingActualizado}
                  onClick={() => executeBulkAction('CLEAR_ACTUALIZADO')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500 text-cyan-200 hover:text-black border border-cyan-400/50 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Quitar "Actualizado"</span>
                </button>
              )}

              <button
                type="button"
                disabled={clearingActualizado}
                onClick={() => executeBulkAction('CLEAR_COMMENT')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-200 hover:text-black border border-amber-400/50 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Borrar comentario</span>
              </button>

              <button
                type="button"
                disabled={clearingActualizado}
                onClick={() => executeBulkAction('SEND_SLACK')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4A154B]/70 hover:bg-[#611f69] text-purple-100 hover:text-white border border-purple-400/40 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar a Slack</span>
              </button>

              <button
                type="button"
                disabled={clearingActualizado}
                onClick={() => executeBulkAction('MARK_VALIDADO')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/45 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Validado</span>
              </button>

              <button
                type="button"
                disabled={clearingActualizado}
                onClick={() => executeBulkAction('MARK_CERRADO')}
                title="Cierra con candado (solo en las filas cuya DIF sea 0)"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-400/45 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Cerrado</span>
              </button>

              <button
                type="button"
                disabled={clearingActualizado}
                onClick={() => executeBulkAction('MARK_DIGITADO')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500 text-sky-200 hover:text-black border border-sky-400/45 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <MonitorCheck className="w-3.5 h-3.5" />
                <span>Digitado</span>
              </button>

              <button
                type="button"
                disabled={clearingActualizado || archivingZeroRows}
                onClick={() => {
                  const rowSet = new Set(selectedRows);
                  const targets = items.filter((it) => rowSet.has(it.rowNumber));
                  handlePromptArchiveZero(targets);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-600 text-red-300 hover:text-white border border-red-400/45 text-[11px] font-black transition-all cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedRows([])}
                title="Quitar selección"
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="w-full overflow-x-auto custom-scrollbar border border-white/5 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#0d1017] shadow-sm">
              <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                <th className="py-3 px-3">
                  <div className="flex flex-col items-start gap-1">
                    <span>Estado</span>
                    <label className="inline-flex items-center gap-1 text-[9px] text-cyan-300 font-bold normal-case cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={allPageRowsSelected}
                        onChange={handleToggleSelectAllPageRows}
                        title="Seleccionar todos en esta página"
                        className="w-3 h-3 accent-[#00f2fe] rounded cursor-pointer shrink-0"
                      />
                      <span>Sel. todos</span>
                    </label>
                  </div>
                </th>
                <th className="py-3 px-3 text-center">Digitado (Col O)</th>
                <th className="py-3 px-3 text-center">Candado (Col I)</th>
                <th className="py-3 px-3">Código Componente</th>
                <th className="py-3 px-3">Item NT/NS Descripción</th>
                <th className="py-3 px-3 text-right">Cantidad NetSuite</th>
                <th className="py-3 px-3 text-right text-emerald-400">
                  Cantidad Inventario (Col E)
                </th>
                <th className="py-3 px-3 text-right">Salida (Col G)</th>
                <th className="py-3 px-3 text-right">Nave 7 (Col N)</th>
                <th className="py-3 px-3 text-right">Total Balance Disponible Newsoft</th>
                <th className="py-3 px-3 text-right">Diferencia</th>
                <th className="py-3 px-3">Ubicación</th>
                <th className="py-3 px-3">Comentarios</th>
                <th className="py-3 px-3 text-center">Slack / Papelera</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-medium">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-16 text-center text-gray-400 text-xs">
                    {loading ? (
                      <div className="inline-flex items-center gap-2 text-[#00f2fe] font-bold">
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Sincronizando inventario de Nave 6...</span>
                      </div>
                    ) : (
                      <span>No hay artículos para mostrar con los filtros actuales.</span>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedItems.map((row) => {
                  const isRowDraftActive = activeEditRowNum === row.rowNumber;
                  const isRowSavingBg = savingRowNums.includes(row.rowNumber);
                  const effNs =
                    isRowDraftActive && rowDraft.ns !== undefined ? rowDraft.ns : row.ns;
                  const effAlmacen =
                    isRowDraftActive && rowDraft.almacen !== undefined
                      ? rowDraft.almacen
                      : row.almacen;
                  const effSalida =
                    isRowDraftActive && rowDraft.salida !== undefined
                      ? rowDraft.salida
                      : row.salida;
                  const effNave7 =
                    isRowDraftActive && rowDraft.nave7 !== undefined ? rowDraft.nave7 : row.nave7;
                  const effNewsoft = isRowDraftActive
                    ? effAlmacen - effSalida + effNave7
                    : row.newsoft;
                  const effDif = isRowDraftActive ? effNewsoft - effNs : row.dif;
                  const effUbicacion =
                    isRowDraftActive && rowDraft.ubicacion !== undefined
                      ? rowDraft.ubicacion
                      : row.ubicacion;
                  const effComentario =
                    isRowDraftActive && rowDraft.comentario !== undefined
                      ? rowDraft.comentario
                      : row.comentario;

                  const isDifCero = isRowDraftActive
                    ? effNewsoft - effNs === 0
                    : tieneDiferenciaCero(row);
                  const isRowUpdating = updatingRow === row.rowNumber;
                  const isDigitadoUpdating = updatingDigitadoRow === row.rowNumber;
                  const isSendingSlack = sendingSlackRow === row.rowNumber;
                  const matchedLote = getMatchLoteForRow(row);
                  const digitadoMeta = digitadoMetaMap[`${row.rowNumber}_${row.codigo}`];
                  const isRowSelected = selectedRows.includes(row.rowNumber);
                  const isCodigoSelected =
                    selectedCell?.rowNumber === row.rowNumber && selectedCell.col === 'codigo';
                  const isItemSelected =
                    selectedCell?.rowNumber === row.rowNumber && selectedCell.col === 'item';
                  const isCodigoCopied = copiedCellKey === `${row.rowNumber}_codigo`;
                  const isItemCopied = copiedCellKey === `${row.rowNumber}_item`;

                  return (
                    <tr
                      key={row.rowNumber}
                      ref={(el) => {
                        rowRefs.current[row.rowNumber] = el;
                      }}
                      className={`transition-colors ${
                        isRowDraftActive
                          ? 'bg-emerald-500/10 ring-1 ring-inset ring-emerald-400/40'
                          : isRowSelected
                          ? 'bg-cyan-500/15'
                          : highlightedRowNum === row.rowNumber
                          ? matchedLote
                            ? `${matchedLote.theme.badgeBg} ring-1 ${matchedLote.theme.badgeBorder}`
                            : 'bg-[#00f2fe]/15 ring-1 ring-[#00f2fe]/50'
                          : matchedLote
                          ? `${matchedLote.theme.badgeBg} border-l-4 ${matchedLote.theme.badgeBorder} hover:brightness-110`
                          : row.enRevision
                          ? 'bg-orange-500/5 hover:bg-orange-500/10'
                          : row.soloEnNetSuite
                          ? 'bg-indigo-500/5 hover:bg-indigo-500/10'
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="flex flex-col items-start gap-1">
                          {isRowSavingBg ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-cyan-300 bg-cyan-500/15 px-2 py-0.5 rounded border border-cyan-400/40">
                              <Loader2 className="w-3 h-3 animate-spin" /> Guardando...
                            </span>
                          ) : row.soloEnNetSuite ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-indigo-300 bg-indigo-500/15 px-2 py-0.5 rounded border border-indigo-400/40">
                              <PackagePlus className="w-3 h-3" /> Solo NetSuite
                            </span>
                          ) : row.validado && row.candado ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30">
                              <ShieldCheck className="w-3 h-3" /> Cerrado
                            </span>
                          ) : row.enRevision ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-orange-300 bg-orange-500/15 px-2 py-0.5 rounded border border-orange-500/40">
                              <AlertTriangle className="w-3 h-3" /> Revisión
                            </span>
                          ) : row.validado ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" /> OK
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30">
                              <Clock className="w-3 h-3" /> Pendiente
                            </span>
                          )}
                          <div className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={isRowSelected}
                              onChange={() => handleToggleSelectRow(row.rowNumber)}
                              title="Seleccionar fila para acciones masivas"
                              className="w-3.5 h-3.5 accent-[#00f2fe] rounded cursor-pointer shrink-0"
                            />
                            {row.cantidadActualizada && (
                              <span className="inline-flex items-center gap-1 text-[9px] font-black text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded border border-cyan-400/40">
                                <RefreshCw className="w-2.5 h-2.5" />
                                <span>Cant. Actualizada</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex flex-col items-center justify-center">
                          <button
                            type="button"
                            disabled={isDigitadoUpdating}
                            onClick={() => handleToggleDigitado(row)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all cursor-pointer ${
                              isDigitadoUpdating
                                ? 'bg-white/10 border-white/20 text-gray-400 cursor-wait'
                                : row.digitado
                                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30'
                                : 'bg-white/5 border-white/15 text-gray-400 hover:border-cyan-400/50 hover:text-cyan-200'
                            }`}
                          >
                            {isDigitadoUpdating ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#00f2fe]" />
                            ) : (
                              <input
                                type="checkbox"
                                checked={row.digitado}
                                readOnly
                                className="w-3.5 h-3.5 accent-[#00f2fe] pointer-events-none rounded"
                              />
                            )}
                            <span>{row.digitado ? 'Digitado' : 'Marcar'}</span>
                          </button>
                          {row.digitado && digitadoMeta && (
                            <span className="text-[9px] font-mono text-cyan-300/80 mt-0.5 max-w-[125px] truncate">
                              {getInitials(digitadoMeta.usuario)} • {digitadoMeta.fechaHora}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        {row.validado ? (
                          <button
                            type="button"
                            disabled={isRowUpdating || (!row.candado && !isDifCero)}
                            onClick={() => toggleCandadoFila(row, !row.candado)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all ${
                              isRowUpdating
                                ? 'bg-white/10 border-white/20 text-gray-400 cursor-wait'
                                : row.candado
                                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30 cursor-pointer'
                                : isDifCero
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-black cursor-pointer'
                                : 'bg-white/5 border-white/10 text-gray-600 cursor-not-allowed opacity-50'
                            }`}
                          >
                            {isRowUpdating ? (
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            ) : row.candado ? (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>Cerrado</span>
                              </>
                            ) : (
                              <>
                                <input
                                  type="checkbox"
                                  checked={false}
                                  readOnly
                                  disabled={!isDifCero}
                                  className="w-3.5 h-3.5 accent-amber-400 pointer-events-none"
                                />
                                <span>Cerrar</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-[10px] text-gray-600 font-mono">—</span>
                        )}
                      </td>

                      {/* Celda navegable y copiable: Código Componente */}
                      <td
                        onClick={() =>
                          setSelectedCell({ rowNumber: row.rowNumber, col: 'codigo' })
                        }
                        onDoubleClick={() =>
                          copyTextToClipboard(row.codigo, `${row.rowNumber}_codigo`)
                        }
                        title="Clic para seleccionar (Flechas/Enter para mover, Ctrl+C para copiar, Tab para editar Qty)"
                        className={`py-2.5 px-3 font-mono font-bold cursor-pointer select-text transition-all rounded-md ${
                          isCodigoSelected
                            ? 'bg-[#00f2fe]/15 text-[#00f2fe] ring-2 ring-[#00f2fe]/80'
                            : 'text-gray-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <span>{row.codigo || '—'}</span>
                          {isCodigoCopied ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-sans font-black px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                              <Check className="w-2.5 h-2.5" /> OK
                            </span>
                          ) : (
                            isCodigoSelected && (
                              <Copy className="w-3 h-3 text-[#00f2fe]/70 shrink-0" />
                            )
                          )}
                        </div>
                      </td>

                      {/* Celda navegable y copiable: Item NT/NS Descripción */}
                      <td
                        onClick={() =>
                          setSelectedCell({ rowNumber: row.rowNumber, col: 'item' })
                        }
                        onDoubleClick={() =>
                          copyTextToClipboard(row.item, `${row.rowNumber}_item`)
                        }
                        title="Clic para seleccionar (Flechas/Enter para mover, Ctrl+C para copiar, Tab para editar Qty)"
                        className={`py-2.5 px-3 font-bold cursor-pointer select-text transition-all rounded-md ${
                          isItemSelected
                            ? 'bg-[#00f2fe]/15 text-[#00f2fe] ring-2 ring-[#00f2fe]/80'
                            : 'text-white hover:bg-white/5'
                        }`}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <span>{row.item}</span>
                          {isItemCopied ? (
                            <span className="inline-flex items-center gap-0.5 text-[9px] font-sans font-black px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                              <Check className="w-2.5 h-2.5" /> OK
                            </span>
                          ) : (
                            isItemSelected && (
                              <Copy className="w-3 h-3 text-[#00f2fe]/70 shrink-0" />
                            )
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono">
                        {editingNsRow === row.rowNumber ? (
                          <input
                            type="number"
                            autoFocus
                            value={editingNsValue}
                            onChange={(e) => setEditingNsValue(e.target.value)}
                            onBlur={() => stageNsDraft(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageNsDraft(row);
                                moveEditableCol(row, 'ns', e.shiftKey ? -1 : 1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageNsDraft(row);
                                moveEditableCol(row, 'ns', 1);
                              } else if (e.key === 'Escape') {
                                setEditingNsRow(null);
                              }
                            }}
                            className="w-20 px-2 py-1 text-right font-bold text-white bg-[#0d1017] border border-indigo-400 rounded-lg outline-none [appearance:textfield]"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!row.candado && !isRowUpdating) {
                                openColForEdit(row, 'ns');
                              }
                            }}
                            className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                              row.candado
                                ? 'text-gray-400'
                                : 'text-gray-200 hover:bg-indigo-500/15 hover:text-indigo-300 cursor-pointer group'
                            }`}
                          >
                            <span>{effNs.toLocaleString()}</span>
                            {!row.candado && (
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-indigo-400" />
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        {editingAlmacenRow === row.rowNumber ? (
                          <input
                            type="number"
                            autoFocus
                            value={editingAlmacenValue}
                            onChange={(e) => setEditingAlmacenValue(e.target.value)}
                            onBlur={() => stageAlmacenDraft(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageAlmacenDraft(row);
                                moveEditableCol(row, 'almacen', e.shiftKey ? -1 : 1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageAlmacenDraft(row);
                                moveEditableCol(row, 'almacen', 1);
                              } else if (e.key === 'Escape') {
                                setEditingAlmacenRow(null);
                              }
                            }}
                            className="w-20 px-2 py-1 text-right font-bold text-white bg-[#0d1017] border border-emerald-400 rounded-lg outline-none [appearance:textfield]"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!row.candado && !isRowUpdating) {
                                openColForEdit(row, 'almacen');
                              }
                            }}
                            className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                              row.candado
                                ? 'text-emerald-400/60'
                                : 'text-emerald-300 hover:bg-emerald-500/15 cursor-pointer group'
                            }`}
                          >
                            <span>{effAlmacen.toLocaleString()}</span>
                            {!row.candado && (
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-emerald-400" />
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono">
                        {editingSalidaRow === row.rowNumber ? (
                          <input
                            type="number"
                            autoFocus
                            value={editingSalidaValue}
                            onChange={(e) => setEditingSalidaValue(e.target.value)}
                            onBlur={() => stageSalidaDraft(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageSalidaDraft(row);
                                moveEditableCol(row, 'salida', e.shiftKey ? -1 : 1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageSalidaDraft(row);
                                moveEditableCol(row, 'salida', 1);
                              } else if (e.key === 'Escape') {
                                setEditingSalidaRow(null);
                              }
                            }}
                            className="w-20 px-2 py-1 text-right font-bold text-white bg-[#0d1017] border border-rose-400 rounded-lg outline-none [appearance:textfield]"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!row.candado && !isRowUpdating) {
                                openColForEdit(row, 'salida');
                              }
                            }}
                            className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                              row.candado
                                ? 'text-gray-400'
                                : effSalida > 0
                                ? 'text-rose-300 hover:bg-rose-500/15 cursor-pointer group font-bold'
                                : 'text-gray-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer group'
                            }`}
                          >
                            <span>{effSalida.toLocaleString()}</span>
                            {!row.candado && (
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-rose-400" />
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono">
                        {editingNave7Row === row.rowNumber ? (
                          <input
                            type="number"
                            autoFocus
                            value={editingNave7Value}
                            onChange={(e) => setEditingNave7Value(e.target.value)}
                            onBlur={() => stageNave7Draft(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageNave7Draft(row);
                                moveEditableCol(row, 'nave7', e.shiftKey ? -1 : 1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageNave7Draft(row);
                                moveEditableCol(row, 'nave7', 1);
                              } else if (e.key === 'Escape') {
                                setEditingNave7Row(null);
                              }
                            }}
                            className="w-20 px-2 py-1 text-right font-bold text-white bg-[#0d1017] border border-purple-400 rounded-lg outline-none [appearance:textfield]"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!row.candado && !isRowUpdating) {
                                openColForEdit(row, 'nave7');
                              }
                            }}
                            className={`inline-flex items-center justify-end gap-1.5 px-2 py-1 rounded-lg ${
                              row.candado
                                ? 'text-gray-400'
                                : effNave7 > 0
                                ? 'text-purple-300 hover:bg-purple-500/15 cursor-pointer group font-bold'
                                : 'text-gray-400 hover:bg-purple-500/15 hover:text-purple-300 cursor-pointer group'
                            }`}
                          >
                            <span>{effNave7.toLocaleString()}</span>
                            {!row.candado && (
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-purple-400" />
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono font-bold">
                        {matchedLote ? (
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-black ${matchedLote.theme.badgeBg} ${matchedLote.theme.badgeBorder} ${matchedLote.theme.badgeText}`}
                          >
                            <span>{effNewsoft.toLocaleString()}</span>
                            <span className="text-[10px] opacity-90">({matchedLote.initials})</span>
                          </span>
                        ) : (
                          <span className="text-[#00f2fe]">{effNewsoft.toLocaleString()}</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono">
                        {typeof effDif === 'number' && effDif > 0 ? (
                          <span className="text-amber-400 font-bold">+{effDif}</span>
                        ) : typeof effDif === 'number' && effDif < 0 ? (
                          <span className="text-rose-400 font-bold">{effDif}</span>
                        ) : typeof effDif === 'string' &&
                          (effDif.includes('Restar') ||
                            effDif.includes('Agregar') ||
                            effDif.includes('No')) ? (
                          <span className="text-rose-400 font-bold text-[10px] bg-rose-500/10 px-1.5 py-0.5 rounded border border-rose-500/20">
                            {effDif}
                          </span>
                        ) : (
                          <span className="text-emerald-400 font-bold">0</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 font-mono font-bold">
                        {editingUbicacionRow === row.rowNumber ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingUbicacionValue}
                            onChange={(e) => setEditingUbicacionValue(e.target.value.toUpperCase())}
                            onBlur={() => stageUbicacionDraft(row)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageUbicacionDraft(row);
                                moveEditableCol(row, 'ubicacion', e.shiftKey ? -1 : 1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageUbicacionDraft(row);
                                moveEditableCol(row, 'ubicacion', 1);
                              } else if (e.key === 'Escape') {
                                setEditingUbicacionRow(null);
                              }
                            }}
                            className="w-24 px-2 py-1 font-bold text-white uppercase bg-[#0d1017] border border-amber-400 rounded-lg outline-none"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!row.candado && !isRowUpdating) {
                                openColForEdit(row, 'ubicacion');
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg ${
                              row.candado
                                ? 'text-gray-400'
                                : 'text-gray-300 hover:bg-amber-500/15 hover:text-amber-300 cursor-pointer group'
                            }`}
                          >
                            <span>{effUbicacion}</span>
                            {!row.candado && (
                              <Edit2 className="w-3 h-3 opacity-0 group-hover:opacity-100 text-amber-400" />
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-gray-300 text-[11px] min-w-[200px] max-w-[280px]">
                        {editingCommentRow === row.rowNumber ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingCommentValue}
                            onChange={(e) => setEditingCommentValue(e.target.value)}
                            onBlur={() => stageCommentDraft(row, false)}
                            onKeyDown={(e) => {
                              if (e.key === 'Tab') {
                                e.preventDefault();
                                stageCommentDraft(row, !e.shiftKey);
                                if (e.shiftKey) moveEditableCol(row, 'comentario', -1);
                              } else if (e.key === 'Enter') {
                                e.preventDefault();
                                stageCommentDraft(row, true);
                              } else if (e.key === 'Escape') {
                                setEditingCommentRow(null);
                              }
                            }}
                            className="w-full px-2 py-1 text-xs text-white bg-[#0d1017] border border-amber-400 rounded-lg outline-none"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!isRowUpdating) {
                                openColForEdit(row, 'comentario');
                              }
                            }}
                            title="Clic para editar comentario (Enter o Tab guarda toda la fila)"
                            className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg cursor-pointer group ${
                              row.enRevision
                                ? 'text-orange-300 hover:bg-orange-500/15 font-semibold'
                                : row.soloEnNetSuite
                                ? 'text-indigo-200 hover:bg-indigo-500/15 font-semibold'
                                : 'hover:bg-amber-500/15 hover:text-amber-200'
                            }`}
                          >
                            <span className="truncate">
                              {effComentario || <span className="text-gray-600">—</span>}
                            </span>
                            <Edit2 className="w-3 h-3 shrink-0 opacity-0 group-hover:opacity-100 text-amber-400" />
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          {!isDifCero && (
                            <button
                              type="button"
                              disabled={isSendingSlack}
                              onClick={() => handleSendSlackAlert(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4A154B]/60 hover:bg-[#611f69] text-purple-200 hover:text-white border border-purple-400/30 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
                            >
                              {isSendingSlack ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Send className="w-3 h-3" />
                              )}
                              <span>Alertar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={archivingZeroRows}
                            onClick={() => handlePromptArchiveZero([row])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-700/60 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-500/40 hover:border-rose-400 text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Papelera</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginación Inferior + Botón de Papelera Externa */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 mt-2 border-t border-white/10 text-xs text-gray-400">
          <span>
            Mostrando <strong>{paginatedItems.length}</strong> de{' '}
            <strong>{filteredItems.length.toLocaleString()}</strong> artículos
            {selectedCell && (
              <span className="ml-2 text-[#00f2fe] font-mono text-[11px]">
                • Flechas / Enter para navegar • Tab para editar • Ctrl+C para copiar
              </span>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleOpenTrashModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 font-black text-xs transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Papelera</span>
              {trashItems.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500/30 text-rose-100 font-mono text-[10px]">
                  {trashItems.length.toLocaleString()}
                </span>
              )}
            </button>
            <div className="flex items-center gap-1.5">
              <span>Página</span>
              <input
                type="number"
                min={1}
                max={totalPages}
                value={inputPage}
                onChange={(e) => setInputPage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handlePageJump()}
                onBlur={handlePageJump}
                className="w-16 px-2 py-1 text-center font-bold text-white bg-[#0d1017] border border-white/15 rounded-lg outline-none focus:border-[#00f2fe] [appearance:textfield]"
              />
              <span>
                de <strong>{totalPages}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  flushRowDraft();
                  setCurrentPage((p) => Math.max(p - 1, 1));
                }}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg border border-white/10 hover:bg-white/5 disabled:opacity-30 text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  flushRowDraft();
                  setCurrentPage((p) => Math.min(p + 1, totalPages));
                }}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg border border-white/10 hover:bg-white/5 disabled:opacity-30 text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modales NewSoft CSV */}
      <NewsoftCsvBatchModals
        maxBatchSize={MAX_NEWSOFT_CSV_BATCH}
        isSelectModalOpen={isNewsoftCsvModalOpen}
        onCloseSelectModal={() => setIsNewsoftCsvModalOpen(false)}
        userActiveLotes={userActiveLotesForCsv}
        availableLocations={availableLocationsForCsv}
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        currentPageEligibleCount={eligibleNewsoftPageRows.length}
        onConfirmExecute={handleConfirmNewsoftChoice}
        progressState={newsoftProgressState}
        onCloseProgressModal={() => setNewsoftProgressState(null)}
        failedItemsModal={newsoftFailedItemsModal}
        onCloseFailedModal={() => setNewsoftFailedItemsModal(null)}
        onRetryFailedItems={(failedList) => {
          setNewsoftFailedItemsModal(null);
          const retryRows = items.filter((it) =>
            failedList.some((f) => f.rowNumber === it.rowNumber)
          );
          if (retryRows.length > 0) {
            executeCloseAndDownloadCandidates(retryRows, 'Reintento de artículos no cerrados');
          }
        }}
        isHistoryModalOpen={isNewsoftHistoryModalOpen}
        onCloseHistoryModal={() => setIsNewsoftHistoryModalOpen(false)}
        closedBatches={closedCsvBatches}
        onRedownloadBatchCsv={(batch) =>
          triggerNewsoftCsvFileDownload(
            batch.items.map((it) => ({ codigo: it.codigo, cantidad: it.cantidad })),
            batch.fileName
          )
        }
        onReopenBatchWithPin={handleReopenBatchWithPin}
        reopeningBatchId={reopeningBatchId}
      />

      {/* Modales Modulares */}
      <DesglosePrintModal
        isOpen={isTabPrintModalOpen}
        onClose={() => setIsTabPrintModalOpen(false)}
        activeTabLabel={activeTabLabel}
        currentPage={currentPage}
        totalPages={totalPages}
        paginatedCount={paginatedItems.length}
        filteredCount={filteredItems.length}
        searchTerm={searchTerm}
        onPrint={handlePrintDesgloseTab}
      />

      <DesgloseNewItemModal
        isOpen={isNewItemModalOpen}
        onClose={() => setIsNewItemModalOpen(false)}
        newCodigo={newCodigo}
        onNewCodigoChange={(v) => {
          setNewCodigo(v);
          setNewItemServerError(null);
        }}
        newItemDesc={newItemDesc}
        onNewItemDescChange={(v) => {
          setNewItemDesc(v);
          setNewItemServerError(null);
        }}
        newNs={newNs}
        onNewNsChange={setNewNs}
        newAlmacen={newAlmacen}
        onNewAlmacenChange={setNewAlmacen}
        newSalida={newSalida}
        onNewSalidaChange={setNewSalida}
        newNave7={newNave7}
        onNewNave7Change={setNewNave7}
        newUbicacion={newUbicacion}
        onNewUbicacionChange={(v) => {
          setNewUbicacion(v);
          setNewItemServerError(null);
        }}
        newComentario={newComentario}
        onNewComentarioChange={setNewComentario}
        newValidado={newValidado}
        onNewValidadoChange={setNewValidado}
        savingNewItem={savingNewItem}
        newItemServerError={newItemServerError}
        newItemDuplicateMatch={newItemDuplicateMatch}
        onSave={handleCreateNewItem}
      />

      <DesgloseTrashModal
        isOpen={isTrashModalOpen}
        onClose={() => setIsTrashModalOpen(false)}
        trashItems={trashItems}
        filteredTrashItems={filteredTrashItems}
        loadingTrash={loadingTrash}
        trashSearchTerm={trashSearchTerm}
        onTrashSearchChange={setTrashSearchTerm}
        onRefresh={() => fetchTrashItems(false)}
        onDownloadExcel={() => downloadTrashExcel(trashItems)}
        restoringTrashItem={restoringTrashItem}
        onSelectRestoreItem={(item) => {
          setRestoringTrashItem(item);
          setRestorePinInput('');
          setRestorePinError(false);
        }}
        restorePinInput={restorePinInput}
        onRestorePinChange={(v) => {
          setRestorePinInput(v);
          setRestorePinError(false);
        }}
        restorePinError={restorePinError}
        restoringInProgress={restoringInProgress}
        onConfirmRestore={handleConfirmRestoreTrash}
      />

      <DesgloseSecurityModals
        isPinModalOpen={isPinModalOpen}
        pinInput={pinInput}
        pinError={pinError}
        onPinInputChange={(v) => {
          setPinInput(v);
          setPinError(false);
        }}
        onClosePinModal={() => {
          setIsPinModalOpen(false);
          setPinInput('');
        }}
        onVerifyPin={handleVerifyPin}
        unlockTargetRow={unlockTargetRow}
        unlockPinInput={unlockPinInput}
        unlockPinError={unlockPinError}
        onUnlockPinChange={(v) => {
          setUnlockPinInput(v);
          setUnlockPinError(false);
        }}
        onCloseUnlockModal={() => {
          setUnlockTargetRow(null);
          setUnlockPinInput('');
          setUnlockPinError(false);
        }}
        onConfirmUnlock={handleConfirmarDesbloqueo}
        archiveZeroTargets={archiveZeroTargets}
        archiveZeroPinInput={archiveZeroPinInput}
        archiveZeroPinError={archiveZeroPinError}
        onArchiveZeroPinChange={(v) => {
          setArchiveZeroPinInput(v);
          setArchiveZeroPinError(false);
        }}
        onCloseArchiveModal={() => {
          setArchiveZeroTargets(null);
          setArchiveZeroPinInput('');
          setArchiveZeroPinError(false);
        }}
        onConfirmArchive={handleConfirmArchiveZero}
      />
    </div>
  );
};
