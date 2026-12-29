import {
  APPS_SCRIPT_URL,
  BROADCAST_CHANNEL_NAME,
  SheetRowItem,
} from './desgloseTypes';

export function broadcastSyncMessage(payload: Record<string, any>): void {
  try {
    const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bc.postMessage(payload);
    bc.close();
  } catch {
    // Ignorar
  }
}

export function getInitials(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function escapeHtml(text: string | number): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toBoolFlag(val: unknown): boolean {
  if (val === true || val === 1) return true;
  if (val === false || val === 0 || val === null || val === undefined) return false;
  const norm = String(val).trim().toUpperCase();
  return (
    norm === 'TRUE' ||
    norm === 'VERDADERO' ||
    norm === 'OK' ||
    norm === '1' ||
    norm === 'SI' ||
    norm === 'SÍ'
  );
}

export function toCleanNumber(val: unknown): number {
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  if (val === null || val === undefined || val === '') return 0;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

export function parseLoteTarget(loteText: string): {
  qty: number | null;
  locationFilter: string | null;
} {
  const clean = loteText.trim().toUpperCase();
  if (!clean) return { qty: null, locationFilter: null };

  // Solo considerar ubicaciones cortas (ej. A-11, B-7, G-14-1) para no confundir códigos de estilo como TY-11002
  const locMatch = clean.match(/\b([A-Z]{1,3}-\d{1,3}(?:-\d{1,3})?)\b/);
  const locationFilter = locMatch ? locMatch[1] : null;

  const sinUbicacion = locationFilter ? clean.replace(locationFilter, ' ') : clean;
  const numMatch = sinUbicacion.match(/(?:^|\s|[:=#])(-?\d+(?:\.\d+)?)(?:\s|$)/);

  if (numMatch) {
    const parsed = parseFloat(numMatch[1]);
    return { qty: isNaN(parsed) ? null : parsed, locationFilter };
  }

  return { qty: null, locationFilter };
}

export function limpiarEtiquetaRevision(comentario: string): string {
  return String(comentario || '')
    .replace(/\[REVISI[ÓO]N[^\]]*\]/gi, '')
    .replace(/\bREVISI[ÓO]N(?:\s+SLACK)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-•,|/]+|[\s\-•,|/]+$/g, '')
    .trim();
}

export function tieneDiferenciaCero(row: SheetRowItem): boolean {
  if (typeof row.dif === 'number') return row.dif === 0;
  const strDif = String(row.dif).trim();
  if (strDif === '' || strDif === '0') return true;
  const parsedNum = Number(strDif);
  if (!isNaN(parsedNum)) return parsedNum === 0;
  return row.newsoft === row.ns;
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

export async function updateSheetRowGAS(
  params: Record<string, string>
): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const text = await res.text();
      if (text && !text.trim().startsWith('<')) {
        return JSON.parse(text);
      }
    }
  } catch {
    // Fallback a JSONP
  }

  return new Promise((resolve, reject) => {
    const cb = 'gas_desg_cb_' + Math.round(1000000 * Math.random());
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      try {
        delete (window as any)[cb];
      } catch {
        (window as any)[cb] = undefined;
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error('Tiempo de espera agotado al conectar con Google Apps Script.')
      );
    }, 25000);

    (window as any)[cb] = (data: any) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.src = `${url}&callback=${cb}`;
    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      reject(new Error('No se pudo conectar con Google Apps Script.'));
    };
    document.body.appendChild(script);
  });
}

export async function postSheetRowGAS(
  action: string,
  payload?: any
): Promise<any> {
  try {
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(
        payload !== undefined ? { action, payload } : { action }
      ),
    });
    if (res.ok) {
      const text = await res.text();
      if (text && !text.trim().startsWith('<')) {
        return JSON.parse(text);
      }
    }
  } catch {
    // Fallback a GET/JSONP
  }

  const fallbackParams: Record<string, string> = { action };
  if (payload !== undefined) {
    fallbackParams.payload = JSON.stringify(payload);
  }
  return updateSheetRowGAS(fallbackParams);
}
