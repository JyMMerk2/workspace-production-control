import { useState, useEffect, useCallback, useRef } from 'react';
import {
  SheetRowItem,
  Nave6ActivityEvent,
  OverridesCacheMap,
} from './desgloseTypes';
import {
  EditableColKey,
  EDITABLE_COL_ORDER,
  esCantidadActualizada,
  tieneMarcaRevision,
  esSoloEnNetSuite,
} from './desgloseCommentHelpers';

interface UseDesgloseRowEditorParams {
  itemsRef: React.MutableRefObject<SheetRowItem[]>;
  paginatedItems: SheetRowItem[];
  rowRefs: React.MutableRefObject<Record<number, HTMLTableRowElement | null>>;
  serverVersionRef: React.MutableRefObject<string>;
  getOverridesMap: () => OverridesCacheMap;
  postGasWithRetry: (
    action: string,
    payload: Record<string, any>,
    labelForUser: string,
    maxRetries?: number
  ) => Promise<any>;
  setAndCacheItems: (
    updater: SheetRowItem[] | ((prev: SheetRowItem[]) => SheetRowItem[])
  ) => void;
  setBulkActionLabel: React.Dispatch<React.SetStateAction<string>>;
  setNotification: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; text: string } | null>
  >;
  recordOperatorActivity: (
    accion: Nave6ActivityEvent['accion'],
    row: SheetRowItem,
    cantidadOverride?: number
  ) => Promise<void> | void;
  onVersionUpdated?: (version: string) => void;
}

export const useDesgloseRowEditor = ({
  itemsRef,
  paginatedItems,
  rowRefs,
  serverVersionRef,
  getOverridesMap,
  postGasWithRetry,
  setAndCacheItems,
  setBulkActionLabel,
  setNotification,
  recordOperatorActivity,
  onVersionUpdated,
}: UseDesgloseRowEditorParams) => {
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

      const rowLabel = baseRow.codigo || `Fila ${baseRow.rowNumber}`;
      setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? optimisticRow : it)));
      setSavingRowNums((prev) => (prev.includes(rn) ? prev : [...prev, rn]));
      setBulkActionLabel(`Guardando ${rowLabel} en Google Sheets...`);

      try {
        const res = await postGasWithRetry(
          'UPDATE_ITEM',
          {
            rowNumber: baseRow.rowNumber,
            codigo: baseRow.codigo,
            ...payload,
          },
          `Guardando ${rowLabel}`,
          4
        );

        if (res && res.success) {
          if (res.version) {
            serverVersionRef.current = res.version;
            onVersionUpdated?.(res.version);
          }
          if (baseRow.codigo) {
            getOverridesMap().set(baseRow.codigo.trim().toUpperCase(), {
              item: optimisticRow,
              expiresAt: Date.now() + 20000,
            });
          }
          recordOperatorActivity('EDICION', optimisticRow, nextAlm);
        } else {
          setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? baseRow : it)));
          setNotification({
            type: 'error',
            text:
              res?.error ||
              `No se pudieron guardar los cambios en ${rowLabel} tras varios intentos.`,
          });
        }
      } catch (err: any) {
        setAndCacheItems((prev) => prev.map((it) => (it.rowNumber === rn ? baseRow : it)));
        setNotification({
          type: 'error',
          text: `Error de conexión al guardar ${rowLabel}: ${err.message}`,
        });
      } finally {
        setSavingRowNums((prev) => prev.filter((id) => id !== rn));
        setBulkActionLabel('');
      }
    },
    [
      itemsRef,
      getOverridesMap,
      postGasWithRetry,
      recordOperatorActivity,
      setAndCacheItems,
      setBulkActionLabel,
      setNotification,
      serverVersionRef,
      onVersionUpdated,
    ]
  );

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

  const moveEditableRow = useCallback(
    (row: SheetRowItem, col: EditableColKey, direction: 1 | -1) => {
      const idx = paginatedItems.findIndex((r) => r.rowNumber === row.rowNumber);
      if (idx === -1) {
        flushRowDraft(row.rowNumber);
        return;
      }
      for (let i = idx + direction; i >= 0 && i < paginatedItems.length; i += direction) {
        const candidate = paginatedItems[i];
        if (col === 'comentario' || !candidate.candado) {
          openColForEdit(candidate, col);
          rowRefs.current[candidate.rowNumber]?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          });
          return;
        }
      }
      flushRowDraft(row.rowNumber);
    },
    [paginatedItems, openColForEdit, flushRowDraft, rowRefs]
  );

  const handleCancelEditCol = useCallback((col: EditableColKey) => {
    if (col === 'ns') setEditingNsRow(null);
    if (col === 'almacen') setEditingAlmacenRow(null);
    if (col === 'salida') setEditingSalidaRow(null);
    if (col === 'nave7') setEditingNave7Row(null);
    if (col === 'ubicacion') setEditingUbicacionRow(null);
    if (col === 'comentario') setEditingCommentRow(null);
  }, []);

  const stageNsDraft = useCallback(
    (row: SheetRowItem) => {
      setEditingNsRow(null);
      const val = parseFloat(editingNsValue);
      if (row.candado || isNaN(val)) return;
      const nextDraft = { ...rowDraftRef.current, ns: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
    },
    [editingNsValue]
  );

  const stageAlmacenDraft = useCallback(
    (row: SheetRowItem) => {
      setEditingAlmacenRow(null);
      const val = parseFloat(editingAlmacenValue);
      if (row.candado || isNaN(val)) return;
      const nextDraft = { ...rowDraftRef.current, almacen: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
    },
    [editingAlmacenValue]
  );

  const stageSalidaDraft = useCallback(
    (row: SheetRowItem) => {
      setEditingSalidaRow(null);
      const val = parseFloat(editingSalidaValue);
      if (row.candado || isNaN(val)) return;
      const nextDraft = { ...rowDraftRef.current, salida: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
    },
    [editingSalidaValue]
  );

  const stageNave7Draft = useCallback(
    (row: SheetRowItem) => {
      setEditingNave7Row(null);
      const val = parseFloat(editingNave7Value);
      if (row.candado || isNaN(val)) return;
      const nextDraft = { ...rowDraftRef.current, nave7: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
    },
    [editingNave7Value]
  );

  const stageUbicacionDraft = useCallback(
    (row: SheetRowItem) => {
      setEditingUbicacionRow(null);
      const val = editingUbicacionValue.trim().toUpperCase();
      if (row.candado || !val) return;
      const nextDraft = { ...rowDraftRef.current, ubicacion: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
    },
    [editingUbicacionValue]
  );

  const stageCommentDraft = useCallback(
    (row: SheetRowItem, saveNow = false) => {
      setEditingCommentRow(null);
      const val = editingCommentValue.trim();
      const nextDraft = { ...rowDraftRef.current, comentario: val };
      rowDraftRef.current = nextDraft;
      setRowDraft(nextDraft);
      if (saveNow) flushRowDraft(row.rowNumber);
    },
    [editingCommentValue, flushRowDraft]
  );

  return {
    editingNsRow,
    editingNsValue,
    setEditingNsValue,
    editingAlmacenRow,
    editingAlmacenValue,
    setEditingAlmacenValue,
    editingSalidaRow,
    editingSalidaValue,
    setEditingSalidaValue,
    editingNave7Row,
    editingNave7Value,
    setEditingNave7Value,
    editingUbicacionRow,
    editingUbicacionValue,
    setEditingUbicacionValue,
    editingCommentRow,
    editingCommentValue,
    setEditingCommentValue,
    activeEditRowNum,
    rowDraft,
    savingRowNums,
    flushRowDraft,
    openColForEdit,
    moveEditableCol,
    moveEditableRow,
    handleCancelEditCol,
    stageNsDraft,
    stageAlmacenDraft,
    stageSalidaDraft,
    stageNave7Draft,
    stageUbicacionDraft,
    stageCommentDraft,
  };
};
