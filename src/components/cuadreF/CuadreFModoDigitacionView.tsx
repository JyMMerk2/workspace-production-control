import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  Database,
  Keyboard,
  Layers,
  Calendar,
  Upload,
  ChevronDown,
} from 'lucide-react';
import {
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  SUPERVISOR_TAB_BY_LINE_F,
  DiaSemana,
  LineaCuadreF,
  CuadreFLineRow,
  CuadreFLineBlock,
  POValidationStatusF,
  roundCleanF,
  detectsTeamSpiritF,
  detectsSharedCommentF,
  parsePriorWeekCaptureF,
  normalizeModuleCodeF,
  callMasterDbGAS,
} from './cuadreFTypes';

interface MasterSheetMeta {
  name: string;
  gid: number;
  rowCount: number;
}

interface CuadreFModoDigitacionViewProps {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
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
  onClose: () => void;
}

export const CuadreFModoDigitacionView: React.FC<CuadreFModoDigitacionViewProps> = ({
  weekData,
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
  onClose,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showEmptyRows, setShowEmptyRows] = useState<boolean>(true);
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [insertCount, setInsertCount] = useState<number>(1);
  const [insertPosition, setInsertPosition] = useState<'above' | 'below'>('above');
  const [anchorRow, setAnchorRow] = useState<number>(2);

  // Menú desplegable para subir CSV a cualquier pestaña de DB Maestra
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

  // Limpiar borradores locales SOLO cuando weekData ya confirmó el mismo valor guardado
  useEffect(() => {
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
      } else if (field === 'rev') {
        if (roundCleanF(Number(draftVal) || 0) === roundCleanF(Number(row.rev) || 0)) {
          toClear.push(key);
        }
      } else if (field === 'fbRev') {
        if (roundCleanF(Number(draftVal) || 0) === roundCleanF(Number(row.fbRev) || 0)) {
          toClear.push(key);
        }
      } else if (field === 'falditas') {
        if (roundCleanF(Number(draftVal) || 0) === roundCleanF(Number(row.falditas) || 0)) {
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
  }, [weekData, draftCells, setDraftCells]);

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
  }, [selectedDay, selectedLine]);

  const linesData = useMemo(() => weekData[selectedDay] || {}, [weekData, selectedDay]);
  const currentLineBlock = linesData[selectedLine];
  const isGlobalSearch = searchTerm.trim().length > 0;
  const supervisorTabName = SUPERVISOR_TAB_BY_LINE_F[selectedLine];

  const showRevColumns = !isGlobalSearch && selectedLine === 'CELDA 1';
  const showFalditasColumn = !isGlobalSearch && selectedLine === 'CELDA 2';

  const visibleRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const matches: (CuadreFLineRow & { moduleKey: LineaCuadreF })[] = [];
      for (const lineKey of LINEAS_CUADRE_F) {
        const blk = linesData[lineKey];
        if (!blk) continue;
        for (const r of blk.rows) {
          const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
          const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;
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
            lineKey.toLowerCase().includes(q)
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
        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        ).trim();
        if (!showEmptyRows && r.isEmpty && effOrden === '') return false;
        return true;
      })
      .map((r) => ({ ...r, moduleKey: selectedLine }));
  }, [currentLineBlock, linesData, showEmptyRows, searchTerm, draftCells, selectedDay, selectedLine]);

  // Flujo: Orden -> Enter -> Reportado -> Enter -> Comentario -> Enter -> Siguiente Orden
  const focusNextStep = (
    rowIndex: number,
    currentField: 'orden' | 'reportado' | 'comentario'
  ) => {
    const currentRow = visibleRows[rowIndex];
    if (!currentRow) return;

    if (currentField === 'orden') {
      const el = inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_reportado`];
      if (el) {
        el.focus();
        el.select();
      }
    } else if (currentField === 'reportado') {
      const el = inputRefs.current[`${currentRow.moduleKey}_${currentRow.rowNumber}_comentario`];
      if (el) {
        el.focus();
        el.select();
      }
    } else {
      const nextRow = visibleRows[rowIndex + 1];
      if (nextRow) {
        const el = inputRefs.current[`${nextRow.moduleKey}_${nextRow.rowNumber}_orden`];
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
    const el = inputRefs.current[`${targetRow.moduleKey}_${targetRow.rowNumber}_${field}`];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const effectiveAnchor =
    selectedRows.length > 0 ? selectedRows[selectedRows.length - 1] : anchorRow;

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

  return createPortal(
    <div className="fixed inset-0 w-screen h-dvh z-[9999] bg-white text-slate-900 flex flex-col overflow-hidden cuadre-led-frame">
      {/* Barra Superior Fija */}
      <div className="bg-slate-950 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-500 shrink-0">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
            <Keyboard className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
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

      {/* Controles de Días, Módulos, Búsqueda e Inserción */}
      <div className="bg-slate-100 border-b border-slate-300 px-4 py-2.5 space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Selector de Días */}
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

          {/* Buscador + Mostrar vacías */}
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
                placeholder="Buscar PO en todos los módulos..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-7 py-1.5 rounded-xl bg-white border border-slate-300 focus:border-slate-900 text-xs text-slate-900 font-semibold outline-none w-64"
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

        {/* Selector de Módulos + Herramientas de Filas */}
        {!isGlobalSearch && (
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
                  <option value="above">Arriba de</option>
                  <option value="below">Abajo de</option>
                </select>
                <span className="text-[10px] font-black uppercase text-slate-500">fila #</span>
                <input
                  type="number"
                  min={2}
                  max={98}
                  value={effectiveAnchor}
                  onChange={(e) => {
                    setAnchorRow(Math.max(2, Math.min(98, Number(e.target.value) || 2)));
                    setSelectedRows([]);
                  }}
                  className="w-11 px-1 py-0.5 text-center rounded border border-slate-300 font-mono font-bold text-slate-900"
                />
                <button
                  type="button"
                  disabled={isRowActionLoading}
                  onClick={() => onInsertRows(effectiveAnchor, insertPosition, insertCount)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
                {selectedRows.length > 0 && (
                  <button
                    type="button"
                    disabled={isRowActionLoading}
                    onClick={() => {
                      const toDel = [...selectedRows];
                      setSelectedRows([]);
                      onDeleteRows(toDel);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar ({selectedRows.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tabla Amplia Tipo Hoja de Cálculo */}
      <div className="flex-1 min-h-0 overflow-auto bg-white">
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
                <th className="py-2.5 px-2.5 text-center w-14 border-r border-slate-700">Fila</th>
                <th className="py-2.5 px-3 w-28 border-r border-slate-700">Módulo</th>
                <th className="py-2.5 px-3 w-40 border-r border-slate-700 text-amber-300">
                  Capturado En (PO_NS)
                </th>
                <th className="py-2.5 px-3 min-w-[230px] border-r border-slate-700 text-cyan-300">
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
                    <th className="py-2.5 px-2.5 w-24 text-right border-r border-slate-700 text-cyan-300">
                      REV
                    </th>
                    <th className="py-2.5 px-2.5 w-24 text-right border-r border-slate-700 text-cyan-300">
                      FB. REV.
                    </th>
                  </>
                )}
                {showFalditasColumn && (
                  <th className="py-2.5 px-2.5 w-24 text-right border-r border-slate-700 text-pink-300">
                    FALDITAS
                  </th>
                )}
                <th className="py-2.5 px-3 min-w-[240px] border-r border-slate-700 text-purple-300">
                  3. Comentario (Col H)
                </th>
                {!isGlobalSearch && !isReadOnlyBackup && (
                  <th className="py-2.5 px-2 text-center w-24">Filas</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-16 text-center text-sm text-slate-500">
                    No hay filas para mostrar en {selectedLine} ({selectedDay}).
                  </td>
                </tr>
              ) : (
                visibleRows.map((row, rowIndex) => {
                  const rowModule = row.moduleKey;
                  const ordenKey = `${selectedDay}_${rowModule}_${row.rowNumber}_orden`;
                  const repKey = `${selectedDay}_${rowModule}_${row.rowNumber}_reportado`;
                  const revKey = `${selectedDay}_${rowModule}_${row.rowNumber}_rev`;
                  const fbRevKey = `${selectedDay}_${rowModule}_${row.rowNumber}_fbRev`;
                  const falditasKey = `${selectedDay}_${rowModule}_${row.rowNumber}_falditas`;
                  const comKey = `${selectedDay}_${rowModule}_${row.rowNumber}_comentario`;

                  const cleanRev = roundCleanF(Number(row.rev) || 0);
                  const cleanFbRev = roundCleanF(Number(row.fbRev) || 0);
                  const cleanFalditas = roundCleanF(Number(row.falditas) || 0);

                  const ordenDisplay =
                    draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : row.orden;
                  const repDisplay =
                    draftCells[repKey] !== undefined
                      ? draftCells[repKey]
                      : row.reportado === 0 && row.orden === ''
                      ? ''
                      : String(roundCleanF(Number(row.reportado) || 0));
                  const revDisplay =
                    draftCells[revKey] !== undefined
                      ? draftCells[revKey]
                      : cleanRev === 0
                      ? ''
                      : String(cleanRev);
                  const fbRevDisplay =
                    draftCells[fbRevKey] !== undefined
                      ? draftCells[fbRevKey]
                      : cleanFbRev === 0
                      ? ''
                      : String(cleanFbRev);
                  const falditasDisplay =
                    draftCells[falditasKey] !== undefined
                      ? draftCells[falditasKey]
                      : cleanFalditas === 0
                      ? ''
                      : String(cleanFalditas);
                  const comDisplay =
                    draftCells[comKey] !== undefined ? draftCells[comKey] : row.comentario;

                  const priorWeekInfo = parsePriorWeekCaptureF(comDisplay);
                  const normalizedOrden = ordenDisplay.trim().toUpperCase();
                  const isExcluded = isOrderExcludedFromReport(rowModule, normalizedOrden);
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

                  const missingInDb = Boolean(
                    normalizedOrden &&
                      !priorWeekInfo.isPrior &&
                      !isExcluded &&
                      !isRowTS &&
                      Number(row.pide) === 0
                  );

                  const capturedNorm = row.capturadoEn
                    ? normalizeModuleCodeF(row.capturadoEn)
                    : '';
                  const hasModuleMismatch = Boolean(
                    !priorWeekInfo.isPrior &&
                      !isExcluded &&
                      !isRowSharedPO &&
                      normalizedOrden &&
                      capturedNorm &&
                      capturedNorm !== rowModule
                  );

                  const hasRedAlert = Boolean(
                    !priorWeekInfo.isPrior &&
                      !isExcluded &&
                      poStatus &&
                      (poStatus.isSameDayDuplicateInActiveDay || poStatus.isOverPide)
                  );

                  const cuadraOk =
                    !priorWeekInfo.isPrior &&
                    !isExcluded &&
                    !hasRedAlert &&
                    !hasModuleMismatch &&
                    !missingInDb &&
                    row.reportado > 0 &&
                    row.reportado === row.capturado;

                  const isSelected = selectedRows.includes(row.rowNumber);

                  return (
                    <tr
                      key={`${rowModule}_${row.rowNumber}`}
                      className={`transition-colors ${
                        isExcluded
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

                      <td className="py-1.5 px-2.5 text-center font-mono font-bold text-slate-500 border-r border-slate-200">
                        #{row.rowNumber}
                      </td>

                      <td className="py-1.5 px-3 font-mono font-black border-r border-slate-200">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-cyan-300 text-[10px]">
                          {rowModule}
                        </span>
                      </td>

                      <td className="py-1.5 px-3 font-mono font-bold border-r border-slate-200">
                        {priorWeekInfo.isPrior ? (
                          <span className="px-2 py-0.5 rounded bg-purple-200 text-purple-900 text-[10px] font-black">
                            Semana Anterior
                          </span>
                        ) : row.capturadoEn ? (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black ${
                              hasModuleMismatch
                                ? 'bg-amber-400 text-black'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            }`}
                          >
                            {row.capturadoEn}
                          </span>
                        ) : normalizedOrden ? (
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
                              inputRefs.current[`${rowModule}_${row.rowNumber}_orden`] = el;
                            }}
                            type="text"
                            disabled={isReadOnlyBackup}
                            value={ordenDisplay}
                            placeholder="+ Orden..."
                            onChange={(e) =>
                              setDraftCells((prev) => ({
                                ...prev,
                                [ordenKey]: e.target.value.toUpperCase(),
                              }))
                            }
                            onBlur={(e) => {
                              if (skipNextBlurKeyRef.current === ordenKey) {
                                skipNextBlurKeyRef.current = null;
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
                                skipNextBlurKeyRef.current = ordenKey;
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
                        {row.estilo || '—'}
                      </td>

                      <td className="py-1.5 px-3 font-mono font-bold text-slate-600 border-r border-slate-200">
                        {row.color || '—'}
                      </td>

                      {/* 2. REPORTADO */}
                      <td className="py-1.5 px-3 text-right border-r border-slate-200">
                        <input
                          ref={(el) => {
                            inputRefs.current[`${rowModule}_${row.rowNumber}_reportado`] = el;
                          }}
                          type="number"
                          disabled={isReadOnlyBackup}
                          value={repDisplay}
                          placeholder="0"
                          onChange={(e) =>
                            setDraftCells((prev) => ({ ...prev, [repKey]: e.target.value }))
                          }
                          onBlur={(e) => {
                            if (skipNextBlurKeyRef.current === repKey) {
                              skipNextBlurKeyRef.current = null;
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
                              skipNextBlurKeyRef.current = repKey;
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
                          row.pide.toLocaleString()
                        )}
                      </td>

                      <td className="py-1.5 px-3 text-right font-mono font-black text-slate-950 border-r border-slate-200">
                        {row.capturado.toLocaleString()}
                      </td>

                      {showRevColumns && (
                        <>
                          <td className="py-1.5 px-2.5 text-right border-r border-slate-200">
                            <input
                              type="number"
                              disabled={isReadOnlyBackup}
                              value={revDisplay}
                              placeholder="0"
                              onChange={(e) =>
                                setDraftCells((prev) => ({ ...prev, [revKey]: e.target.value }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value;
                                if (roundCleanF(Number(val) || 0) !== cleanRev) {
                                  setDraftCells((prev) => ({ ...prev, [revKey]: val }));
                                  commitCellChange(row, 'rev', val, rowModule);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[revKey];
                                    return next;
                                  });
                                }
                              }}
                              className="w-20 px-2 py-1 text-right rounded-lg bg-white border border-cyan-400 focus:border-slate-950 font-mono text-xs font-bold text-cyan-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-right border-r border-slate-200">
                            <input
                              type="number"
                              disabled={isReadOnlyBackup}
                              value={fbRevDisplay}
                              placeholder="0"
                              onChange={(e) =>
                                setDraftCells((prev) => ({ ...prev, [fbRevKey]: e.target.value }))
                              }
                              onBlur={(e) => {
                                const val = e.target.value;
                                if (roundCleanF(Number(val) || 0) !== cleanFbRev) {
                                  setDraftCells((prev) => ({ ...prev, [fbRevKey]: val }));
                                  commitCellChange(row, 'fbRev', val, rowModule);
                                } else {
                                  setDraftCells((prev) => {
                                    const next = { ...prev };
                                    delete next[fbRevKey];
                                    return next;
                                  });
                                }
                              }}
                              className="w-20 px-2 py-1 text-right rounded-lg bg-white border border-cyan-400 focus:border-slate-950 font-mono text-xs font-bold text-cyan-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                          </td>
                        </>
                      )}

                      {showFalditasColumn && (
                        <td className="py-1.5 px-2.5 text-right border-r border-slate-200">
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
                              if (roundCleanF(Number(val) || 0) !== cleanFalditas) {
                                setDraftCells((prev) => ({ ...prev, [falditasKey]: val }));
                                commitCellChange(row, 'falditas', val, rowModule);
                              } else {
                                setDraftCells((prev) => {
                                  const next = { ...prev };
                                  delete next[falditasKey];
                                  return next;
                                });
                              }
                            }}
                            className="w-20 px-2 py-1 text-right rounded-lg bg-white border border-pink-400 focus:border-slate-950 font-mono text-xs font-bold text-pink-900 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                      )}

                      {/* 3. COMENTARIO */}
                      <td className="py-1.5 px-3 border-r border-slate-200">
                        <input
                          ref={(el) => {
                            inputRefs.current[`${rowModule}_${row.rowNumber}_comentario`] = el;
                          }}
                          type="text"
                          disabled={isReadOnlyBackup}
                          value={comDisplay}
                          placeholder="Nota / Comentario..."
                          onChange={(e) =>
                            setDraftCells((prev) => ({ ...prev, [comKey]: e.target.value }))
                          }
                          onBlur={(e) => {
                            if (skipNextBlurKeyRef.current === comKey) {
                              skipNextBlurKeyRef.current = null;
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
                              skipNextBlurKeyRef.current = comKey;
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
                              focusNextStep(rowIndex, 'comentario');
                            } else {
                              handleVerticalArrow(e, rowIndex, 'comentario');
                            }
                          }}
                          className="w-full min-w-[200px] px-2.5 py-1.5 rounded-lg bg-white border-2 border-slate-300 focus:border-slate-950 focus:bg-purple-50/50 text-xs font-semibold text-slate-900 outline-none"
                        />
                      </td>

                      {!isGlobalSearch && !isReadOnlyBackup && (
                        <td className="py-1.5 px-2 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isRowActionLoading}
                              onClick={() => onInsertRows(row.rowNumber, 'above', 1)}
                              title={`Insertar 1 fila arriba de #${row.rowNumber}`}
                              className="p-1 rounded bg-slate-100 hover:bg-slate-300 text-slate-700 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isRowActionLoading}
                              onClick={() => onInsertRows(row.rowNumber, 'below', 1)}
                              title={`Insertar 1 fila abajo de #${row.rowNumber}`}
                              className="p-1 rounded bg-slate-100 hover:bg-slate-300 text-slate-700 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isRowActionLoading}
                              onClick={() => onDeleteRows([row.rowNumber])}
                              title={`Eliminar fila #${row.rowNumber}`}
                              className="p-1 rounded bg-rose-50 hover:bg-rose-200 text-rose-700 cursor-pointer"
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
