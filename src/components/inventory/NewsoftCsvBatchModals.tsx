import React, { useState } from 'react';
import {
  Download,
  X,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Layers,
  MapPin,
  FileText,
  History,
  RotateCcw,
  Printer,
  ChevronDown,
  ChevronUp,
  Lock,
} from 'lucide-react';

export interface NewsoftCsvCandidateItem {
  rowNumber: number;
  codigo: string;
  item: string;
  ns: number;
  almacen: number;
  salida: number;
  nave7: number;
  newsoft: number;
  dif: string | number;
  ubicacion: string;
  comentario: string;
}

export interface NewsoftCsvClosedBatchLog {
  id: string;
  fechaHora: string;
  timestamp: number;
  usuario: string;
  alcanceLabel: string;
  fileName: string;
  totalItems: number;
  totalCantidad: number;
  items: {
    rowNumber: number;
    codigo: string;
    item: string;
    cantidad: number;
    ubicacion: string;
  }[];
}

export interface NewsoftCsvFailedItem {
  rowNumber: number;
  codigo: string;
  item: string;
  ubicacion: string;
  cantidad: number;
  motivo: string;
}

export type NewsoftCsvScopeChoice =
  | { type: 'ACTIVE_LOTES'; loteIds: string[]; loteLabels: string[] }
  | { type: 'ACTIVE_LOTE'; loteId: string; loteLabel: string }
  | { type: 'LOCATION'; ubicacion: string }
  | { type: 'CURRENT_PAGE' };

function escapeHtmlSafe(text: string | number): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openNewsoftBatchPreviewWindow(params: {
  closedRows: NewsoftCsvCandidateItem[];
  usuario: string;
  alcanceLabel: string;
  fileName: string;
}) {
  const { closedRows, usuario, alcanceLabel, fileName } = params;
  if (closedRows.length === 0) return;

  const fechaHora = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const sumNs = closedRows.reduce((acc, r) => acc + (Number(r.ns) || 0), 0);
  const sumAlm = closedRows.reduce((acc, r) => acc + (Number(r.almacen) || 0), 0);
  const sumSal = closedRows.reduce((acc, r) => acc + (Number(r.salida) || 0), 0);
  const sumNav7 = closedRows.reduce((acc, r) => acc + (Number(r.nave7) || 0), 0);
  const sumNewsoft = closedRows.reduce((acc, r) => acc + (Number(r.newsoft) || 0), 0);

  const rowsHtml = closedRows
    .map(
      (row, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:center;font-size:9px;font-weight:bold;color:#be123c;">CERRADO</td>
        <td style="text-align:center;font-size:9px;font-weight:bold;color:#0369a1;">SÍ</td>
        <td style="font-family:monospace;font-weight:bold;">${escapeHtmlSafe(row.codigo)}</td>
        <td>${escapeHtmlSafe(row.item)}</td>
        <td style="text-align:right;font-weight:bold;">${(Number(row.ns) || 0).toLocaleString()}</td>
        <td style="text-align:right;font-weight:bold;">${(Number(row.almacen) || 0).toLocaleString()}</td>
        <td style="text-align:right;">${(Number(row.salida) || 0).toLocaleString()}</td>
        <td style="text-align:right;">${(Number(row.nave7) || 0).toLocaleString()}</td>
        <td style="text-align:right;font-weight:bold;color:#047857;">${(Number(row.newsoft) || 0).toLocaleString()}</td>
        <td style="text-align:center;font-weight:bold;color:#047857;">0</td>
        <td style="text-align:center;font-family:monospace;font-weight:bold;">${escapeHtmlSafe(row.ubicacion)}</td>
        <td style="font-size:9.5px;">${escapeHtmlSafe(row.comentario)}</td>
      </tr>
    `
    )
    .join('');

  const previewWin = window.open('', '_blank', 'width=1200,height=820');
  if (!previewWin) return;

  previewWin.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Resumen Lote Cerrado CSV NewSoft - ${escapeHtmlSafe(alcanceLabel)}</title>
      <style>
        @page { size: letter landscape; margin: 10mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; padding: 12px; background: #ffffff; }
        .top-actions { display: flex; justify-content: space-between; align-items: center; background: #ecfdf5; border: 1.5px solid #10b981; padding: 8px 12px; border-radius: 8px; margin-bottom: 10px; }
        .btn-print { background: #0f172a; color: #ffffff; border: none; padding: 7px 14px; border-radius: 6px; font-weight: bold; font-size: 11px; cursor: pointer; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
        .title { font-size: 16px; font-weight: 900; text-transform: uppercase; margin: 0; }
        .subtitle { font-size: 11px; color: #4b5563; margin-top: 3px; }
        .badge-tab { font-size: 13px; font-weight: 900; border: 2px solid #111827; padding: 4px 12px; border-radius: 6px; background: #f3f4f6; text-align: right; }
        .summary { display: flex; flex-wrap: wrap; gap: 18px; font-size: 11px; margin-bottom: 10px; background: #f9fafb; padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 4px; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { background: #111827; color: #ffffff; text-transform: uppercase; font-size: 8.5px; padding: 5px 4px; border: 1px solid #111827; }
        td { border: 1px solid #9ca3af; padding: 4px; vertical-align: middle; }
        tr:nth-child(even) { background: #f9fafb; }
        @media print { .top-actions { display: none; } }
      </style>
    </head>
    <body>
      <div class="top-actions">
        <div style="font-size:12px;font-weight:bold;color:#065f46;">
          ✓ LOTE CERRADO Y EXPORTADO A NEWSOFT • Archivo: <span style="font-family:monospace;">${escapeHtmlSafe(fileName)}</span>
        </div>
        <button class="btn-print" onclick="window.focus(); window.print();">Imprimir Vista Previa</button>
      </div>

      <div class="header">
        <div>
          <h1 class="title">Boombah Workspace • Vista Previa de Lote Trabajado (NewSoft CSV)</h1>
          <div class="subtitle">Operador: <strong>${escapeHtmlSafe(usuario)}</strong> • ${escapeHtmlSafe(fechaHora)}</div>
        </div>
        <div class="badge-tab">
          ${escapeHtmlSafe(alcanceLabel.toUpperCase())}
          <div style="font-size:10px;color:#047857;margin-top:2px;">${closedRows.length} ARTÍCULOS CERRADOS</div>
        </div>
      </div>

      <div class="summary">
        <div><strong>Ítems Trabajados:</strong> ${closedRows.length.toLocaleString()}</div>
        <div><strong>Suma NetSuite:</strong> ${sumNs.toLocaleString()}</div>
        <div><strong>Suma Inv. (Col E):</strong> ${sumAlm.toLocaleString()}</div>
        <div><strong>Suma Salida (Col G):</strong> ${sumSal.toLocaleString()}</div>
        <div><strong>Suma Nave 7 (Col N):</strong> ${sumNav7.toLocaleString()}</div>
        <div><strong>Suma Bal. Newsoft (CSV):</strong> ${sumNewsoft.toLocaleString()}</div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:28px;">#</th>
            <th style="width:58px;">Estado</th>
            <th style="width:36px;">Dig.</th>
            <th style="width:76px;">Código</th>
            <th>Item NT/NS Descripción</th>
            <th style="width:50px;">NS</th>
            <th style="width:54px;">Inv. (E)</th>
            <th style="width:44px;">Sal.</th>
            <th style="width:44px;">Nav.7</th>
            <th style="width:62px;">Newsoft</th>
            <th style="width:48px;">Dif.</th>
            <th style="width:64px;">Ubicación</th>
            <th style="width:140px;">Comentarios</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </body>
    </html>
  `);
  previewWin.document.close();
}

interface NewsoftCsvBatchModalsProps {
  maxBatchSize: number;
  // 1. Modal de selección y confirmación obligatoria
  isSelectModalOpen: boolean;
  onCloseSelectModal: () => void;
  userActiveLotes: { id: string; lote: string; eligibleCount: number }[];
  availableLocations: { ubicacion: string; eligibleCount: number }[];
  currentPage: number;
  totalPages: number;
  pageSize: number;
  currentPageEligibleCount: number;
  onConfirmExecute: (choice: NewsoftCsvScopeChoice) => void;

  // 2. Modal de progreso bloqueante y aviso de ¡LISTO!
  progressState: {
    active: boolean;
    done: boolean;
    processed: number;
    total: number;
    closedCount: number;
    failedCount: number;
    alcanceLabel: string;
    fileName: string;
  } | null;
  onCloseProgressModal: () => void;

  // 3. Modal de incidencias / No cerrados
  failedItemsModal: NewsoftCsvFailedItem[] | null;
  onCloseFailedModal: () => void;
  onRetryFailedItems: (items: NewsoftCsvFailedItem[]) => void;

  // 4. Modal de historial de lotes cerrados
  isHistoryModalOpen: boolean;
  onCloseHistoryModal: () => void;
  closedBatches: NewsoftCsvClosedBatchLog[];
  onRedownloadBatchCsv: (batch: NewsoftCsvClosedBatchLog) => void;
  onReopenBatchWithPin: (batch: NewsoftCsvClosedBatchLog, pin: string) => Promise<boolean>;
  reopeningBatchId: string | null;
}

export const NewsoftCsvBatchModals: React.FC<NewsoftCsvBatchModalsProps> = ({
  maxBatchSize,
  isSelectModalOpen,
  onCloseSelectModal,
  userActiveLotes,
  availableLocations,
  currentPage,
  totalPages,
  pageSize,
  currentPageEligibleCount,
  onConfirmExecute,
  progressState,
  onCloseProgressModal,
  failedItemsModal,
  onCloseFailedModal,
  onRetryFailedItems,
  isHistoryModalOpen,
  onCloseHistoryModal,
  closedBatches,
  onRedownloadBatchCsv,
  onReopenBatchWithPin,
  reopeningBatchId,
}) => {
  const [selectedMode, setSelectedMode] = useState<'LOTE' | 'LOCATION' | 'PAGE'>('PAGE');
  const [selectedLoteIds, setSelectedLoteIds] = useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>('');
  const [stepConfirmed, setStepConfirmed] = useState<boolean>(false);

  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [reopenTargetBatch, setReopenTargetBatch] = useState<NewsoftCsvClosedBatchLog | null>(null);
  const [reopenPin, setReopenPin] = useState<string>('');
  const [reopenPinError, setReopenPinError] = useState<boolean>(false);

  const selectedLotesObjs =
    selectedLoteIds.length > 0
      ? userActiveLotes.filter((l) => selectedLoteIds.includes(l.id))
      : userActiveLotes.length > 0
      ? [userActiveLotes[0]]
      : [];

  const totalSelectedLotesCount = selectedLotesObjs.reduce(
    (acc, l) => acc + l.eligibleCount,
    0
  );

  const toggleLoteSelection = (id: string) => {
    setSelectedMode('LOTE');
    setStepConfirmed(false);
    setSelectedLoteIds((prev) => {
      const base = prev.length > 0 ? prev : userActiveLotes[0] ? [userActiveLotes[0].id] : [];
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });
  };

  const activeLocObj =
    availableLocations.find((u) => u.ubicacion === selectedLocation) ||
    availableLocations[0] ||
    null;

  const canProceedChoice =
    (selectedMode === 'LOTE' && selectedLotesObjs.length > 0 && totalSelectedLotesCount > 0) ||
    (selectedMode === 'LOCATION' && activeLocObj && activeLocObj.eligibleCount > 0) ||
    (selectedMode === 'PAGE' && currentPageEligibleCount > 0);

  const summaryChoiceText =
    selectedMode === 'LOTE' && selectedLotesObjs.length > 0
      ? selectedLotesObjs.length === 1
        ? `Tu Lote "${selectedLotesObjs[0].lote}" (${Math.min(
            totalSelectedLotesCount,
            maxBatchSize
          )} ítems)`
        : `Tus Lotes "${selectedLotesObjs.map((l) => l.lote).join(', ')}" (${Math.min(
            totalSelectedLotesCount,
            maxBatchSize
          )} ítems)`
      : selectedMode === 'LOCATION' && activeLocObj
      ? `Ubicación "${activeLocObj.ubicacion}" (${Math.min(
          activeLocObj.eligibleCount,
          maxBatchSize
        )} ítems)`
      : `Hoja / Página ${currentPage} de ${totalPages} (${Math.min(
          currentPageEligibleCount,
          maxBatchSize
        )} ítems)`;

  const handleOpenPreviewFromBatch = (batch: NewsoftCsvClosedBatchLog) => {
    const mappedRows: NewsoftCsvCandidateItem[] = batch.items.map((it) => ({
      rowNumber: it.rowNumber,
      codigo: it.codigo,
      item: it.item,
      ns: it.cantidad,
      almacen: it.cantidad,
      salida: 0,
      nave7: 0,
      newsoft: it.cantidad,
      dif: 0,
      ubicacion: it.ubicacion,
      comentario: '',
    }));
    openNewsoftBatchPreviewWindow({
      closedRows: mappedRows,
      usuario: batch.usuario,
      alcanceLabel: batch.alcanceLabel,
      fileName: batch.fileName,
    });
  };

  const handleTriggerConfirmed = () => {
    if (!canProceedChoice) return;
    setStepConfirmed(false);
    if (selectedMode === 'LOTE' && selectedLotesObjs.length > 0) {
      if (selectedLotesObjs.length === 1) {
        onConfirmExecute({
          type: 'ACTIVE_LOTE',
          loteId: selectedLotesObjs[0].id,
          loteLabel: selectedLotesObjs[0].lote,
        });
      } else {
        onConfirmExecute({
          type: 'ACTIVE_LOTES',
          loteIds: selectedLotesObjs.map((l) => l.id),
          loteLabels: selectedLotesObjs.map((l) => l.lote),
        });
      }
    } else if (selectedMode === 'LOCATION' && activeLocObj) {
      onConfirmExecute({
        type: 'LOCATION',
        ubicacion: activeLocObj.ubicacion,
      });
    } else {
      onConfirmExecute({ type: 'CURRENT_PAGE' });
    }
  };

  const latestMatchingBatch =
    progressState?.done && progressState.fileName
      ? closedBatches.find((b) => b.fileName === progressState.fileName) || closedBatches[0] || null
      : null;

  return (
    <>
      {/* 1. MODAL DE CONFIRMACIÓN OBLIGATORIA (LOTE(S) / UBICACIÓN / PÁGINA X DE Y) */}
      {isSelectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-emerald-400/50 rounded-2xl p-5 max-w-lg w-full space-y-4 shadow-[0_0_35px_rgba(16,185,129,0.25)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-emerald-300 font-black text-xs uppercase tracking-wider">
                <Download className="w-4 h-4" />
                <span>Confirmar Alcance para CSV NewSoft</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStepConfirmed(false);
                  onCloseSelectModal();
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Para evitar cruces entre operadores, elige explícitamente si vas a cerrar y descargar{' '}
              <strong className="text-white">uno o varios Lotes activos</strong>, una{' '}
              <strong className="text-white">Ubicación</strong> o la{' '}
              <strong className="text-white">Hoja / Página</strong> que estás viendo (máx.{' '}
              <strong>{maxBatchSize}</strong> con <strong>Diferencia = 0</strong>):
            </p>

            <div className="space-y-2.5 text-xs">
              {/* Opción A: Uno o varios Lotes Activos */}
              <div
                onClick={() => {
                  if (userActiveLotes.length > 0) {
                    setSelectedMode('LOTE');
                    setStepConfirmed(false);
                  }
                }}
                className={`p-3 rounded-xl border transition-all ${
                  userActiveLotes.length === 0
                    ? 'bg-[#0d1017]/50 border-white/5 opacity-45 cursor-not-allowed'
                    : selectedMode === 'LOTE'
                    ? 'bg-cyan-500/15 border-cyan-400 cursor-pointer'
                    : 'bg-[#0d1017] border-white/10 hover:border-white/25 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-white">
                    <input
                      type="radio"
                      checked={selectedMode === 'LOTE'}
                      disabled={userActiveLotes.length === 0}
                      onChange={() => setSelectedMode('LOTE')}
                      className="accent-cyan-400"
                    />
                    <Layers className="w-4 h-4 text-cyan-400" />
                    <span>1. Mis Lotes Activos (En Proceso)</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-mono font-black">
                    {Math.min(totalSelectedLotesCount, maxBatchSize)}
                  </span>
                </div>
                {userActiveLotes.length > 0 ? (
                  <div
                    className="mt-2 pl-6 space-y-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span>Marca uno o varios lotes para juntarlos en un solo CSV:</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMode('LOTE');
                            setStepConfirmed(false);
                            setSelectedLoteIds(userActiveLotes.map((l) => l.id));
                          }}
                          className="text-cyan-300 hover:underline font-bold cursor-pointer"
                        >
                          Sel. todos
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStepConfirmed(false);
                            setSelectedLoteIds([]);
                          }}
                          className="text-gray-400 hover:text-white font-bold cursor-pointer"
                        >
                          Limpiar
                        </button>
                      </div>
                    </div>
                    <div className="max-h-36 overflow-y-auto custom-scrollbar space-y-1 pr-1">
                      {userActiveLotes.map((l) => {
                        const isChecked = selectedLotesObjs.some((obj) => obj.id === l.id);
                        return (
                          <label
                            key={l.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                              isChecked
                                ? 'bg-cyan-500/20 border-cyan-400/60 text-white'
                                : 'bg-[#12161f] border-white/10 text-gray-300 hover:border-white/25'
                            }`}
                          >
                            <div className="flex items-center gap-2 font-bold">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleLoteSelection(l.id)}
                                className="w-3.5 h-3.5 accent-cyan-400 cursor-pointer"
                              />
                              <span className="font-mono">{l.lote}</span>
                            </div>
                            <span className="text-[11px] font-mono text-emerald-300 font-bold">
                              {l.eligibleCount} elegibles
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-500 pl-6 mt-1">
                    No tienes ningún lote tomado arriba en "Lotes en Proceso".
                  </p>
                )}
              </div>

              {/* Opción B: Por Ubicación */}
              <div
                onClick={() => {
                  if (availableLocations.length > 0) {
                    setSelectedMode('LOCATION');
                    setStepConfirmed(false);
                  }
                }}
                className={`p-3 rounded-xl border transition-all ${
                  availableLocations.length === 0
                    ? 'bg-[#0d1017]/50 border-white/5 opacity-45 cursor-not-allowed'
                    : selectedMode === 'LOCATION'
                    ? 'bg-amber-500/15 border-amber-400 cursor-pointer'
                    : 'bg-[#0d1017] border-white/10 hover:border-white/25 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-white">
                    <input
                      type="radio"
                      checked={selectedMode === 'LOCATION'}
                      disabled={availableLocations.length === 0}
                      onChange={() => setSelectedMode('LOCATION')}
                      className="accent-amber-400"
                    />
                    <MapPin className="w-4 h-4 text-amber-400" />
                    <span>2. Por Ubicación Específica</span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-black">
                    {activeLocObj ? Math.min(activeLocObj.eligibleCount, maxBatchSize) : 0}
                  </span>
                </div>
                {availableLocations.length > 0 && (
                  <div className="mt-2 pl-6">
                    <select
                      value={activeLocObj?.ubicacion || ''}
                      onChange={(e) => {
                        setSelectedLocation(e.target.value);
                        setSelectedMode('LOCATION');
                        setStepConfirmed(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#12161f] border border-white/15 text-xs text-white font-mono font-bold outline-none"
                    >
                      {availableLocations.map((u) => (
                        <option key={u.ubicacion} value={u.ubicacion}>
                          {u.ubicacion} ({u.eligibleCount} ítems Dif = 0)
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Opción C: Hoja / Página Actual (ej. 1 de 50, 2 de 50) */}
              <div
                onClick={() => {
                  if (currentPageEligibleCount > 0) {
                    setSelectedMode('PAGE');
                    setStepConfirmed(false);
                  }
                }}
                className={`p-3 rounded-xl border transition-all ${
                  currentPageEligibleCount === 0
                    ? 'bg-[#0d1017]/50 border-white/5 opacity-45 cursor-not-allowed'
                    : selectedMode === 'PAGE'
                    ? 'bg-emerald-500/15 border-emerald-400 cursor-pointer'
                    : 'bg-[#0d1017] border-white/10 hover:border-white/25 cursor-pointer'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-white">
                    <input
                      type="radio"
                      checked={selectedMode === 'PAGE'}
                      disabled={currentPageEligibleCount === 0}
                      onChange={() => setSelectedMode('PAGE')}
                      className="accent-emerald-400"
                    />
                    <FileText className="w-4 h-4 text-emerald-400" />
                    <span>
                      3. Hoja / Página que estás viendo (Pág. {currentPage} de {totalPages} •{' '}
                      {pageSize} por pág.)
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-black">
                    {Math.min(currentPageEligibleCount, maxBatchSize)}
                  </span>
                </div>
              </div>
            </div>

            {/* Casilla de confirmación obligatoria antes de ejecutar */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={stepConfirmed}
                onChange={(e) => setStepConfirmed(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-emerald-400 shrink-0"
              />
              <span>
                Confirmo que deseo cerrar con candado y descargar el CSV de:{' '}
                <strong className="text-white">{summaryChoiceText}</strong>.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setStepConfirmed(false);
                  onCloseSelectModal();
                }}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!canProceedChoice || !stepConfirmed}
                onClick={handleTriggerConfirmed}
                className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cerrar y Descargar CSV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. MODAL DE PROGRESO BLOQUEANTE Y AVISO DE ¡LISTO! */}
      {progressState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
          <div className="bg-[#12161f] border-2 border-emerald-400/60 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-[0_0_50px_rgba(16,185,129,0.35)] text-center">
            {!progressState.done ? (
              <>
                <RefreshCw className="w-10 h-10 text-emerald-400 animate-spin mx-auto" />
                <h3 className="text-base font-black uppercase text-white">
                  Cerrando Lote en Google Sheets...
                </h3>
                <p className="text-xs text-amber-300 font-bold">
                  Por favor espera y no realices otras acciones hasta que salga el aviso de LISTO.
                </p>
                <div className="w-full bg-[#0d1017] rounded-full h-3 border border-white/15 overflow-hidden">
                  <div
                    className="bg-emerald-400 h-full transition-all duration-300"
                    style={{
                      width: `${
                        progressState.total > 0
                          ? Math.round((progressState.processed / progressState.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <div className="text-xs font-mono text-gray-300">
                  Procesados: <strong>{progressState.processed}</strong> de{' '}
                  <strong>{progressState.total}</strong> ({progressState.alcanceLabel})
                </div>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
                <div className="inline-block px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black text-xs uppercase tracking-wider">
                  ¡LISTO! PROCESO COMPLETADO
                </div>
                <h3 className="text-base font-black text-white">
                  Se cerraron {progressState.closedCount} artículo(s) y se descargó el CSV
                </h3>
                {progressState.fileName && (
                  <p className="text-xs font-mono text-cyan-300 bg-[#0d1017] px-3 py-1.5 rounded-lg border border-white/10">
                    Archivo: {progressState.fileName}
                  </p>
                )}
                {progressState.failedCount > 0 && (
                  <p className="text-xs text-rose-300 font-bold">
                    ⚠ {progressState.failedCount} artículo(s) no se cerraron y fueron excluidos del CSV.
                  </p>
                )}
                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                  {latestMatchingBatch && (
                    <button
                      type="button"
                      onClick={() => handleOpenPreviewFromBatch(latestMatchingBatch)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black border border-cyan-400/50 font-black text-xs cursor-pointer transition-all"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Vista Previa / Imprimir</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onCloseProgressModal}
                    className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. MODAL DE INCIDENCIAS / ARTÍCULOS NO CERRADOS */}
      {failedItemsModal && failedItemsModal.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-rose-500/50 rounded-2xl p-5 max-w-2xl w-full max-h-[82vh] flex flex-col space-y-4 shadow-[0_0_35px_rgba(244,63,94,0.3)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-rose-300 font-black text-xs uppercase">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <span>
                  Artículos NO Cerrados ({failedItemsModal.length}) — Excluidos del CSV
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseFailedModal}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300">
              Estos artículos <strong>no se incluyeron en el CSV descargado</strong> porque no se
              pudieron cerrar en Google Sheets (o ya habían sido cerrados por otro usuario):
            </p>

            <div className="overflow-auto flex-1 custom-scrollbar border border-white/10 rounded-xl">
              <table className="w-full text-left text-xs border-collapse font-mono">
                <thead className="sticky top-0 bg-[#0d1017] text-[10px] text-gray-400 uppercase">
                  <tr className="border-b border-white/10">
                    <th className="py-2 px-3">Fila</th>
                    <th className="py-2 px-3">Código</th>
                    <th className="py-2 px-3 font-sans">Descripción</th>
                    <th className="py-2 px-3">Ubi.</th>
                    <th className="py-2 px-3 text-right">Cant.</th>
                    <th className="py-2 px-3 font-sans">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {failedItemsModal.map((f) => (
                    <tr key={`${f.rowNumber}_${f.codigo}`} className="hover:bg-white/5">
                      <td className="py-2 px-3 text-gray-400">#{f.rowNumber}</td>
                      <td className="py-2 px-3 font-black text-amber-300">{f.codigo}</td>
                      <td className="py-2 px-3 font-sans text-white">{f.item}</td>
                      <td className="py-2 px-3 text-gray-300">{f.ubicacion}</td>
                      <td className="py-2 px-3 text-right text-cyan-300 font-bold">{f.cantidad}</td>
                      <td className="py-2 px-3 font-sans text-rose-300 text-[11px]">{f.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={onCloseFailedModal}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cerrar Aviso
              </button>
              <button
                type="button"
                onClick={() => onRetryFailedItems(failedItemsModal)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reintentar Cerrar Fallidos</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODAL DE HISTORIAL DE LOTES CERRADOS POR CSV */}
      {isHistoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-cyan-500/40 rounded-2xl p-5 max-w-4xl w-full max-h-[86vh] flex flex-col space-y-4 shadow-[0_0_40px_rgba(0,242,254,0.25)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-[#00f2fe] font-black text-xs uppercase">
                <History className="w-4 h-4" />
                <span>Historial de Lotes Cerrados por CSV ({closedBatches.length})</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReopenTargetBatch(null);
                  setReopenPin('');
                  onCloseHistoryModal();
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reopenTargetBatch && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/45 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-rose-200">
                  Reabrir los <strong>{reopenTargetBatch.totalItems}</strong> artículos del lote{' '}
                  <strong className="font-mono text-white">{reopenTargetBatch.fileName}</strong>:
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    maxLength={6}
                    placeholder="PIN 030621"
                    value={reopenPin}
                    onChange={(e) => {
                      setReopenPin(e.target.value);
                      setReopenPinError(false);
                    }}
                    className="w-28 px-2.5 py-1 text-center font-mono text-white bg-[#0d1017] border border-rose-400/50 rounded-lg outline-none"
                    autoFocus
                  />
                  {reopenPinError && <span className="text-rose-400 font-bold">PIN inválido</span>}
                  <button
                    type="button"
                    disabled={reopeningBatchId === reopenTargetBatch.id}
                    onClick={async () => {
                      const ok = await onReopenBatchWithPin(reopenTargetBatch, reopenPin);
                      if (ok) {
                        setReopenTargetBatch(null);
                        setReopenPin('');
                        setReopenPinError(false);
                      } else {
                        setReopenPinError(true);
                      }
                    }}
                    className="px-3.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-black cursor-pointer disabled:opacity-50"
                  >
                    {reopeningBatchId === reopenTargetBatch.id ? 'Abriendo...' : 'Confirmar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReopenTargetBatch(null);
                      setReopenPin('');
                      setReopenPinError(false);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-white/15 text-gray-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-auto flex-1 custom-scrollbar space-y-2.5 pr-1">
              {closedBatches.length === 0 ? (
                <div className="py-16 text-center text-xs text-gray-500">
                  Aún no se han registrado lotes cerrados por CSV en este historial.
                </div>
              ) : (
                closedBatches.map((batch) => {
                  const isExpanded = expandedBatchId === batch.id;
                  return (
                    <div
                      key={batch.id}
                      className="rounded-xl border border-white/10 bg-[#0d1017] p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-black text-emerald-300">
                              {batch.fileName}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white/10 text-white font-mono text-[10px] font-bold">
                              {batch.totalItems} ítems • {batch.totalCantidad.toLocaleString()} uds
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-400">
                            Usuario: <strong className="text-cyan-300">{batch.usuario}</strong> •{' '}
                            {batch.fechaHora} • Alcance: <strong>{batch.alcanceLabel}</strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedBatchId(isExpanded ? null : batch.id)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-[11px] font-bold cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>Ocultar códigos</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Ver códigos ({batch.totalItems})</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenPreviewFromBatch(batch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black border border-cyan-500/40 text-[11px] font-black cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Imprimir</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onRedownloadBatchCsv(batch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 text-[11px] font-black cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Re-descargar CSV</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setReopenTargetBatch(batch);
                              setReopenPin('');
                              setReopenPinError(false);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-[11px] font-black cursor-pointer"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Reabrir Lote</span>
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-white/10 max-h-48 overflow-y-auto custom-scrollbar">
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 text-[11px] font-mono">
                            {batch.items.map((it) => (
                              <div
                                key={`${batch.id}_${it.rowNumber}_${it.codigo}`}
                                className="px-2 py-1 rounded bg-[#12161f] border border-white/5 flex items-center justify-between gap-2"
                              >
                                <span className="text-amber-300 font-bold truncate">
                                  {it.codigo} ({it.ubicacion})
                                </span>
                                <span className="text-emerald-300 font-black shrink-0">
                                  {it.cantidad}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setReopenTargetBatch(null);
                  setReopenPin('');
                  onCloseHistoryModal();
                }}
                className="px-4 py-1.5 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white cursor-pointer"
              >
                Cerrar Historial
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
