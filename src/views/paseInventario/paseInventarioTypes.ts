export interface InventoryItem {
  rowNumber: number;
  colA_Validado: boolean;
  colB_Codigo: string;
  colC_Item: string;
  colD_NetSuite: number;
  colE_Newsoft: number;
  colF_Diferencia: number;
  colG_Salida: number;
  colH_Ubicacion: string;
  colI_Candado: boolean;
  colL_Comentario: string;
  colN_Nave7: number;
  isLocked: boolean;
}

export interface SizeBreakdownDraftRow {
  tempId?: string;
  isNew?: boolean;
  item: InventoryItem;
  sizeLabel: string;
  colA?: boolean;
  colB: string;
  colD: number | string;
  colE: number | string;
  colG: number | string;
  colI?: boolean;
  colL?: string;
  colN: number | string;
}

export interface PaseActiveSession {
  usuario: string;
  modulo: 'PASE_INVENTARIO';
  ubicacionActiva?: string;
  codigoActivo?: string;
  hora: string;
  timestamp: number;
}

export const APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwEDMJffjkXLYTPnYpQA3jC51KmyDb8TtNG3haEGv5lYvbzZAMjaAI3Xmy3BF5SQCkL/exec';
export const CSV_URL =
  'https://docs.google.com/spreadsheets/d/1g5SoP8q1u7n05v0tABvwf2e6UPClSMM8b2ah_1-9A3M/export?format=csv&gid=1178501683';
export const MASTER_PIN = '030621';
export const ACTIVITY_LOG_CACHE_KEY = 'nave6_season_activity_v1';
export const PASE_SESSIONS_CACHE_KEY = 'nave6_pase_active_sessions_v1';
export const BROADCAST_CHANNEL_NAME = 'nave6_realtime_sync_channel';

export function broadcastSyncMessage(payload: Record<string, any>) {
  try {
    const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bc.postMessage(payload);
    bc.close();
  } catch {}
}

export function limpiarEtiquetaRevision(comentario: string): string {
  return comentario
    .replace(/\[REVISI[ÓO]N[^\]]*\]\s*/gi, '')
    .replace(/\brevisi[óo]n\b\s*/gi, '')
    .trim();
}

export function tieneMarcaRevision(comentario: string): boolean {
  return /\[?revisi[óo]n/i.test(String(comentario || ''));
}

export function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function splitItemBaseAndSize(itemDesc: string): { base: string; size: string } {
  const clean = String(itemDesc || '').trim();
  const lastDash = clean.lastIndexOf('-');
  if (lastDash <= 0 || lastDash >= clean.length - 1) {
    return { base: clean, size: '' };
  }
  const suffix = clean.slice(lastDash + 1).trim();
  if (
    /^(\d+(\.\d+|\s+\d+\/\d+)?|[XY]?[SML]|2XL|3XL|4XL|OSFA|OS)(\s+(?:EXTRA\s+WIDE|WIDE|XW|W|EE))?$/i.test(
      suffix
    )
  ) {
    return {
      base: clean.slice(0, lastDash).trim(),
      size: suffix,
    };
  }
  return { base: clean, size: '' };
}

export function sizeSortWeight(sizeLabel: string): number {
  const raw = String(sizeLabel || '').trim().toUpperCase();
  const isExtraWide = /\s+(EXTRA\s+WIDE|XW|EE)$/i.test(raw);
  const isWide = !isExtraWide && /\s+(WIDE|W)$/i.test(raw);
  const widthOffset = isExtraWide ? 0.02 : isWide ? 0.01 : 0;
  const s = raw.replace(/\s+(EXTRA\s+WIDE|WIDE|XW|W|EE)$/i, '').trim();

  const fracMatch = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (fracMatch) {
    return Number(fracMatch[1]) + Number(fracMatch[2]) / Math.max(1, Number(fracMatch[3])) + widthOffset;
  }
  const numMatch = s.match(/^(\d+(\.\d+)?)$/);
  if (numMatch) {
    return Number(numMatch[1]) + widthOffset;
  }
  const letterOrder: Record<string, number> = {
    YXS: 100,
    YS: 101,
    YM: 102,
    YL: 103,
    YXL: 104,
    XS: 200,
    S: 201,
    M: 202,
    L: 203,
    XL: 204,
    '2XL': 205,
    '3XL': 206,
    '4XL': 207,
    OSFA: 300,
    OS: 301,
  };
  const baseWeight = letterOrder[s];
  return baseWeight !== undefined ? baseWeight + widthOffset : 999;
}

export function parseCSVExact(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"' && inQuotes && nextChar === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      row.push(current.trim());
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += char;
    }
  }
  if (current !== '' || row.length > 0) {
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

export async function queryGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) return await res.json();
  } catch {}

  return new Promise((resolve, reject) => {
    const cb = 'gas_cb_' + Math.round(100000 * Math.random());
    (window as any)[cb] = (data: any) => {
      delete (window as any)[cb];
      if (document.body.contains(script)) document.body.removeChild(script);
      resolve(data);
    };

    const script = document.createElement('script');
    script.src = `${url}&callback=${cb}`;
    script.onerror = () => {
      delete (window as any)[cb];
      if (document.body.contains(script)) document.body.removeChild(script);
      reject(new Error('No se pudo conectar con el servidor.'));
    };
    document.body.appendChild(script);
  });
}

export async function postGAS(bodyObj: Record<string, any>): Promise<any> {
  try {
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
    });
    if (res.ok) return await res.json();
  } catch {}

  const fallbackParams: Record<string, string> = { action: String(bodyObj.action || '') };
  if (bodyObj.payload !== undefined) {
    fallbackParams.payload = JSON.stringify(bodyObj.payload);
  }
  return queryGAS(fallbackParams);
}
