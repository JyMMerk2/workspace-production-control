import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Database,
  Upload,
  ChevronDown,
  RefreshCw,
  X,
  AlertTriangle,
  Printer,
  CheckCircle2,
  RotateCcw,
  EyeOff,
  PlusCircle,
  Replace,
  HelpCircle,
  History,
  KeyRound,
  ShieldCheck,
  Lock,
  Undo2,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import XLSX from 'xlsx-js-style';
import { CUADRE_F_APPS_SCRIPT_URL } from './cuadreF/cuadreFTypes';
import { CUADRE_M_APPS_SCRIPT_URL } from './cuadreM/cuadreMTypes';
import { logInventoryBulkUploadActivity } from '../utils/productionActivityTracker';
import { supabase } from '../data/supabaseClient';

export interface MasterSheetMeta {
  name: string;
  gid: number;
  rowCount: number;
}

interface ProgresoReportItem {
  csvRow?: number;
  codigo: string;
  item: string;
  qty: string | number;
  oldQty?: string | number;
  bins?: string;
  sheetRow?: number;
  reason?: string;
  rawLine?: string;
  isSameQtyDuplicate?: boolean;
}

interface ProgresoUploadReport {
  sheetName: string;
  initialStatus: 'UNCHECKED' | 'VALIDATED';
  duplicateAction?: 'ADD' | 'REPLACE' | 'IGNORE';
  addedItems: ProgresoReportItem[];
  updatedItems: ProgresoReportItem[];
  failedItems: ProgresoReportItem[];
  timestamp: string;
}

interface NetSuiteDuplicateRow {
  fila: number;
  codigo: string;
  item: string;
  nsActual: number;
  almActual: number;
  salActual: number;
  nav7Actual: number;
  ubicacion: string;
  validado: boolean;
  candado: boolean;
  digitado: boolean;
  comentario: string;
}

interface NetSuiteDuplicateGroup {
  key: string;
  itemNetSuite: string;
  qtyNetSuite: number;
  filas: NetSuiteDuplicateRow[];
}

interface NetSuiteSyncSummary {
  success: boolean;
  dryRun: boolean;
  backupName?: string;
  totalEnReporte: number;
  sinCambios: number;
  soloColDActualizados: number;
  movidosAActualizados: number;
  soloEnNetSuite: number;
  noEncontrados: number;
  duplicadosDetectados?: NetSuiteDuplicateGroup[];
  muestraSoloEnNetSuite?: { name: string; qty: number }[];
  muestraNoEncontrados?: { fila: number; codigo: string; item: string; ns: number }[];
  message?: string;
  error?: string;
}

interface NetSuiteValidationRow {
  codigoComponente: string;
  itemNetSuite: string;
  descripcion: string;
  qtyNetSuite: number;
  qtyProgreso: number;
  diferencia: number;
  ubicacion: string;
  reglaMatch: string;
  estado: string;
  estadoEnApp?: string;
}

interface NetSuiteValidationResult {
  success: boolean;
  readOnly: boolean;
  totalEnNetSuite: number;
  totalEnProgreso: number;
  counts: {
    soloEnNetSuite: number;
    soloEnProgreso: number;
    coincidenConDif: number;
    coincidenOk: number;
    enCero: number;
  };
  soloEnNetSuite: NetSuiteValidationRow[];
  soloEnProgreso: NetSuiteValidationRow[];
  coincidenConDif: NetSuiteValidationRow[];
  coincidenOk: NetSuiteValidationRow[];
  enCero: NetSuiteValidationRow[];
  message?: string;
  error?: string;
}

interface InventoryBackupItem {
  name: string;
  label: string;
  rowCount: number;
  lastRow: number;
}

type DuplicateQtyPolicy = 'ASK' | 'ADD' | 'REPLACE';

const INVENTORY_PROGRESO_SHEET = 'PROGRESO (Inventario Nave 6)';
const INVENTORY_NETSUITE_SYNC_SHEET = 'ACTUALIZAR QTY NETSUITE (PROGRESO)';
const INVENTORY_VALIDATE_OPTION = 'VALIDAR';
const MASTER_PIN = '030621';
const NETSUITE_SYNC_LOCK_ID = 'global_nave6_netsuite_sync_lock';

const FIXED_MASTER_SHEET_NAMES: string[] = [
  'PO_NS FullDye & Apparel',
  'PO_NS Mochilas',
  'DATABASE DE CONTRATOS',
  'CAPTURA',
  'BDSIZES',
  'MASTER',
  'CustomizationQueue2Results',
  'META',
  INVENTORY_PROGRESO_SHEET,
  INVENTORY_NETSUITE_SYNC_SHEET,
  INVENTORY_VALIDATE_OPTION,
];

const SHEETS_CACHE_KEY = 'boombah_master_sheets_counts_v1';
const ROWS_PER_BATCH = 4500;

function isInventoryProgresoSheet(sheetName: string): boolean {
  const upper = (sheetName || '').trim().toUpperCase();
  return upper === INVENTORY_PROGRESO_SHEET.toUpperCase() || upper === 'PROGRESO';
}

function isInventoryNetSuiteSyncSheet(sheetName: string): boolean {
  const upper = (sheetName || '').trim().toUpperCase();
  return upper === INVENTORY_NETSUITE_SYNC_SHEET.toUpperCase();
}

function isInventoryValidateOption(sheetName: string): boolean {
  return (sheetName || '').trim().toUpperCase() === INVENTORY_VALIDATE_OPTION;
}

function isPoNsOrCapturaSheet(sheetName: string): boolean {
  const upper = (sheetName || '').trim().toUpperCase();
  return (
    upper === 'PO_NS FULLDYE & APPAREL' ||
    upper === 'PO_NS MOCHILAS' ||
    upper === 'CAPTURA'
  );
}

function downloadValidationExcel(result: NetSuiteValidationResult, sourceFileName: string) {
  const headers = [
    'Código Componente',
    'Código / Ítem NetSuite',
    'Descripción',
    'Qty NetSuite',
    'Qty PROGRESO',
    'Diferencia',
    'Ubicación',
    'Regla de Match',
    'ESTADO',
    'ESTADO EN APP',
  ];

  const headerStyle = {
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 },
    fill: { fgColor: { rgb: '1F2937' } },
    alignment: { vertical: 'center', horizontal: 'left' },
  };

  const statusStyles: Record<string, any> = {
    stRed: {
      font: { bold: true, color: { rgb: '7F1D1D' } },
      fill: { fgColor: { rgb: 'FECACA' } },
    },
    stOrange: {
      font: { bold: true, color: { rgb: '7C2D12' } },
      fill: { fgColor: { rgb: 'FED7AA' } },
    },
    stYellow: {
      font: { bold: true, color: { rgb: '713F12' } },
      fill: { fgColor: { rgb: 'FEF08A' } },
    },
    stGreen: {
      font: { bold: true, color: { rgb: '14532D' } },
      fill: { fgColor: { rgb: 'BBF7D0' } },
    },
    stGray: {
      font: { bold: true, color: { rgb: '334155' } },
      fill: { fgColor: { rgb: 'E2E8F0' } },
    },
  };

  const wb = XLSX.utils.book_new();

  // 1. Pestaña RESUMEN
  const resumenData = [
    ['Categoría', 'Cantidad de Ítems', 'Color Columna ESTADO'],
    ['Total en Reporte NetSuite', result.totalEnNetSuite, '—'],
    ['Total en PROGRESO', result.totalEnProgreso, '—'],
    ['SOLO_EN_NETSUITE', result.counts.soloEnNetSuite, 'Rojo / Rosado'],
    ['SOLO_EN_PROGRESO', result.counts.soloEnProgreso, 'Naranja / Ámbar'],
    ['COINCIDEN_CON_DIF', result.counts.coincidenConDif, 'Amarillo'],
    ['COINCIDEN_OK', result.counts.coincidenOk, 'Verde'],
    ['EN_CERO', result.counts.enCero, 'Gris'],
  ];
  const wsResumen = XLSX.utils.aoa_to_sheet(resumenData);

  for (let c = 0; c < 3; c++) {
    const cellRef = XLSX.utils.encode_cell({ r: 0, c });
    if (wsResumen[cellRef]) wsResumen[cellRef].s = headerStyle;
  }

  const resumenColors: Record<number, string> = {
    3: 'stRed',
    4: 'stOrange',
    5: 'stYellow',
    6: 'stGreen',
    7: 'stGray',
  };
  Object.entries(resumenColors).forEach(([rowIdx, styleKey]) => {
    const cellRef = XLSX.utils.encode_cell({ r: Number(rowIdx), c: 2 });
    if (wsResumen[cellRef]) wsResumen[cellRef].s = statusStyles[styleKey];
  });

  XLSX.utils.book_append_sheet(wb, wsResumen, 'RESUMEN');

  // Helper para crear cada pestaña de detalle (color únicamente en la columna ESTADO)
  const addDetailSheet = (
    sheetName: string,
    rows: NetSuiteValidationRow[],
    statusStyleKey: string
  ) => {
    const data = [
      headers,
      ...rows.map((r) => [
        r.codigoComponente || '',
        r.itemNetSuite || '',
        r.descripcion || '',
        Number(r.qtyNetSuite) || 0,
        Number(r.qtyProgreso) || 0,
        Number(r.diferencia) || 0,
        r.ubicacion || '-',
        r.reglaMatch || '',
        r.estado || '',
        r.estadoEnApp || '',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);

    for (let c = 0; c < headers.length; c++) {
      const hdrRef = XLSX.utils.encode_cell({ r: 0, c });
      if (ws[hdrRef]) ws[hdrRef].s = headerStyle;
    }

    for (let r = 1; r <= rows.length; r++) {
      const stRef = XLSX.utils.encode_cell({ r, c: 8 });
      if (ws[stRef]) ws[stRef].s = statusStyles[statusStyleKey];
    }

    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  };

  addDetailSheet('SOLO_EN_NETSUITE', result.soloEnNetSuite, 'stRed');
  addDetailSheet('SOLO_EN_PROGRESO', result.soloEnProgreso, 'stOrange');
  addDetailSheet('COINCIDEN_CON_DIF', result.coincidenConDif, 'stYellow');
  addDetailSheet('COINCIDEN_OK', result.coincidenOk, 'stGreen');
  addDetailSheet('EN_CERO', result.enCero, 'stGray');

  const baseName = (sourceFileName || 'NetSuite').replace(/\.[^.]+$/, '');
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `VALIDACION_${baseName}_${stamp}.xlsx`);
}

async function setInventorySyncLock(active: boolean, userLabel: string, message?: string) {
  try {
    if (!supabase) return;
    await supabase.from('boombah_announcements').upsert({
      id: NETSUITE_SYNC_LOCK_ID,
      message: active
        ? message ||
          `Actualización de cantidades de NetSuite en proceso por ${userLabel}. Edición pausada temporalmente...`
        : 'Sin bloqueo activo',
      active,
      priority: active ? 'URGENTE' : 'AVISO',
      updated_by: userLabel,
      updated_at: new Date().toISOString(),
    });
  } catch {}
}

async function syncMasterTablesToOperationalBooks(uploadedSheet: string): Promise<void> {
  const upper = (uploadedSheet || '').trim().toUpperCase();
  const targets: string[] = [];

  if (upper === 'PO_NS FULLDYE & APPAREL') {
    targets.push(CUADRE_F_APPS_SCRIPT_URL);
  } else if (upper === 'PO_NS MOCHILAS') {
    targets.push(CUADRE_M_APPS_SCRIPT_URL);
  } else if (upper === 'CAPTURA') {
    targets.push(CUADRE_F_APPS_SCRIPT_URL, CUADRE_M_APPS_SCRIPT_URL);
  }

  if (targets.length === 0) return;

  await Promise.allSettled(
    targets.map((url) =>
      fetch(`${url}?action=SYNC_MASTER_TABLES`, {
        method: 'GET',
        cache: 'no-store',
      })
    )
  );
}

function buildOrderedSheetsList(
  prioritySheet?: string,
  fetchedSheets?: MasterSheetMeta[]
): MasterSheetMeta[] {
  const byName = new Map<string, MasterSheetMeta>();

  try {
    const raw = localStorage.getItem(SHEETS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && item.name) byName.set(item.name, item);
        }
      }
    }
  } catch {}

  if (Array.isArray(fetchedSheets)) {
    for (const item of fetchedSheets) {
      if (item && item.name) byName.set(item.name, item);
    }
  }

  const orderedNames = prioritySheet
    ? [prioritySheet, ...FIXED_MASTER_SHEET_NAMES.filter((n) => n !== prioritySheet)]
    : [...FIXED_MASTER_SHEET_NAMES];

  if (Array.isArray(fetchedSheets)) {
    for (const item of fetchedSheets) {
      if (
        item &&
        item.name &&
        !item.name.startsWith('_') &&
        !item.name.startsWith('BACKUP_PROGRESO_') &&
        !orderedNames.includes(item.name)
      ) {
        orderedNames.push(item.name);
      }
    }
  }

  return orderedNames.map((name) => {
    const existing = byName.get(name);
    return existing || { name, gid: 0, rowCount: 0 };
  });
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

function extractLogicalCsvRecords(csvText: string): string[] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rawLines = clean.split(/\r\n|\n|\r/);
  const records: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (line.trim() === '') continue;

    const quoteCount = (line.match(/"/g) || []).length;
    if (quoteCount % 2 !== 0) {
      records.push(line.replace(/"/g, ''));
    } else {
      records.push(line);
    }
  }
  return records;
}

function splitRecordsIntoSafeBatches(records: string[]): string[] {
  if (records.length === 0) return [];
  if (records.length <= ROWS_PER_BATCH) return [records.join('\n')];

  const batches: string[] = [];
  for (let i = 0; i < records.length; i += ROWS_PER_BATCH) {
    batches.push(records.slice(i, i + ROWS_PER_BATCH).join('\n'));
  }
  return batches;
}

function printNetSuiteSyncSummary(summary: NetSuiteSyncSummary, fileName: string) {
  const win = window.open('', '_blank', 'width=920,height=700');
  if (!win) return;
  const esc = (s: any) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const soloRows = (summary.muestraSoloEnNetSuite || [])
    .map(
      (it, i) =>
        `<tr><td>${i + 1}</td><td><b>${esc(it.name)}</b></td><td style="text-align:right">${esc(it.qty)}</td></tr>`
    )
    .join('');

  const missingRows = (summary.muestraNoEncontrados || [])
    .map(
      (it, i) =>
        `<tr><td>${i + 1}</td><td>${esc(it.fila)}</td><td>${esc(it.codigo)}</td><td>${esc(it.item)}</td><td style="text-align:right">${esc(it.ns)}</td></tr>`
    )
    .join('');

  win.document.write(`
    <!doctype html>
    <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>Resumen Actualización NetSuite - PROGRESO</title>
      <style>
        body { font-family: Arial, sans-serif; color: #111; margin: 24px; font-size: 12px; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        .meta { color: #555; margin-bottom: 16px; }
        .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
        .card { border: 1px solid #ccc; border-radius: 6px; padding: 10px; }
        .num { font-size: 20px; font-weight: bold; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 16px; }
        th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
        th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; }
        @media print { .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align:right;margin-bottom:10px;">
        <button onclick="window.print()" style="padding:8px 16px;font-weight:bold;cursor:pointer;">Imprimir / Guardar PDF</button>
      </div>
      <h1>Resumen de Actualización Qty NetSuite — PROGRESO</h1>
      <div class="meta">
        Archivo: ${esc(fileName || 'NetSuite Report')} • Modo: ${summary.dryRun ? 'SIMULACIÓN (PREVIA)' : 'APLICADO EN SHEETS'}
        ${summary.backupName ? ` • Backup: <b>${esc(summary.backupName)}</b>` : ''}
      </div>
      <div class="grid">
        <div class="card"><div>Total en Reporte</div><div class="num">${summary.totalEnReporte}</div></div>
        <div class="card"><div>Sin Cambios</div><div class="num">${summary.sinCambios}</div></div>
        <div class="card"><div>Solo Col D (Cuadran)</div><div class="num">${summary.soloColDActualizados}</div></div>
        <div class="card"><div>Movidos a Actualizadas</div><div class="num">${summary.movidosAActualizados}</div></div>
        <div class="card"><div>Nuevos (Solo en NetSuite)</div><div class="num">${summary.soloEnNetSuite}</div></div>
        <div class="card"><div>No Encontrados en Reporte</div><div class="num">${summary.noEncontrados}</div></div>
      </div>
      ${
        soloRows
          ? `<h3>Muestra Solo en NetSuite</h3><table><thead><tr><th>#</th><th>Name</th><th>Location On Hand</th></tr></thead><tbody>${soloRows}</tbody></table>`
          : ''
      }
      ${
        missingRows
          ? `<h3>Muestra No Encontrados en NetSuite (hoja NO_ENCONTRADOS)</h3><table><thead><tr><th>#</th><th>Fila</th><th>Código</th><th>Item</th><th>NS Actual</th></tr></thead><tbody>${missingRows}</tbody></table>`
          : ''
      }
    </body>
    </html>
  `);
  win.document.close();
}

function printProgresoReport(report: ProgresoUploadReport) {
  const win = window.open('', '_blank', 'width=960,height=720');
  if (!win) return;

  const esc = (s: any) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const addedRowsHtml = report.addedItems
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${esc(it.sheetRow ?? '-')}</td>
        <td><b>${esc(it.codigo)}</b></td>
        <td>${esc(it.item)}</td>
        <td style="text-align:right">${esc(it.qty)}</td>
        <td>${esc(it.bins || '-')}</td>
      </tr>`
    )
    .join('');

  const updatedRowsHtml = report.updatedItems
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${esc(it.sheetRow ?? '-')}</td>
        <td><b>${esc(it.codigo)}</b></td>
        <td>${esc(it.item)}</td>
        <td style="text-align:right">${esc(it.oldQty ?? '-')} → <b>${esc(it.qty)}</b></td>
        <td>${esc(it.bins || '-')}</td>
      </tr>`
    )
    .join('');

  const failedRowsHtml = report.failedItems
    .map(
      (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${esc(it.csvRow ?? '-')}</td>
        <td><b>${esc(it.codigo || '(vacío)')}</b></td>
        <td>${esc(it.item || '(vacío)')}</td>
        <td style="text-align:right">${esc(it.qty ?? '')}</td>
        <td style="color:#b91c1c;font-weight:bold">${esc(it.reason || 'Error desconocido')}</td>
      </tr>`
    )
    .join('');

  const actionLabel =
    report.duplicateAction === 'ADD'
      ? 'Sumar cantidad'
      : report.duplicateAction === 'REPLACE'
      ? 'Reemplazar cantidad'
      : report.duplicateAction === 'IGNORE'
      ? 'Ignorar duplicados'
      : 'Por defecto';

  win.document.write(`
    <!doctype html>
    <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>Reporte de Carga - Inventario PROGRESO</title>
      <style>
        body { font-family: Arial, sans-serif; color: #111; margin: 24px; font-size: 12px; }
        h1 { font-size: 18px; margin: 0 0 4px; }
        .meta { color: #555; margin-bottom: 16px; }
        .summary { display: flex; gap: 16px; margin-bottom: 20px; }
        .card { border: 1px solid #ccc; border-radius: 6px; padding: 10px 16px; min-width: 140px; }
        .card.ok { border-color: #10b981; background: #ecfdf5; }
        .card.upd { border-color: #06b6d4; background: #ecfeff; }
        .card.err { border-color: #ef4444; background: #fef2f2; }
        .num { font-size: 20px; font-weight: bold; }
        h2 { font-size: 14px; margin: 18px 0 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
        th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
        th { background: #f3f4f6; font-size: 11px; text-transform: uppercase; }
        @media print { .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="no-print" style="text-align:right;margin-bottom:10px;">
        <button onclick="window.print()" style="padding:8px 16px;font-weight:bold;cursor:pointer;">Imprimir / Guardar PDF</button>
      </div>
      <h1>Reporte de Carga a Inventario (PROGRESO)</h1>
      <div class="meta">
        Fecha: ${esc(report.timestamp)} • Estado inicial: ${
    report.initialStatus === 'VALIDATED'
      ? 'Con VALIDADO marcado (TRUE)'
      : '3 casillas por marcar (FALSE)'
  } • Duplicados: ${esc(actionLabel)}
      </div>
      <div class="summary">
        <div class="card ok"><div>Cargados OK</div><div class="num">${report.addedItems.length}</div></div>
        <div class="card upd"><div>Cantidades Actualizadas</div><div class="num">${report.updatedItems.length}</div></div>
        <div class="card err"><div>Con Error / Omitidos</div><div class="num">${report.failedItems.length}</div></div>
      </div>

      ${
        report.updatedItems.length > 0
          ? `<h2>Cantidades Actualizadas (${report.updatedItems.length})</h2>
             <table>
               <thead><tr><th>#</th><th>Fila Sheet</th><th>INTERNAL</th><th>ITEM</th><th>Antes → Ahora</th><th>BINS</th></tr></thead>
               <tbody>${updatedRowsHtml}</tbody>
             </table>`
          : ''
      }

      ${
        report.failedItems.length > 0
          ? `<h2>Ítems con Error / Omitidos (${report.failedItems.length})</h2>
             <table>
               <thead><tr><th>#</th><th>Fila CSV</th><th>INTERNAL</th><th>ITEM</th><th>QTY</th><th>Motivo</th></tr></thead>
               <tbody>${failedRowsHtml}</tbody>
             </table>`
          : ''
      }

      ${
        report.addedItems.length > 0
          ? `<h2>Ítems Cargados Correctamente (${report.addedItems.length})</h2>
             <table>
               <thead><tr><th>#</th><th>Fila Sheet</th><th>INTERNAL</th><th>ITEM</th><th>QTY</th><th>BINS</th></tr></thead>
               <tbody>${addedRowsHtml}</tbody>
             </table>`
          : ''
      }
    </body>
    </html>
  `);
  win.document.close();
}

interface MasterDbCsvDropdownProps {
  appsScriptUrl: string;
  defaultPrioritySheet?: string;
  onSelectSheet: (sheetName: string) => void;
  compact?: boolean;
  iconOnly?: boolean;
}

export const MasterDbCsvDropdown: React.FC<MasterDbCsvDropdownProps> = ({
  appsScriptUrl,
  defaultPrioritySheet,
  onSelectSheet,
  compact = false,
  iconOnly = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheetsList, setSheetsList] = useState<MasterSheetMeta[]>(() =>
    buildOrderedSheetsList(defaultPrioritySheet)
  );
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(ev.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const fetchSheets = useCallback(async () => {
    setLoadingSheets(true);
    try {
      const url = `${appsScriptUrl}?action=GET_SHEETS_LIST`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.sheets) && data.sheets.length > 0) {
          try {
            localStorage.setItem(SHEETS_CACHE_KEY, JSON.stringify(data.sheets));
          } catch {}
          setSheetsList(buildOrderedSheetsList(defaultPrioritySheet, data.sheets));
        }
      }
    } catch {} finally {
      setLoadingSheets(false);
    }
  }, [appsScriptUrl, defaultPrioritySheet]);

  return (
    <div className="relative" ref={dropdownRef}>
      {iconOnly ? (
        <button
          type="button"
          title="Actualizar Base de Datos Maestra / Validar o Agregar ítems a Inventario"
          onClick={() => {
            const next = !isOpen;
            setIsOpen(next);
            if (next) fetchSheets();
          }}
          className="inline-flex items-center justify-center p-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/45 transition-all cursor-pointer"
        >
          <Database className="w-3.5 h-3.5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            const next = !isOpen;
            setIsOpen(next);
            if (next) fetchSheets();
          }}
          className={`inline-flex items-center gap-1.5 px-3 ${
            compact ? 'py-1.5' : 'py-2'
          } rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-400/50 font-black text-xs transition-all cursor-pointer shadow-[0_0_12px_rgba(16,185,129,0.2)]`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Actualizar Base de Datos</span>
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      )}

      {isOpen && (
        <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 mt-1.5 sm:w-72 rounded-2xl bg-[#12161f] border border-emerald-400/40 shadow-2xl z-50 p-2 space-y-1 text-left">
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase text-emerald-300 border-b border-white/10 flex items-center justify-between">
            <span>Subir CSV / Validar</span>
            {loadingSheets && <RefreshCw className="w-3 h-3 animate-spin" />}
          </div>
          <div className="max-h-60 overflow-y-auto custom-scrollbar space-y-0.5">
            {sheetsList.map((sh) => (
              <button
                key={sh.name}
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onSelectSheet(sh.name);
                }}
                className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-emerald-500/15 text-xs text-gray-200 hover:text-emerald-300 flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="font-bold truncate">{sh.name}</span>
                <span className="text-[10px] font-mono text-gray-400 ml-2 shrink-0">
                  {isInventoryValidateOption(sh.name)
                    ? 'VAL'
                    : isInventoryNetSuiteSyncSheet(sh.name)
                    ? 'SYNC'
                    : sh.rowCount > 0
                    ? `${sh.rowCount} filas`
                    : 'CSV'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

interface MasterDbCsvModalProps {
  isOpen: boolean;
  initialSheet: string;
  appsScriptUrl: string;
  onClose: () => void;
  onUploadSuccess: (uploadedSheet: string, message: string) => void;
  onUploadError: (errorMessage: string) => void;
}

export const MasterDbCsvModal: React.FC<MasterDbCsvModalProps> = ({
  isOpen,
  initialSheet,
  appsScriptUrl,
  onClose,
  onUploadSuccess,
  onUploadError,
}) => {
  const [sheetsList, setSheetsList] = useState<MasterSheetMeta[]>(() =>
    buildOrderedSheetsList(initialSheet)
  );
  const [targetSheet, setTargetSheet] = useState<string>(initialSheet || 'PO_NS FullDye & Apparel');
  const [uploadMode, setUploadMode] = useState<'REPLACE' | 'APPEND'>('REPLACE');
  const [inventoryInitialStatus, setInventoryInitialStatus] = useState<'UNCHECKED' | 'VALIDATED'>('UNCHECKED');
  const [duplicateQtyPolicy, setDuplicateQtyPolicy] = useState<DuplicateQtyPolicy>('ASK');
  const [showDuplicateConfirmModal, setShowDuplicateConfirmModal] = useState<boolean>(false);
  const [pendingUploadRecords, setPendingUploadRecords] = useState<string[] | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [parsedRecords, setParsedRecords] = useState<string[]>([]);
  const [previewLines, setPreviewLines] = useState<string[]>([]);
  const [confirmSmallContractsOverride, setConfirmSmallContractsOverride] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [uploadReport, setUploadReport] = useState<ProgresoUploadReport | null>(null);
  const [reportTab, setReportTab] = useState<'FAILED' | 'UPDATED' | 'ADDED'>('FAILED');

  // === Estados para DESHACER (Undo) la última carga en PROGRESO ===
  const [showUndoConfirmModal, setShowUndoConfirmModal] = useState<boolean>(false);
  const [undoingUpload, setUndoingUpload] = useState<boolean>(false);

  // === Estados para ACTUALIZAR QTY NETSUITE + RESTAURAR BACKUP ===
  const [nsSummary, setNsSummary] = useState<NetSuiteSyncSummary | null>(null);
  const [selectedRowsByKey, setSelectedRowsByKey] = useState<Record<string, number>>({});
  const [validationResult, setValidationResult] = useState<NetSuiteValidationResult | null>(null);
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState<boolean>(false);
  const [backupsList, setBackupsList] = useState<InventoryBackupItem[]>([]);
  const [loadingBackups, setLoadingBackups] = useState<boolean>(false);
  const [selectedBackupName, setSelectedBackupName] = useState<string>('');
  const [restorePinInput, setRestorePinInput] = useState<string>('');
  const [restorePinError, setRestorePinError] = useState<boolean>(false);
  const [restoringBackup, setRestoringBackup] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const activeUserLabel = (
    sessionStorage.getItem('authenticated_user') ||
    localStorage.getItem('authenticated_user') ||
    'OPERADOR'
  )
    .trim()
    .toUpperCase();

  useEffect(() => {
    if (!isOpen) return;
    const nextSheet = initialSheet || 'PO_NS FullDye & Apparel';
    setTargetSheet(nextSheet);
    setUploadMode(isInventoryProgresoSheet(nextSheet) ? 'APPEND' : 'REPLACE');
    setInventoryInitialStatus('UNCHECKED');
    setDuplicateQtyPolicy('ASK');
    setShowDuplicateConfirmModal(false);
    setPendingUploadRecords(null);
    setSheetsList(buildOrderedSheetsList(initialSheet));
    setFileName('');
    setParsedRecords([]);
    setPreviewLines([]);
    setConfirmSmallContractsOverride(false);
    setProgressText('');
    setUploadReport(null);
    setShowUndoConfirmModal(false);
    setUndoingUpload(false);
    setNsSummary(null);
    setSelectedRowsByKey({});
    setValidationResult(null);
    setIsRestoreModalOpen(false);
    setRestorePinInput('');
    setRestorePinError(false);

    (async () => {
      try {
        const res = await fetch(`${appsScriptUrl}?action=GET_SHEETS_LIST`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && Array.isArray(data.sheets) && data.sheets.length > 0) {
            try {
              localStorage.setItem(SHEETS_CACHE_KEY, JSON.stringify(data.sheets));
            } catch {}
            setSheetsList(buildOrderedSheetsList(initialSheet, data.sheets));
          }
        }
      } catch {}
    })();
  }, [isOpen, initialSheet, appsScriptUrl]);

  useEffect(() => {
    setConfirmSmallContractsOverride(false);
  }, [targetSheet, uploadMode, parsedRecords]);

  const handleOpenRestoreBackups = async () => {
    setIsRestoreModalOpen(true);
    setSelectedBackupName('');
    setRestorePinInput('');
    setRestorePinError(false);
    setLoadingBackups(true);
    try {
      const res = await fetch(`${appsScriptUrl}?action=GET_INVENTARIO_BACKUPS`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.backups)) {
          setBackupsList(data.backups);
          if (data.backups.length > 0) setSelectedBackupName(data.backups[0].name);
        }
      }
    } catch {} finally {
      setLoadingBackups(false);
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (restorePinInput.trim() !== MASTER_PIN || !selectedBackupName) {
      setRestorePinError(true);
      return;
    }
    setRestoringBackup(true);
    setRestorePinError(false);
    try {
      await setInventorySyncLock(
        true,
        activeUserLabel,
        `Restaurando versión de seguridad (${selectedBackupName}) en PROGRESO...`
      );
      const res = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'RESTORE_INVENTARIO_BACKUP',
          backupName: selectedBackupName,
        }),
      });
      const data = await res.json();
      if (data && data.success) {
        setIsRestoreModalOpen(false);
        onClose();
        onUploadSuccess(
          INVENTORY_NETSUITE_SYNC_SHEET,
          data.message || `PROGRESO restaurado desde ${selectedBackupName}.`
        );
      } else {
        onUploadError(data?.error || 'No se pudo restaurar el backup seleccionado.');
      }
    } catch (err: any) {
      onUploadError('Error al restaurar backup: ' + (err.message || String(err)));
    } finally {
      await setInventorySyncLock(false, activeUserLabel);
      setRestoringBackup(false);
    }
  };

  const handleConfirmUndoUpload = async () => {
    if (!uploadReport || undoingUpload) return;

    const rowsToDelete = uploadReport.addedItems
      .map((it) => Number(it.sheetRow))
      .filter((n) => Number.isFinite(n) && n >= 2);

    const qtyToRestore = uploadReport.updatedItems
      .filter((it) => it.sheetRow && it.oldQty !== undefined && it.oldQty !== '')
      .map((it) => ({
        sheetRow: Number(it.sheetRow),
        codigo: it.codigo,
        oldQty: Number(it.oldQty) || 0,
      }));

    if (rowsToDelete.length === 0 && qtyToRestore.length === 0) {
      setShowUndoConfirmModal(false);
      onUploadError('No hay filas registradas con número de fila en este reporte para deshacer.');
      return;
    }

    setUndoingUpload(true);
    try {
      const res = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'UNDO_PROGRESO_UPLOAD',
          sheetName: 'PROGRESO',
          rowsToDelete,
          qtyToRestore,
          usuario: activeUserLabel,
        }),
      });
      const data = await res.json();
      if (data && data.success) {
        setShowUndoConfirmModal(false);
        setUploadReport(null);
        onClose();
        onUploadSuccess(
          INVENTORY_PROGRESO_SHEET,
          data.message ||
            `Carga deshecha: ${rowsToDelete.length} filas eliminadas y ${qtyToRestore.length} cantidades restauradas.`
        );
      } else {
        onUploadError(data?.error || 'No se pudo deshacer la carga en PROGRESO.');
      }
    } catch (err: any) {
      onUploadError('Error al deshacer carga: ' + (err.message || String(err)));
    } finally {
      setUndoingUpload(false);
    }
  };

  const handleRunValidationOnly = async () => {
    if (parsedRecords.length === 0 || uploading) return;
    setUploading(true);
    setValidationResult(null);
    setProgressText('Validando en solo lectura contra PROGRESO...');

    try {
      const { encoded, isGzip } = await compressCsvForUpload(parsedRecords.join('\n'));
      const res = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'VALIDAR_NETSUITE_INVENTARIO',
          gzip: isGzip,
          data: encoded,
        }),
      });
      const data = (await res.json()) as NetSuiteValidationResult;
      if (data && data.success) {
        setValidationResult(data);
      } else {
        onUploadError(data?.error || 'No se pudo completar la validación.');
      }
    } catch (err: any) {
      onUploadError('Error de conexión al validar: ' + (err.message || String(err)));
    } finally {
      setUploading(false);
      setProgressText('');
    }
  };

  const handleRunNetSuiteSync = async (dryRun: boolean) => {
    if (parsedRecords.length === 0 || uploading) return;
    setUploading(true);
    setProgressText(
      dryRun
        ? 'Simulando cruce contra PROGRESO (sin modificar datos)...'
        : 'Creando backup automático y actualizando PROGRESO...'
    );

    try {
      if (!dryRun) {
        await setInventorySyncLock(true, activeUserLabel);
      }
      const { encoded, isGzip } = await compressCsvForUpload(parsedRecords.join('\n'));
      const res = await fetch(appsScriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'SYNC_NETSUITE_INVENTARIO',
          gzip: isGzip,
          data: encoded,
          dryRun,
          usuario: activeUserLabel,
          selectedRowsByKey: dryRun ? {} : selectedRowsByKey,
        }),
      });
      const data = (await res.json()) as NetSuiteSyncSummary;
      if (data && data.success) {
        setNsSummary(data);
        if (dryRun) {
          const initialSelection: Record<string, number> = {};
          if (Array.isArray(data.duplicadosDetectados)) {
            for (const grp of data.duplicadosDetectados) {
              if (grp && grp.key && Array.isArray(grp.filas) && grp.filas.length > 0) {
                initialSelection[grp.key] = grp.filas[0].fila;
              }
            }
          }
          setSelectedRowsByKey(initialSelection);
        } else {
          onUploadSuccess(
            INVENTORY_NETSUITE_SYNC_SHEET,
            data.message ||
              `Actualización NetSuite aplicada. Movidos a Actualizadas: ${data.movidosAActualizados}, Nuevos: ${data.soloEnNetSuite}.`
          );
        }
      } else {
        onUploadError(data?.error || 'Error al procesar el archivo de NetSuite.');
      }
    } catch (err: any) {
      onUploadError('Error de conexión con Apps Script: ' + (err.message || String(err)));
    } finally {
      if (!dryRun) {
        await setInventorySyncLock(false, activeUserLabel);
      }
      setUploading(false);
      setProgressText('');
    }
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setNsSummary(null);
    setSelectedRowsByKey({});
    setValidationResult(null);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const buffer = ev.target?.result;
      if (!(buffer instanceof ArrayBuffer)) return;
      let decoded = new TextDecoder('utf-8').decode(buffer);
      if (decoded.includes('\uFFFD')) {
        decoded = new TextDecoder('windows-1252').decode(buffer);
      }
      const records = extractLogicalCsvRecords(decoded);
      setParsedRecords(records);
      setPreviewLines(records.slice(0, 6).map((l) => l.trim()));
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const pollBatchStatus = async (uploadId: string): Promise<any> => {
    const url = `${appsScriptUrl}?action=UPLOAD_CSV_STATUS&uploadId=${encodeURIComponent(uploadId)}`;
    for (let attempt = 0; attempt < 200; attempt++) {
      await new Promise((r) => setTimeout(r, 600));
      try {
        const res = await fetch(url);
        if (res.ok) {
          const st = await res.json();
          if (st && !st.pending) return st;
        }
      } catch {}
    }
    return null;
  };

  const sendPayloadAndAwaitCommit = async (
    actionName: 'UPLOAD_CSV_NATIVE' | 'UPLOAD_CSV_BATCH',
    encoded: string,
    isGzip: boolean,
    batchMode: 'REPLACE' | 'APPEND',
    clearExisting: boolean,
    label: string,
    rowsDoneSoFar: number,
    duplicateAction: 'ADD' | 'REPLACE' | 'IGNORE' = 'REPLACE'
  ): Promise<any> => {
    const isProgreso = isInventoryProgresoSheet(targetSheet);
    // Un solo uploadId estable por lote para evitar que un reintento duplique el procesamiento
    const stableUploadId = `csv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    // No reintentar automáticamente si es PROGRESO con acción ADD (Sumar), para no sumar 2x o 3x
    const maxAttempts = isProgreso && duplicateAction === 'ADD' ? 1 : 3;

    for (let retry = 1; retry <= maxAttempts; retry++) {
      setProgressText(
        retry === 1
          ? `${label} • ${clearExisting ? 'Limpiando y escribiendo' : 'Escribiendo'} en ${targetSheet}${
              rowsDoneSoFar > 0 ? ` (${rowsDoneSoFar.toLocaleString()} filas listas)` : ''
            }...`
          : `${label} • Reintento ${retry}/${maxAttempts}...`
      );

      await fetch(appsScriptUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: actionName,
          uploadId: stableUploadId,
          sheetName: isProgreso ? 'PROGRESO' : targetSheet,
          mode: isProgreso ? 'APPEND' : batchMode,
          clearExisting: isProgreso ? false : clearExisting,
          preserveHeaderRow: targetSheet.toUpperCase() === 'CAPTURA',
          copyFormatAndFormulas: isProgreso,
          initialStatus: isProgreso ? inventoryInitialStatus : undefined,
          updateDuplicateQty: isProgreso && duplicateAction !== 'IGNORE',
          duplicateQtyAction: isProgreso ? duplicateAction : undefined,
          gzip: isGzip,
          data: encoded,
        }),
      });

      const polled = await pollBatchStatus(stableUploadId);
      if (polled && polled.success) {
        return polled;
      }
      if (polled && polled.error && polled.error.indexOf('20000000') !== -1) {
        throw new Error(polled.error);
      }
      if (retry === maxAttempts) {
        throw new Error(
          polled?.error ||
            (isProgreso && duplicateAction === 'ADD'
              ? `No se recibió confirmación en ${label}. Por seguridad no se reintentó para evitar sumar cantidades duplicadas; revisa PROGRESO antes de volver a subir.`
              : `Tiempo de espera agotado en ${label}. Intenta nuevamente.`)
        );
      }
      await new Promise((r) => setTimeout(r, 900));
    }
    return { rowsUploaded: 0 };
  };

  const runUpload = async (
    recordsToUpload: string[],
    duplicateAction: 'ADD' | 'REPLACE' | 'IGNORE' = 'REPLACE'
  ) => {
    if (!targetSheet || recordsToUpload.length === 0 || uploading) return;
    setUploading(true);
    setProgressText('Preparando lotes seguros...');

    try {
      const isProgreso = isInventoryProgresoSheet(targetSheet);
      const effectiveMode: 'REPLACE' | 'APPEND' = isProgreso ? 'APPEND' : uploadMode;
      const rowBatches = splitRecordsIntoSafeBatches(recordsToUpload);
      let totalRowsWritten = 0;
      const allAddedItems: ProgresoReportItem[] = [];
      const allUpdatedItems: ProgresoReportItem[] = [];
      const allFailedItems: ProgresoReportItem[] = [];

      for (let bIdx = 0; bIdx < rowBatches.length; bIdx++) {
        const batchMode = bIdx === 0 ? effectiveMode : 'APPEND';
        const clearExisting = bIdx === 0 && batchMode === 'REPLACE';
        const batchLabel =
          rowBatches.length > 1 ? `Lote ${bIdx + 1}/${rowBatches.length}` : 'Lote 1/1';
        setProgressText(`${batchLabel} • Comprimiendo...`);
        const { encoded, isGzip } = await compressCsvForUpload(rowBatches[bIdx]);
        const result = await sendPayloadAndAwaitCommit(
          'UPLOAD_CSV_BATCH',
          encoded,
          isGzip,
          batchMode,
          clearExisting,
          batchLabel,
          totalRowsWritten,
          duplicateAction
        );
        totalRowsWritten += Number(result?.rowsUploaded) || 0;
        if (isProgreso) {
          if (Array.isArray(result?.addedItems)) {
            allAddedItems.push(...result.addedItems);
          }
          if (Array.isArray(result?.updatedItems)) {
            allUpdatedItems.push(...result.updatedItems);
          }
          if (Array.isArray(result?.failedItems)) {
            allFailedItems.push(...result.failedItems);
          }
        }
      }

      const uploadedSheet = targetSheet;
      if (isPoNsOrCapturaSheet(uploadedSheet)) {
        setProgressText('Sincronizando hojas operativas (Cuadre F y M)...');
        await syncMasterTablesToOperationalBooks(uploadedSheet);
      }

      setParsedRecords([]);
      setFileName('');
      setPreviewLines([]);
      setConfirmSmallContractsOverride(false);
      setProgressText('');

      if (isProgreso) {
        const addedCount = allAddedItems.length || totalRowsWritten;
        const updatedCount = allUpdatedItems.length;
        if (addedCount > 0 || updatedCount > 0) {
          const totalPieces =
            allAddedItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0) +
            allUpdatedItems.reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
          const sampleCodes = [...allAddedItems, ...allUpdatedItems]
            .slice(0, 5)
            .map((it) => it.codigo)
            .filter(Boolean);

          try {
            await logInventoryBulkUploadActivity({
              addedCount: addedCount + updatedCount,
              totalPieces,
              initialStatus: inventoryInitialStatus,
              sampleCodes,
              failedCount: allFailedItems.length,
            });
          } catch {}
        }

        const report: ProgresoUploadReport = {
          sheetName: 'PROGRESO',
          initialStatus: inventoryInitialStatus,
          duplicateAction,
          addedItems: allAddedItems,
          updatedItems: allUpdatedItems,
          failedItems: allFailedItems,
          timestamp: new Date().toLocaleString(),
        };
        setUploadReport(report);
        if (allFailedItems.length > 0) {
          setReportTab('FAILED');
        } else if (allUpdatedItems.length > 0) {
          setReportTab('UPDATED');
        } else {
          setReportTab('ADDED');
        }
        const actionDesc =
          duplicateAction === 'ADD'
            ? 'sumadas'
            : duplicateAction === 'IGNORE'
            ? 'ignoradas'
            : 'actualizadas';
        onUploadSuccess(
          uploadedSheet,
          `Carga a 'PROGRESO' finalizada: ${totalRowsWritten.toLocaleString()} agregados${
            updatedCount > 0 ? `, ${updatedCount} cantidades ${actionDesc}` : ''
          }${
            allFailedItems.length > 0 ? `, ${allFailedItems.length} con error/omitidos` : ''
          }.`
        );
      } else {
        onClose();
        onUploadSuccess(
          uploadedSheet,
          `Pestaña '${uploadedSheet}' actualizada correctamente con ${totalRowsWritten.toLocaleString()} filas en DB Maestra.`
        );
      }
    } catch (err: any) {
      onUploadError('Error al subir CSV: ' + (err.message || String(err)));
    } finally {
      setUploading(false);
      setProgressText('');
    }
  };

  const handleConfirmUpload = () => {
    if (isInventoryValidateOption(targetSheet)) {
      handleRunValidationOnly();
      return;
    }
    if (isInventoryNetSuiteSyncSheet(targetSheet)) {
      handleRunNetSuiteSync(true);
      return;
    }
    const isProgreso = isInventoryProgresoSheet(targetSheet);
    if (isProgreso && duplicateQtyPolicy === 'ASK') {
      setPendingUploadRecords(parsedRecords);
      setShowDuplicateConfirmModal(true);
      return;
    }
    runUpload(
      parsedRecords,
      isProgreso ? (duplicateQtyPolicy === 'ADD' ? 'ADD' : 'REPLACE') : 'REPLACE'
    );
  };

  const handleConfirmDuplicateAction = (action: 'ADD' | 'REPLACE' | 'IGNORE') => {
    const records = pendingUploadRecords || parsedRecords;
    setShowDuplicateConfirmModal(false);
    setPendingUploadRecords(null);
    runUpload(records, action);
  };

  const handleRetryFailed = () => {
    if (!uploadReport || uploadReport.failedItems.length === 0) return;
    const retryLines = uploadReport.failedItems.map((it) =>
      it.rawLine
        ? it.rawLine
        : [it.codigo, it.item, it.qty, it.bins || ''].join(',')
    );
    setUploadReport(null);
    setParsedRecords(retryLines);
    setPreviewLines(retryLines.slice(0, 6));
    setFileName(`reintento_${retryLines.length}_filas.csv`);
    if (duplicateQtyPolicy === 'ASK') {
      setPendingUploadRecords(retryLines);
      setShowDuplicateConfirmModal(true);
    } else {
      runUpload(retryLines, duplicateQtyPolicy === 'ADD' ? 'ADD' : 'REPLACE');
    }
  };

  const handleIgnoreItem = (targetIdx: number) => {
    setUploadReport((prev) => {
      if (!prev) return prev;
      const nextFailed = prev.failedItems.filter((_, idx) => idx !== targetIdx);
      return { ...prev, failedItems: nextFailed };
    });
  };

  const handleIgnoreAllSameQty = () => {
    setUploadReport((prev) => {
      if (!prev) return prev;
      const nextFailed = prev.failedItems.filter(
        (it) =>
          !it.isSameQtyDuplicate &&
          !(it.reason || '').toUpperCase().includes('MISMA CANTIDAD')
      );
      return { ...prev, failedItems: nextFailed };
    });
  };

  if (!isOpen) return null;

  const isProgreso = isInventoryProgresoSheet(targetSheet);
  const isNetSuiteSync = isInventoryNetSuiteSyncSheet(targetSheet);
  const isValidateOnly = isInventoryValidateOption(targetSheet);
  const isCaptura = targetSheet.toUpperCase() === 'CAPTURA';
  const isPoNsSheet =
    targetSheet.toUpperCase() === 'PO_NS FULLDYE & APPAREL' ||
    targetSheet.toUpperCase() === 'PO_NS MOCHILAS';
  const isContractsTarget = targetSheet.toUpperCase() === 'DATABASE DE CONTRATOS';
  const headerUpper = (parsedRecords[0] || '').toUpperCase();
  const looksLikePoNsFile =
    headerUpper.includes('CANTIDAD_ACUMULADA') || headerUpper.includes('CANTIDAD_SORTEADA');
  const isSuspiciousContractsReplace =
    isContractsTarget &&
    uploadMode === 'REPLACE' &&
    parsedRecords.length > 0 &&
    (parsedRecords.length < 1000 || looksLikePoNsFile);

  // Vista de reporte post-carga para PROGRESO
  if (uploadReport) {
    const activeRows =
      reportTab === 'FAILED'
        ? uploadReport.failedItems
        : reportTab === 'UPDATED'
        ? uploadReport.updatedItems
        : uploadReport.addedItems;
    const sameQtyCount = uploadReport.failedItems.filter(
      (it) =>
        it.isSameQtyDuplicate ||
        (it.reason || '').toUpperCase().includes('MISMA CANTIDAD')
    ).length;
    const canUndoCount =
      uploadReport.addedItems.filter((it) => Number(it.sheetRow) >= 2).length +
      uploadReport.updatedItems.filter((it) => Number(it.sheetRow) >= 2 && it.oldQty !== undefined).length;

    return (
      <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
        <div className="bg-[#12161f] border border-emerald-400/50 rounded-2xl w-full max-w-3xl p-6 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="text-xs font-black uppercase text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> Reporte de Carga — PROGRESO (Inventario Nave 6)
            </span>
            <button
              type="button"
              onClick={() => {
                setUploadReport(null);
                onClose();
              }}
              className="text-gray-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <button
              type="button"
              onClick={() => setReportTab('ADDED')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                reportTab === 'ADDED'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                  : 'bg-[#0d1017] border-white/10 text-gray-400'
              }`}
            >
              <div className="text-[10px] font-black uppercase">Cargados correctamente</div>
              <div className="text-2xl font-black text-white">
                {uploadReport.addedItems.length.toLocaleString()}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setReportTab('UPDATED')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                reportTab === 'UPDATED'
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-[#0d1017] border-white/10 text-gray-400'
              }`}
            >
              <div className="text-[10px] font-black uppercase">Cantidades actualizadas</div>
              <div className="text-2xl font-black text-white">
                {uploadReport.updatedItems.length.toLocaleString()}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setReportTab('FAILED')}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                reportTab === 'FAILED'
                  ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                  : 'bg-[#0d1017] border-white/10 text-gray-400'
              }`}
            >
              <div className="text-[10px] font-black uppercase">Con error / Omitidos</div>
              <div className="text-2xl font-black text-white">
                {uploadReport.failedItems.length.toLocaleString()}
              </div>
            </button>
          </div>

          <div className="bg-[#0d1017] border border-white/10 rounded-xl overflow-hidden max-h-64 overflow-y-auto custom-scrollbar">
            {activeRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400">
                {reportTab === 'FAILED'
                  ? 'No hubo errores ni ítems omitidos.'
                  : reportTab === 'UPDATED'
                  ? 'No se actualizaron cantidades en ítems existentes.'
                  : 'No se registraron ítems nuevos en el detalle.'}
              </div>
            ) : (
              <table className="w-full text-[11px] text-left">
                <thead className="bg-white/5 text-gray-300 sticky top-0">
                  <tr>
                    <th className="px-2.5 py-2">{reportTab === 'FAILED' ? 'Fila CSV' : 'Fila'}</th>
                    <th className="px-2.5 py-2">INTERNAL</th>
                    <th className="px-2.5 py-2">ITEM</th>
                    <th className="px-2.5 py-2 text-right">
                      {reportTab === 'UPDATED' ? 'Antes → Ahora' : 'QTY'}
                    </th>
                    <th className="px-2.5 py-2">
                      {reportTab === 'FAILED' ? 'Motivo' : 'BINS'}
                    </th>
                    {reportTab === 'FAILED' && (
                      <th className="px-2.5 py-2 text-right">Acción</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {activeRows.map((it, idx) => {
                    const isSameQty =
                      it.isSameQtyDuplicate ||
                      (it.reason || '').toUpperCase().includes('MISMA CANTIDAD');
                    return (
                      <tr key={idx} className="hover:bg-white/5">
                        <td className="px-2.5 py-1.5 font-mono text-gray-400">
                          {reportTab === 'FAILED' ? it.csvRow ?? '-' : it.sheetRow ?? '-'}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono font-bold text-white">
                          {it.codigo || '(vacío)'}
                        </td>
                        <td className="px-2.5 py-1.5 text-gray-200 truncate max-w-[180px]">
                          {it.item || '(vacío)'}
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-right text-gray-200">
                          {reportTab === 'UPDATED'
                            ? `${it.oldQty ?? '-'} → ${it.qty}`
                            : it.qty ?? ''}
                        </td>
                        <td
                          className={`px-2.5 py-1.5 ${
                            reportTab === 'FAILED'
                              ? 'text-rose-300 font-bold'
                              : reportTab === 'UPDATED'
                              ? 'text-cyan-300'
                              : 'text-gray-300'
                          }`}
                        >
                          {reportTab === 'FAILED' ? it.reason || 'Error' : it.bins || '-'}
                        </td>
                        {reportTab === 'FAILED' && (
                          <td className="px-2.5 py-1.5 text-right">
                            {isSameQty ? (
                              <button
                                type="button"
                                onClick={() => handleIgnoreItem(idx)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-gray-200 text-[10px] font-bold cursor-pointer"
                              >
                                <EyeOff className="w-3 h-3" />
                                Ignorar
                              </button>
                            ) : (
                              <span className="text-[10px] text-gray-500">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => printProgresoReport(uploadReport)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-black cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Reporte</span>
              </button>

              {canUndoCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowUndoConfirmModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-black cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Deshacer carga ({canUndoCount})</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sameQtyCount > 0 && (
                <button
                  type="button"
                  onClick={handleIgnoreAllSameQty}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/15 text-gray-200 text-xs font-black cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Ignorar iguales ({sameQtyCount})</span>
                </button>
              )}
              {uploadReport.failedItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleRetryFailed}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reintentar fallidos ({uploadReport.failedItems.length})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setUploadReport(null);
                  onClose();
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>

        {/* Modal de confirmación para Deshacer la última carga */}
        {showUndoConfirmModal && (
          <div className="fixed inset-0 z-[10080] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="bg-[#12161f] border border-rose-400/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-black uppercase text-rose-300 flex items-center gap-2">
                  <Undo2 className="w-4 h-4" /> ¿Deshacer esta carga en PROGRESO?
                </span>
                <button
                  type="button"
                  disabled={undoingUpload}
                  onClick={() => setShowUndoConfirmModal(false)}
                  className="text-gray-400 hover:text-white cursor-pointer disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-gray-300 leading-relaxed">
                Se intentará revertir lo que acaba de subir este reporte en{' '}
                <strong>PROGRESO</strong>:
                <br />• Filas nuevas a eliminar:{' '}
                <strong className="text-rose-300">
                  {uploadReport.addedItems.filter((it) => Number(it.sheetRow) >= 2).length}
                </strong>
                <br />• Cantidades a restaurar a su valor anterior:{' '}
                <strong className="text-cyan-300">
                  {uploadReport.updatedItems.filter((it) => Number(it.sheetRow) >= 2 && it.oldQty !== undefined).length}
                </strong>
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  disabled={undoingUpload}
                  onClick={() => setShowUndoConfirmModal(false)}
                  className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer disabled:opacity-40"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={undoingUpload}
                  onClick={handleConfirmUndoUpload}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-black text-xs cursor-pointer disabled:opacity-40"
                >
                  <Undo2 className={`w-3.5 h-3.5 ${undoingUpload ? 'animate-spin' : ''}`} />
                  <span>{undoingUpload ? 'Deshaciendo...' : 'Sí, deshacer ahora'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#12161f] border border-emerald-400/50 rounded-2xl w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto custom-scrollbar">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="text-xs font-black uppercase text-emerald-300 flex items-center gap-2">
            {isValidateOnly ? (
              <>
                <FileSpreadsheet className="w-4 h-4 text-sky-400" />
                Validar NetSuite vs PROGRESO (Solo Lectura)
              </>
            ) : (
              <>
                <Database className="w-4 h-4" />
                {isNetSuiteSync
                  ? 'Actualizar Qty NetSuite (PROGRESO)'
                  : isProgreso
                  ? 'Agregar Nuevos Ítems a Inventario (PROGRESO)'
                  : 'Actualizar Pestaña en BOOMBAH_DB_MAESTRA_PRODUCCION'}
              </>
            )}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
1. Pestaña destino / Acción
            </label>
            <select
              value={targetSheet}
              onChange={(e) => {
                const next = e.target.value;
                setTargetSheet(next);
                setNsSummary(null);
                setSelectedRowsByKey({});
                setValidationResult(null);
                if (isInventoryProgresoSheet(next)) {
                  setUploadMode('APPEND');
                  setInventoryInitialStatus('UNCHECKED');
                  setDuplicateQtyPolicy('ASK');
                } else if (isPoNsOrCapturaSheet(next)) {
                  setUploadMode('REPLACE');
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none focus:border-emerald-400"
            >
              {sheetsList.map((sh) => (
                <option key={sh.name} value={sh.name}>
                  {isInventoryValidateOption(sh.name)
                    ? 'VALIDAR (Solo Lectura — NetSuite vs PROGRESO)'
                    : `${sh.name}${
                        sh.rowCount > 0 && !isInventoryNetSuiteSyncSheet(sh.name)
                          ? ` (${sh.rowCount} filas actuales)`
                          : ''
                      }`}
                </option>
              ))}
            </select>
          </div>

          {isValidateOnly ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 text-[11px] space-y-1.5 text-sky-100">
                <div className="font-black uppercase text-sky-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" /> Validación Sin Modificar PROGRESO
                </div>
                <p className="text-[10px] text-gray-300 leading-relaxed">
- Usa las mismas reglas de lectura (exacto, sin 1ra/2da letra y tras <b>:</b>).<br />
- No sube ni modifica nada en Google Sheets.<br />
- Te genera un Excel (.xlsx) con 6 pestañas (<b>RESUMEN</b>, <b>SOLO_EN_NETSUITE</b>, <b>SOLO_EN_PROGRESO</b>, <b>COINCIDEN_CON_DIF</b>, <b>COINCIDEN_OK</b> y <b>EN_CERO</b>) con color solo en la columna <b>ESTADO</b>.
                </p>
              </div>

              {validationResult && (
                <div className="p-3 rounded-xl bg-[#0d1017] border border-sky-400/40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase text-sky-300">
                      Resumen de Validación
                    </span>
                    <span className="text-[10px] font-mono text-gray-400">
                      NS: {validationResult.totalEnNetSuite} • PROG: {validationResult.totalEnProgreso}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-400/30">
                      <div className="text-rose-300 font-bold">Solo NetSuite</div>
                      <div className="text-sm font-black text-white">
                        {validationResult.counts.soloEnNetSuite.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-orange-500/15 border border-orange-400/30">
                      <div className="text-orange-300 font-bold">Solo PROGRESO</div>
                      <div className="text-sm font-black text-white">
                        {validationResult.counts.soloEnProgreso.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-400/30">
                      <div className="text-amber-300 font-bold">Con Diferencia</div>
                      <div className="text-sm font-black text-white">
                        {validationResult.counts.coincidenConDif.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30">
                      <div className="text-emerald-300 font-bold">Coinciden OK</div>
                      <div className="text-sm font-black text-white">
                        {validationResult.counts.coincidenOk.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-white/5 border border-white/15 col-span-2">
                      <div className="text-gray-300 font-bold">En Cero (pestaña aparte)</div>
                      <div className="text-sm font-black text-white">
                        {validationResult.counts.enCero.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : isNetSuiteSync ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/35 text-[11px] space-y-1.5 text-cyan-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black uppercase text-cyan-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" /> Actualización Segura + Backup Automático
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenRestoreBackups}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-400/50 text-[10px] font-black cursor-pointer"
                  >
                    <History className="w-3 h-3" />
                    Restaurar Versión
                  </button>
                </div>
                <p className="text-[10px] text-gray-300 leading-relaxed">
- Cruza <b>Name</b> (exacto, sin 1ra/2da letra o tras <b>:</b>) y suma duplicados.<br />
- Actualiza <b>Col D (NetSuite)</b> y ajusta <b>Col E</b> manteniendo <b>G</b> y <b>N</b> intactas para cuadrar con Dif 0.<br />
- Nuevos van a <b>Solo en NetSuite</b> (Validados y abiertos) y faltantes a <b>[SOLO EN PROGRESO]</b>.<br />
- Bloquea temporalmente la edición solo en <b>Inventario</b> mientras guarda.
                </p>
              </div>

              {nsSummary && (
                <div className="p-3 rounded-xl bg-[#0d1017] border border-emerald-400/40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase text-emerald-300">
                      {nsSummary.dryRun ? 'Vista Previa (Simulación)' : '¡Actualización Aplicada!'}
                    </span>
                    <button
                      type="button"
                      onClick={() => printNetSuiteSyncSummary(nsSummary, fileName)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-[10px] font-bold text-gray-200 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" /> Imprimir
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
                    <div className="p-2 rounded-lg bg-white/5">
                      <div className="text-gray-400">En reporte</div>
                      <div className="text-sm font-black text-white">{nsSummary.totalEnReporte.toLocaleString()}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-white/5">
                      <div className="text-gray-400">Sin cambios</div>
                      <div className="text-sm font-black text-gray-200">{nsSummary.sinCambios.toLocaleString()}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30">
                      <div className="text-emerald-300">Solo Col D</div>
                      <div className="text-sm font-black text-white">{nsSummary.soloColDActualizados.toLocaleString()}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-400/30">
                      <div className="text-cyan-300">A Actualizadas</div>
                      <div className="text-sm font-black text-white">{nsSummary.movidosAActualizados.toLocaleString()}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-400/30">
                      <div className="text-amber-300">Solo en NetSuite</div>
                      <div className="text-sm font-black text-white">{nsSummary.soloEnNetSuite.toLocaleString()}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-rose-500/15 border border-rose-400/30">
                      <div className="text-rose-300">No encontrados</div>
                      <div className="text-sm font-black text-white">{nsSummary.noEncontrados.toLocaleString()}</div>
                    </div>
                  </div>
                  {nsSummary.backupName && (
                    <div className="text-[10px] font-mono text-emerald-300">
                      Backup creado: {nsSummary.backupName}
                    </div>
                  )}

                  {nsSummary.dryRun &&
                    Array.isArray(nsSummary.duplicadosDetectados) &&
                    nsSummary.duplicadosDetectados.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/45 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-black uppercase text-amber-300 flex items-center gap-1.5">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            Duplicados detectados en PROGRESO ({nsSummary.duplicadosDetectados.length})
                          </span>
                          <span className="text-[10px] text-amber-100/80">
                            Elige cuál fila dejar/actualizar
                          </span>
                        </div>
                        <div className="max-h-56 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                          {nsSummary.duplicadosDetectados.map((grp) => {
                            const selectedFila = selectedRowsByKey[grp.key] ?? 0;
                            return (
                              <div
                                key={grp.key}
                                className="p-2.5 rounded-lg bg-[#0d1017] border border-white/10 space-y-1.5"
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-mono font-bold text-white truncate">
                                    {grp.itemNetSuite}
                                  </span>
                                  <span className="font-mono text-cyan-300 shrink-0 ml-2">
                                    NS Reporte: <b>{grp.qtyNetSuite}</b>
                                  </span>
                                </div>
                                <div className="space-y-1">
                                  {grp.filas.map((f) => (
                                    <label
                                      key={f.fila}
                                      className={`flex items-start gap-2 p-1.5 rounded-md border cursor-pointer text-[10px] transition-colors ${
                                        selectedFila === f.fila
                                          ? 'bg-emerald-500/15 border-emerald-400/60 text-white'
                                          : 'bg-white/5 border-white/10 text-gray-300 hover:bg-white/10'
                                      }`}
                                    >
                                      <input
                                        type="radio"
                                        name={`dup_${grp.key}`}
                                        checked={selectedFila === f.fila}
                                        onChange={() =>
                                          setSelectedRowsByKey((prev) => ({
                                            ...prev,
                                            [grp.key]: f.fila,
                                          }))
                                        }
                                        className="mt-0.5 accent-emerald-400 shrink-0"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="font-mono">
                                          <b>Fila {f.fila}</b> • Cód: {f.codigo || '—'} • Ubi:{' '}
                                          {f.ubicacion || '—'}
                                        </div>
                                        <div className="text-gray-400">
                                          NS: {f.nsActual} | Alm: {f.almActual} | Sal: {f.salActual} | N7:{' '}
                                          {f.nav7Actual} •{' '}
                                          {f.candado
                                            ? 'Cerrado'
                                            : f.validado
                                            ? 'Validado'
                                            : 'Pendiente'}
                                          {f.digitado ? ' • Digitado' : ''}
                                        </div>
                                      </div>
                                    </label>
                                  ))}
                                  <label
                                    className={`flex items-center gap-2 p-1.5 rounded-md border cursor-pointer text-[10px] transition-colors ${
                                      selectedFila === 0
                                        ? 'bg-rose-500/15 border-rose-400/60 text-rose-200'
                                        : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`dup_${grp.key}`}
                                      checked={selectedFila === 0}
                                      onChange={() =>
                                        setSelectedRowsByKey((prev) => ({
                                          ...prev,
                                          [grp.key]: 0,
                                        }))
                                      }
                                      className="accent-rose-400 shrink-0"
                                    />
                                    <span>Ignorar este grupo (no modificar ninguna fila)</span>
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                </div>
              )}
            </div>
          ) : isProgreso ? (
            <>
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-gray-400">
2. Estado inicial al subir (solo agrega filas al final y copia formatos/fórmulas)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInventoryInitialStatus('UNCHECKED')}
                    className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                      inventoryInitialStatus === 'UNCHECKED'
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    3 casillas por marcar (FALSE)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInventoryInitialStatus('VALIDATED')}
                    className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                      inventoryInitialStatus === 'VALIDATED'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    Con VALIDADO marcado (TRUE)
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-gray-400">
                  Si un código ya existe con cantidad distinta en Col E:
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDuplicateQtyPolicy('ASK')}
                    className={`px-2 py-2 rounded-xl border text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      duplicateQtyPolicy === 'ASK'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Preguntar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateQtyPolicy('ADD')}
                    className={`px-2 py-2 rounded-xl border text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      duplicateQtyPolicy === 'ADD'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Sumar (+)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDuplicateQtyPolicy('REPLACE')}
                    className={`px-2 py-2 rounded-xl border text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      duplicateQtyPolicy === 'REPLACE'
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-[#0d1017] border-white/10 text-gray-400'
                    }`}
                  >
                    <Replace className="w-3.5 h-3.5 shrink-0" />
                    <span>Reemplazar</span>
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/35 text-[11px] space-y-1.5">
                <div className="font-black uppercase text-emerald-300 tracking-wide">
                  Orden y requisitos obligatorios del CSV
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[10px]">
                  <div className="p-1.5 rounded-lg bg-[#0d1017] border border-emerald-400/50">
                    <div className="font-black text-emerald-300">Col A *</div>
                    <div className="text-white font-bold">INTERNAL</div>
                    <div className="text-gray-400">Código</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-[#0d1017] border border-emerald-400/50">
                    <div className="font-black text-emerald-300">Col B *</div>
                    <div className="text-white font-bold">ITEM</div>
                    <div className="text-gray-400">Descripción</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-[#0d1017] border border-emerald-400/50">
                    <div className="font-black text-emerald-300">Col C *</div>
                    <div className="text-white font-bold">QTY</div>
                    <div className="text-gray-400">Cantidad</div>
                  </div>
                  <div className="p-1.5 rounded-lg bg-[#0d1017] border border-white/15">
                    <div className="font-black text-gray-300">Col D</div>
                    <div className="text-white font-bold">BINS</div>
                    <div className="text-gray-400">Ubicación (opc.)</div>
                  </div>
                </div>
                <div className="text-[10px] text-emerald-100/80 leading-snug">
- <strong>* Obligatorios:</strong> A, B y C no pueden venir vacíos (QTY debe ser número).<br />
- Si un código ya existe y tiene <strong>cantidad distinta</strong>, te preguntará si deseas <strong>Sumar</strong> o <strong>Reemplazar</strong> la Col E.<br />
- Si tiene la <strong>misma cantidad</strong>, se reporta con la opción <strong>Ignorar</strong>.
                </div>
              </div>
            </>
          ) : (
            <div>
              <label className="block text-[11px] font-bold text-gray-400 mb-1">
2. Modo de actualización{' '}
                {isCaptura
                  ? '(en CAPTURA limpia filas 2+ y preserva Fila 1 y fórmula J1)'
                  : '(limpia lo anterior y reemplaza toda la pestaña desde Fila 1)'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUploadMode('REPLACE')}
                  className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                    uploadMode === 'REPLACE'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-[#0d1017] border-white/10 text-gray-400'
                  }`}
                >
                  {isCaptura ? 'Reemplazar Filas (2+)' : 'Reemplazar Hoja Completa'}
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('APPEND')}
                  className={`px-3 py-2 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                    uploadMode === 'APPEND'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-[#0d1017] border-white/10 text-gray-400'
                  }`}
                >
                  Agregar Filas al Final
                </button>
              </div>
            </div>
          )}

          {isPoNsSheet && uploadMode === 'APPEND' && (
            <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-200 text-[11px] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <span>
                En <strong>{targetSheet}</strong> se recomienda{' '}
                <strong>Reemplazar Hoja Completa</strong> para borrar las órdenes viejas de la
                semana pasada y evitar sumas duplicadas.
              </span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              {isNetSuiteSync || isValidateOnly
                ? '2. Seleccionar archivo CSV de NetSuite'
                : '3. Seleccionar archivo CSV'}
            </label>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-full p-4 rounded-xl border-2 border-dashed border-white/20 hover:border-emerald-400 bg-[#0d1017] text-center transition-all cursor-pointer space-y-1"
            >
              <Upload className="w-5 h-5 text-emerald-400 mx-auto" />
              <div className="font-black text-white">
                {fileName || 'Haz clic aquí para elegir el archivo .CSV'}
              </div>
              <div className="text-[11px] text-gray-400">
                Soporta coma (,) o punto y coma (;) • Lotes rápidos de {ROWS_PER_BATCH.toLocaleString()} filas (GZIP + Sheets API v4)
              </div>
            </button>
          </div>

          {isSuspiciousContractsReplace && (
            <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-400 text-rose-200 space-y-2">
              <div className="flex items-start gap-2 font-black text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>
                  ¡Alerta de Protección! Estás a punto de reemplazar{' '}
                  <strong className="text-white">DATABASE DE CONTRATOS</strong> con solo{' '}
                  <strong className="text-white">{parsedRecords.length.toLocaleString()}</strong> filas
                  {looksLikePoNsFile ? ' (y el archivo parece ser de PO_NS)' : ''}.
                </span>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-bold text-white">
                <input
                  type="checkbox"
                  checked={confirmSmallContractsOverride}
                  onChange={(e) => setConfirmSmallContractsOverride(e.target.checked)}
                  className="accent-rose-500"
                />
                <span>Confirmo que realmente deseo reemplazar DATABASE DE CONTRATOS</span>
              </label>
            </div>
          )}

          {previewLines.length > 0 && !nsSummary && !validationResult && (
            <div className="bg-[#0d1017] border border-white/10 rounded-xl p-2.5 space-y-1">
              <div className="text-[10px] font-black uppercase text-emerald-300">
                Vista previa ({parsedRecords.length.toLocaleString()} registros detectados):
              </div>
              <pre className="text-[10px] font-mono text-gray-300 overflow-x-auto max-h-28">
                {previewLines.join('\n')}
              </pre>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
          >
            Cancelar
          </button>

          {isValidateOnly && validationResult ? (
            <button
              type="button"
              onClick={() => downloadValidationExcel(validationResult, fileName)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-black font-black text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar Excel</span>
            </button>
          ) : isNetSuiteSync && nsSummary && nsSummary.dryRun ? (
            <button
              type="button"
              disabled={uploading}
              onClick={() => handleRunNetSuiteSync(false)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-40"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{uploading ? progressText || 'Aplicando...' : 'Confirmar y Aplicar'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={
                uploading ||
                parsedRecords.length === 0 ||
                (isSuspiciousContractsReplace && !confirmSmallContractsOverride)
              }
              onClick={handleConfirmUpload}
              className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-black font-black text-xs cursor-pointer disabled:opacity-40 ${
                isValidateOnly
                  ? 'bg-sky-500 hover:bg-sky-400'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              <Upload className={`w-3.5 h-3.5 ${uploading ? 'animate-bounce' : ''}`} />
              <span>
                {uploading
                  ? progressText || 'Procesando...'
                  : isValidateOnly
                  ? 'Validar Ahora (Solo Lectura)'
                  : isNetSuiteSync
                  ? 'Simular Cruce (Vista Previa)'
                  : 'Subir CSV Ahora'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Modal de Restaurar Versión (Backup) con PIN Maestro */}
      {isRestoreModalOpen && (
        <div className="fixed inset-0 z-[10070] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-amber-400/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                <History className="w-4 h-4" /> Restaurar Versión de PROGRESO
              </span>
              <button
                type="button"
                onClick={() => setIsRestoreModalOpen(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingBackups ? (
              <div className="py-6 text-center text-xs text-gray-300 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-400" />
                <span>Buscando backups en Google Sheets...</span>
              </div>
            ) : backupsList.length === 0 ? (
              <div className="py-6 text-center text-xs text-gray-400">
                No hay backups disponibles todavía. Se crean automáticamente antes de cada actualización de NetSuite.
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                  {backupsList.map((b) => (
                    <label
                      key={b.name}
                      className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer ${
                        selectedBackupName === b.name
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0d1017] border-white/10 text-gray-300 hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="invBackup"
                          checked={selectedBackupName === b.name}
                          onChange={() => setSelectedBackupName(b.name)}
                          className="accent-amber-400"
                        />
                        <div>
                          <div className="font-mono font-bold text-white">{b.label}</div>
                          <div className="text-[10px] text-gray-400">{b.rowCount.toLocaleString()} artículos</div>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-400 mb-1 flex items-center gap-1">
                    <KeyRound className="w-3.5 h-3.5 text-amber-400" /> PIN Maestro para confirmar restauración
                  </label>
                  <input
                    type="password"
                    maxLength={6}
                    value={restorePinInput}
                    onChange={(e) => {
                      setRestorePinInput(e.target.value);
                      setRestorePinError(false);
                    }}
                    placeholder="••••••"
                    className="w-full text-center text-lg tracking-[0.4em] py-2 rounded-xl bg-[#0d1017] border border-amber-500/40 text-white outline-none focus:border-amber-400 font-mono"
                  />
                  {restorePinError && (
                    <p className="text-[11px] text-rose-400 font-bold mt-1 text-center">
                      PIN incorrecto.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsRestoreModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
              >
                Cancelar
              </button>
              {backupsList.length > 0 && (
                <button
                  type="button"
                  disabled={restoringBackup || !selectedBackupName}
                  onClick={handleConfirmRestoreBackup}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-xs cursor-pointer disabled:opacity-40"
                >
                  {restoringBackup ? 'Restaurando...' : 'Restaurar Ahora'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación: ¿Sumar, Reemplazar o Ignorar ítems existentes? */}
      {showDuplicateConfirmModal && (
        <div className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-amber-400/50 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-2">
                <HelpCircle className="w-4 h-4" /> ¿Qué hacer si un ítem ya existe?
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowDuplicateConfirmModal(false);
                  setPendingUploadRecords(null);
                }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Si algún código del archivo CSV ya existe en <strong>PROGRESO</strong> con una cantidad
              diferente en la <strong>Col E</strong>, ¿qué deseas hacer con su cantidad?
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleConfirmDuplicateAction('ADD')}
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-left transition-all cursor-pointer"
              >
                <PlusCircle className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-xs font-black text-emerald-300">Sumar a la cantidad actual</div>
                  <div className="text-[11px] text-gray-300">Cantidad actual + cantidad nueva del CSV</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleConfirmDuplicateAction('REPLACE')}
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-left transition-all cursor-pointer"
              >
                <Replace className="w-5 h-5 text-cyan-400 shrink-0" />
                <div>
                  <div className="text-xs font-black text-cyan-300">Reemplazar por la cantidad nueva</div>
                  <div className="text-[11px] text-gray-300">Sobrescribe la Col E con el valor del CSV</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleConfirmDuplicateAction('IGNORE')}
                className="w-full flex items-center gap-3 p-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-left transition-all cursor-pointer"
              >
                <EyeOff className="w-5 h-5 text-gray-400 shrink-0" />
                <div>
                  <div className="text-xs font-black text-gray-200">No cambiar cantidades existentes</div>
                  <div className="text-[11px] text-gray-400">Solo agrega los códigos nuevos e ignora los repetidos</div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
