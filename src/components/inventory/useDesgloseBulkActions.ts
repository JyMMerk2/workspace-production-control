import { useCallback } from 'react';
import {
  SheetRowItem,
  DigitadoMeta,
  Nave6ActivityEvent,
  OverridesCacheMap,
} from './desgloseTypes';
import {
  limpiarEtiquetaRevision,
  tieneDiferenciaCero,
} from './desgloseHelpers';
import {
  esCantidadActualizada,
  limpiarEtiquetaActualizado,
  tieneMarcaRevision,
  esSoloEnNetSuite,
} from './desgloseCommentHelpers';
import { BulkActionKey } from './DesgloseBulkActionsBar';

interface UseDesgloseBulkActionsParams {
  items: SheetRowItem[];
  selectedRows: number[];
  selectedBulkActions: BulkActionKey[];
  clearingActualizado: boolean;
  activeUserLabel: string;
  digitadoMetaMap: Record<string, DigitadoMeta>;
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
  setSelectedRows: React.Dispatch<React.SetStateAction<number[]>>;
  setSelectedBulkActions: React.Dispatch<React.SetStateAction<BulkActionKey[]>>;
  setClearingActualizado: React.Dispatch<React.SetStateAction<boolean>>;
  setBulkActionLabel: React.Dispatch<React.SetStateAction<string>>;
  setNotification: React.Dispatch<
    React.SetStateAction<{ type: 'success' | 'error'; text: string } | null>
  >;
  persistDigitadoMeta: (nextMap: Record<string, DigitadoMeta>) => Promise<void> | void;
  recordOperatorActivity: (
    accion: Nave6ActivityEvent['accion'],
    row: SheetRowItem,
    cantidadOverride?: number
  ) => Promise<void> | void;
  handlePromptArchiveZero: (targets: SheetRowItem[]) => void;
  onVersionUpdated?: (version: string) => void;
}

export const useDesgloseBulkActions = ({
  items,
  selectedRows,
  selectedBulkActions,
  clearingActualizado,
  activeUserLabel,
  digitadoMetaMap,
  serverVersionRef,
  getOverridesMap,
  postGasWithRetry,
  setAndCacheItems,
  setSelectedRows,
  setSelectedBulkActions,
  setClearingActualizado,
  setBulkActionLabel,
  setNotification,
  persistDigitadoMeta,
  recordOperatorActivity,
  handlePromptArchiveZero,
  onVersionUpdated,
}: UseDesgloseBulkActionsParams) => {
  const toggleBulkAction = useCallback(
    (action: BulkActionKey) => {
      setSelectedBulkActions((prev) =>
        prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action]
      );
    },
    [setSelectedBulkActions]
  );

  const executeSelectedBulkActions = useCallback(async () => {
    if (selectedRows.length === 0 || selectedBulkActions.length === 0 || clearingActualizado) {
      return;
    }

    const actions = [...selectedBulkActions];
    const rowSet = new Set(selectedRows);
    const targets = items.filter((it) => rowSet.has(it.rowNumber));
    if (targets.length === 0) return;

    if (actions.length === 1 && actions[0] === 'DELETE') {
      handlePromptArchiveZero(targets);
      return;
    }

    const wantsClearRev = actions.includes('CLEAR_REVISION');
    const wantsClearAct = actions.includes('CLEAR_ACTUALIZADO');
    const wantsClearCom = actions.includes('CLEAR_COMMENT');
    const wantsSlack = actions.includes('SEND_SLACK');
    const wantsValidado = actions.includes('MARK_VALIDADO');
    const wantsCerrado = actions.includes('MARK_CERRADO');
    const wantsDigitado = actions.includes('MARK_DIGITADO');
    const wantsDelete = actions.includes('DELETE');

    setClearingActualizado(true);
    setBulkActionLabel(`Aplicando ${actions.length} acción(es) a ${targets.length} fila(s)...`);
    setNotification(null);

    let updatedCount = 0;
    let skippedCerradoCount = 0;
    const failedCodes: string[] = [];
    const overridesMap = getOverridesMap();
    const overrideExpires = Date.now() + 20000;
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
      for (let i = 0; i < targets.length; i++) {
        const row = targets[i];
        const rowLabel = row.codigo || `Fila ${row.rowNumber}`;
        setBulkActionLabel(`Procesando ${i + 1}/${targets.length}: ${rowLabel}...`);

        try {
          let currentRow: SheetRowItem = { ...row };
          let nextComentario = currentRow.comentario;
          let touchComment = false;

          if (wantsClearCom) {
            nextComentario = '';
            touchComment = true;
          } else {
            if (wantsClearRev) {
              nextComentario = limpiarEtiquetaRevision(nextComentario);
              touchComment = true;
            }
            if (wantsClearAct) {
              nextComentario = limpiarEtiquetaActualizado(nextComentario);
              touchComment = true;
            }
          }

          const payload: Record<string, any> = {
            rowNumber: row.rowNumber,
            codigo: row.codigo,
          };
          let hasUpdatePayload = false;

          if (touchComment) {
            payload.colL = nextComentario;
            if (row.candado) payload.forceUnlock = true;
            hasUpdatePayload = true;
          }
          if (wantsValidado) {
            payload.colA = true;
            if (row.candado) payload.forceUnlock = true;
            hasUpdatePayload = true;
          }
          if (wantsDigitado) {
            payload.colO = true;
            payload.usuario = activeUserLabel;
            hasUpdatePayload = true;
          }

          let appliedCerrado = false;
          if (wantsCerrado) {
            if (tieneDiferenciaCero(row)) {
              payload.colA = true;
              payload.colI = true;
              payload.colO = true;
              payload.usuario = activeUserLabel;
              const cleaned = limpiarEtiquetaRevision(nextComentario);
              if (cleaned !== row.comentario || touchComment) {
                nextComentario = cleaned;
                payload.colL = nextComentario;
              }
              appliedCerrado = true;
              hasUpdatePayload = true;
            } else {
              skippedCerradoCount++;
            }
          }

          let rowSucceeded = false;

          if (hasUpdatePayload) {
            const res = await postGasWithRetry(
              'UPDATE_ITEM',
              payload,
              `Guardando ${rowLabel}`,
              4
            );
            if (res && res.success) {
              if (res.version) {
                serverVersionRef.current = res.version;
                onVersionUpdated?.(res.version);
              }
              currentRow = {
                ...currentRow,
                validado: wantsValidado || appliedCerrado ? true : currentRow.validado,
                candado: appliedCerrado ? true : currentRow.candado,
                digitado: wantsDigitado || appliedCerrado ? true : currentRow.digitado,
                comentario: nextComentario,
                soloEnNetSuite: esSoloEnNetSuite(nextComentario),
                enRevision:
                  appliedCerrado || wantsClearCom || wantsClearRev
                    ? false
                    : (wantsValidado || currentRow.validado) &&
                      !currentRow.candado &&
                      tieneMarcaRevision(nextComentario),
                cantidadActualizada: esCantidadActualizada(nextComentario),
              };
              if (wantsDigitado || appliedCerrado) {
                nextMetaMap[`${row.rowNumber}_${row.codigo}`] = {
                  usuario: activeUserLabel,
                  fechaHora,
                  timestamp: Date.now(),
                };
                metaChanged = true;
              }
              rowSucceeded = true;
            } else {
              failedCodes.push(rowLabel);
              continue;
            }
          }

          if (wantsSlack) {
            const slackRes = await postGasWithRetry(
              'SEND_SLACK_ALERT',
              {
                rowNumber: currentRow.rowNumber,
                codigo: currentRow.codigo,
                item: currentRow.item,
                ubicacion: currentRow.ubicacion,
                ns: currentRow.ns,
                almacen: currentRow.almacen,
                salida: currentRow.salida,
                nave7: currentRow.nave7,
                newsoft: currentRow.newsoft,
                dif: currentRow.dif,
                comentario: currentRow.comentario,
              },
              `Enviando Slack ${rowLabel}`,
              3
            );
            if (slackRes && slackRes.success) {
              if (slackRes.version) {
                serverVersionRef.current = slackRes.version;
                onVersionUpdated?.(slackRes.version);
              }
              const slackComment =
                slackRes.nuevoComentario ||
                (tieneMarcaRevision(currentRow.comentario)
                  ? currentRow.comentario
                  : `[REVISIÓN SLACK] ${currentRow.comentario}`.trim());
              currentRow = {
                ...currentRow,
                validado: true,
                candado: false,
                enRevision: true,
                soloEnNetSuite: esSoloEnNetSuite(slackComment),
                comentario: slackComment,
              };
              recordOperatorActivity('SLACK', currentRow);
              rowSucceeded = true;
            } else if (!rowSucceeded) {
              failedCodes.push(rowLabel);
              continue;
            }
          }

          if (rowSucceeded) {
            updatedMap.set(row.rowNumber, currentRow);
            if (row.codigo) {
              overridesMap.set(row.codigo.trim().toUpperCase(), {
                item: currentRow,
                expiresAt: overrideExpires,
              });
            }
            if (appliedCerrado) recordOperatorActivity('CERRADO', currentRow);
            if (wantsDigitado) recordOperatorActivity('DIGITADO', currentRow);
            if (wantsValidado) recordOperatorActivity('VALIDADO', currentRow);
            if (wantsClearRev) recordOperatorActivity('REVISADO', currentRow);
            if (wantsClearAct) recordOperatorActivity('ACTUALIZADO', currentRow);
            if (wantsClearCom) recordOperatorActivity('EDICION', currentRow);
            updatedCount++;
          }
        } catch {
          failedCodes.push(rowLabel);
        }
      }

      if (metaChanged) persistDigitadoMeta(nextMetaMap);

      if (updatedMap.size > 0) {
        setAndCacheItems((prev) => prev.map((it) => updatedMap.get(it.rowNumber) || it));
        if (!wantsDelete) setSelectedRows((prev) => prev.filter((rn) => !updatedMap.has(rn)));
      }

      if (!wantsDelete && failedCodes.length === 0) setSelectedBulkActions([]);

      const skipNote =
        skippedCerradoCount > 0
          ? ` (${skippedCerradoCount} omitida(s) para Cerrado porque DIF ≠ 0)`
          : '';

      if (failedCodes.length === 0 && updatedCount > 0) {
        setNotification({
          type: 'success',
          text: `Listo: ${updatedCount} artículo(s) actualizado(s)${skipNote}.`,
        });
      } else if (updatedCount > 0 && failedCodes.length > 0) {
        setNotification({
          type: 'error',
          text: `Se actualizó ${updatedCount} artículo(s)${skipNote}, pero tras 4 intentos falló: ${failedCodes.join(', ')}. Siguen seleccionados.`,
        });
      } else if (!wantsDelete) {
        setNotification({
          type: 'error',
          text: `No se pudo completar la acción tras 4 intentos${skipNote}${failedCodes.length ? ` (${failedCodes.join(', ')})` : ''}.`,
        });
      }
    } finally {
      setClearingActualizado(false);
      setBulkActionLabel('');
    }

    if (wantsDelete) {
      setSelectedBulkActions([]);
      handlePromptArchiveZero(targets);
    }
  }, [
    selectedRows,
    selectedBulkActions,
    clearingActualizado,
    items,
    activeUserLabel,
    digitadoMetaMap,
    serverVersionRef,
    getOverridesMap,
    postGasWithRetry,
    setAndCacheItems,
    setSelectedRows,
    setSelectedBulkActions,
    setClearingActualizado,
    setBulkActionLabel,
    setNotification,
    persistDigitadoMeta,
    recordOperatorActivity,
    handlePromptArchiveZero,
    onVersionUpdated,
  ]);

  return {
    toggleBulkAction,
    executeSelectedBulkActions,
  };
};
