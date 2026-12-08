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
  ArrowUp,
  ArrowDown,
  Database,
  GitCompare,
  Sparkles,
  Keyboard,
} from 'lucide-react';
import {
  MASTER_CUADRE_F_SHEET_URL,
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

  const [showEmptyRows, setShowEmptyRows] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');

  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [activeFileName, setActiveFileName] = useState<string>('6.1 CUADRE F - SEMANA ACTUAL');
  const [activeFileUrl, setActiveFileUrl] = useState<string>(MASTER_CUADRE_F_SHEET_URL);
  const [isReadOnlyBackup, setIsReadOnlyBackup] = useState<boolean>(false);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);

  const [weekData, setWeekData] = useState<
    Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>
  >({});
  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [lastSync, setLastSync] = useState<string>('');

  const [supervisorSheet, setSupervisorSheet] = useState<SupervisorSheetDataF | null>(null);
  const supervisorCacheRef = useRef<Record<string, SupervisorSheetDataF>>({});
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

  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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

  const loadWeekData = useCallback(async (fileId: string, silent = false) => {
    if (!silent) setLoadingDay(true);
    try {
      const res = await callCuadreFGAS({ action: 'GET_WEEK_DATA', fileId });
      if (res && res.success && res.weekLines) {
        setWeekData(res.weekLines);
        if (!silent) {
          setDraftCells({});
          setSelectedRowNumbers([]);
        }
        setLastSync(new Date().toLocaleTimeString());
      } else if (!silent && res?.error) {
        setNotification({ type: 'error', text: res.error });
      }
    } catch (err: any) {
      if (!silent) setNotification({ type: 'error', text: err.message });
    } finally {
      if (!silent) setLoadingDay(false);
    }
  }, []);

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
    []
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
        setSupervisorCacheVersion((v) => v + 1);
      } finally {
        setLoadingAllSupervisors(false);
      }
    },
    []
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

  useEffect(() => {
    loadBootstrap(selectedFileId);
  }, [loadBootstrap, selectedFileId]);

  useEffect(() => {
    setSelectedRowNumbers([]);
    setConfirmClearAllArmed(false);
    if (activeView === 'DIAS_LINEAS') {
      loadWeekData(selectedFileId, false);
    } else if (activeView === 'MODO_CUADRE') {
      loadWeekData(selectedFileId, false);
      loadAllSupervisorSheetsForCuadre(selectedFileId, false);
    } else {
      loadSummaryTab(activeView, selectedFileId);
    }
  }, [
    activeView,
    selectedFileId,
    loadWeekData,
    loadSummaryTab,
    loadAllSupervisorSheetsForCuadre,
  ]);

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
            const nextRows = currentBlock.rows.map((r) =>
              r.rowNumber === task.rowNumber ? { ...r, ...res.row, isEmpty: false } : r
            );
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
              nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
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
            return {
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
  }, [loadSupervisorSheet]);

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

          return {
            ...r,
            orden: updatedOrden,
            reportado: updatedRep,
            rev: updatedRev,
            fbRev: updatedFbRev,
            falditas: updatedFalditas,
            comentario: updatedCom,
            isEmpty:
              updatedOrden === '' &&
              updatedRep === 0 &&
              r.pide === 0 &&
              r.capturado === 0 &&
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
          nextRows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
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

        return {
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
    [isReadOnlyBackup, selectedLine, selectedDay, selectedFileId, processMutationQueue]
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
        setWeekData((prev) => ({ ...prev, [selectedDay]: res.lines }));
        setDraftCells({});
        setSelectedRowNumbers([]);
        setShowEmptyRows(true);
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
        setWeekData((prev) => ({ ...prev, [selectedDay]: res.lines }));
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

  const toggleSelectRow = (rowNum: number) => {
    setInsertAnchorRow(rowNum);
    setSelectedRowNumbers((prev) =>
      prev.includes(rowNum) ? prev.filter((n) => n !== rowNum) : [...prev, rowNum]
    );
  };

  const handleRestartWeek = async () => {
    setRestartingWeek(true);
    setNotification(null);
    try {
      const res = await callCuadreFGAS({ action: 'RESTART_WEEK' });
      if (res && res.success) {
        setIsRestartModalOpen(false);
        supervisorCacheRef.current = {};
        if (Array.isArray(res.backups)) setBackups(res.backups);
        else await loadBootstrap('');
        setSelectedFileId('');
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
      const res = await callCuadreFGAS({ action: 'DELETE_CLOSED_CONTRACTS' });
      if (res && res.success) {
        setNotification({
          type: 'success',
          text: res.message || 'Contratos cerrados (CE) eliminados.',
        });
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
      capturado += blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);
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

  const currentLineBlock = linesData[selectedLine];
  const isGlobalSearchActive = searchTerm.trim().length > 0;

  const visibleLineRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();

    if (q) {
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
    }

    if (!currentLineBlock) return [];
    return currentLineBlock.rows
      .filter((r) => {
        const ordenKey = `${selectedDay}_${selectedLine}_${r.rowNumber}_orden`;
        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        ).trim();
        if (!showEmptyRows && r.isEmpty && effectiveOrden === '') return false;
        return true;
      })
      .map((r) => ({ ...r, moduleKey: selectedLine }));
  }, [currentLineBlock, linesData, showEmptyRows, searchTerm, draftCells, selectedDay, selectedLine]);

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

  const showRevColumns = !isGlobalSearchActive && selectedLine === 'CELDA 1';
  const showFalditasColumn = !isGlobalSearchActive && selectedLine === 'CELDA 2';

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
              onClick={() => {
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
          <span>Captura Diaria (7 Módulos)</span>
        </button>

        <button
          type="button"
          onClick={() => setIsModoDigitacionOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wide transition-all cursor-pointer bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50"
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

      {/* VISTA 1: CAPTURA DIARIA POR DÍA Y LÍNEA */}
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
                {!isGlobalSearchActive && moduleSubMode === 'CAPTURA' && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-gray-300 font-bold cursor-pointer bg-[#0d1017] px-3 py-1.5 rounded-xl border border-white/10">
                    <input
                      type="checkbox"
                      checked={showEmptyRows}
                      onChange={(e) => setShowEmptyRows(e.target.checked)}
                      className="accent-[#00f2fe]"
                    />
                    <span>Mostrar filas vacías</span>
                  </label>
                )}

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
                      const totalCap = blk
                        ? roundCleanF(
                            blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0)
                          )
                        : 0;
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
                      onClick={() => setModuleSubMode('CAPTURA')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'CAPTURA'
                          ? 'bg-[#00f2fe] text-[#0b0e14]'
                          : 'text-gray-400 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Captura Diaria ({selectedLine})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsModoDigitacionOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer bg-emerald-500/15 hover:bg-emerald-400 text-emerald-300 hover:text-slate-950 border border-emerald-400/35"
                    >
                      <Keyboard className="w-3.5 h-3.5" />
                      <span>Abrir en Pantalla Completa</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setModuleSubMode('MATCH')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        moduleSubMode === 'MATCH'
                          ? 'bg-emerald-400 text-[#0b0e14] shadow-[0_0_12px_rgba(52,211,153,0.3)]'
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

            {/* SUB-VISTA A: TABLA RÁPIDA DE CAPTURA DIARIA */}
            {(isGlobalSearchActive || moduleSubMode === 'CAPTURA') && (
              <div className="overflow-x-auto max-h-[52vh] custom-scrollbar border border-white/10 rounded-xl">
                {loadingDay ? (
                  <div className="py-16 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#00f2fe]" />
                    <span>Cargando datos de Cuadre F...</span>
                  </div>
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="sticky top-0 bg-[#0d1017] z-10">
                      <tr className="border-b border-white/10 text-gray-400 font-bold uppercase text-[10px]">
                        {!isGlobalSearchActive && !isReadOnlyBackup && (
                          <th className="py-3 px-2 text-center w-9">
                            <input
                              type="checkbox"
                              checked={
                                visibleLineRows.length > 0 &&
                                selectedRowNumbers.length === visibleLineRows.length
                              }
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedRowNumbers(visibleLineRows.map((r) => r.rowNumber));
                                } else {
                                  setSelectedRowNumbers([]);
                                }
                              }}
                              className="accent-rose-500 cursor-pointer"
                            />
                          </th>
                        )}
                        <th className="py-3 px-2.5 text-center w-14">Fila</th>
                        <th className="py-3 px-3">Reportado En</th>
                        <th className="py-3 px-3 text-amber-300">Capturado En (PO_NS)</th>
                        <th className="py-3 px-3 text-[#00f2fe]">Orden</th>
                        <th className="py-3 px-3">Estilo</th>
                        <th className="py-3 px-3">Color</th>
                        <th className="py-3 px-3 text-right text-emerald-400">Reportado</th>
                        <th className="py-3 px-3 text-right">Pide</th>
                        <th className="py-3 px-3 text-right">Capturado</th>
                        {showRevColumns && (
                          <>
                            <th className="py-3 px-2.5 text-right text-cyan-300">REV</th>
                            <th className="py-3 px-2.5 text-right text-cyan-300">FB. REV.</th>
                          </>
                        )}
                        {showFalditasColumn && (
                          <th className="py-3 px-2.5 text-right text-pink-300">FALDITAS</th>
                        )}
                        <th className="py-3 px-3 text-purple-300">Comentario</th>
                        {!isGlobalSearchActive && !isReadOnlyBackup && (
                          <th className="py-3 px-2 text-center w-28">Insertar / Borrar</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {visibleLineRows.length === 0 ? (
                        <tr>
                          <td colSpan={15} className="py-12 text-center text-xs text-gray-500">
                            {isGlobalSearchActive
                              ? `No se encontró "${searchTerm}" en ninguno de los 7 módulos de ${selectedDay}.`
                              : 'No hay filas para mostrar.'}
                          </td>
                        </tr>
                      ) : (
                        visibleLineRows.map((row, rowIndex) => {
                          const rowModule = row.moduleKey;
                          const ordenKey = `${selectedDay}_${rowModule}_${row.rowNumber}_orden`;
                          const repKey = `${selectedDay}_${rowModule}_${row.rowNumber}_reportado`;
                          const revKey = `${selectedDay}_${rowModule}_${row.rowNumber}_rev`;
                          const fbRevKey = `${selectedDay}_${rowModule}_${row.rowNumber}_fbRev`;
                          const falditasKey = `${selectedDay}_${rowModule}_${row.rowNumber}_falditas`;
                          const comKey = `${selectedDay}_${rowModule}_${row.rowNumber}_comentario`;

                          const ordenDisplay =
                            draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                          const repDisplay =
                            draftCells[repKey] !== undefined
                              ? draftCells[repKey]
                              : row.reportado === 0 && row.orden === ''
                              ? ''
                              : String(row.reportado);
                          const revDisplay =
                            draftCells[revKey] !== undefined
                              ? draftCells[revKey]
                              : row.rev === 0
                              ? ''
                              : String(row.rev);
                          const fbRevDisplay =
                            draftCells[fbRevKey] !== undefined
                              ? draftCells[fbRevKey]
                              : row.fbRev === 0
                              ? ''
                              : String(row.fbRev);
                          const falditasDisplay =
                            draftCells[falditasKey] !== undefined
                              ? draftCells[falditasKey]
                              : row.falditas === 0
                              ? ''
                              : String(row.falditas);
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
                          const isValidMultiDayPartial = Boolean(
                            !priorWeekInfo.isPrior &&
                              !isExcludedInCuadre &&
                              poStatus &&
                              !hasRedAlert &&
                              !isRowTS &&
                              !isRowSharedPO &&
                              poStatus.isMultiDayValidPartial
                          );

                          const cuadraOk =
                            !priorWeekInfo.isPrior &&
                            !isExcludedInCuadre &&
                            !hasRedAlert &&
                            !hasModuleMismatch &&
                            !missingInContractsDb &&
                            row.reportado > 0 &&
                            row.reportado === row.capturado;

                          const isRowSelected = selectedRowNumbers.includes(row.rowNumber);

                          return (
                            <tr
                              key={`${rowModule}_${row.rowNumber}`}
                              className={`transition-colors ${
                                isExcludedInCuadre
                                  ? 'bg-slate-800/40 opacity-60'
                                  : priorWeekInfo.isPrior
                                  ? 'bg-purple-500/10 hover:bg-purple-500/15 border-l-4 border-l-purple-400'
                                  : hasRedAlert
                                  ? 'bg-rose-500/20 hover:bg-rose-500/25 border-l-4 border-l-rose-500'
                                  : hasModuleMismatch
                                  ? 'bg-amber-500/15 hover:bg-amber-500/20 border-l-4 border-l-amber-400'
                                  : isRowSelected
                                  ? 'bg-amber-500/15'
                                  : cuadraOk
                                  ? 'bg-emerald-500/10 hover:bg-emerald-500/15'
                                  : 'hover:bg-white/5'
                              }`}
                            >
                              {!isGlobalSearchActive && !isReadOnlyBackup && (
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isRowSelected}
                                    onChange={() => toggleSelectRow(row.rowNumber)}
                                    className="accent-rose-500 cursor-pointer"
                                  />
                                </td>
                              )}

                              <td
                                className={`py-1.5 px-2.5 text-center font-mono ${
                                  priorWeekInfo.isPrior
                                    ? 'text-purple-300 font-black'
                                    : hasRedAlert
                                    ? 'text-rose-300 font-black'
                                    : hasModuleMismatch
                                    ? 'text-amber-300 font-black'
                                    : 'text-gray-500'
                                }`}
                              >
                                #{row.rowNumber}
                              </td>

                              <td className="py-1.5 px-3 font-mono font-black">
                                <span className="px-2 py-0.5 rounded bg-[#00f2fe]/15 border border-[#00f2fe]/35 text-[#00f2fe] text-[10px]">
                                  {rowModule}
                                </span>
                              </td>

                              <td className="py-1.5 px-3 font-mono font-bold">
                                {priorWeekInfo.isPrior ? (
                                  <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/50 text-purple-200 text-[10px] font-black whitespace-nowrap">
                                    Semana Anterior
                                  </span>
                                ) : isRowSharedPO &&
                                  poStatus &&
                                  poStatus.activeDayCapturedBreakdown.length > 0 ? (
                                  <div className="inline-flex flex-wrap items-center gap-1">
                                    {poStatus.activeDayCapturedBreakdown.map((item) => (
                                      <span
                                        key={item.label}
                                        className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/50 text-indigo-200 text-[10px] font-black whitespace-nowrap"
                                      >
                                        {item.label}: {item.qty}
                                      </span>
                                    ))}
                                  </div>
                                ) : row.capturadoEn ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                        hasModuleMismatch
                                          ? 'bg-amber-500 text-black'
                                          : 'bg-emerald-500/15 border border-emerald-500/35 text-emerald-300'
                                      }`}
                                    >
                                      {row.capturadoEn}
                                    </span>
                                    {hasModuleMismatch && (
                                      <span className="text-[9px] font-black uppercase text-amber-300 whitespace-nowrap">
                                        ⚠ Revisar módulo
                                      </span>
                                    )}
                                  </div>
                                ) : normalizedOrden ? (
                                  <span className="text-[10px] text-gray-500 italic">
                                    Sin captura PO_NS
                                  </span>
                                ) : (
                                  <span className="text-gray-600">—</span>
                                )}
                              </td>

                              <td className="py-1.5 px-3 font-mono font-bold">
                                <div className="inline-flex items-center gap-2">
                                  <input
                                    ref={(el) => {
                                      inputRefs.current[`${rowModule}_${row.rowNumber}_orden`] = el;
                                    }}
                                    type="text"
                                    disabled={isReadOnlyBackup}
                                    value={ordenDisplay}
                                    placeholder="+ Orden"
                                    onChange={(e) => {
                                      const val = e.target.value.toUpperCase();
                                      setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                    }}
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
                                    className={`w-32 px-2.5 py-1 rounded-lg border font-mono font-bold uppercase placeholder-gray-600 outline-none transition-colors disabled:opacity-60 ${
                                      priorWeekInfo.isPrior
                                        ? 'bg-purple-950/60 border-purple-400/60 text-purple-200'
                                        : hasRedAlert
                                        ? 'bg-rose-950/80 border-rose-500 text-rose-200 focus:border-rose-400'
                                        : hasModuleMismatch
                                        ? 'bg-amber-950/60 border-amber-400 text-amber-200'
                                        : 'bg-[#0d1017]/80 border-white/10 focus:border-[#00f2fe] text-[#00f2fe]'
                                    }`}
                                  />

                                  {isExcludedInCuadre && (
                                    <span
                                      title="Marcada como No Sumar en Modo Cuadre"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/25 border border-rose-400/60 text-rose-200 text-[9px] font-black uppercase shrink-0 whitespace-nowrap"
                                    >
                                      <span>No Sumada (Modo Cuadre)</span>
                                    </span>
                                  )}

                                  {priorWeekInfo.isPrior && (
                                    <span
                                      title="No se suma al total de esta semana porque fue capturado en una semana anterior"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/25 border border-purple-400/60 text-purple-200 text-[9px] font-black uppercase shrink-0 whitespace-nowrap"
                                    >
                                      <span>{priorWeekInfo.badgeText}</span>
                                    </span>
                                  )}

                                  {hasRedAlert && poStatus && (
                                    <span
                                      title={poStatus.occurrences
                                        .map((o) => `${o.day} (${o.line} #${o.rowNumber}: ${o.reportado})`)
                                        .join(' + ')}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[9px] font-black uppercase shrink-0"
                                    >
                                      <AlertTriangle className="w-3 h-3" />
                                      <span>
                                        {poStatus.isOverPide
                                          ? `Exceso (${poStatus.totalReportadoWeek}/${poStatus.maxPide})`
                                          : `Repetido en ${selectedDay}`}
                                      </span>
                                    </span>
                                  )}

                                  {!priorWeekInfo.isPrior && !hasRedAlert && isRowTS && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/50 text-sky-300 text-[9px] font-black uppercase shrink-0">
                                      <span>Team Spirit</span>
                                    </span>
                                  )}

                                  {!priorWeekInfo.isPrior &&
                                    !hasRedAlert &&
                                    !isRowTS &&
                                    isRowSharedPO && (
                                      <span
                                        title={
                                          poStatus
                                            ? `PO Compartido (${poStatus.occurrences
                                                .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado}]`)
                                                .join(' + ')}) = ${poStatus.totalReportadoWeek}/${poStatus.maxPide}`
                                            : 'PO Compartido'
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-400/50 text-indigo-300 text-[9px] font-black uppercase shrink-0"
                                      >
                                        <span>
                                          PO Compartido
                                          {poStatus && poStatus.maxPide > 0
                                            ? ` (${poStatus.totalReportadoWeek}/${poStatus.maxPide})`
                                            : ''}
                                        </span>
                                      </span>
                                    )}

                                  {isValidMultiDayPartial && poStatus && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-black uppercase shrink-0">
                                      <span>
                                        Parcial OK ({poStatus.totalReportadoWeek}/{poStatus.maxPide})
                                      </span>
                                    </span>
                                  )}
                                </div>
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
                                  placeholder="0"
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                  }}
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
                                  className={`w-20 px-2 py-1 text-right rounded-lg border font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                    isExcludedInCuadre
                                      ? 'bg-rose-950/40 border-rose-500/50 text-rose-300 line-through opacity-75'
                                      : priorWeekInfo.isPrior
                                      ? 'bg-purple-950/40 border-purple-400/50 text-purple-300 line-through opacity-75'
                                      : 'bg-[#0d1017]/80 border-white/10 focus:border-emerald-400 text-emerald-300'
                                  }`}
                                />
                              </td>

                              <td className="py-1.5 px-3 text-right font-mono text-gray-300">
                                {missingInContractsDb ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-black uppercase whitespace-nowrap">
                                    <Database className="w-3 h-3 shrink-0" />
                                    <span>Actualizar DATABASE DE CONTRATOS</span>
                                  </span>
                                ) : (
                                  row.pide.toLocaleString()
                                )}
                              </td>

                              <td className="py-1.5 px-3 text-right font-mono font-black text-white">
                                {row.capturado.toLocaleString()}
                              </td>

                              {showRevColumns && (
                                <>
                                  <td className="py-1.5 px-2.5 text-right font-mono">
                                    <input
                                      type="number"
                                      disabled={isReadOnlyBackup}
                                      value={revDisplay}
                                      placeholder="0"
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [revKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[revKey];
                                          return next;
                                        });
                                        commitCellChange(row, 'rev', val, rowModule);
                                      }}
                                      className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-cyan-400 text-cyan-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </td>
                                  <td className="py-1.5 px-2.5 text-right font-mono">
                                    <input
                                      type="number"
                                      disabled={isReadOnlyBackup}
                                      value={fbRevDisplay}
                                      placeholder="0"
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [fbRevKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        setDraftCells((prev) => {
                                          const next = { ...prev };
                                          delete next[fbRevKey];
                                          return next;
                                        });
                                        commitCellChange(row, 'fbRev', val, rowModule);
                                      }}
                                      className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-cyan-400 text-cyan-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  </td>
                                </>
                              )}

                              {showFalditasColumn && (
                                <td className="py-1.5 px-2.5 text-right font-mono">
                                  <input
                                    type="number"
                                    disabled={isReadOnlyBackup}
                                    value={falditasDisplay}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setDraftCells((prev) => ({
                                        ...prev,
                                        [falditasKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={(e) => {
                                      const val = e.target.value;
                                      setDraftCells((prev) => {
                                        const next = { ...prev };
                                        delete next[falditasKey];
                                        return next;
                                      });
                                      commitCellChange(row, 'falditas', val, rowModule);
                                    }}
                                    className="w-16 px-1.5 py-1 text-right rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-pink-400 text-pink-300 font-mono font-bold outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                  />
                                </td>
                              )}

                              <td className="py-1.5 px-3">
                                <input
                                  ref={(el) => {
                                    inputRefs.current[`${rowModule}_${row.rowNumber}_comentario`] =
                                      el;
                                  }}
                                  type="text"
                                  disabled={isReadOnlyBackup}
                                  value={comDisplay}
                                  placeholder="Nota / Comentario..."
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                  }}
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
                                  className="w-36 px-2.5 py-1 rounded-lg bg-[#0d1017]/80 border border-white/10 focus:border-purple-400 text-gray-200 text-[11px] placeholder-gray-600 outline-none"
                                />
                              </td>

                              {!isGlobalSearchActive && !isReadOnlyBackup && (
                                <td className="py-1.5 px-2 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleInsertRows(row.rowNumber, 'above', 1)}
                                      title={`Insertar 1 fila ARRIBA de #${row.rowNumber}`}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-[#00f2fe]/20 text-gray-400 hover:text-[#00f2fe] text-[9px] font-black cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <ArrowUp className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleInsertRows(row.rowNumber, 'below', 1)}
                                      title={`Insertar 1 fila ABAJO de #${row.rowNumber}`}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-white/5 hover:bg-emerald-500/20 text-gray-400 hover:text-emerald-300 text-[9px] font-black cursor-pointer"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <ArrowDown className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRowActionLoading}
                                      onClick={() => handleDeleteRows([row.rowNumber])}
                                      title={`Eliminar fila #${row.rowNumber}`}
                                      className="p-1 rounded bg-white/5 hover:bg-rose-500/20 text-gray-400 hover:text-rose-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              )}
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
                    Todas las Órdenes de {supervisorTabName}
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
