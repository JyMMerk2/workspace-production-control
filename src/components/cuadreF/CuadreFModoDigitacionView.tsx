import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  AlertTriangle,
  Database,
  Keyboard,
  Layers,
  Calendar,
  Upload,
  ChevronDown,
  StickyNote,
  Check,
  Package,
  Eye,
  Radio,
} from 'lucide-react';
import {
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  SUPERVISOR_TAB_BY_LINE_F,
  DiaSemana,
  LineaCuadreF,
  MasterCatalogPayload,
  CuadreFLineRow,
  CuadreFLineBlock,
  POValidationStatusF,
  ModuleMismatchAlertF,
  roundCleanF,
  detectsTeamSpiritF,
  detectsSharedCommentF,
  parsePriorWeekCaptureF,
  normalizeModuleCodeF,
  evaluateMasterPoNsF,
  callMasterDbGAS,
} from './cuadreFTypes';
import { supabase } from '../../data/supabaseClient';
import { ProductionUserPresence } from '../../types';
import {
  PROD_PRESENCE_PREFIX,
  PROD_BROADCAST_CHANNEL,
  publishProductionPresence,
  logProductionActivity,
  normalizeProdUser,
  getProdUserFullName,
} from '../../utils/productionActivityTracker';

interface MasterSheetMeta {
  name: string;
  gid: number;
  rowCount: number;
}

interface DigitacionNoteItem {
  id: string;
  text: string;
  done: boolean;
  createdAt: string;
}

const NOTES_STORAGE_KEY_F = 'boombah_cuadref_digitacion_notes_v1';
// Orden exacto de columnas J..P en PO_NS FullDye & Apparel (según PO_NS_F_COL_IDX_BY_LINE)
const PO_NS_COL_LABELS_F: LineaCuadreF[] = [
  'CELDA 1',
  'CELDA 2',
  'C3',
  'C4',
  'H',
  'P1',
  'P2',
];

interface CuadreFModoDigitacionViewProps {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
  masterCatalog?: MasterCatalogPayload | null;
  selectedDay: DiaSemana;
  onSelectDay: (day: DiaSemana) => void;
  selectedLine: LineaCuadreF;
  onSelectLine: (line: LineaCuadreF) => void;
  draftCells: Record<string, string>;
  setDraftCells: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  isReadOnlyBackup: boolean;
  loadingDay: boolean;
  pendingSyncCount: number;
  isRowActionLoading: boolean;
  effectiveSumReportadoByLine: Record<string, number>;
  weeklyValidation: {
    statusByPO: Map<string, POValidationStatusF>;
    activeDayAlerts?: POValidationStatusF[];
    moduleMismatchAlerts?: ModuleMismatchAlertF[];
    alertCountByLine: Record<string, number>;
  };
  isOrderExcludedFromReport: (lineKey: LineaCuadreF, ordenRaw: string) => boolean;
  commitCellChange: (
    row: CuadreFLineRow,
    field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario',
    rawInputValue: string,
    targetLine?: LineaCuadreF,
    targetDay?: DiaSemana
  ) => void;
  onInsertRows: (
    anchorRowNumber: number,
    position: 'above' | 'below',
    countToInsert: number
  ) => Promise<void>;
  onDeleteRows: (rowsToRemove: number[]) => Promise<void>;
  onRefresh: () => void;
  onOpenCsvUpload?: (preselectedSheet?: string) => void;
  onOpenSupervisorModal?: () => void;
  onClose: () => void;
  authenticatedUser?: string | null;
}

export const CuadreFModoDigitacionView: React.FC<CuadreFModoDigitacionViewProps> = ({
  weekData,
  masterCatalog = null,
  selectedDay,
  onSelectDay,
  selectedLine,
  onSelectLine,
  draftCells,
  setDraftCells,
  isReadOnlyBackup,
  loadingDay,
  pendingSyncCount,
  isRowActionLoading,
  effectiveSumReportadoByLine,
  weeklyValidation,
  isOrderExcludedFromReport,
  commitCellChange,
  onInsertRows,
  onDeleteRows,
  onRefresh,
  onOpenCsvUpload,
  onOpenSupervisorModal,
  onClose,
  authenticatedUser,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showEmptyRows, setShowEmptyRows] = useState<boolean>(true);
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('below');
  const [anchorRow, setAnchorRow] = useState<number>(2);
  const [activeEditRow, setActiveEditRow] = useState<number | undefined>(undefined);
  const [activeEditField, setActiveEditField] = useState<string | undefined>(undefined);
  const [collaborators, setCollaborators] = useState<ProductionUserPresence[]>([]);

  // Estado local rápido para la celda que se está tecleando (evita re-renders pesados en cada tecla)
  const [typingCell, setTypingCell] = useState<{ key: string; value: string } | null>(null);

  // Consulta fija de PO en columna izquierda (buscador manual + sincronización al escribir en fila)
  const [poLookupQuery, setPoLookupQuery] = useState<string>('');

  // Widget de múltiples notas globales (visibles desde cualquier día)
  const [notes, setNotes] = useState<DigitacionNoteItem[]>(() => {
    try {
      const saved = localStorage.getItem(NOTES_STORAGE_KEY_F);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [newNoteText, setNewNoteText] = useState<string>('');

  const currentUserNorm = useMemo(
    () => normalizeProdUser(authenticatedUser || sessionStorage.getItem('authenticated_user')),
    [authenticatedUser]
  );

  // Publicar presencia en tiempo real y escuchar a otros colaboradores
  useEffect(() => {
    publishProductionPresence(
      currentUserNorm,
      'CUADRE_F',
      selectedDay,
      selectedLine,
      activeEditRow,
      activeEditField
    );

    const fetchPeers = async () => {
      try {
        if (!supabase) return;
        const { data } = await supabase
          .from('boombah_announcements')
          .select('message, updated_at')
          .like('id', `${PROD_PRESENCE_PREFIX}%`)
          .eq('active', true);

        if (Array.isArray(data)) {
          const now = Date.now();
          const peers: ProductionUserPresence[] = [];
          for (const r of data) {
            try {
              const parsed = JSON.parse(r.message) as ProductionUserPresence;
              const ts = r.updated_at ? new Date(r.updated_at).getTime() : parsed.updatedAt;
              if (
                parsed &&
                normalizeProdUser(parsed.user) !== currentUserNorm &&
                now - ts <= 30000
              ) {
                peers.push({ ...parsed, updatedAt: ts });
              }
            } catch {}
          }
          setCollaborators(peers);
        }
      } catch {}
    };

    fetchPeers();
    const iv = setInterval(() => {
      publishProductionPresence(
        currentUserNorm,
        'CUADRE_F',
        selectedDay,
        selectedLine,
        activeEditRow,
        activeEditField
      );
      fetchPeers();
    }, 5000);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(PROD_BROADCAST_CHANNEL);
      bc.onmessage = (ev) => {
        if (ev?.data?.type === 'PRESENCE_PING' && ev.data.presence) {
          const p: ProductionUserPresence = ev.data.presence;
          if (normalizeProdUser(p.user) !== currentUserNorm) {
            setCollaborators((prev) => {
              const others = prev.filter((x) => x.user !== p.user);
              return [...others, p];
            });
          }
        }
      };
    } catch {}

    return () => {
      clearInterval(iv);
      if (bc) bc.close();
    };
  }, [currentUserNorm, selectedDay, selectedLine, activeEditRow, activeEditField]);

  const persistNotes = (next: DigitacionNoteItem[]) => {
    setNotes(next);
    try {
      localStorage.setItem(NOTES_STORAGE_KEY_F, JSON.stringify(next));
    } catch {}
  };

  const handleAddNote = () => {
    const clean = newNoteText.trim();
    if (!clean) return;
    const item: DigitacionNoteItem = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      done: false,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    persistNotes([item, ...notes]);
    setNewNoteText('');
  };

  const handleToggleNote = (id: string) => {
    persistNotes(notes.map((n) => (n.id === id ? { ...n, done: !n.done } : n)));
  };

  const handleDeleteNote = (id: string) => {
    persistNotes(notes.filter((n) => n.id !== id));
  };

  const [isDbDropdownOpen, setIsDbDropdownOpen] = useState<boolean>(false);
  const [loadingMasterSheets, setLoadingMasterSheets] = useState<boolean>(false);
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
  const dbDropdownRef = useRef<HTMLDivElement | null>(null);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const skipNextBlurKeyRef = useRef<string | null>(null);

  // Limpiar draftCells SOLO cuando no hay envíos pendientes y el servidor ya reflejó el valor
  useEffect(() => {
    if (pendingSyncCount > 0 || isRowActionLoading) return;
    const keys = Object.keys(draftCells);
    if (keys.length === 0) return;

    const toClear: string[] = [];
    for (const key of keys) {
      const parts = key.split('_');
      if (parts.length < 4) continue;
      const [dia, lineKey, rowNumStr, field] = parts;
      const rowNum = Number(rowNumStr);
      const blk = weekData[dia as DiaSemana]?.[lineKey];
      const row = blk?.rows.find((r) => r.rowNumber === rowNum);
      if (!row) continue;

      const draftVal = draftCells[key];
      if (field === 'orden') {
        if (draftVal.trim().toUpperCase() === String(row.orden || '').trim().toUpperCase()) {
          toClear.push(key);
        }
      } else if (field === 'reportado') {
        if (roundCleanF(Number(draftVal) || 0) === roundCleanF(Number(row.reportado) || 0)) {
          toClear.push(key);
        }
      } else if (field === 'comentario') {
        if (draftVal.trim() === String(row.comentario || '').trim()) {
          toClear.push(key);
        }
      }
    }

    if (toClear.length > 0) {
      setDraftCells((prev) => {
        const next = { ...prev };
        for (const k of toClear) delete next[k];
        return next;
      });
    }
  }, [weekData, draftCells, setDraftCells, pendingSyncCount, isRowActionLoading]);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (dbDropdownRef.current && !dbDropdownRef.current.contains(ev.target as Node)) {
        setIsDbDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const fetchMasterSheetsList = async () => {
    setLoadingMasterSheets(true);
    try {
      const res = await callMasterDbGAS({ action: 'GET_SHEETS_LIST' });
      if (res && res.success && Array.isArray(res.sheets) && res.sheets.length > 0) {
        setMasterSheetsList(res.sheets);
      }
    } catch {} finally {
      setLoadingMasterSheets(false);
    }
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDbDropdownOpen) {
          setIsDbDropdownOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, isDbDropdownOpen]);

  useEffect(() => {
    setSelectedRows([]);
    setTypingCell(null);
  }, [selectedDay, selectedLine]);

  // Índice rápido combinado de POs desde weekData (respalda cuando un PO aún no está en masterCatalog)
  const weekPoFallbackMap = useMemo(() => {
    const map = new Map<
      string,
      { estilo: string; color: string; pide: number; capturadoEn: string; capturado: number }
    >();
    for (const dayKey of DIAS_SEMANA) {
      const dBlocks = weekData[dayKey];
      if (!dBlocks) continue;
      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = dBlocks[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ord = (r.orden || '').trim().toUpperCase();
          if (!ord) continue;
          const prev = map.get(ord);
          map.set(ord, {
            estilo: r.estilo || prev?.estilo || '',
            color: r.color || prev?.color || '',
            pide: Math.max(Number(r.pide) || 0, prev?.pide || 0),
            capturadoEn: r.capturadoEn || prev?.capturadoEn || '',
            capturado: Math.max(Number(r.capturado) || 0, prev?.capturado || 0),
          });
        }
      }
    }
    return map;
  }, [weekData]);

  // Coincidencias en vivo en el panel izquierdo fijo desde 1 carácter
  const livePoPartsMatches = useMemo(() => {
    const q = poLookupQuery.trim().toUpperCase();
    if (q.length < 1) return [];

    const results: {
      po: string;
      estilo: string;
      color: string;
      pide: number;
      parts: { module: string; qty: number }[];
      totalCaptured: number;
      faltaPorCapturar: number;
    }[] = [];

    const seen = new Set<string>();

    const pushEntry = (poKey: string) => {
      if (seen.has(poKey)) return;
      seen.add(poKey);

      const cInfo = masterCatalog?.contracts?.[poKey];
      const poArr = masterCatalog?.poNsF?.[poKey] || [];
      const weekFallback = weekPoFallbackMap.get(poKey);

      const parts: { module: string; qty: number }[] = [];
      let totalCaptured = 0;

      for (let i = 0; i < poArr.length; i++) {
        const qVal = roundCleanF(Number(poArr[i]) || 0);
        if (qVal > 0) {
          parts.push({ module: PO_NS_COL_LABELS_F[i] || `Col ${i + 1}`, qty: qVal });
          totalCaptured = roundCleanF(totalCaptured + qVal);
        }
      }

      if (parts.length === 0 && weekFallback && weekFallback.capturadoEn) {
        parts.push({
          module: normalizeModuleCodeF(weekFallback.capturadoEn),
          qty: weekFallback.capturado,
        });
        totalCaptured = weekFallback.capturado;
      }

      const pideVal = roundCleanF(
        (cInfo && Number(cInfo[2]) > 0 ? Number(cInfo[2]) : 0) || weekFallback?.pide || 0
      );
      const faltaVal = pideVal > 0 ? Math.max(0, roundCleanF(pideVal - totalCaptured)) : 0;

      results.push({
        po: poKey,
        estilo: (cInfo ? cInfo[0] : '') || weekFallback?.estilo || '',
        color: (cInfo ? cInfo[1] : '') || weekFallback?.color || '',
        pide: pideVal,
        parts,
        totalCaptured,
        faltaPorCapturar: faltaVal,
      });
    };

    if (
      masterCatalog?.contracts?.[q] ||
      masterCatalog?.poNsF?.[q] ||
      weekPoFallbackMap.has(q)
    ) {
      pushEntry(q);
    }

    if (masterCatalog?.contracts) {
      for (const key of Object.keys(masterCatalog.contracts)) {
        if (results.length >= 20) break;
        if (key.includes(q)) pushEntry(key);
      }
    }
    if (results.length < 20 && masterCatalog?.poNsF) {
      for (const key of Object.keys(masterCatalog.poNsF)) {
        if (results.length >= 20) break;
        if (key.includes(q)) pushEntry(key);
      }
    }
    if (results.length < 20) {
      weekPoFallbackMap.forEach((_, key) => {
        if (results.length >= 20) return;
        if (key.includes(q)) pushEntry(key);
      });
    }

    return results;
  }, [poLookupQuery, masterCatalog, weekPoFallbackMap]);

  const linesData = useMemo(() => weekData[selectedDay] || {}, [weekData, selectedDay]);
  const currentLineBlock = linesData[selectedLine];
  const isGlobalSearch = searchTerm.trim().length > 0;
  const supervisorTabName = SUPERVISOR_TAB_BY_LINE_F[selectedLine];

  const showRevColumns = !isGlobalSearch && selectedLine === 'CELDA 1';
  const showFalditasColumn = !isGlobalSearch && selectedLine === 'CELDA 2';

  // Buscador global entre TODOS LOS DÍAS de la semana (editable)
  const visibleRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const matches: (CuadreFLineRow & { moduleKey: LineaCuadreF; dayKey: DiaSemana })[] = [];
      for (const dayKey of DIAS_SEMANA) {
        const dBlocks = weekData[dayKey];
        if (!dBlocks) continue;
        for (const lineKey of LINEAS_CUADRE_F) {
          const blk = dBlocks[lineKey];
          if (!blk) continue;
          for (const r of blk.rows) {
            const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
            const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;
            const effOrden = (
              draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
            ).trim();
            const effCom = (
              draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario
            ).trim();
            if (
              effOrden === '' &&
              r.estilo === '' &&
              r.color === '' &&
              r.reportado === 0 &&
              r.capturado === 0 &&
              effCom === ''
            ) {
              continue;
            }
            if (
              effOrden.toLowerCase().includes(q) ||
              r.estilo.toLowerCase().includes(q) ||
              r.color.toLowerCase().includes(q) ||
              effCom.toLowerCase().includes(q) ||
              lineKey.toLowerCase().includes(q) ||
              dayKey.toLowerCase().includes(q)
            ) {
              matches.push({ ...r, moduleKey: lineKey, dayKey });
            }
          }
        }
      }
      return matches;
    }

    if (!currentLineBlock) return [];
    return currentLineBlock.rows
      .filter((r) => {
        const ordenKey = `${selectedDay}_${selectedLine}_${r.rowNumber}_orden`;
        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        ).trim();
        if (!showEmptyRows && r.isEmpty && effOrden === '') return false;
        return true;
      })
      .map((r) => ({ ...r, moduleKey: selectedLine, dayKey: selectedDay }));
  }, [currentLineBlock, weekData, showEmptyRows, searchTerm, draftCells, selectedDay, selectedLine]);

  const focusNextStep = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario'
  ) => {
    const currentRow = visibleRows[rowIndex];
    if (!currentRow) return;

    if (currentField === 'orden') {
      const el =
        inputRefs.current[
          `${currentRow.dayKey}_${currentRow.moduleKey}_${currentRow.rowNumber}_reportado`
        ];
      if (el) {
        el.focus();
        el.select();
      }
    } else if (currentField === 'reportado') {
      const el =
        inputRefs.current[
          `${currentRow.dayKey}_${currentRow.moduleKey}_${currentRow.rowNumber}_comentario`
        ];
      if (el) {
        el.focus();
        el.select();
      }
    } else {
      const nextRow = visibleRows[rowIndex + 1];
      if (nextRow) {
        const el =
          inputRefs.current[
            `${nextRow.dayKey}_${nextRow.moduleKey}_${nextRow.rowNumber}_orden`
          ];
        if (el) {
          el.focus();
          el.select();
        }
      }
    }
  };

  const handleVerticalArrow = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    field: 'orden' | 'reportado' | 'comentario'
  ) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const targetIdx = e.key === 'ArrowDown' ? rowIndex + 1 : rowIndex - 1;
    const targetRow = visibleRows[targetIdx];
    if (!targetRow) return;
    e.preventDefault();
    const el =
      inputRefs.current[`${targetRow.dayKey}_${targetRow.moduleKey}_${targetRow.rowNumber}_${field}`];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const effectiveAnchor = useMemo(() => {
    if (selectedRows.length > 0) return selectedRows[selectedRows.length - 1];
    const activeRows = currentLineBlock?.rows || [];
    const lastNonEmpty = [...activeRows].reverse().find((r) => !r.isEmpty || r.orden !== '');
    return lastNonEmpty ? lastNonEmpty.rowNumber : anchorRow;
  }, [selectedRows, currentLineBlock, anchorRow]);

  const dayTotalCap = useMemo(() => {
    let total = 0;
    for (const l of LINEAS_CUADRE_F) {
      const blk = linesData[l];
      if (blk) {
        total += blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0);
      }
    }
    return roundCleanF(total);
  }, [linesData]);

  const dayTotalRep = useMemo(() => {
    let total = 0;
    for (const l of LINEAS_CUADRE_F) {
      total += effectiveSumReportadoByLine[l] || 0;
    }
    return roundCleanF(total);
  }, [effectiveSumReportadoByLine]);

  const activeDayAlerts = weeklyValidation.activeDayAlerts || [];
  const moduleMismatchAlerts = weeklyValidation.moduleMismatchAlerts || [];

  const handleCellCommitWithKpi = (
    row: CuadreFLineRow,
    field: 'orden' | 'reportado' | 'comentario',
    val: string,
    rowModule: LineaCuadreF,
    rowDay: DiaSemana
  ) => {
    commitCellChange(row, field, val, rowModule, rowDay);
    const poClean = (field === 'orden' ? val : row.orden || '').trim().toUpperCase();
    const pcs = field === 'reportado' ? parseFloat(val) || 0 : Number(row.reportado) || 0;
    logProductionActivity({
      user: currentUserNorm,
      module: 'CUADRE_F',
      action: 'DIGITACION',
      day: rowDay,
      line: rowModule,
      rowNumber: row.rowNumber,
      po: poClean,
      pieces: pcs,
      details: `${field.toUpperCase()}: ${val}`,
    });
  };

  return createPortal(
    <div className="fixed inset-0 w-screen h-dvh z-[9999] bg-white text-slate-900 flex flex-col overflow-hidden cuadre-led-frame">
      {/* Barra Superior Fija */}
      <div className="bg-slate-950 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-500 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
            <Keyboard className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm md:text-base font-black uppercase tracking-wide">
                MODO DIGITACIÓN • CUADRE F (6.1)
              </h2>
              {pendingSyncCount > 0 || isRowActionLoading ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400 text-amber-300 text-[10px] font-mono font-black">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  Guardando ({pendingSyncCount})...
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-mono font-black">
                  ✓ Sincronizado
                </span>
              )}

              {/* Indicador en vivo de colaboradores digitando */}
              {collaborators.map((peer) => (
                <span
                  key={peer.user}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/50 text-purple-200 text-[10px] font-mono font-bold"
                >
                  <Radio className="w-3 h-3 text-emerald-400 animate-pulse" />
                  <span>
                    {getProdUserFullName(peer.user)} •{' '}
                    {peer.module === 'CUADRE_M' ? 'Cuadre M' : 'Cuadre F'} ({peer.day.slice(0, 3)}{' '}
                    {peer.line}
                    {peer.rowNumber ? ` #${peer.rowNumber}` : ''})
                  </span>
                </span>
              ))}
            </div>
            <p className="text-[11px] text-slate-300">
              Flujo rápido: <strong>Orden</strong> → <kbd className="px-1 bg-slate-800 rounded">Enter</kbd> →{' '}
              <strong>Reportado</strong> → <kbd className="px-1 bg-slate-800 rounded">Enter</kbd> →{' '}
              <strong>Comentario</strong> → <kbd className="px-1 bg-slate-800 rounded">Enter</kbd> →{' '}
              <strong>Siguiente Fila</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono">
            <span>
              Día {selectedDay}: <strong className="text-pink-400">Rep {dayTotalRep.toLocaleString()}</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              <strong className="text-emerald-400">Cap {dayTotalCap.toLocaleString()}</strong>
            </span>
          </div>

          {onOpenSupervisorModal && (
            <button
              type="button"
              onClick={onOpenSupervisorModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-400/50 text-xs font-black transition-all cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Hoja Supervisor ({supervisorTabName})</span>
            </button>
          )}

          {onOpenCsvUpload && (
            <div className="relative" ref={dbDropdownRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !isDbDropdownOpen;
                  setIsDbDropdownOpen(next);
                  if (next) fetchMasterSheetsList();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 text-xs font-black transition-all cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Actualizar Base de Datos</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>

              {isDbDropdownOpen && (
                <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 mt-1.5 sm:w-72 rounded-2xl bg-slate-900 border border-emerald-400/50 shadow-2xl z-50 p-2 space-y-1 text-left">
                  <div className="px-2.5 py-1.5 text-[10px] font-black uppercase text-emerald-300 border-b border-slate-700 flex items-center justify-between">
                    <span>Subir CSV a Pestaña Maestra</span>
                    {loadingMasterSheets && <RefreshCw className="w-3 h-3 animate-spin" />}
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {masterSheetsList.map((sh) => (
                      <button
                        key={sh.name}
                        type="button"
                        onClick={() => {
                          setIsDbDropdownOpen(false);
                          onOpenCsvUpload(sh.name);
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-emerald-500/20 text-xs text-slate-200 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer"
                      >
                        <span className="font-bold truncate">{sh.name}</span>
                        <span className="text-[10px] font-mono text-slate-400 ml-2 shrink-0">
                          {sh.rowCount > 0 ? `${sh.rowCount} filas` : 'CSV'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-600 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingDay ? 'animate-spin text-cyan-400' : ''}`} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Salir (Esc)</span>
          </button>
        </div>
      </div>

      {/* Controles de Días, Módulos, Búsqueda e Inserción + Avisos de Errores */}
      <div className="bg-slate-100 border-b border-slate-300 px-4 py-2 space-y-2 shrink-0">
        {(activeDayAlerts.length > 0 || moduleMismatchAlerts.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
            {activeDayAlerts.length > 0 && (
              <div className="p-2.5 rounded-xl bg-rose-100 border border-rose-400 text-rose-950 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-black uppercase text-rose-800">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 animate-pulse" />
                  <span>¡Revisar y Corregir PO en {selectedDay}!</span>
                </div>
                <div className="space-y-1 max-h-20 overflow-y-auto">
                  {activeDayAlerts.map((alert) => {
                    const loc = alert.occurrences
                      .map((o) => `${o.day} [${o.line} #${o.rowNumber}: ${o.reportado} pcs]`)
                      .join(' + ');
                    return (
                      <div key={alert.po} className="text-[11px] bg-white/80 px-2 py-0.5 rounded border border-rose-300">
                        <strong className="font-mono text-rose-700">{alert.po}</strong>:{' '}
                        {alert.isOverPide
                          ? `Excede Pide (${alert.totalReportadoWeek} vs ${alert.maxPide}, +${alert.excessAmount})`
                          : `Repetido en ${selectedDay}`}{' '}
                        → <span className="font-mono">{loc}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {moduleMismatchAlerts.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-black uppercase text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>¡Diferencia de Módulo en {selectedDay}!</span>
                </div>
                <div className="space-y-1 max-h-20 overflow-y-auto">
                  {moduleMismatchAlerts.map((m, idx) => (
                    <div
                      key={`${m.po}_${m.reportedIn}_${m.rowNumber}_${idx}`}
                      className="text-[11px] bg-white/80 px-2 py-0.5 rounded border border-amber-300"
                    >
                      <strong className="font-mono text-amber-800">{m.po}</strong>: Reportado en{' '}
                      <strong>{m.reportedIn}</strong> (#{m.rowNumber}), capturado en{' '}
                      <strong>{m.capturedIn}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-slate-300 shadow-xs">
            <span className="inline-flex items-center gap-1 px-2 text-[10px] font-black uppercase text-slate-500">
              <Calendar className="w-3.5 h-3.5 text-slate-700" />
              Día:
            </span>
            {DIAS_SEMANA.map((dia) => (
              <button
                key={dia}
                type="button"
                onClick={() => onSelectDay(dia)}
                className={`px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer ${
                  selectedDay === dia
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                {dia}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isGlobalSearch && (
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEmptyRows}
                  onChange={(e) => setShowEmptyRows(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Filas vacías</span>
              </label>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar PO en TODA la semana (editable)..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-7 py-1.5 rounded-xl bg-white border border-slate-300 focus:border-slate-900 text-xs text-slate-900 font-semibold outline-none w-72"
              />
              {isGlobalSearch && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {!isGlobalSearch ? (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-slate-600 mr-1">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                Módulo:
              </span>
              {LINEAS_CUADRE_F.map((lineKey) => {
                const blk = linesData[lineKey];
                const totalCap = blk
                  ? roundCleanF(blk.rows.reduce((acc, r) => acc + (Number(r.capturado) || 0), 0))
                  : 0;
                const totalRep = effectiveSumReportadoByLine[lineKey] || 0;
                const isSel = selectedLine === lineKey;
                const alerts = weeklyValidation.alertCountByLine[lineKey] || 0;

                return (
                  <button
                    key={lineKey}
                    type="button"
                    onClick={() => onSelectLine(lineKey)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                      alerts > 0
                        ? isSel
                          ? 'bg-rose-600 border-rose-700 text-white'
                          : 'bg-rose-100 border-rose-400 text-rose-800 hover:bg-rose-200'
                        : isSel
                        ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <span>{lineKey}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                        isSel ? 'bg-black/25 text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      Cap {totalCap} / Rep {totalRep}
                    </span>
                    {alerts > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-700 text-white font-mono text-[9px]">
                        {alerts} REV
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!isReadOnlyBackup && (
              <div className="flex flex-wrap items-center gap-1.5 bg-white px-2.5 py-1 rounded-xl border border-slate-300 text-xs">
                <span className="text-[10px] font-black uppercase text-slate-500">Insertar</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={insertCount}
                  onChange={(e) =>
                    setInsertCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  className="w-11 px-1 py-0.5 text-center rounded border border-slate-300 font-mono font-bold text-slate-900"
                />
                <select
                  value={insertPosition}
                  onChange={(e) => setInsertPosition(e.target.value as 'above' | 'below')}
                  className="px-2 py-0.5 rounded border border-slate-300 font-bold text-slate-800 cursor-pointer"
                >
                  <option value="below">Abajo de</option>
                  <option value="above">Arriba de</option>
                </select>
                <span className="text-[10px] font-black uppercase text-slate-500">fila #</span>
                <input
                  type="number"
                  min={2}
                  max={500}
                  value={effectiveAnchor}
                  onChange={(e) => {
                    setAnchorRow(Math.max(2, Math.min(500, Number(e.target.value) || 2)));
                    setSelectedRows([]);
                  }}
                  className="w-12 px-1 py-0.5 text-center rounded border border-slate-300 font-mono font-bold text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => onInsertRows(effectiveAnchor, insertPosition, insertCount)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
                {selectedRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const toDel = [...selectedRows];
                      setSelectedRows([]);
                      onDeleteRows(toDel);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar ({selectedRows.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="text-xs font-black text-emerald-800 flex items-center gap-2 pt-0.5">
            <Search className="w-3.5 h-3.5" />
            <span>
              Mostrando {visibleRows.length} coincidencia(s) en todos los días de la semana (puedes editar directamente aquí)
            </span>
          </div>
        )}
      </div>

      {/* Área Central con Columna Izquierda FIJA (Partes, Capturado y Falta por Capturar) + Tabla + Columna Derecha (Notas) */}
      <div className="flex-1 min-h-0 flex overflow-hidden bg-slate-50">
        {/* COLUMNA IZQUIERDA FIJA SIEMPRE VISIBLE */}
        <aside className="w-72 shrink-0 border-r border-slate-300 bg-slate-900 text-white flex flex-col overflow-hidden">
          <div className="p-2.5 bg-slate-950 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase text-cyan-300 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" /> Partes y Cantidades PO
              </span>
              {poLookupQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setPoLookupQuery('')}
                  className="text-[10px] font-bold text-slate-400 hover:text-white cursor-pointer"
                >
                  Limpiar
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={poLookupQuery}
                onChange={(e) => setPoLookupQuery(e.target.value.toUpperCase())}
                placeholder="Consultar PO / Contrato..."
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-cyan-400 font-mono text-xs font-bold text-white placeholder-slate-500 uppercase outline-none"
              />
              {poLookupQuery && (
                <button
                  type="button"
                  onClick={() => setPoLookupQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 text-xs">
            {poLookupQuery.trim().length < 1 ? (
              <div className="p-4 rounded-xl bg-slate-800/50 border border-slate-800 text-center space-y-1.5 text-slate-400">
                <Package className="w-6 h-6 mx-auto text-slate-500" />
                <div className="text-[11px] font-bold text-slate-300">
                  Consulta rápida de PO
                </div>
                <p className="text-[10px] leading-relaxed">
                  Escribe un PO arriba o en cualquier fila para ver qué partes ya están capturadas, dónde y cuántas piezas faltan por capturar.
                </p>
              </div>
            ) : livePoPartsMatches.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-slate-400">
                Sin coincidencias para "{poLookupQuery.trim().toUpperCase()}"
              </div>
            ) : (
              livePoPartsMatches.map((item) => {
                const isComplete = item.pide > 0 && item.faltaPorCapturar === 0;
                return (
                  <div
                    key={item.po}
                    className="p-2.5 rounded-xl bg-slate-800/95 border border-slate-700 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-black text-cyan-300 text-xs">{item.po}</span>
                      {item.pide > 0 ? (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                          Pide: {item.pide.toLocaleString()}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 font-mono text-[9px]">
                          Sin Pide DB
                        </span>
                      )}
                    </div>

                    {(item.estilo || item.color) && (
                      <div className="text-[11px] text-slate-200 font-bold leading-tight">
                        {item.estilo || '—'} • <span className="text-slate-400">{item.color || '—'}</span>
                      </div>
                    )}

                    <div className="pt-1.5 border-t border-slate-700/80 space-y-1">
                      <div className="text-[9px] font-black uppercase text-slate-400">
                        Capturado por Módulo (PO_NS):
                      </div>
                      {item.parts.length > 0 ? (
                        item.parts.map((pt) => (
                          <div
                            key={pt.module}
                            className="flex items-center justify-between text-[11px] bg-slate-900/90 px-2 py-1 rounded border border-slate-700/70"
                          >
                            <span className="font-bold text-emerald-300">{pt.module}</span>
                            <span className="font-mono font-black text-white">
                              {pt.qty.toLocaleString()} pcs
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="text-[10px] text-slate-400 italic bg-slate-900/60 px-2 py-1 rounded">
                          Aún sin captura en PO_NS
                        </div>
                      )}
                    </div>

                    <div className="pt-1.5 border-t border-slate-700/80 flex items-center justify-between text-[11px] font-mono">
                      <span className="text-slate-300">
                        Cap: <strong className="text-emerald-400">{item.totalCaptured.toLocaleString()}</strong>
                      </span>
                      {item.pide > 0 ? (
                        isComplete ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-[10px]">
                            ✓ Completo (0)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-black text-[10px]">
                            Falta: {item.faltaPorCapturar.toLocaleString()}
                          </span>
                        )
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* TABLA CENTRAL DE DIGITACIÓN */}
        <div className="flex-1 min-w-0 overflow-auto bg-white">
          {loadingDay ? (
            <div className="py-24 text-center text-sm font-bold text-slate-500 flex items-center justify-center gap-2">
              <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
              <span>Cargando filas de {selectedLine}...</span>
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-900 text-white uppercase text-[11px] font-black">
                <tr>
                  {!isGlobalSearch && !isReadOnlyBackup && (
                    <th className="py-2.5 px-2.5 text-center w-10 border-r border-slate-700">
                      <input
                        type="checkbox"
                        checked={
                          visibleRows.length > 0 && selectedRows.length === visibleRows.length
                        }
                        onChange={(e) =>
                          setSelectedRows(
                            e.target.checked ? visibleRows.map((r) => r.rowNumber) : []
                          )
                        }
                        className="accent-rose-500 cursor-pointer"
                      />
                    </th>
                  )}
                  {isGlobalSearch && (
                    <th className="py-2.5 px-2.5 text-center w-24 border-r border-slate-700 text-amber-300">
                      Día / Mod
                    </th>
                  )}
                  <th className="py-2.5 px-3 w-36 border-r border-slate-700 text-amber-300">
                    Capturado En (PO_NS)
                  </th>
                  <th className="py-2.5 px-3 min-w-[220px] border-r border-slate-700 text-cyan-300">
1. Orden (Col B)
                  </th>
                  <th className="py-2.5 px-3 w-28 border-r border-slate-700">Estilo</th>
                  <th className="py-2.5 px-3 w-24 border-r border-slate-700">Color</th>
                  <th className="py-2.5 px-3 w-32 text-right border-r border-slate-700 text-emerald-300">
2. Reportado
                  </th>
                  <th className="py-2.5 px-3 w-28 text-right border-r border-slate-700">Pide</th>
                  <th className="py-2.5 px-3 w-28 text-right border-r border-slate-700">Capturado</th>
                  {showRevColumns && (
                    <>
                      <th className="py-2.5 px-2.5 w-20 text-right border-r border-slate-700 text-cyan-300">
                        REV (Auto)
                      </th>
                      <th className="py-2.5 px-2.5 w-20 text-right border-r border-slate-700 text-cyan-300">
                        FB. REV (Auto)
                      </th>
                    </>
                  )}
                  {showFalditasColumn && (
                    <th className="py-2.5 px-2.5 w-24 text-right border-r border-slate-700 text-pink-300">
                      FALDITAS (Auto)
                    </th>
                  )}
                  <th className="py-2.5 px-3 min-w-[200px] border-r border-slate-700 text-purple-300">
3. Comentario (Col H)
                  </th>
                  {!isGlobalSearch && !isReadOnlyBackup && (
                    <th className="py-2.5 px-2 text-center w-20 text-slate-300">Filas</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-16 text-center text-sm text-slate-500">
                      No hay filas para mostrar en {selectedLine} ({selectedDay}).
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, rowIndex) => {
                    const rowModule = row.moduleKey;
                    const rowDay = row.dayKey;
                    const ordenKey = `${rowDay}_${rowModule}_${row.rowNumber}_orden`;
                    const repKey = `${rowDay}_${rowModule}_${row.rowNumber}_reportado`;
                    const comKey = `${rowDay}_${rowModule}_${row.rowNumber}_comentario`;

                    const peerEditingThisRow = collaborators.find(
                      (c) =>
                        c.module === 'CUADRE_F' &&
                        c.day === rowDay &&
                        c.line === rowModule &&
                        c.rowNumber === row.rowNumber
                    );

                    const cleanRev = roundCleanF(Number(row.rev) || 0);
                    const cleanFbRev = roundCleanF(Number(row.fbRev) || 0);
                    const cleanFalditas = roundCleanF(Number(row.falditas) || 0);

                    const ordenDisplay =
                      typingCell?.key === ordenKey
                        ? typingCell.value
                        : draftCells[ordenKey] !== undefined
                        ? draftCells[ordenKey]
                        : row.orden;
                    const repDisplay =
                      typingCell?.key === repKey
                        ? typingCell.value
                        : draftCells[repKey] !== undefined
                        ? draftCells[repKey]
                        : row.reportado === 0 && row.orden === ''
                        ? ''
                        : String(roundCleanF(Number(row.reportado) || 0));
                    const comDisplay =
                      typingCell?.key === comKey
                        ? typingCell.value
                        : draftCells[comKey] !== undefined
                        ? draftCells[comKey]
                        : row.comentario;

                    const typedOrdenClean = ordenDisplay.trim().toUpperCase();
                    const liveContractHit =
                      typedOrdenClean && masterCatalog
                        ? masterCatalog.contracts[typedOrdenClean]
                        : undefined;
                    const livePoEval =
                      typedOrdenClean && masterCatalog
                        ? evaluateMasterPoNsF(typedOrdenClean, rowModule, comDisplay, masterCatalog)
                        : null;

                    const displayEstilo =
                      (liveContractHit ? liveContractHit[0] : '') || row.estilo;
                    const displayColor =
                      (liveContractHit ? liveContractHit[1] : '') || row.color;
                    const displayPide =
                      liveContractHit && Number(liveContractHit[2]) > 0
                        ? Number(liveContractHit[2])
                        : Number(row.pide) || 0;
                    const displayCapturadoEn =
                      livePoEval && livePoEval.capturadoEn
                        ? livePoEval.capturadoEn
                        : row.capturadoEn;
                    const displayCapturado =
                      masterCatalog &&
                      typedOrdenClean &&
                      masterCatalog.poNsF &&
                      masterCatalog.poNsF[typedOrdenClean] &&
                      livePoEval
                        ? livePoEval.capturado
                        : Number(row.capturado) || 0;

                    const priorWeekInfo = parsePriorWeekCaptureF(comDisplay);
                    const isExcluded = isOrderExcludedFromReport(rowModule, typedOrdenClean);
                    const poStatus = typedOrdenClean
                      ? weeklyValidation.statusByPO.get(typedOrdenClean)
                      : undefined;

                    const isRowTS = Boolean(
                      poStatus?.isTeamSpirit ||
                        detectsTeamSpiritF(ordenDisplay, comDisplay, displayEstilo)
                    );
                    const isRowSharedPO = Boolean(
                      detectsSharedCommentF(comDisplay) || poStatus?.isSharedPO
                    );

                    const missingInDb = Boolean(
                      typedOrdenClean &&
                        !priorWeekInfo.isPrior &&
                        !isExcluded &&
                        !isRowTS &&
                        displayPide === 0
                    );

                    const capturedNorm = displayCapturadoEn
                      ? normalizeModuleCodeF(displayCapturadoEn)
                      : '';
                    const hasModuleMismatch = Boolean(
                      !priorWeekInfo.isPrior &&
                        !isExcluded &&
                        !isRowSharedPO &&
                        typedOrdenClean &&
                        capturedNorm &&
                        capturedNorm !== rowModule
                    );

                    const hasRedAlert = Boolean(
                      !priorWeekInfo.isPrior &&
                        !isExcluded &&
                        poStatus &&
                        (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                    );

                    const effRepNum =
                      typingCell?.key === repKey
                        ? parseFloat(typingCell.value) || 0
                        : draftCells[repKey] !== undefined
                        ? parseFloat(draftCells[repKey]) || 0
                        : Number(row.reportado) || 0;

                    const cuadraOk =
                      !priorWeekInfo.isPrior &&
                      !isExcluded &&
                      !hasRedAlert &&
                      !hasModuleMismatch &&
                      !missingInDb &&
                      effRepNum > 0 &&
                      effRepNum === displayCapturado;

                    const isSelected = !isGlobalSearch && selectedRows.includes(row.rowNumber);

                    return (
                      <tr
                        key={`${rowDay}_${rowModule}_${row.rowNumber}`}
                        className={`transition-colors ${
                          peerEditingThisRow
                            ? 'bg-purple-100 ring-2 ring-inset ring-purple-500'
                            : isExcluded
                            ? 'bg-slate-200/70 opacity-65'
                            : priorWeekInfo.isPrior
                            ? 'bg-purple-50'
                            : hasRedAlert
                            ? 'bg-rose-100/85'
                            : hasModuleMismatch
                            ? 'bg-amber-100/80'
                            : isSelected
                            ? 'bg-amber-50'
                            : cuadraOk
                            ? 'bg-emerald-50/90'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        {!isGlobalSearch && !isReadOnlyBackup && (
                          <td className="py-1.5 px-2.5 text-center border-r border-slate-200">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {
                                setAnchorRow(row.rowNumber);
                                setSelectedRows((prev) =>
                                  prev.includes(row.rowNumber)
                                    ? prev.filter((n) => n !== row.rowNumber)
                                    : [...prev, row.rowNumber]
                                );
                              }}
                              className="accent-rose-600 cursor-pointer"
                            />
                          </td>
                        )}

                        {isGlobalSearch && (
                          <td className="py-1.5 px-2 text-center font-mono font-black border-r border-slate-200">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 text-[10px]">
                              {rowDay.slice(0, 3)} • {rowModule}
                            </span>
                          </td>
                        )}

                        <td className="py-1.5 px-3 font-mono font-bold border-r border-slate-200">
                          {peerEditingThisRow ? (
                            <span className="px-2 py-0.5 rounded bg-purple-600 text-white text-[9px] font-black uppercase">
                              ✎ {getProdUserFullName(peerEditingThisRow.user)}
                            </span>
                          ) : priorWeekInfo.isPrior ? (
                            <span className="px-2 py-0.5 rounded bg-purple-200 text-purple-900 text-[10px] font-black">
                              Semana Anterior
                            </span>
                          ) : displayCapturadoEn ? (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                hasModuleMismatch
                                  ? 'bg-amber-400 text-black'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              }`}
                            >
                              {displayCapturadoEn}
                            </span>
                          ) : typedOrdenClean ? (
                            <span className="text-[11px] text-slate-400 italic">Sin captura PO_NS</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>

                        {/* 1. ORDEN */}
                        <td className="py-1.5 px-3 border-r border-slate-200">
                          <div className="flex items-center gap-1.5">
                            <input
                              ref={(el) => {
                                inputRefs.current[
                                  `${rowDay}_${rowModule}_${row.rowNumber}_orden`
                                ] = el;
                              }}
                              type="text"
                              disabled={isReadOnlyBackup}
                              value={ordenDisplay}
                              placeholder="+ Orden..."
                              onFocus={() => {
                                setActiveEditRow(row.rowNumber);
                                setActiveEditField('orden');
                                setTypingCell({ key: ordenKey, value: ordenDisplay });
                                if (ordenDisplay.trim()) {
                                  setPoLookupQuery(ordenDisplay.trim().toUpperCase());
                                }
                              }}
                              onChange={(e) => {
                                const nextUp = e.target.value.toUpperCase();
                                setTypingCell({ key: ordenKey, value: nextUp });
                                if (nextUp.trim()) {
                                  setPoLookupQuery(nextUp.trim());
                                }
                              }}
                              onBlur={(e) => {
                                setTypingCell((prev) => (prev?.key === ordenKey ? null : prev));
                                if (skipNextBlurKeyRef.current === ordenKey) {
                                  skipNextBlurKeyRef.current = null;
                                  return;
                                }
                                const val = e.target.value.toUpperCase();
                                if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                  setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                  handleCellCommitWithKpi(row, 'orden', val, rowModule, rowDay);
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
                                  skipNextBlurKeyRef.current = ordenKey;
                                  setTypingCell(null);
                                  const val = (e.target as HTMLInputElement).value.toUpperCase();
                                  if (val.trim() !== String(row.orden || '').trim().toUpperCase()) {
                                    setDraftCells((prev) => ({ ...prev, [ordenKey]: val }));
                                    handleCellCommitWithKpi(row, 'orden', val, rowModule, rowDay);
                                  } else {
                                    setDraftCells((prev) => {
                                      const next = { ...prev };
                                      delete next[ordenKey];
                                      return next;
                                    });
                                  }
                                  focusNextStep(rowIndex, 'orden');
                                } else {
                                  handleVerticalArrow(e, rowIndex, 'orden');
                                }
                              }}
                              className={`w-36 px-2.5 py-1.5 rounded-lg border-2 font-mono text-xs font-black uppercase outline-none transition-colors ${
                                hasRedAlert
                                  ? 'bg-rose-50 border-rose-500 text-rose-900'
                                  : hasModuleMismatch
                                  ? 'bg-amber-50 border-amber-500 text-amber-900'
                                  : 'bg-white border-slate-300 focus:border-slate-950 focus:bg-cyan-50/50 text-slate-950'
                              }`}
                            />

                            {hasRedAlert && poStatus && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black uppercase shrink-0">
                                <AlertTriangle className="w-3 h-3" />
                                {poStatus.isOverPide
                                  ? `Exceso ${poStatus.totalReportadoWeek}/${poStatus.maxPide}`
                                  : 'Repetido'}
                              </span>
                            )}
                            {!hasRedAlert && isRowTS && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-800 text-[9px] font-black uppercase shrink-0">
                                Team Spirit
                              </span>
                            )}
                            {!hasRedAlert && !isRowTS && isRowSharedPO && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-300 text-indigo-800 text-[9px] font-black uppercase shrink-0">
                                PO Compartido
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-1.5 px-3 font-bold text-slate-800 border-r border-slate-200">
                          {displayEstilo || '—'}
                        </td>

                        <td className="py-1.5 px-3 font-mono font-bold text-slate-600 border-r border-slate-200">
                          {displayColor || '—'}
                        </td>

                        {/* 2. REPORTADO */}
                        <td className="py-1.5 px-3 text-right border-r border-slate-200">
                          <input
                            ref={(el) => {
                              inputRefs.current[
                                `${rowDay}_${rowModule}_${row.rowNumber}_reportado`
                              ] = el;
                            }}
                            type="number"
                            disabled={isReadOnlyBackup}
                            value={repDisplay}
                            placeholder="0"
                            onFocus={() => {
                              setActiveEditRow(row.rowNumber);
                              setActiveEditField('reportado');
                              setTypingCell({ key: repKey, value: repDisplay });
                            }}
                            onChange={(e) =>
                              setTypingCell({ key: repKey, value: e.target.value })
                            }
                            onBlur={(e) => {
                              setTypingCell((prev) => (prev?.key === repKey ? null : prev));
                              if (skipNextBlurKeyRef.current === repKey) {
                                skipNextBlurKeyRef.current = null;
                                return;
                              }
                              const val = e.target.value;
                              if (
                                roundCleanF(Number(val) || 0) !==
                                roundCleanF(Number(row.reportado) || 0)
                              ) {
                                setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                handleCellCommitWithKpi(row, 'reportado', val, rowModule, rowDay);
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
                                skipNextBlurKeyRef.current = repKey;
                                setTypingCell(null);
                                const val = (e.target as HTMLInputElement).value;
                                if (
                                  roundCleanF(Number(val) || 0) !==
                                  roundCleanF(Number(row.reportado) || 0)
                                ) {
                                  setDraftCells((prev) => ({ ...prev, [repKey]: val }));
                                  handleCellCommitWithKpi(row, 'reportado', val, rowModule, rowDay);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[repKey];
                                    return next;
                                  });
                                }
                                focusNextStep(rowIndex, 'reportado');
                              } else {
                                handleVerticalArrow(e, rowIndex, 'reportado');
                              }
                            }}
                            className={`w-24 px-2.5 py-1.5 text-right rounded-lg border-2 font-mono text-xs font-black outline-none transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                              isExcluded || priorWeekInfo.isPrior
                                ? 'bg-slate-100 border-slate-300 text-slate-400 line-through'
                                : 'bg-white border-emerald-400 focus:border-slate-950 focus:bg-emerald-50 text-emerald-900'
                            }`}
                          />
                        </td>

                        <td className="py-1.5 px-3 text-right font-mono font-bold text-slate-700 border-r border-slate-200">
                          {missingInDb ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-900 text-[9px] font-black uppercase">
                              <Database className="w-3 h-3" />
                              Act. DB Contratos
                            </span>
                          ) : (
                            displayPide.toLocaleString()
                          )}
                        </td>

                        <td className="py-1.5 px-3 text-right font-mono font-black text-slate-950 border-r border-slate-200">
                          {displayCapturado.toLocaleString()}
                        </td>

                        {/* REV, FB. REV y FALDITAS AUTOMÁTICOS (Solo Lectura) */}
                        {showRevColumns && (
                          <>
                            <td className="py-1.5 px-2.5 text-right border-r border-slate-200 font-mono font-bold text-cyan-900 bg-cyan-50/40">
                              {cleanRev > 0 ? cleanRev.toLocaleString() : '—'}
                            </td>
                            <td className="py-1.5 px-2.5 text-right border-r border-slate-200 font-mono font-bold text-cyan-900 bg-cyan-50/40">
                              {cleanFbRev > 0 ? cleanFbRev.toLocaleString() : '—'}
                            </td>
                          </>
                        )}

                        {showFalditasColumn && (
                          <td className="py-1.5 px-2.5 text-right border-r border-slate-200 font-mono font-bold text-pink-900 bg-pink-50/40">
                            {cleanFalditas > 0 ? cleanFalditas.toLocaleString() : '—'}
                          </td>
                        )}

                        {/* 3. COMENTARIO */}
                        <td className="py-1.5 px-3 border-r border-slate-200">
                          <input
                            ref={(el) => {
                              inputRefs.current[
                                `${rowDay}_${rowModule}_${row.rowNumber}_comentario`
                              ] = el;
                            }}
                            type="text"
                            disabled={isReadOnlyBackup}
                            value={comDisplay}
                            placeholder="Nota / Comentario..."
                            onFocus={() => {
                              setActiveEditRow(row.rowNumber);
                              setActiveEditField('comentario');
                              setTypingCell({ key: comKey, value: comDisplay });
                            }}
                            onChange={(e) =>
                              setTypingCell({ key: comKey, value: e.target.value })
                            }
                            onBlur={(e) => {
                              setTypingCell((prev) => (prev?.key === comKey ? null : prev));
                              if (skipNextBlurKeyRef.current === comKey) {
                                skipNextBlurKeyRef.current = null;
                                return;
                              }
                              const val = e.target.value;
                              if (val.trim() !== String(row.comentario || '').trim()) {
                                setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                handleCellCommitWithKpi(row, 'comentario', val, rowModule, rowDay);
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
                                skipNextBlurKeyRef.current = comKey;
                                setTypingCell(null);
                                const val = (e.target as HTMLInputElement).value;
                                if (val.trim() !== String(row.comentario || '').trim()) {
                                  setDraftCells((prev) => ({ ...prev, [comKey]: val }));
                                  handleCellCommitWithKpi(row, 'comentario', val, rowModule, rowDay);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[comKey];
                                    return next;
                                  });
                                }
                                focusNextStep(rowIndex, 'comentario');
                              } else {
                                handleVerticalArrow(e, rowIndex, 'comentario');
                              }
                            }}
                            className="w-full min-w-[180px] px-2.5 py-1.5 rounded-lg bg-white border-2 border-slate-300 focus:border-slate-950 focus:bg-purple-50/50 text-xs font-semibold text-slate-900 outline-none"
                          />
                        </td>

                        {/* Botones rápidos por fila: + abajo / borrar esta fila en 0 ms */}
                        {!isGlobalSearch && !isReadOnlyBackup && (
                          <td className="py-1.5 px-2 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onInsertRows(row.rowNumber, 'below', 1)}
                                title="Agregar 1 fila vacía debajo al instante"
                                className="p-1 rounded bg-emerald-100 hover:bg-emerald-600 text-emerald-900 hover:text-white transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRows([row.rowNumber])}
                                title="Eliminar esta fila al instante"
                                className="p-1 rounded bg-rose-100 hover:bg-rose-600 text-rose-800 hover:text-white transition-colors cursor-pointer"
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

        {/* COLUMNA DERECHA: Widget Compacto de Múltiples Notas Globales (visible en todos los días) */}
        <aside className="w-64 shrink-0 border-l border-slate-300 bg-slate-100 p-2.5 flex flex-col justify-start overflow-y-auto">
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 shadow-sm p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-amber-200 pb-1.5">
              <span className="text-[11px] font-black uppercase text-amber-950 flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5 text-amber-600" /> Notas Rápidas
              </span>
              <span className="text-[10px] font-mono font-bold text-amber-800 bg-amber-200/70 px-1.5 py-0.5 rounded">
                {notes.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <input
                type="text"
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddNote();
                  }
                }}
                placeholder="Nueva nota..."
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white border border-amber-300 focus:border-amber-600 text-xs text-slate-900 outline-none"
              />
              <button
                type="button"
                onClick={handleAddNote}
                title="Agregar nota"
                className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-black font-black cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {notes.length === 0 ? (
              <p className="text-[11px] text-amber-800/80 text-center py-2">
                Sin notas activas. Visible desde cualquier día.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                {notes.map((note) => (
                  <div
                    key={note.id}
                    className={`p-2 rounded-xl border text-xs flex items-start justify-between gap-1.5 ${
                      note.done
                        ? 'bg-emerald-50/80 border-emerald-300 text-slate-500 line-through'
                        : 'bg-white border-amber-200 text-slate-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleNote(note.id)}
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                        note.done
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-400 hover:border-amber-600'
                      }`}
                    >
                      {note.done && <Check className="w-2.5 h-2.5" />}
                    </button>
                    <div className="flex-1 min-w-0 break-words leading-snug">
                      <div>{note.text}</div>
                      <div className="text-[9px] font-mono text-slate-400 mt-0.5">
                        {note.createdAt}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Pie informativo */}
      <div className="bg-slate-950 text-slate-300 px-4 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 shrink-0">
        <span>
          Hoja Supervisor asociada: <strong className="text-white">{supervisorTabName}</strong> •{' '}
          Mostrando <strong className="text-cyan-300">{visibleRows.length}</strong> filas
        </span>
        <span>
          Usa <strong>↑ / ↓</strong> para moverte entre filas o <strong>Esc</strong> para volver a la vista general
        </span>
      </div>
    </div>,
    document.body
  );
};
