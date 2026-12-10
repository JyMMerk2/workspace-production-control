import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Database,
  Upload,
  ChevronDown,
  RefreshCw,
  X,
} from 'lucide-react';

export interface MasterSheetMeta {
  name: string;
  gid: number;
  rowCount: number;
}

const DEFAULT_MASTER_SHEETS: MasterSheetMeta[] = [
  { name: 'PO_NS FullDye & Apparel', gid: 0, rowCount: 0 },
  { name: 'PO_NS Mochilas', gid: 0, rowCount: 0 },
  { name: 'DATABASE DE CONTRATOS', gid: 0, rowCount: 0 },
  { name: 'CAPTURA', gid: 0, rowCount: 0 },
  { name: 'BDSIZES', gid: 0, rowCount: 0 },
  { name: 'MASTER', gid: 0, rowCount: 0 },
  { name: 'CustomizationQueue2Results', gid: 0, rowCount: 0 },
  { name: 'META', gid: 0, rowCount: 0 },
];

const SAFE_FALLBACK_ROWS_PER_BATCH = 6000;
const MAX_SINGLE_SHOT_ENCODED_CHARS = 3500000; // ~3.5 MB base64 comprimido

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

// Divide el CSV en registros lógicos respetando saltos de línea dentro de comillas ("...")
function extractLogicalCsvRecords(csvText: string): string[] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const records: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (ch === '"' && inQuotes && next === '"') {
      current += '""';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if ((ch === '\r' || ch === '\n') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      if (current.trim() !== '') {
        records.push(current);
      }
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim() !== '') {
    records.push(current);
  }
  return records;
}

function splitCsvIntoFallbackBatches(csvText: string): string[] {
  const records = extractLogicalCsvRecords(csvText);
  if (records.length === 0) return [];
  if (records.length <= SAFE_FALLBACK_ROWS_PER_BATCH) return [records.join('\n')];

  const batches: string[] = [];
  for (let i = 0; i < records.length; i += SAFE_FALLBACK_ROWS_PER_BATCH) {
    batches.push(records.slice(i, i + SAFE_FALLBACK_ROWS_PER_BATCH).join('\n'));
  }
  return batches;
}

interface MasterDbCsvDropdownProps {
  appsScriptUrl: string;
  defaultPrioritySheet?: string;
  onSelectSheet: (sheetName: string) => void;
  compact?: boolean;
}

export const MasterDbCsvDropdown: React.FC<MasterDbCsvDropdownProps> = ({
  appsScriptUrl,
  defaultPrioritySheet,
  onSelectSheet,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [sheetsList, setSheetsList] = useState<MasterSheetMeta[]>(() => {
    if (!defaultPrioritySheet) return DEFAULT_MASTER_SHEETS;
    const rest = DEFAULT_MASTER_SHEETS.filter((s) => s.name !== defaultPrioritySheet);
    return [{ name: defaultPrioritySheet, gid: 0, rowCount: 0 }, ...rest];
  });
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
          setSheetsList(data.sheets);
        }
      }
    } catch {} finally {
      setLoadingSheets(false);
    }
  }, [appsScriptUrl]);

  return (
    <div className="relative" ref={dropdownRef}>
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

      {isOpen && (
        <div className="fixed sm:absolute left-4 right-4 sm:left-auto sm:right-0 mt-1.5 sm:w-72 rounded-2xl bg-[#12161f] border border-emerald-400/40 shadow-2xl z-50 p-2 space-y-1 text-left">
          <div className="px-2.5 py-1.5 text-[10px] font-black uppercase text-emerald-300 border-b border-white/10 flex items-center justify-between">
            <span>Subir CSV a Pestaña Maestra</span>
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
                  {sh.rowCount > 0 ? `${sh.rowCount} filas` : 'CSV'}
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
  const [sheetsList, setSheetsList] = useState<MasterSheetMeta[]>(DEFAULT_MASTER_SHEETS);
  const [targetSheet, setTargetSheet] = useState<string>(initialSheet || 'PO_NS FullDye & Apparel');
  const [uploadMode, setUploadMode] = useState<'REPLACE' | 'APPEND'>('REPLACE');
  const [fileName, setFileName] = useState<string>('');
  const [rawText, setRawText] = useState<string>('');
  const [previewLines, setPreviewLines] = useState<string[]>([]);
  const [totalDetectedRecords, setTotalDetectedRecords] = useState<number>(0);
  const [uploading, setUploading] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialSheet) setTargetSheet(initialSheet);
    setFileName('');
    setRawText('');
    setPreviewLines([]);
    setTotalDetectedRecords(0);
    setProgressText('');

    (async () => {
      try {
        const res = await fetch(`${appsScriptUrl}?action=GET_SHEETS_LIST`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && Array.isArray(data.sheets) && data.sheets.length > 0) {
            setSheetsList(data.sheets);
          }
        }
      } catch {}
    })();
  }, [isOpen, initialSheet, appsScriptUrl]);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const buffer = ev.target?.result;
      if (!(buffer instanceof ArrayBuffer)) return;
      let decoded = new TextDecoder('utf-8').decode(buffer);
      if (decoded.includes('\uFFFD')) {
        decoded = new TextDecoder('windows-1252').decode(buffer);
      }
      setRawText(decoded);
      const records = extractLogicalCsvRecords(decoded);
      setTotalDetectedRecords(records.length);
      setPreviewLines(records.slice(0, 6).map((l) => l.trim()));
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const pollBatchStatus = async (uploadId: string): Promise<any> => {
    const url = `${appsScriptUrl}?action=UPLOAD_CSV_STATUS&uploadId=${encodeURIComponent(uploadId)}`;
    for (let attempt = 0; attempt < 65; attempt++) {
      await new Promise((r) => setTimeout(r, 450));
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
    label: string,
    rowsDoneSoFar: number
  ): Promise<number> => {
    for (let retry = 1; retry <= 3; retry++) {
      const uploadId = `csv_${Date.now()}_${retry}_${Math.random()
        .toString(36)
        .slice(2, 6)}`;

      setProgressText(
        retry === 1
          ? `${label} • Importando en ${targetSheet}${
              rowsDoneSoFar > 0 ? ` (${rowsDoneSoFar.toLocaleString()} filas listas)` : ''
            }...`
          : `${label} • Reintento ${retry}/3...`
      );

      await fetch(appsScriptUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: actionName,
          uploadId,
          sheetName: targetSheet,
          mode: batchMode,
          gzip: isGzip,
          data: encoded,
        }),
      });

      const polled = await pollBatchStatus(uploadId);
      if (polled && polled.success) {
        return Number(polled.rowsUploaded) || 0;
      }
      if (polled && polled.error && polled.error.indexOf('20000000') !== -1) {
        throw new Error(polled.error);
      }
      if (retry === 3) {
        throw new Error(
          polled?.error || `Tiempo de espera agotado en ${label}. Intenta nuevamente.`
        );
      }
      await new Promise((r) => setTimeout(r, 900));
    }
    return 0;
  };

  const handleConfirmUpload = async () => {
    if (!targetSheet || !rawText.trim() || uploading) return;
    setUploading(true);
    setProgressText('Comprimiendo archivo CSV...');

    try {
      const normalizedFullCsv = rawText.replace(/^\uFEFF/, '').trim();
      if (!normalizedFullCsv) {
        throw new Error('El archivo CSV no contiene filas válidas.');
      }

      const fullCompressed = await compressCsvForUpload(normalizedFullCsv);
      let totalRowsWritten = 0;

      // Camino ultra-rápido: envío único nativo si el payload comprimido cabe en una sola petición
      if (fullCompressed.encoded.length <= MAX_SINGLE_SHOT_ENCODED_CHARS) {
        totalRowsWritten = await sendPayloadAndAwaitCommit(
          'UPLOAD_CSV_NATIVE',
          fullCompressed.encoded,
          fullCompressed.isGzip,
          uploadMode,
          'Importación nativa',
          0
        );
      } else {
        // Respaldo para archivos extremadamente masivos (>3.5 MB comprimidos)
        const rowBatches = splitCsvIntoFallbackBatches(normalizedFullCsv);
        for (let bIdx = 0; bIdx < rowBatches.length; bIdx++) {
          const batchMode = bIdx === 0 ? uploadMode : 'APPEND';
          const batchLabel = `Lote ${bIdx + 1}/${rowBatches.length}`;
          setProgressText(`${batchLabel} • Comprimiendo...`);
          const { encoded, isGzip } = await compressCsvForUpload(rowBatches[bIdx]);
          const written = await sendPayloadAndAwaitCommit(
            'UPLOAD_CSV_BATCH',
            encoded,
            isGzip,
            batchMode,
            batchLabel,
            totalRowsWritten
          );
          totalRowsWritten += written;
        }
      }

      const uploadedSheet = targetSheet;
      setRawText('');
      setFileName('');
      setPreviewLines([]);
      setTotalDetectedRecords(0);
      setProgressText('');
      onClose();
      onUploadSuccess(
        uploadedSheet,
        `Pestaña '${uploadedSheet}' actualizada correctamente con ${totalRowsWritten.toLocaleString()} filas en DB Maestra.`
      );
    } catch (err: any) {
      onUploadError('Error al subir CSV a DB Maestra: ' + (err.message || String(err)));
    } finally {
      setUploading(false);
      setProgressText('');
    }
  };

  if (!isOpen) return null;

  const isCaptura = targetSheet.toUpperCase() === 'CAPTURA';

  return (
    <div className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="bg-[#12161f] border border-emerald-400/50 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <span className="text-xs font-black uppercase text-emerald-300 flex items-center gap-2">
            <Database className="w-4 h-4" /> Actualizar Pestaña en BOOMBAH_DB_MAESTRA_PRODUCCION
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
              1. Pestaña destino de la Base de Datos Maestra
            </label>
            <select
              value={targetSheet}
              onChange={(e) => setTargetSheet(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0d1017] border border-white/15 text-white font-bold outline-none focus:border-emerald-400"
            >
              {sheetsList.map((sh) => (
                <option key={sh.name} value={sh.name}>
                  {sh.name} {sh.rowCount > 0 ? `(${sh.rowCount} filas actuales)` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              2. Modo de actualización{' '}
              {isCaptura
                ? '(en CAPTURA preserva Fila 1 y fórmula J1)'
                : '(reemplaza toda la pestaña desde Fila 1)'}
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

          <div>
            <label className="block text-[11px] font-bold text-gray-400 mb-1">
              3. Seleccionar archivo CSV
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
                Soporta coma (,) o punto y coma (;) • Importación nativa rápida (GZIP + Sheets API v4)
              </div>
            </button>
          </div>

          {previewLines.length > 0 && (
            <div className="bg-[#0d1017] border border-white/10 rounded-xl p-2.5 space-y-1">
              <div className="text-[10px] font-black uppercase text-emerald-300">
                Vista previa ({totalDetectedRecords.toLocaleString()} registros detectados):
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
          <button
            type="button"
            disabled={uploading || !rawText.trim()}
            onClick={handleConfirmUpload}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs cursor-pointer disabled:opacity-40"
          >
            <Upload className={`w-3.5 h-3.5 ${uploading ? 'animate-bounce' : ''}`} />
            <span>{uploading ? progressText || 'Subiendo...' : 'Subir CSV Ahora'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
