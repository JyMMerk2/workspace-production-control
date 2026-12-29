import { useState, useMemo, useCallback } from 'react';
import {
  SheetRowItem,
  ArchivedZeroItem,
  Nave6ActivityEvent,
  DeletedCodesCacheMap,
  MASTER_PIN,
  MAX_ARCHIVE_BATCH,
} from './desgloseTypes';
import { updateSheetRowGAS, postSheetRowGAS } from './desgloseHelpers';
import { esSoloEnNetSuite } from './desgloseCommentHelpers';

interface UseDesgloseTrashParams {
  activeUserLabel: string;
  serverVersionRef: React.MutableRefObject<string>;
  getDeletedMap: () => DeletedCodesCacheMap;
  setAndCacheItems: (
    updater: SheetRowItem[] | ((prev: SheetRowItem[]) => SheetRowItem[])
  ) => void;
  setSelectedRows: React.Dispatch<React.SetStateAction<number[]>>;
  setNotification: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; text: string } | null>
  >;
  fetchSheetData: (silent?: boolean, forceNow?: boolean) => Promise<void>;
  recordOperatorActivity: (
    accion: Nave6ActivityEvent['accion'],
    row: SheetRowItem,
    cantidadOverride?: number
  ) => Promise<void> | void;
  onVersionUpdated?: (version: string) => void;
  pinAutorizadoEnTab?: boolean;
  onPinAuthorized?: () => void;
}

export const useDesgloseTrash = ({
  activeUserLabel,
  serverVersionRef,
  getDeletedMap,
  setAndCacheItems,
  setSelectedRows,
  setNotification,
  fetchSheetData,
  recordOperatorActivity,
  onVersionUpdated,
  pinAutorizadoEnTab = false,
  onPinAuthorized,
}: UseDesgloseTrashParams) => {
  const [archivingZeroRows, setArchivingZeroRows] = useState<boolean>(false);
  const [archiveZeroTargets, setArchiveZeroTargets] = useState<SheetRowItem[] | null>(null);
  const [archiveZeroPinInput, setArchiveZeroPinInput] = useState<string>('');
  const [archiveZeroPinError, setArchiveZeroPinError] = useState<boolean>(false);

  const [isTrashModalOpen, setIsTrashModalOpen] = useState<boolean>(false);
  const [trashItems, setTrashItems] = useState<ArchivedZeroItem[]>([]);
  const [loadingTrash, setLoadingTrash] = useState<boolean>(false);
  const [trashSearchTerm, setTrashSearchTerm] = useState<string>('');
  const [restoringTrashItem, setRestoringTrashItem] = useState<ArchivedZeroItem | null>(null);
  const [restorePinInput, setRestorePinInput] = useState<string>('');
  const [restorePinError, setRestorePinError] = useState<boolean>(false);
  const [restoringInProgress, setRestoringInProgress] = useState<boolean>(false);

  const fetchTrashItems = useCallback(
    async (silent = false) => {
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
    },
    [serverVersionRef]
  );

  const handleOpenTrashModal = useCallback(() => {
    setIsTrashModalOpen(true);
    setTrashSearchTerm('');
    setRestoringTrashItem(null);
    setRestorePinInput('');
    setRestorePinError(false);
    fetchTrashItems(false);
  }, [fetchTrashItems]);

  const executeArchiveZero = useCallback(
    async (targets: SheetRowItem[]) => {
      const targetsToMove = targets.slice(0, MAX_ARCHIVE_BATCH);
      if (targetsToMove.length === 0) return;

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
            onVersionUpdated?.(res.version);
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
        setNotification({
          type: 'error',
          text: 'Error al mover artículos a la papelera: ' + err.message,
        });
        await fetchSheetData(true, true);
      } finally {
        setArchivingZeroRows(false);
      }
    },
    [
      getDeletedMap,
      setAndCacheItems,
      setSelectedRows,
      setNotification,
      activeUserLabel,
      serverVersionRef,
      onVersionUpdated,
      recordOperatorActivity,
      fetchSheetData,
      fetchTrashItems,
    ]
  );

  const handlePromptArchiveZero = useCallback(
    (targets: SheetRowItem[]) => {
      const validTargets = targets.slice(0, MAX_ARCHIVE_BATCH);
      if (validTargets.length === 0) {
        setNotification({
          type: 'error',
          text: 'No hay artículos seleccionados para mover a la papelera.',
        });
        return;
      }

      // Si ya se autorizó el PIN en la pestaña actual, omite el modal y borra directo
      if (pinAutorizadoEnTab) {
        void executeArchiveZero(validTargets);
        return;
      }

      setArchiveZeroTargets(validTargets);
      setArchiveZeroPinInput('');
      setArchiveZeroPinError(false);
    },
    [setNotification, pinAutorizadoEnTab, executeArchiveZero]
  );

  const handleConfirmArchiveZero = useCallback(async () => {
    const pinOk = pinAutorizadoEnTab || archiveZeroPinInput.trim() === MASTER_PIN;
    if (!pinOk || !archiveZeroTargets) {
      setArchiveZeroPinError(true);
      return;
    }

    if (!pinAutorizadoEnTab) {
      onPinAuthorized?.();
    }

    await executeArchiveZero(archiveZeroTargets);
  }, [
    pinAutorizadoEnTab,
    onPinAuthorized,
    archiveZeroPinInput,
    archiveZeroTargets,
    executeArchiveZero,
  ]);

  const handleConfirmRestoreTrash = useCallback(async () => {
    const pinOk = pinAutorizadoEnTab || restorePinInput.trim() === MASTER_PIN;
    if (!pinOk || !restoringTrashItem) {
      setRestorePinError(true);
      return;
    }

    if (!pinAutorizadoEnTab) {
      onPinAuthorized?.();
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
          onVersionUpdated?.(res.version);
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
  }, [
    pinAutorizadoEnTab,
    onPinAuthorized,
    restorePinInput,
    restoringTrashItem,
    activeUserLabel,
    serverVersionRef,
    onVersionUpdated,
    getDeletedMap,
    recordOperatorActivity,
    setNotification,
    fetchTrashItems,
    fetchSheetData,
  ]);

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

  return {
    archivingZeroRows,
    archiveZeroTargets,
    setArchiveZeroTargets,
    archiveZeroPinInput,
    setArchiveZeroPinInput,
    archiveZeroPinError,
    setArchiveZeroPinError,
    isTrashModalOpen,
    setIsTrashModalOpen,
    trashItems,
    filteredTrashItems,
    loadingTrash,
    trashSearchTerm,
    setTrashSearchTerm,
    restoringTrashItem,
    setRestoringTrashItem,
    restorePinInput,
    setRestorePinInput,
    restorePinError,
    setRestorePinError,
    restoringInProgress,
    fetchTrashItems,
    handleOpenTrashModal,
    handlePromptArchiveZero,
    handleConfirmArchiveZero,
    handleConfirmRestoreTrash,
  };
};
