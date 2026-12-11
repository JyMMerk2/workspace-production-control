import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { 
  Search, 
  Lock, 
  Unlock, 
  Save, 
  CheckCircle2, 
  AlertCircle, 
  Edit3, 
  MapPin, 
  KeyRound, 
  Send, 
  Calculator as CalcIcon, 
  RefreshCw, 
  X, 
  Layers, 
  ShieldAlert,
  Check,
  AlertTriangle,
  Printer,
  UserCheck,
  Archive,
  Plus,
  Trash2
} from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import { Nave6ActivityEvent } from './InventarioKpiUsuariosView';

interface InventoryItem {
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

interface SizeBreakdownDraftRow {
  tempId?: string;
  isNew?: boolean;
  item: InventoryItem;
  sizeLabel: string;
  colB: string;
  colD: number | string;
  colE: number | string;
  colG: number | string;
  colN: number | string;
}

interface PaseInventarioViewProps {
  authenticatedUser?: string | null;
}

export interface PaseActiveSession {
  usuario: string;
  modulo: 'PASE_INVENTARIO';
  ubicacionActiva?: string;
  codigoActivo?: string;
  hora: string;
  timestamp: number;
}

const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwEDMJffjkXLYTPnYpQA3jC51KmyDb8TtNG3haEGv5lYvbzZAMjaAI3Xmy3BF5SQCkL/exec';
const CSV_URL = 'https://docs.google.com/spreadsheets/d/1g5SoP8q1u7n05v0tABvwf2e6UPClSMM8b2ah_1-9A3M/export?format=csv&gid=1178501683';
const MASTER_PIN = '030621';
const ACTIVITY_LOG_CACHE_KEY = 'nave6_season_activity_v1';
const PASE_SESSIONS_CACHE_KEY = 'nave6_pase_active_sessions_v1';
const BROADCAST_CHANNEL_NAME = 'nave6_realtime_sync_channel';

function broadcastSyncMessage(payload: Record<string, any>) {
  try {
    const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bc.postMessage(payload);
    bc.close();
  } catch {
    // Ignorar si el navegador no soporta BroadcastChannel
  }
}

// Helper para limpiar la marca automática [REVISIÓN ...] al volver a cerrar el candado
function limpiarEtiquetaRevision(comentario: string): string {
  return comentario.replace(/\[REVISIÓN[^\]]*\]\s*/gi, '').trim();
}

// Helper para detectar si el artículo ya fue reportado / enviado a Revisión
function tieneMarcaRevision(comentario: string): boolean {
  return /\[REVISIÓN/i.test(String(comentario || ''));
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Extrae base (estilo + color) y talla de un ítem tipo "M2606553W-38 B/RB/W/B-10 1/2" o "M2606553W-51 RB/GY/W/W-10.5"
function splitItemBaseAndSize(itemDesc: string): { base: string; size: string } {
  const clean = String(itemDesc || '').trim();
  const lastDash = clean.lastIndexOf('-');
  if (lastDash <= 0 || lastDash >= clean.length - 1) {
    return { base: clean, size: '' };
  }
  const suffix = clean.slice(lastDash + 1).trim();
  // Soporta enteros (8, 10), decimales (8.5, 10.5), fracciones (8 1/2, 10 1/2) y letras (XS, S, M, L, XL, 2XL, OSFA, etc.)
  if (/^(\d+(\.\d+|\s+\d+\/\d+)?|[XY]?[SML]|2XL|3XL|4XL|OSFA|OS)$/i.test(suffix)) {
    return {
      base: clean.slice(0, lastDash).trim(),
      size: suffix,
    };
  }
  return { base: clean, size: '' };
}

// Valor numérico de talla para ordenar 8, 8.5 (o 8 1/2), 9, 9.5, 10, 10.5, 11 en orden natural
function sizeSortWeight(sizeLabel: string): number {
  const s = String(sizeLabel || '').trim().toUpperCase();
  const fracMatch = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (fracMatch) {
    return Number(fracMatch[1]) + Number(fracMatch[2]) / Math.max(1, Number(fracMatch[3]));
  }
  const numMatch = s.match(/^(\d+(\.\d+)?)$/);
  if (numMatch) {
    return Number(numMatch[1]);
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
  return letterOrder[s] ?? 999;
}

// Parser CSV exacto para sincronización en tiempo real sin consumir cuota de Apps Script
function parseCSVExact(text: string): string[][] {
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

// Cliente de conexión híbrido y resistente (Fetch con fallback a JSONP)
async function queryGAS(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams(params).toString();
  const url = `${APPS_SCRIPT_URL}?${query}`;

  try {
    const res = await fetch(url);
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Fallback a JSONP si fetch es bloqueado por política de redirección
  }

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

// Cliente POST directo (sin límite de URL) para lotes atómicos como BATCH_UPDATE_ITEMS
async function postGAS(bodyObj: Record<string, any>): Promise<any> {
  try {
    const res = await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // Fallback a GET/JSONP si POST es bloqueado
  }

  const fallbackParams: Record<string, string> = { action: String(bodyObj.action || '') };
  if (bodyObj.payload !== undefined) {
    fallbackParams.payload = JSON.stringify(bodyObj.payload);
  }
  return queryGAS(fallbackParams);
}

export const PaseInventarioView: React.FC<PaseInventarioViewProps> = ({
  authenticatedUser,
}) => {
  const activeUserLabel = (
    authenticatedUser ||
    sessionStorage.getItem('authenticated_user') ||
    localStorage.getItem('authenticated_user') ||
    'OPERADOR'
  )
    .trim()
    .toUpperCase();

  const [searchTerm, setSearchTerm] = useState('');
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);
  const [inventoryVersion, setInventoryVersion] = useState(0);
  
  // Selección múltiple de ubicaciones con casillas de verificación
  const [selectedUbicaciones, setSelectedUbicaciones] = useState<string[]>([]);
  const [ubicacionInput, setUbicacionInput] = useState('');
  const [ubicacionesList, setUbicacionesList] = useState<string[]>([]);
  const [showUbiDropdown, setShowUbiDropdown] = useState(false);

  // Control de candados de localidades
  const [closedUbicacionesSet, setClosedUbicacionesSet] = useState<Set<string>>(new Set());
  const [ubiStatsMap, setUbiStatsMap] = useState<Record<string, { total: number; closed: number }>>({});
  const [unlockedUbicaciones, setUnlockedUbicaciones] = useState<string[]>([]);
  const [forceClosedUbicaciones, setForceClosedUbicaciones] = useState<string[]>([]);

  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingSlack, setSendingSlack] = useState(false);
  const [archivingZeroRows, setArchivingZeroRows] = useState(false);
  const [itemsList, setItemsList] = useState<InventoryItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [baseListaEnMemoria, setBaseListaEnMemoria] = useState(false);
  const [activePaseSessions, setActivePaseSessions] = useState<PaseActiveSession[]>([]);
  const [lastNotFoundQuery, setLastNotFoundQuery] = useState<string>('');

  // --- MODO EDICIÓN / CREACIÓN POR SIZE BREAKDOWN ---
  const [isCreatingBreakdown, setIsCreatingBreakdown] = useState<boolean>(false);
  const [sizeBreakdownBaseLabel, setSizeBreakdownBaseLabel] = useState<string>('');
  const [sizeBreakdownRows, setSizeBreakdownRows] = useState<SizeBreakdownDraftRow[]>([]);
  const [focusedBreakdownRowKey, setFocusedBreakdownRowKey] = useState<string | number | null>(null);
  const [breakdownColA, setBreakdownColA] = useState<boolean>(true);
  const [breakdownColI, setBreakdownColI] = useState<boolean>(false);
  const [breakdownUbicacion, setBreakdownUbicacion] = useState<string>('');
  const [breakdownComentario, setBreakdownComentario] = useState<string>('');
  const [savingBreakdownProgress, setSavingBreakdownProgress] = useState<string>('');
  const [breakdownHasPendingChanges, setBreakdownHasPendingChanges] = useState<boolean>(false);

  // Modal de selección de filtro para imprimir localidad(es)
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Estados de edición del ítem seleccionado
  const [colA, setColA] = useState(false);
  const [colB, setColB] = useState('');
  const [colC, setColC] = useState('');
  const [colD, setColD] = useState<number | string>(0);
  const [colE, setColE] = useState<number | string>(0);
  const [colG, setColG] = useState<number | string>(0);
  const [colH, setColH] = useState('');
  const [colI, setColI] = useState(false);
  const [colL, setColL] = useState('');
  const [colN, setColN] = useState<number | string>(0);

  // Candado y PIN
  const [isUnlockedByPin, setIsUnlockedByPin] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [sendingPinEmail, setSendingPinEmail] = useState(false);

  // Modal de confirmación + PIN 030621 para mover artículo en 0 a "ELIMINADOS EN 0"
  const [archiveZeroTarget, setArchiveZeroTarget] = useState<InventoryItem | null>(null);
  const [archiveZeroPinInput, setArchiveZeroPinInput] = useState('');
  const [archiveZeroPinError, setArchiveZeroPinError] = useState(false);

  // Mini Calculadora Independiente
  const [showCalculator, setShowCalculator] = useState(false);
  const [calcDisplay, setCalcDisplay] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const ubiContainerRef = useRef<HTMLDivElement>(null);
  const allInventoryRef = useRef<InventoryItem[]>([]);
  const isSyncingRef = useRef(false);
  const selectedUbicacionesRef = useRef<string[]>([]);
  const breakdownInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const leftListItemRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    selectedUbicacionesRef.current = selectedUbicaciones;
  }, [selectedUbicaciones]);

  // Navegación por teclado en la tabla Size Breakdown:
  // - Enter / ArrowDown: baja a la siguiente fila en esa misma columna
  // - Shift+Enter / ArrowUp: sube a la fila anterior en esa misma columna
  // - ArrowRight / ArrowLeft: en columnas numéricas (colD, colE, colG, colN), suma (+1) o resta (-1) la cantidad
  const handleBreakdownCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colField: 'sizeLabel' | 'colB' | 'colD' | 'colE' | 'colG' | 'colN'
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const isUp = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
      const step = isUp ? -1 : 1;
      let targetIdx = rowIndex + step;
      while (targetIdx >= 0 && targetIdx < sizeBreakdownRows.length) {
        const targetEl = breakdownInputRefs.current[`${colField}_${targetIdx}`];
        if (targetEl && !targetEl.disabled) {
          targetEl.focus();
          targetEl.select();
          return;
        }
        targetIdx += step;
      }
      return;
    }

    if (
      (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
      (colField === 'colD' || colField === 'colE' || colField === 'colG' || colField === 'colN')
    ) {
      e.preventDefault();
      const draft = sizeBreakdownRows[rowIndex];
      if (!draft) return;
      const rowLocked = Boolean(!draft.isNew && draft.item.isLocked && !isUnlockedByPin);
      if (rowLocked) return;

      const rowKey = draft.isNew ? (draft.tempId || rowIndex) : draft.item.rowNumber;
      const currentVal = Number(draft[colField]) || 0;
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextVal = Math.max(0, currentVal + delta);

      handleUpdateSizeBreakdownField(rowKey, colField, String(nextVal));
      requestAnimationFrame(() => {
        e.currentTarget?.select?.();
      });
    }
  };

  // Calcular qué localidades están cerradas al 100% a partir de una lista de ítems
  const recomputeUbicacionesEstado = useCallback((items: InventoryItem[]) => {
    const setUbis = new Set<string>();
    const stats: Record<string, { total: number; closed: number }> = {};

    for (const it of items) {
      const ubi = String(it.colH_Ubicacion || '').trim();
      if (!ubi || ubi === '-' || ubi.toUpperCase() === 'UBICACION' || ubi.toUpperCase() === 'LOCATION') {
        continue;
      }
      setUbis.add(ubi);
      const key = ubi.toUpperCase();
      if (!stats[key]) stats[key] = { total: 0, closed: 0 };
      stats[key].total += 1;
      if (it.colA_Validado && it.colI_Candado) {
        stats[key].closed += 1;
      }
    }

    const autoClosed = new Set<string>();
    Object.entries(stats).forEach(([key, st]) => {
      if (st.total > 0 && st.closed === st.total) {
        autoClosed.add(key);
      }
    });

    setUbicacionesList(Array.from(setUbis).sort());
    setUbiStatsMap(stats);
    setClosedUbicacionesSet(autoClosed);
  }, []);

  // Determina si una localidad específica está actualmente cerrada (bloqueada)
  const isUbicacionLocked = useCallback(
    (ubi: string) => {
      const key = ubi.trim().toUpperCase();
      if (unlockedUbicaciones.includes(key)) return false;
      if (forceClosedUbicaciones.includes(key)) return true;
      return closedUbicacionesSet.has(key);
    },
    [closedUbicacionesSet, unlockedUbicaciones, forceClosedUbicaciones]
  );

  // Abrir o volver a cerrar el candado de una localidad individual
  const handleToggleLockUbicacion = (ubi: string) => {
    const key = ubi.trim().toUpperCase();
    const currentlyLocked = isUbicacionLocked(ubi);

    if (currentlyLocked) {
      setUnlockedUbicaciones((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setForceClosedUbicaciones((prev) => prev.filter((u) => u !== key));
      setNotification({
        type: 'success',
        text: `Candado de la localidad ${ubi} abierto. Ya puedes seleccionarla.`,
      });
    } else {
      setUnlockedUbicaciones((prev) => prev.filter((u) => u !== key));
      setForceClosedUbicaciones((prev) => (prev.includes(key) ? prev : [...prev, key]));

      const wasSelected = selectedUbicaciones.some((s) => s.trim().toUpperCase() === key);
      if (wasSelected) {
        const nextList = selectedUbicaciones.filter((s) => s.trim().toUpperCase() !== key);
        setSelectedUbicaciones(nextList);
        if (selectedItem && selectedItem.colH_Ubicacion.trim().toUpperCase() === key) {
          setSelectedItem(null);
        }
        ejecutarBusqueda('', nextList);
      }

      setNotification({
        type: 'success',
        text: `Localidad ${ubi} cerrada con candado.`,
      });
    }
  };

  // Cerrar TODAS las localidades (restaura todos los candados)
  const handleCloseAllUbicaciones = () => {
    const allKeys = ubicacionesList.map((u) => u.trim().toUpperCase());
    setUnlockedUbicaciones([]);
    setForceClosedUbicaciones(allKeys);
    setSelectedUbicaciones([]);
    setSelectedItem(null);
    setIsCreatingBreakdown(false);
    setSizeBreakdownRows([]);
    setFocusedBreakdownRowKey(null);
    setSizeBreakdownBaseLabel('');
    setBreakdownHasPendingChanges(false);
    setItemsList([]);
    setNotification({
      type: 'success',
      text: `Todas las localidades (${allKeys.length}) han sido cerradas con candado.`,
    });
  };

  // Abrir TODAS las localidades cerradas
  const handleOpenAllUbicaciones = () => {
    const allKeys = ubicacionesList.map((u) => u.trim().toUpperCase());
    setUnlockedUbicaciones(allKeys);
    setForceClosedUbicaciones([]);
    setNotification({
      type: 'success',
      text: 'Todas las localidades han sido desbloqueadas. Ya puedes seleccionar cualquiera.',
    });
  };

  // Etiqueta resumida de las ubicaciones seleccionadas
  const ubicacionesLabel =
    selectedUbicaciones.length === 0
      ? ''
      : selectedUbicaciones.length <= 3
      ? selectedUbicaciones.join(', ')
      : `${selectedUbicaciones.slice(0, 2).join(', ')} +${selectedUbicaciones.length - 2}`;

  // --- PRESENCIA EN VIVO INSTANTÁNEA EN TOMA Y PASE DE INVENTARIO ---
  const publishPasePresence = useCallback(
    async (isLeaving = false) => {
      const now = Date.now();
      const hora = new Date().toLocaleTimeString('es-DO', {
        hour: '2-digit',
        minute: '2-digit',
      });

      const currentSession: PaseActiveSession = {
        usuario: activeUserLabel,
        modulo: 'PASE_INVENTARIO',
        ubicacionActiva: ubicacionesLabel || ubicacionInput.trim().toUpperCase() || undefined,
        codigoActivo: selectedItem?.colB_Codigo || sizeBreakdownBaseLabel || undefined,
        hora,
        timestamp: now,
      };

      let localMap: Record<string, PaseActiveSession> = {};
      try {
        const saved = localStorage.getItem(PASE_SESSIONS_CACHE_KEY);
        if (saved) localMap = JSON.parse(saved);
      } catch {}

      if (isLeaving) {
        delete localMap[activeUserLabel];
      } else {
        localMap[activeUserLabel] = currentSession;
      }

      Object.keys(localMap).forEach((k) => {
        if (now - (localMap[k]?.timestamp || 0) > 35000) {
          delete localMap[k];
        }
      });

      const activeArray = Object.values(localMap).sort((a, b) =>
        a.usuario.localeCompare(b.usuario)
      );
      setActivePaseSessions(activeArray);

      try {
        localStorage.setItem(PASE_SESSIONS_CACHE_KEY, JSON.stringify(localMap));
      } catch {}

      broadcastSyncMessage({
        type: 'PASE_PRESENCE_UPDATED',
        sessions: activeArray,
      });

      try {
        if (supabase) {
          const sessionRowId = `pase_session_${activeUserLabel}`;
          await supabase.from('boombah_announcements').upsert({
            id: sessionRowId,
            message: JSON.stringify(currentSession),
            active: !isLeaving,
            priority: 'AVISO',
            updated_by: activeUserLabel,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {}
    },
    [activeUserLabel, ubicacionesLabel, ubicacionInput, selectedItem, sizeBreakdownBaseLabel]
  );

  useEffect(() => {
    publishPasePresence(false);
    const heartbeat = setInterval(() => {
      if (!document.hidden) publishPasePresence(false);
    }, 1500);

    const onBeforeUnload = () => {
      publishPasePresence(true);
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('beforeunload', onBeforeUnload);
      publishPasePresence(true);
    };
  }, [publishPasePresence]);

  // Registrar acción del operador al instante (0ms) en la bitácora global de KPI por Usuario
  const recordOperatorActivity = useCallback(
    async (
      accion: Nave6ActivityEvent['accion'],
      datos: { codigo: string; item: string; ubicacion: string; cantidad: number }
    ) => {
      const nuevoEvento: Nave6ActivityEvent = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        usuario: activeUserLabel,
        accion,
        codigo: datos.codigo,
        item: datos.item,
        ubicacion: datos.ubicacion,
        cantidad: Number(datos.cantidad) || 0,
        fecha: new Date().toLocaleString('es-DO', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        timestamp: Date.now(),
      };

      let listaActual: Nave6ActivityEvent[] = [];
      try {
        const saved = localStorage.getItem(ACTIVITY_LOG_CACHE_KEY);
        if (saved) listaActual = JSON.parse(saved);
      } catch {}

      const actualizada = [nuevoEvento, ...listaActual].slice(0, 3000);
      try {
        localStorage.setItem(ACTIVITY_LOG_CACHE_KEY, JSON.stringify(actualizada));
      } catch {}

      broadcastSyncMessage({ type: 'ACTIVITY_UPDATED', event: nuevoEvento });

      try {
        if (supabase) {
          const { data } = await supabase
            .from('boombah_announcements')
            .select('message')
            .eq('id', 'global_nave6_season_activity')
            .maybeSingle();

          let remota: Nave6ActivityEvent[] = [];
          if (data?.message) {
            const parsed = JSON.parse(data.message);
            if (Array.isArray(parsed)) remota = parsed;
          }

          const merged = [nuevoEvento, ...remota].slice(0, 3000);
          await supabase.from('boombah_announcements').upsert({
            id: 'global_nave6_season_activity',
            message: JSON.stringify(merged),
            active: true,
            priority: 'AVISO',
            updated_by: activeUserLabel,
            updated_at: new Date().toISOString(),
          });
        }
      } catch {}
    },
    [activeUserLabel]
  );

  // Sincronización global ultrarrápida en memoria vía CSV cada 2s
  const syncInventarioEnMemoria = useCallback(async () => {
    if (isSyncingRef.current || saving || archivingZeroRows || document.hidden) return;
    isSyncingRef.current = true;

    try {
      const res = await fetch(`${CSV_URL}&t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;

      const csvText = await res.text();
      if (!csvText || csvText.trim().startsWith('<')) return;

      const allRows = parseCSVExact(csvText);

      const parsedAll: InventoryItem[] = [];

      for (let i = 3; i < allRows.length; i++) {
        const cols = allRows[i];
        if (!cols || cols.length < 3) continue;

        const codigo = String(cols[1] || '').trim();
        const itemDesc = String(cols[2] || '').trim();
        if (!codigo && !itemDesc) continue;
        if (codigo.toUpperCase() === 'COMENTARIO' || itemDesc.toUpperCase() === 'COMENTARIO') continue;

        const rawA = (cols[0] || '').toUpperCase();
        const rawI = (cols[8] || '').toUpperCase();
        const isColA = rawA === 'TRUE' || rawA === 'VERDADERO' || rawA === 'OK' || rawA === '1';
        const isColI = rawI === 'TRUE' || rawI === 'VERDADERO' || rawI === 'OK' || rawI === '1';
        const ubi = String(cols[7] || '').trim();

        parsedAll.push({
          rowNumber: i + 1,
          colA_Validado: isColA,
          colB_Codigo: codigo,
          colC_Item: itemDesc,
          colD_NetSuite: parseFloat(cols[3]?.replace(/[^0-9.-]+/g, '')) || 0,
          colE_Newsoft: parseFloat(cols[4]?.replace(/[^0-9.-]+/g, '')) || 0,
          colF_Diferencia: parseFloat(cols[5]?.replace(/[^0-9.-]+/g, '')) || 0,
          colG_Salida: parseFloat(cols[6]?.replace(/[^0-9.-]+/g, '')) || 0,
          colH_Ubicacion: ubi,
          colI_Candado: isColI,
          colL_Comentario: String(cols[11] || ''),
          colN_Nave7: parseFloat(cols[13]?.replace(/[^0-9.-]+/g, '')) || 0,
          isLocked: isColA && isColI
        });
      }

      if (parsedAll.length > 0) {
        allInventoryRef.current = parsedAll;
        setInventoryVersion((v) => v + 1);
        setBaseListaEnMemoria(true);
        recomputeUbicacionesEstado(parsedAll);

        const ubisActivas = selectedUbicacionesRef.current.map((u) => u.trim().toLowerCase());
        if (ubisActivas.length > 0 && !searchTerm.trim() && !saving && !archivingZeroRows) {
          const setActivas = new Set(ubisActivas);
          const itemsRacks = parsedAll.filter((it) =>
            setActivas.has(it.colH_Ubicacion.trim().toLowerCase())
          );
          if (itemsRacks.length > 0) {
            setItemsList(itemsRacks);
          }
        }
      }
    } catch {
      // Silencioso en segundo plano
    } finally {
      isSyncingRef.current = false;
    }
  }, [saving, archivingZeroRows, recomputeUbicacionesEstado, searchTerm]);

  useEffect(() => {
    syncInventarioEnMemoria();

    const interval = setInterval(() => {
      syncInventarioEnMemoria();
    }, 2000);

    const onVisibilityChange = () => {
      if (!document.hidden) syncInventarioEnMemoria();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [syncInventarioEnMemoria]);

  // Cerrar dropdowns de ubicaciones y sugerencias de búsqueda al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ubiContainerRef.current && !ubiContainerRef.current.contains(e.target as Node)) {
        setShowUbiDropdown(false);
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Construye y abre la vista agrupada de todos los sizes (Size Breakdown) para un estilo+color
  const abrirSizeBreakdownParaEditar = (baseLabel: string, matchingItems: InventoryItem[]) => {
    const sorted = [...matchingItems].sort((a, b) => {
      const sa = splitItemBaseAndSize(a.colC_Item).size;
      const sb = splitItemBaseAndSize(b.colC_Item).size;
      const diff = sizeSortWeight(sa) - sizeSortWeight(sb);
      if (diff !== 0) return diff;
      return a.colC_Item.localeCompare(b.colC_Item);
    });

    const drafts: SizeBreakdownDraftRow[] = sorted.map((it) => {
      const { size } = splitItemBaseAndSize(it.colC_Item);
      return {
        item: it,
        sizeLabel: size || it.colC_Item,
        colB: it.colB_Codigo,
        colD: it.colD_NetSuite,
        colE: it.colE_Newsoft,
        colG: it.colG_Salida,
        colN: it.colN_Nave7,
      };
    });

    const allAlreadyValidated =
      sorted.length > 0 && sorted.every((it) => it.colA_Validado);
    const allAlreadyLocked =
      sorted.length > 0 && sorted.every((it) => it.colI_Candado);

    setSelectedItem(null);
    setIsCreatingBreakdown(false);
    setLastNotFoundQuery('');
    setSizeBreakdownBaseLabel(baseLabel);
    setSizeBreakdownRows(drafts);
    setFocusedBreakdownRowKey(drafts[0]?.item.rowNumber ?? null);
    setBreakdownColA(allAlreadyValidated);
    setBreakdownColI(allAlreadyLocked);
    setBreakdownUbicacion(sorted[0]?.colH_Ubicacion || selectedUbicaciones[0] || '');
    setBreakdownComentario('');
    setBreakdownHasPendingChanges(false);
    setIsUnlockedByPin(false);
  };

  // Abre el formulario para crear un ítem o Size Breakdown desde cero cuando no existe en el sistema
  const abrirCrearNuevoSizeBreakdown = (initialBaseText = '') => {
    const cleanInput = (initialBaseText || searchTerm).trim().toUpperCase();
    const { base, size } = splitItemBaseAndSize(cleanInput);
    const defaultUbi =
      selectedUbicaciones[0] || ubicacionInput.trim().toUpperCase() || '';

    const tempId = `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newRow: SizeBreakdownDraftRow = {
      tempId,
      isNew: true,
      item: {
        rowNumber: -1,
        colA_Validado: true,
        colB_Codigo: '',
        colC_Item: cleanInput,
        colD_NetSuite: 0,
        colE_Newsoft: 0,
        colF_Diferencia: 0,
        colG_Salida: 0,
        colH_Ubicacion: defaultUbi,
        colI_Candado: false,
        colL_Comentario: '',
        colN_Nave7: 0,
        isLocked: false,
      },
      sizeLabel: size || '',
      colB: '',
      colD: 0,
      colE: 0,
      colG: 0,
      colN: 0,
    };

    setNotification(null);
    setSelectedItem(null);
    setIsCreatingBreakdown(true);
    setSizeBreakdownBaseLabel(base || cleanInput);
    setSizeBreakdownRows([newRow]);
    setFocusedBreakdownRowKey(tempId);
    setBreakdownColA(true);
    setBreakdownColI(false);
    setBreakdownUbicacion(defaultUbi);
    setBreakdownComentario('');
    setBreakdownHasPendingChanges(true);
    setIsUnlockedByPin(false);
  };

  // Añadir una fila nueva de Size (existente o en modo creación) con código editable
  const handleAgregarFilaSize = () => {
    const defaultUbi =
      breakdownUbicacion.trim().toUpperCase() || selectedUbicaciones[0] || '';
    const tempId = `new_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newRow: SizeBreakdownDraftRow = {
      tempId,
      isNew: true,
      item: {
        rowNumber: -1,
        colA_Validado: breakdownColA,
        colB_Codigo: '',
        colC_Item: sizeBreakdownBaseLabel,
        colD_NetSuite: 0,
        colE_Newsoft: 0,
        colF_Diferencia: 0,
        colG_Salida: 0,
        colH_Ubicacion: defaultUbi,
        colI_Candado: false,
        colL_Comentario: '',
        colN_Nave7: 0,
        isLocked: false,
      },
      sizeLabel: '',
      colB: '',
      colD: 0,
      colE: 0,
      colG: 0,
      colN: 0,
    };
    setSizeBreakdownRows((prev) => [...prev, newRow]);
    setFocusedBreakdownRowKey(tempId);
    setBreakdownHasPendingChanges(true);
  };

  const handleEliminarFilaNuevaSize = (tempId: string) => {
    setSizeBreakdownRows((prev) => {
      const next = prev.filter((r) => r.tempId !== tempId);
      setBreakdownHasPendingChanges(next.some((r) => r.isNew));
      return next;
    });
    if (focusedBreakdownRowKey === tempId) {
      setFocusedBreakdownRowKey(null);
    }
  };

  const seleccionarItemParaEditar = useCallback((it: InventoryItem) => {
    setIsCreatingBreakdown(false);
    setSizeBreakdownRows([]);
    setFocusedBreakdownRowKey(null);
    setSizeBreakdownBaseLabel('');
    setBreakdownHasPendingChanges(false);
    setLastNotFoundQuery('');
    setSelectedItem(it);
    setColA(it.colA_Validado);
    setColB(it.colB_Codigo);
    setColC(it.colC_Item);
    setColD(it.colD_NetSuite);
    setColE(it.colE_Newsoft);
    setColG(it.colG_Salida);
    setColH(it.colH_Ubicacion);
    setColI(it.colI_Candado);
    setColL(it.colL_Comentario || '');
    setColN(it.colN_Nave7 || 0);
    setIsUnlockedByPin(false);
  }, []);

  // Subir o bajar entre ítems en la lista izquierda usando ArrowUp / ArrowDown del teclado
  useEffect(() => {
    const handleGlobalArrowNavigation = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (itemsList.length === 0) return;
      if (showPrintModal || showPinModal || Boolean(archiveZeroTarget) || showUbiDropdown || showSearchDropdown) return;

      const active = document.activeElement as HTMLElement | null;
      const isEditingFormField =
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT');

      if (isEditingFormField) return;

      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const currentIdx = selectedItem
        ? itemsList.findIndex((it) => it.rowNumber === selectedItem.rowNumber)
        : -1;

      const nextIdx =
        currentIdx === -1
          ? step === 1
            ? 0
            : itemsList.length - 1
          : Math.max(0, Math.min(itemsList.length - 1, currentIdx + step));

      const nextItem = itemsList[nextIdx];
      if (nextItem) {
        seleccionarItemParaEditar(nextItem);
        const cardEl = leftListItemRefs.current[nextItem.rowNumber];
        cardEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };

    window.addEventListener('keydown', handleGlobalArrowNavigation);
    return () => window.removeEventListener('keydown', handleGlobalArrowNavigation);
  }, [
    itemsList,
    selectedItem,
    showPrintModal,
    showPinModal,
    archiveZeroTarget,
    showUbiDropdown,
    showSearchDropdown,
    seleccionarItemParaEditar,
  ]);

  // Detecta si la lista encontrada corresponde a un Size Breakdown de un mismo estilo+color (sin talla fija buscada)
  const detectarSizeBreakdown = (
    busquedaRaw: string,
    encontrados: InventoryItem[]
  ): { isBreakdown: boolean; baseLabel: string; breakdownItems: InventoryItem[] } => {
    if (encontrados.length < 2) {
      return { isBreakdown: false, baseLabel: '', breakdownItems: [] };
    }
    const qClean = busquedaRaw.trim();
    const { size: queryHasSize } = splitItemBaseAndSize(qClean);
    if (queryHasSize) {
      return { isBreakdown: false, baseLabel: '', breakdownItems: [] };
    }

    const groups = new Map<string, { label: string; items: InventoryItem[] }>();
    for (const it of encontrados) {
      const { base } = splitItemBaseAndSize(it.colC_Item);
      const key = base.toUpperCase();
      if (!groups.has(key)) {
        groups.set(key, { label: base, items: [] });
      }
      groups.get(key)!.items.push(it);
    }

    const exactGroup = groups.get(qClean.toUpperCase());
    if (exactGroup && exactGroup.items.length >= 2) {
      return { isBreakdown: true, baseLabel: exactGroup.label, breakdownItems: exactGroup.items };
    }

    if (groups.size === 1) {
      const onlyGroup = Array.from(groups.values())[0];
      if (onlyGroup.items.length >= 2) {
        return { isBreakdown: true, baseLabel: onlyGroup.label, breakdownItems: onlyGroup.items };
      }
    }

    return { isBreakdown: false, baseLabel: '', breakdownItems: [] };
  };

  // Búsqueda instantánea en memoria (<1ms) soportando estilo+color (Size Breakdown), código individual y ubicaciones
  const ejecutarBusqueda = async (
    queryTerm = searchTerm,
    ubisList: string[] = selectedUbicaciones
  ) => {
    setNotification(null);
    setIsUnlockedByPin(false);
    setLastNotFoundQuery('');
    setShowSearchDropdown(false);

    const busqueda = queryTerm.trim().toLowerCase();
    const ubisNorm = ubisList.map((u) => u.trim().toLowerCase()).filter(Boolean);
    const tieneTerminoArticulo = busqueda !== '';

    // 1. VÍA RÁPIDA EN MEMORIA LOCAL (0ms de latencia de red)
    if (allInventoryRef.current.length > 0) {
      const base = allInventoryRef.current;

      if (tieneTerminoArticulo) {
        const exactosCodigo = base.filter((it) => it.colB_Codigo.trim().toLowerCase() === busqueda);
        const encontrados =
          exactosCodigo.length > 0
            ? exactosCodigo
            : base
                .filter(
                  (it) =>
                    it.colB_Codigo.toLowerCase().includes(busqueda) ||
                    it.colC_Item.toLowerCase().includes(busqueda)
                )
                .slice(0, 200);

        if (encontrados.length === 0) {
          setItemsList([]);
          setSelectedItem(null);
          setIsCreatingBreakdown(false);
          setSizeBreakdownRows([]);
          setFocusedBreakdownRowKey(null);
          setSizeBreakdownBaseLabel('');
          setBreakdownHasPendingChanges(false);
          setLastNotFoundQuery(queryTerm.trim());
          setNotification({
            type: 'error',
            text: `No se encontraron artículos con "${queryTerm.trim()}". Puedes crearlo ahora mismo con su código y ubicación.`,
          });
          return;
        }

        const ordenados = [...encontrados].sort((a, b) => {
          const sa = splitItemBaseAndSize(a.colC_Item).size;
          const sb = splitItemBaseAndSize(b.colC_Item).size;
          const diff = sizeSortWeight(sa) - sizeSortWeight(sb);
          if (diff !== 0) return diff;
          return a.colC_Item.localeCompare(b.colC_Item);
        });

        const breakdownCheck = detectarSizeBreakdown(queryTerm, ordenados);

        if (breakdownCheck.isBreakdown) {
          const ubisUnicas = Array.from(
            new Set(
              breakdownCheck.breakdownItems
                .map((it) => it.colH_Ubicacion.trim())
                .filter((u) => u && u !== '-')
            )
          );
          if (ubisUnicas.length > 0) {
            setSelectedUbicaciones(ubisUnicas);
            setUbicacionInput('');
          }
          setItemsList(breakdownCheck.breakdownItems);
          abrirSizeBreakdownParaEditar(breakdownCheck.baseLabel, breakdownCheck.breakdownItems);
          return;
        }

        const primerItem = ordenados[0];
        const ubicacionDetectada = primerItem.colH_Ubicacion;

        if (ordenados.length > 1) {
          setItemsList(ordenados);
        } else if (ubicacionDetectada && ubicacionDetectada !== '-') {
          setSelectedUbicaciones([ubicacionDetectada]);
          setUbicacionInput('');
          const itemsRack = base.filter(
            (it) => it.colH_Ubicacion.trim().toLowerCase() === ubicacionDetectada.trim().toLowerCase()
          );
          setItemsList(itemsRack.length > 0 ? itemsRack : ordenados);
        } else {
          setItemsList(ordenados);
        }

        seleccionarItemParaEditar(primerItem);
        return;
      } else {
        setIsCreatingBreakdown(false);
        setSizeBreakdownRows([]);
        setFocusedBreakdownRowKey(null);
        setSizeBreakdownBaseLabel('');
        setBreakdownHasPendingChanges(false);
        if (ubisNorm.length === 0) {
          setItemsList(base.slice(0, 200));
          return;
        }

        const setUbis = new Set(ubisNorm);
        const filtradosUbi = base.filter((it) =>
          setUbis.has(it.colH_Ubicacion.trim().toLowerCase())
        );

        if (filtradosUbi.length === 0) {
          setItemsList([]);
          setNotification({ type: 'error', text: 'No se encontraron artículos en las ubicaciones seleccionadas.' });
          return;
        }

        setItemsList(filtradosUbi);
        if (filtradosUbi.length === 1) {
          seleccionarItemParaEditar(filtradosUbi[0]);
        }
        return;
      }
    }

    // 2. RESPALDO POR APPS SCRIPT
    const primeraUbi = ubisList[0] || '';
    setSearching(true);
    try {
      const data = await queryGAS({
        action: 'SEARCH_ITEM',
        query: queryTerm.trim(),
        ubicacion: tieneTerminoArticulo ? '' : primeraUbi.trim()
      });

      if (data && data.success) {
        const items: InventoryItem[] = Array.isArray(data.items) ? data.items : (data.item ? [data.item] : []);

        if (tieneTerminoArticulo && items.length > 0) {
          const breakdownCheck = detectarSizeBreakdown(queryTerm, items);
          if (breakdownCheck.isBreakdown) {
            setItemsList(breakdownCheck.breakdownItems);
            abrirSizeBreakdownParaEditar(breakdownCheck.baseLabel, breakdownCheck.breakdownItems);
            return;
          }

          const primerItem = items[0];
          const ubicacionDetectada = primerItem.colH_Ubicacion;

          if (ubicacionDetectada) {
            setSelectedUbicaciones([ubicacionDetectada]);
            setUbicacionInput('');

            const dataRack = await queryGAS({
              action: 'SEARCH_ITEM',
              query: '',
              ubicacion: ubicacionDetectada
            });

            if (dataRack && dataRack.success && Array.isArray(dataRack.items)) {
              setItemsList(dataRack.items);
            } else {
              setItemsList(items);
            }
          } else {
            setItemsList(items);
          }

          seleccionarItemParaEditar(primerItem);
        } else {
          setItemsList(items);
          if (items.length === 1) {
            seleccionarItemParaEditar(items[0]);
          }
        }
      } else {
        setItemsList([]);
        if (tieneTerminoArticulo) {
          setLastNotFoundQuery(queryTerm.trim());
        }
        setNotification({ type: 'error', text: data?.error || 'No se encontraron artículos con ese criterio.' });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al consultar datos: ' + err.message });
    } finally {
      setSearching(false);
    }
  };

  // Marcar o desmarcar una ubicación individual con su casilla
  const handleToggleUbicacion = (ubi: string) => {
    if (isUbicacionLocked(ubi)) {
      setNotification({
        type: 'error',
        text: `La localidad ${ubi} está cerrada (todos sus ítems están cerrados). Haz clic en su candado 🔒 para abrirla primero.`,
      });
      return;
    }

    const exists = selectedUbicaciones.some((u) => u.toLowerCase() === ubi.toLowerCase());
    const nextList = exists
      ? selectedUbicaciones.filter((u) => u.toLowerCase() !== ubi.toLowerCase())
      : [...selectedUbicaciones, ubi];

    setSearchTerm('');
    setLastNotFoundQuery('');
    setIsCreatingBreakdown(false);
    setSelectedUbicaciones(nextList);
    setSelectedItem(null);
    setSizeBreakdownRows([]);
    setFocusedBreakdownRowKey(null);
    setSizeBreakdownBaseLabel('');
    setBreakdownHasPendingChanges(false);
    ejecutarBusqueda('', nextList);
  };

  // Limpiar todas las ubicaciones seleccionadas o mostrar todas
  const handleClearUbicaciones = () => {
    setSearchTerm('');
    setLastNotFoundQuery('');
    setIsCreatingBreakdown(false);
    setSelectedUbicaciones([]);
    setUbicacionInput('');
    setShowUbiDropdown(false);
    setSelectedItem(null);
    setSizeBreakdownRows([]);
    setFocusedBreakdownRowKey(null);
    setSizeBreakdownBaseLabel('');
    setBreakdownHasPendingChanges(false);
    ejecutarBusqueda('', []);
  };

  const handleCerrarFormulario = () => {
    setSelectedItem(null);
    setIsCreatingBreakdown(false);
    setSizeBreakdownRows([]);
    setFocusedBreakdownRowKey(null);
    setSizeBreakdownBaseLabel('');
    setBreakdownHasPendingChanges(false);
    setIsUnlockedByPin(false);
    setNotification(null);
    setShowCalculator(false);
  };

  // Subgrupos de las ubicaciones activas para el modal de impresión
  const faltanValidarList = itemsList.filter((it) => !it.colA_Validado);
  const faltanCerrarList = itemsList.filter((it) => !it.colI_Candado);

  // Abrir modal de confirmación para mover el artículo seleccionado en 0 a la pestaña "ELIMINADOS EN 0"
  const handlePromptArchiveZero = (item: InventoryItem) => {
    setArchiveZeroTarget(item);
    setArchiveZeroPinInput('');
    setArchiveZeroPinError(false);
  };

  // Ejecutar traslado a la pestaña "ELIMINADOS EN 0" y borrado de la hoja "PROGRESO"
  const handleConfirmArchiveZero = async () => {
    if (archiveZeroPinInput.trim() !== MASTER_PIN || !archiveZeroTarget) {
      setArchiveZeroPinError(true);
      return;
    }

    const targetToMove = archiveZeroTarget;
    setArchiveZeroTarget(null);
    setArchiveZeroPinInput('');
    setArchiveZeroPinError(false);
    setArchivingZeroRows(true);
    setNotification(null);

    try {
      const res = await queryGAS({
        action: 'ARCHIVE_ZERO_ITEMS',
        payload: JSON.stringify({
          usuario: activeUserLabel,
          items: [
            {
              rowNumber: targetToMove.rowNumber,
              codigo: targetToMove.colB_Codigo,
            },
          ],
        }),
      });

      if (res && res.success) {
        const movedRowSet = new Set<number>(
          Array.isArray(res.deletedRows) && res.deletedRows.length > 0
            ? res.deletedRows
            : [targetToMove.rowNumber]
        );

        setItemsList((prev) => prev.filter((it) => !movedRowSet.has(it.rowNumber)));
        allInventoryRef.current = allInventoryRef.current.filter(
          (it) => !movedRowSet.has(it.rowNumber)
        );
        setInventoryVersion((v) => v + 1);
        recomputeUbicacionesEstado(allInventoryRef.current);

        if (selectedItem && movedRowSet.has(selectedItem.rowNumber)) {
          setSelectedItem(null);
          setIsUnlockedByPin(false);
        }

        setNotification({
          type: 'success',
          text:
            res.message ||
            `Artículo ${targetToMove.colB_Codigo} en 0 movido a la pestaña "ELIMINADOS EN 0".`,
        });

        setTimeout(() => {
          syncInventarioEnMemoria();
        }, 1200);
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo mover el artículo en 0.',
        });
      }
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: 'Error al mover artículo en 0: ' + err.message,
      });
    } finally {
      setArchivingZeroRows(false);
    }
  };

  // Imprimir hoja de conteo/auditoría con todas las ubicaciones marcadas
  const handlePrintUbicacion = (mode: 'ALL' | 'PENDIENTE_VALIDAR' | 'PENDIENTE_CERRAR') => {
    setShowPrintModal(false);

    const targetItems =
      mode === 'PENDIENTE_VALIDAR'
        ? faltanValidarList
        : mode === 'PENDIENTE_CERRAR'
        ? faltanCerrarList
        : itemsList;

    if (targetItems.length === 0) {
      setNotification({
        type: 'error',
        text: 'No hay artículos pendientes en esa categoría para imprimir.',
      });
      return;
    }

    const filterTitle =
      mode === 'PENDIENTE_VALIDAR'
        ? 'FALTAN POR VALIDAR (COL A)'
        : mode === 'PENDIENTE_CERRAR'
        ? 'FALTAN POR CERRAR CANDADO (COL I)'
        : 'TODOS LOS ARTÍCULOS';

    const labelLocalidad =
      selectedUbicaciones.length > 0
        ? selectedUbicaciones.join(', ')
        : ubicacionInput.trim().toUpperCase() || 'TODAS LAS UBICACIONES';

    const fechaHora = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const totalNetSuite = targetItems.reduce((acc, it) => acc + (Number(it.colD_NetSuite) || 0), 0);
    const totalNewsoft = targetItems.reduce(
      (acc, it) =>
        acc + ((Number(it.colE_Newsoft) || 0) - (Number(it.colG_Salida) || 0)) + (Number(it.colN_Nave7) || 0),
      0
    );

    const rowsHtml = targetItems
      .map((it, index) => {
        const bal = ((Number(it.colE_Newsoft) || 0) - (Number(it.colG_Salida) || 0)) + (Number(it.colN_Nave7) || 0);
        const dif = bal - (Number(it.colD_NetSuite) || 0);
        const estadoTexto = it.colI_Candado
          ? 'CERRADO'
          : it.colA_Validado
          ? 'VALIDADO (SIN CERRAR)'
          : 'SIN VALIDAR';

        return `
          <tr>
            <td style="text-align:center;">${index + 1}</td>
            <td style="font-family:monospace;font-weight:bold;">${escapeHtml(it.colB_Codigo)}</td>
            <td>${escapeHtml(it.colC_Item)}</td>
            <td style="text-align:center;font-weight:bold;">${escapeHtml(it.colH_Ubicacion || labelLocalidad)}</td>
            <td style="text-align:center;font-weight:bold;">${it.colD_NetSuite}</td>
            <td style="text-align:center;font-weight:bold;">${bal}</td>
            <td style="text-align:center;font-weight:bold;color:${dif === 0 ? '#047857' : '#be123c'};">${dif}</td>
            <td style="text-align:center;width:72px;"></td>
            <td style="text-align:center;font-size:9.5px;font-weight:bold;">${estadoTexto}</td>
            <td style="font-size:10px;">${escapeHtml(it.colL_Comentario || '')}</td>
          </tr>
        `;
      })
      .join('');

    const printWindow = window.open('', '_blank', 'width=1050,height=780');
    if (!printWindow) {
      setNotification({
        type: 'error',
        text: 'El navegador bloqueó la ventana de impresión. Permite las ventanas emergentes e inténtalo de nuevo.',
      });
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Inventario Localidad ${escapeHtml(labelLocalidad)} - ${escapeHtml(filterTitle)}</title>
        <style>
          @page { size: letter landscape; margin: 12mm; }
          body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; padding: 12px; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 12px; }
          .title { font-size: 17px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.5px; margin: 0; }
          .subtitle { font-size: 11px; color: #4b5563; margin-top: 3px; }
          .badge-ubi { font-size: 15px; font-weight: 900; font-family: monospace; border: 2px solid #111827; padding: 4px 14px; border-radius: 6px; background: #f3f4f6; text-align: right; max-width: 440px; }
          .badge-filter { display: block; font-size: 10px; font-family: Arial, sans-serif; color: #b91c1c; margin-top: 2px; }
          .summary { display: flex; gap: 20px; font-size: 11px; margin-bottom: 10px; background: #f9fafb; padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 4px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #111827; color: #ffffff; text-transform: uppercase; font-size: 9.5px; letter-spacing: 0.4px; padding: 6px 5px; border: 1px solid #111827; }
          td { border: 1px solid #9ca3af; padding: 5px; vertical-align: middle; }
          tr:nth-child(even) { background: #f9fafb; }
          .signatures { display: flex; justify-content: space-between; gap: 40px; margin-top: 28px; font-size: 11px; }
          .sig-box { flex: 1; border-top: 1px solid #111827; padding-top: 4px; text-align: center; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">Boombah Workspace • Hoja de Conteo de Inventario (Nave 6)</h1>
            <div class="subtitle">Fecha y hora de impresión: ${escapeHtml(fechaHora)}</div>
          </div>
          <div class="badge-ubi">
            LOCALIDAD: ${escapeHtml(labelLocalidad)}
            <span class="badge-filter">FILTRO: ${escapeHtml(filterTitle)}</span>
          </div>
        </div>

        <div class="summary">
          <div><strong>Artículos Impresos:</strong> ${targetItems.length} de ${itemsList.length}</div>
          <div><strong>Suma NetSuite (NS):</strong> ${totalNetSuite}</div>
          <div><strong>Suma Bal. Newsoft:</strong> ${totalNewsoft}</div>
          <div><strong>Diferencia Neta:</strong> ${totalNewsoft - totalNetSuite}</div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width:28px;">#</th>
              <th style="width:85px;">Código</th>
              <th>Ítem / Descripción</th>
              <th style="width:75px;">Ubicación</th>
              <th style="width:55px;">NS</th>
              <th style="width:65px;">Newsoft</th>
              <th style="width:50px;">DIF</th>
              <th style="width:75px;">Conteo Físico</th>
              <th style="width:95px;">Estado</th>
              <th style="width:145px;">Comentarios</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="signatures">
          <div class="sig-box">Contado por (Operador)</div>
          <div class="sig-box">Auditado por (Supervisor)</div>
          <div class="sig-box">Fecha / Hora de Cierre</div>
        </div>

        <script>
          window.onload = function() {
            window.focus();
            window.print();
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Cálculos dinámicos en tiempo real para ítem individual
  const numNetSuite = Number(colD) || 0;
  const numAlmacen = Number(colE) || 0;
  const numSalida = Number(colG) || 0;
  const numNave7 = Number(colN) || 0;
  const totalBalanceNewsoft = (numAlmacen - numSalida) + numNave7;
  const diferenciaCalculada = totalBalanceNewsoft - numNetSuite;
  const cuadranCantidades = totalBalanceNewsoft === numNetSuite;
  const selectedIsEnCero = numNetSuite === 0 && totalBalanceNewsoft === 0;
  const selectedEnRevision = Boolean(!colI && (tieneMarcaRevision(colL) || tieneMarcaRevision(selectedItem?.colL_Comentario || '')));

  const isLocked = Boolean(selectedItem?.isLocked && !isUnlockedByPin);

  // Detectar si el ítem individual tiene cambios pendientes sin guardar
  const hasIndividualChanges = useMemo(() => {
    if (!selectedItem) return false;
    return (
      colA !== selectedItem.colA_Validado ||
      colB.trim() !== selectedItem.colB_Codigo.trim() ||
      colC.trim() !== selectedItem.colC_Item.trim() ||
      (Number(colD) || 0) !== (Number(selectedItem.colD_NetSuite) || 0) ||
      (Number(colE) || 0) !== (Number(selectedItem.colE_Newsoft) || 0) ||
      (Number(colG) || 0) !== (Number(selectedItem.colG_Salida) || 0) ||
      (Number(colN) || 0) !== (Number(selectedItem.colN_Nave7) || 0) ||
      colH.trim().toUpperCase() !== selectedItem.colH_Ubicacion.trim().toUpperCase() ||
      colI !== selectedItem.colI_Candado ||
      colL !== (selectedItem.colL_Comentario || '')
    );
  }, [selectedItem, colA, colB, colC, colD, colE, colG, colN, colH, colI, colL]);

  // Sugerencias predictivas seguras mientras escribes (no tocan el formulario derecho hasta que hagas clic o Enter)
  const liveSearchSuggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (q.length < 2 || allInventoryRef.current.length === 0) {
      return {
        breakdowns: [] as { baseLabel: string; items: InventoryItem[]; ubicaciones: string[]; totalNs: number }[],
        items: [] as InventoryItem[],
      };
    }

    const base = allInventoryRef.current;
    const matched = base.filter(
      (it) =>
        it.colB_Codigo.toLowerCase().includes(q) ||
        it.colC_Item.toLowerCase().includes(q)
    );

    const breakdownMap = new Map<string, { baseLabel: string; items: InventoryItem[] }>();
    for (const it of matched) {
      const { base: itemBase, size } = splitItemBaseAndSize(it.colC_Item);
      if (!size) continue;
      const key = itemBase.toUpperCase();
      if (!breakdownMap.has(key)) {
        breakdownMap.set(key, { baseLabel: itemBase, items: [] });
      }
      breakdownMap.get(key)!.items.push(it);
    }

    const breakdowns = Array.from(breakdownMap.values())
      .filter((g) => g.items.length >= 2)
      .slice(0, 6)
      .map((g) => {
        const sorted = [...g.items].sort(
          (a, b) =>
            sizeSortWeight(splitItemBaseAndSize(a.colC_Item).size) -
            sizeSortWeight(splitItemBaseAndSize(b.colC_Item).size)
        );
        const ubicaciones = Array.from(
          new Set(
            sorted
              .map((it) => it.colH_Ubicacion.trim())
              .filter((u) => u && u !== '-')
          )
        );
        const totalNs = sorted.reduce((acc, it) => acc + (Number(it.colD_NetSuite) || 0), 0);
        return { baseLabel: g.baseLabel, items: sorted, ubicaciones, totalNs };
      });

    const items = [...matched]
      .sort((a, b) => {
        const aExact = a.colB_Codigo.trim().toLowerCase() === q ? 0 : 1;
        const bExact = b.colB_Codigo.trim().toLowerCase() === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.colC_Item.localeCompare(b.colC_Item);
      })
      .slice(0, 12);

    return { breakdowns, items };
  }, [searchTerm, inventoryVersion]);

  const confirmDiscardUnsavedIfNeeded = () => {
    const hasUnsaved = breakdownHasPendingChanges || hasIndividualChanges;
    if (!hasUnsaved) return true;
    return window.confirm(
      'Tienes cambios sin guardar en el artículo/Size Breakdown actual. ¿Deseas descartarlos y abrir el nuevo?'
    );
  };

  const handleSelectBreakdownSuggestion = (group: {
    baseLabel: string;
    items: InventoryItem[];
    ubicaciones: string[];
  }) => {
    if (!confirmDiscardUnsavedIfNeeded()) return;
    setSearchTerm(group.baseLabel);
    setShowSearchDropdown(false);
    setNotification(null);
    if (group.ubicaciones.length > 0) {
      setSelectedUbicaciones(group.ubicaciones);
      setUbicacionInput('');
    }
    setItemsList(group.items);
    abrirSizeBreakdownParaEditar(group.baseLabel, group.items);
  };

  const handleSelectSingleItemSuggestion = (item: InventoryItem) => {
    if (!confirmDiscardUnsavedIfNeeded()) return;
    setSearchTerm(item.colB_Codigo || item.colC_Item);
    setShowSearchDropdown(false);
    setNotification(null);
    const ubi = item.colH_Ubicacion.trim();
    if (ubi && ubi !== '-') {
      setSelectedUbicaciones([ubi]);
      setUbicacionInput('');
      const itemsRack = allInventoryRef.current.filter(
        (it) => it.colH_Ubicacion.trim().toLowerCase() === ubi.toLowerCase()
      );
      setItemsList(itemsRack.length > 0 ? itemsRack : [item]);
    } else {
      setItemsList([item]);
    }
    seleccionarItemParaEditar(item);
  };

  // Actualizar campo de una talla en el modo Size Breakdown y marcar cambios pendientes
  const handleUpdateSizeBreakdownField = (
    rowKey: string | number,
    field: 'sizeLabel' | 'colB' | 'colD' | 'colE' | 'colG' | 'colN',
    value: string
  ) => {
    setBreakdownHasPendingChanges(true);
    setSizeBreakdownRows((prev) =>
      prev.map((r) => {
        const key = r.isNew ? r.tempId : r.item.rowNumber;
        return key === rowKey ? { ...r, [field]: value } : r;
      })
    );
  };

  // Guardar todas las tallas del Size Breakdown (existentes en 1 llamada atómica + nuevas con CREATE_ITEM)
  const handleSaveSizeBreakdown = async () => {
    if (sizeBreakdownRows.length === 0 || saving || !breakdownHasPendingChanges) return;

    const baseClean = sizeBreakdownBaseLabel.trim().toUpperCase();
    const ubicacionFinal = breakdownUbicacion.trim().toUpperCase() || '-';

    if (!baseClean) {
      setNotification({
        type: 'error',
        text: 'Debes escribir el Estilo + Color / Nombre del Ítem.',
      });
      return;
    }

    const newRows = sizeBreakdownRows.filter((r) => r.isNew);
    const existingEditableRows = sizeBreakdownRows.filter(
      (r) => !r.isNew && (!r.item.isLocked || isUnlockedByPin)
    );

    if (newRows.length === 0 && existingEditableRows.length === 0) {
      setNotification({
        type: 'error',
        text: 'Todas las tallas de este Size Breakdown están cerradas con candado. Desbloquea con PIN para editarlas o agrega una talla nueva.',
      });
      return;
    }

    // Validar que las filas nuevas tengan Código Componente (Col B)
    for (let i = 0; i < newRows.length; i++) {
      const nr = newRows[i];
      if (!String(nr.colB || '').trim()) {
        setNotification({
          type: 'error',
          text: `Falta el Código Componente (Col B) en la fila nueva${nr.sizeLabel ? ` (Size ${nr.sizeLabel})` : ''}.`,
        });
        return;
      }
    }

    setSaving(true);
    setNotification(null);
    setSavingBreakdownProgress(
      newRows.length > 0 && existingEditableRows.length === 0
        ? `Creando ${newRows.length} artículo(s) nuevo(s)...`
        : `Guardando Size Breakdown (${existingEditableRows.length + newRows.length} tallas)...`
    );

    const updatedMap = new Map<number, InventoryItem>();
    const createdItemsList: InventoryItem[] = [];
    const batchPayloads: Record<string, any>[] = [];

    for (let i = 0; i < existingEditableRows.length; i++) {
      const draft = existingEditableRows[i];
      const orig = draft.item;

      const nsVal = Number(draft.colD) || 0;
      const almVal = Number(draft.colE) || 0;
      const salVal = Number(draft.colG) || 0;
      const n7Val = Number(draft.colN) || 0;
      const balVal = (almVal - salVal) + n7Val;
      const difVal = balVal - nsVal;
      const canLockThisRow = Boolean(breakdownColI && balVal === nsVal);
      const codeFinal = String(draft.colB || orig.colB_Codigo).trim();
      const baseComent = breakdownComentario.trim() ? breakdownComentario.trim() : orig.colL_Comentario;
      const comentarioFinal = canLockThisRow ? limpiarEtiquetaRevision(baseComent) : baseComent;

      batchPayloads.push({
        rowNumber: orig.rowNumber,
        codigo: codeFinal,
        colA: breakdownColA,
        colB: codeFinal,
        colC: orig.colC_Item,
        colD: nsVal,
        colE: almVal,
        colG: salVal,
        colH: ubicacionFinal !== '-' ? ubicacionFinal : orig.colH_Ubicacion,
        colI: canLockThisRow,
        ...(canLockThisRow ? { colO: true, usuario: activeUserLabel } : {}),
        colL: comentarioFinal,
        colN: n7Val,
      });

      updatedMap.set(orig.rowNumber, {
        ...orig,
        colA_Validado: breakdownColA,
        colB_Codigo: codeFinal,
        colD_NetSuite: nsVal,
        colE_Newsoft: almVal,
        colG_Salida: salVal,
        colN_Nave7: n7Val,
        colF_Diferencia: difVal,
        colH_Ubicacion: ubicacionFinal !== '-' ? ubicacionFinal : orig.colH_Ubicacion,
        colI_Candado: canLockThisRow,
        colL_Comentario: comentarioFinal,
        isLocked: Boolean(breakdownColA && canLockThisRow),
      });
    }

    try {
      // 1. Guardar las filas existentes en 1 sola llamada atómica
      if (batchPayloads.length > 0) {
        const batchRes = await postGAS({
          action: 'BATCH_UPDATE_ITEMS',
          payload: {
            forceUnlock: isUnlockedByPin,
            items: batchPayloads,
          },
        });

        if (batchRes && batchRes.error === 'Acción desconocida') {
          for (let i = 0; i < batchPayloads.length; i++) {
            const itemPayload = { ...batchPayloads[i], forceUnlock: isUnlockedByPin };
            const singleRes = await postGAS({
              action: 'UPDATE_ITEM',
              payload: itemPayload,
            });
            if (!singleRes || !singleRes.success) {
              throw new Error(
                singleRes?.error || `Error guardando la talla ${existingEditableRows[i].sizeLabel}.`
              );
            }
          }
        } else if (!batchRes || !batchRes.success) {
          throw new Error(batchRes?.error || 'No se pudo guardar el Size Breakdown.');
        }

        for (const upd of updatedMap.values()) {
          const balVal = (upd.colE_Newsoft - upd.colG_Salida) + upd.colN_Nave7;
          recordOperatorActivity(
            upd.colI_Candado ? 'CERRADO' : upd.colA_Validado ? 'VALIDADO' : 'EDICION',
            {
              codigo: upd.colB_Codigo,
              item: upd.colC_Item,
              ubicacion: upd.colH_Ubicacion,
              cantidad: balVal,
            }
          );
        }
      }

      // 2. Crear las filas nuevas con CREATE_ITEM (anti-duplicados)
      for (let j = 0; j < newRows.length; j++) {
        const nr = newRows[j];
        const sizeClean = String(nr.sizeLabel || '').trim().toUpperCase();
        const codeClean = String(nr.colB || '').trim();
        const fullItemDesc = sizeClean ? `${baseClean}-${sizeClean}` : baseClean;
        const nsVal = Number(nr.colD) || 0;
        const almVal = Number(nr.colE) || 0;
        const salVal = Number(nr.colG) || 0;
        const n7Val = Number(nr.colN) || 0;
        const balVal = (almVal - salVal) + n7Val;
        const difVal = balVal - nsVal;

        setSavingBreakdownProgress(
          `Creando talla nueva ${j + 1}/${newRows.length} (${sizeClean || fullItemDesc})...`
        );

        const createRes = await postGAS({
          action: 'CREATE_ITEM',
          payload: {
            codigo: codeClean,
            item: fullItemDesc,
            ns: nsVal,
            almacen: almVal,
            salida: salVal,
            nave7: n7Val,
            ubicacion: ubicacionFinal,
            comentario: breakdownComentario.trim(),
            validado: breakdownColA,
          },
        });

        if (!createRes || !createRes.success) {
          throw new Error(
            createRes?.error || `No se pudo crear el ítem "${codeClean} - ${fullItemDesc}".`
          );
        }

        const newInventoryItem: InventoryItem = {
          rowNumber: Number(createRes.rowNumber) || allInventoryRef.current.length + 4,
          colA_Validado: breakdownColA,
          colB_Codigo: codeClean,
          colC_Item: fullItemDesc,
          colD_NetSuite: nsVal,
          colE_Newsoft: almVal,
          colF_Diferencia: difVal,
          colG_Salida: salVal,
          colH_Ubicacion: ubicacionFinal,
          colI_Candado: false,
          colL_Comentario: breakdownComentario.trim(),
          colN_Nave7: n7Val,
          isLocked: false,
        };

        createdItemsList.push(newInventoryItem);

        recordOperatorActivity('CREACION', {
          codigo: codeClean,
          item: fullItemDesc,
          ubicacion: ubicacionFinal,
          cantidad: balVal,
        });
      }

      // Actualizar caché en memoria y listas en pantalla
      const mergedAll = [
        ...allInventoryRef.current.map((it) => updatedMap.get(it.rowNumber) || it),
        ...createdItemsList,
      ];
      allInventoryRef.current = mergedAll;
      setInventoryVersion((v) => v + 1);
      recomputeUbicacionesEstado(mergedAll);

      const finalGroupItems = [
        ...sizeBreakdownRows
          .filter((r) => !r.isNew)
          .map((r) => updatedMap.get(r.item.rowNumber) || r.item),
        ...createdItemsList,
      ].sort((a, b) => {
        const sa = splitItemBaseAndSize(a.colC_Item).size;
        const sb = splitItemBaseAndSize(b.colC_Item).size;
        const diff = sizeSortWeight(sa) - sizeSortWeight(sb);
        if (diff !== 0) return diff;
        return a.colC_Item.localeCompare(b.colC_Item);
      });

      if (ubicacionFinal && ubicacionFinal !== '-') {
        setSelectedUbicaciones([ubicacionFinal]);
      }
      setItemsList(finalGroupItems);
      setIsCreatingBreakdown(false);
      setLastNotFoundQuery('');
      abrirSizeBreakdownParaEditar(baseClean, finalGroupItems);
      setBreakdownHasPendingChanges(false);
      setIsUnlockedByPin(false);

      const totalSavedCount = updatedMap.size + createdItemsList.length;
      setNotification({
        type: 'success',
        text: `¡${totalSavedCount} talla(s) de Size Breakdown (${baseClean}) guardadas${createdItemsList.length > 0 ? ` (${createdItemsList.length} nueva(s) creada(s))` : ''} correctamente!`,
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        text: `Error al guardar Size Breakdown: ${err.message || String(err)}`,
      });
    } finally {
      setSaving(false);
      setSavingBreakdownProgress('');
    }
  };

  const handleCalcBtn = (val: string) => {
    if (val === 'C') {
      setCalcDisplay('');
    } else if (val === '=') {
      try {
        const sanitized = calcDisplay.replace(/[^0-9+\-*/.]/g, '');
        const res = Function(`'use strict'; return (${sanitized})`)();
        setCalcDisplay(String(res));
      } catch {
        setCalcDisplay('Error');
      }
    } else {
      setCalcDisplay(prev => prev + val);
    }
  };

  const handleSendSlackAlert = async () => {
    if (!selectedItem) return;
    setSendingSlack(true);
    setNotification(null);

    const payload = {
      rowNumber: selectedItem.rowNumber,
      codigo: colB,
      item: colC,
      ubicacion: colH,
      ns: numNetSuite,
      almacen: numAlmacen,
      salida: numSalida,
      nave7: numNave7,
      newsoft: totalBalanceNewsoft,
      dif: diferenciaCalculada,
      comentario: colL
    };

    try {
      const res = await queryGAS({
        action: 'SEND_SLACK_ALERT',
        payload: JSON.stringify(payload)
      });

      if (res && res.success) {
        const comentarioActualizado =
          res.nuevoComentario ||
          (/\[REVISIÓN/i.test(colL) ? colL : `[REVISIÓN SLACK] ${colL}`.trim());

        setColA(true);
        setColI(false);
        setColL(comentarioActualizado);

        const updatedItem: InventoryItem = {
          ...selectedItem,
          colA_Validado: true,
          colI_Candado: false,
          colL_Comentario: comentarioActualizado,
          isLocked: false
        };
        setSelectedItem(updatedItem);
        setItemsList((prev) =>
          prev.map((it) => (it.rowNumber === selectedItem.rowNumber ? updatedItem : it))
        );
        allInventoryRef.current = allInventoryRef.current.map((it) =>
          it.rowNumber === selectedItem.rowNumber ? updatedItem : it
        );
        setInventoryVersion((v) => v + 1);
        recomputeUbicacionesEstado(allInventoryRef.current);

        recordOperatorActivity('SLACK', {
          codigo: colB,
          item: colC,
          ubicacion: colH,
          cantidad: totalBalanceNewsoft,
        });

        setNotification({
          type: 'success',
          text: res.message || `Alerta del ítem ${colB} enviada a Slack y movida a Revisión.`
        });
      } else {
        setNotification({
          type: 'error',
          text: res?.error || 'No se pudo enviar la alerta a Slack.'
        });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al enviar a Slack: ' + err.message });
    } finally {
      setSendingSlack(false);
    }
  };

  const handleSave = async () => {
    if (!selectedItem || !hasIndividualChanges) return;

    if (isLocked) {
      setNotification({ type: 'error', text: 'El registro está bloqueado. Requiere PIN de desbloqueo.' });
      return;
    }

    if (colI && !cuadranCantidades) {
      setNotification({ type: 'error', text: 'No puedes cerrar el candado (Col I): El Balance Newsoft debe coincidir con NetSuite.' });
      return;
    }

    setSaving(true);
    setNotification(null);

    const willBeLocked = Boolean(colA && colI);
    const comentarioFinal = colI ? limpiarEtiquetaRevision(colL) : colL;

    const payload = {
      rowNumber: selectedItem.rowNumber,
      codigo: colB,
      colA,
      colB,
      colC,
      colD: Number(colD) || 0,
      colE: Number(colE) || 0,
      colG: Number(colG) || 0,
      colH,
      colI,
      ...(colI ? { colO: true, usuario: activeUserLabel } : {}),
      colL: comentarioFinal,
      colN: Number(colN) || 0,
      forceUnlock: isUnlockedByPin
    };

    try {
      const data = await queryGAS({
        action: 'UPDATE_ITEM',
        payload: JSON.stringify(payload)
      });

      if (data && data.success) {
        setColL(comentarioFinal);

        const actividadMeta = {
          codigo: colB,
          item: colC,
          ubicacion: colH,
          cantidad: totalBalanceNewsoft,
        };

        if (colI && !selectedItem.colI_Candado) {
          recordOperatorActivity('CERRADO', actividadMeta);
        } else if (colA && !selectedItem.colA_Validado) {
          recordOperatorActivity('VALIDADO', actividadMeta);
        } else {
          recordOperatorActivity('EDICION', actividadMeta);
        }

        const updatedItem: InventoryItem = {
          ...selectedItem,
          ...payload,
          colA_Validado: colA,
          colB_Codigo: colB,
          colC_Item: colC,
          colD_NetSuite: Number(colD) || 0,
          colE_Newsoft: Number(colE) || 0,
          colG_Salida: Number(colG) || 0,
          colN_Nave7: Number(colN) || 0,
          colF_Diferencia: diferenciaCalculada,
          colH_Ubicacion: colH.trim().toUpperCase(),
          colI_Candado: colI,
          colL_Comentario: comentarioFinal,
          isLocked: willBeLocked
        };
        setSelectedItem(updatedItem);

        const nextAll = allInventoryRef.current.map(it =>
          it.rowNumber === selectedItem.rowNumber ? updatedItem : it
        );
        allInventoryRef.current = nextAll;
        setInventoryVersion((v) => v + 1);
        recomputeUbicacionesEstado(nextAll);

        const ubiKey = colH.trim().toUpperCase();
        const itemsEnEsaUbi = nextAll.filter((it) => it.colH_Ubicacion.trim().toUpperCase() === ubiKey);
        const localidadCompletaCerrada =
          itemsEnEsaUbi.length > 0 && itemsEnEsaUbi.every((it) => it.colA_Validado && it.colI_Candado);

        if (localidadCompletaCerrada) {
          setUnlockedUbicaciones((prev) => prev.filter((u) => u !== ubiKey));
          setForceClosedUbicaciones((prev) => (prev.includes(ubiKey) ? prev : [...prev, ubiKey]));
          setSelectedUbicaciones((prev) => prev.filter((u) => u.trim().toUpperCase() !== ubiKey));
          setItemsList((prev) => prev.filter((it) => it.colH_Ubicacion.trim().toUpperCase() !== ubiKey));
          setSelectedItem(null);
          setNotification({
            type: 'success',
            text: `Ítem ${colB} guardado. ¡Localidad ${colH} completada al 100% y cerrada automáticamente!`,
          });
        } else {
          setItemsList(prev => prev.map(it => it.rowNumber === selectedItem.rowNumber ? updatedItem : it));
          setNotification({
            type: 'success',
            text: `Ítem ${colB} guardado exitosamente en fila ${selectedItem.rowNumber}.`,
          });
        }

        setIsUnlockedByPin(false);
      } else {
        setNotification({ type: 'error', text: data?.error || 'No se pudo guardar el registro.' });
      }
    } catch (err: any) {
      setNotification({ type: 'error', text: 'Error al registrar: ' + err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleValidatePin = () => {
    if (pinInput === MASTER_PIN) {
      setIsUnlockedByPin(true);
      setShowPinModal(false);
      setPinInput('');
      setNotification({ type: 'success', text: 'Candado desbloqueado para edición.' });
    } else {
      setNotification({ type: 'error', text: 'PIN incorrecto.' });
      setPinInput('');
    }
  };

  const handleRequestPinByEmail = async () => {
    setSendingPinEmail(true);
    try {
      await queryGAS({ action: 'RECOVER_PIN' });
      setNotification({ type: 'success', text: 'Clave enviada a juan.mercado@dr.boombah.com' });
    } catch (e: any) {
      setNotification({ type: 'error', text: 'Error enviando correo: ' + e.message });
    } finally {
      setSendingPinEmail(false);
    }
  };

  const ubicacionesFiltradas = ubicacionesList.filter((u) =>
    u.toLowerCase().includes(ubicacionInput.toLowerCase())
  );

  const totalCerradasCount = useMemo(
    () => ubicacionesList.filter((u) => isUbicacionLocked(u)).length,
    [ubicacionesList, isUbicacionLocked]
  );

  // Totales calculados del Size Breakdown activo
  const breakdownTotals = useMemo(() => {
    let sumNs = 0;
    let sumAlm = 0;
    let sumSal = 0;
    let sumN7 = 0;
    let sumBal = 0;
    for (const r of sizeBreakdownRows) {
      const ns = Number(r.colD) || 0;
      const alm = Number(r.colE) || 0;
      const sal = Number(r.colG) || 0;
      const n7 = Number(r.colN) || 0;
      sumNs += ns;
      sumAlm += alm;
      sumSal += sal;
      sumN7 += n7;
      sumBal += (alm - sal) + n7;
    }
    return { sumNs, sumAlm, sumSal, sumN7, sumBal, sumDif: sumBal - sumNs };
  }, [sizeBreakdownRows]);

  const breakdownHasSomeLockedRows = useMemo(
    () => sizeBreakdownRows.some((r) => !r.isNew && r.item.isLocked) && !isUnlockedByPin,
    [sizeBreakdownRows, isUnlockedByPin]
  );

  const breakdownAllRowsLocked = useMemo(
    () =>
      sizeBreakdownRows.length > 0 &&
      sizeBreakdownRows.every((r) => !r.isNew && r.item.isLocked) &&
      !isUnlockedByPin,
    [sizeBreakdownRows, isUnlockedByPin]
  );

  // Detectar si el ítem individual seleccionado pertenece a un Size Breakdown para poder volver a él
  const activeItemBreakdownSiblingGroup = useMemo(() => {
    if (!selectedItem || allInventoryRef.current.length === 0) return null;
    const { base } = splitItemBaseAndSize(selectedItem.colC_Item);
    if (!base) return null;
    const siblings = allInventoryRef.current.filter(
      (it) => splitItemBaseAndSize(it.colC_Item).base.toUpperCase() === base.toUpperCase()
    );
    return siblings.length >= 2 ? { base, items: siblings } : null;
  }, [selectedItem]);

  return (
    <div className="p-3 sm:p-5 space-y-4 text-gray-200 max-w-[1700px] mx-auto">
      
      {/* Cabecera con Sesión Activa */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400">
            <Edit3 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-base font-black uppercase text-white tracking-wide flex flex-wrap items-center gap-2">
              <span>Toma y Pase de Inventario</span>
              <span className="flex items-center gap-1.5 text-[10px] font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                {baseListaEnMemoria ? 'En Vivo (2s) • Caché Rápida' : 'Sincronizando base...'}
              </span>
            </h1>
            <p className="text-[11px] text-gray-400">Captura en Vivo, Ubicaciones & Control de Candado (Nave 6)</p>
          </div>
        </div>

        {/* Badge de Sesión Activa del Operador */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#00f2fe]/10 border border-[#00f2fe]/35 text-xs">
            <UserCheck className="w-3.5 h-3.5 text-[#00f2fe]" />
            <span className="text-gray-400 font-semibold">Sesión activa:</span>
            <span className="font-black text-white uppercase">{activeUserLabel}</span>
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          </div>

          {activePaseSessions.length > 1 && (
            <span className="text-[10px] font-mono font-bold text-amber-300 bg-amber-500/15 px-2.5 py-1 rounded-xl border border-amber-400/30">
              {activePaseSessions.length} operadores en Toma/Pase
            </span>
          )}
        </div>
      </div>

      {/* Notificaciones + Botón directo para Crear si la búsqueda no arrojó resultados */}
      {notification && (
        <div className={`p-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
          notification.type === 'success' 
            ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300' 
            : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
        }`}>
          <div className="flex items-center gap-2">
            {notification.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{notification.text}</span>
          </div>

          {lastNotFoundQuery && (
            <button
              type="button"
              onClick={() => abrirCrearNuevoSizeBreakdown(lastNotFoundQuery)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-black font-black text-xs cursor-pointer transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Crear "{lastNotFoundQuery}"</span>
            </button>
          )}
        </div>
      )}

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-[#12161f] border border-white/10 rounded-2xl p-4 shadow-lg space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          
          {/* Ubicación Escribible con Selección Múltiple y Candado por Localidad */}
          <div className="relative" ref={ubiContainerRef}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                Buscar o Marcar Ubicaciones (Rack)
              </label>
              <div className="flex items-center gap-2">
                {selectedUbicaciones.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearUbicaciones}
                    className="text-[10px] font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
                  >
                    Limpiar ({selectedUbicaciones.length})
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <input
                type="text"
                placeholder={
                  selectedUbicaciones.length > 0
                    ? `${selectedUbicaciones.length} seleccionada(s): ${ubicacionesLabel}`
                    : 'Escribe ubicación (ej. G-14-1, A-1)...'
                }
                value={ubicacionInput}
                onChange={(e) => {
                  setUbicacionInput(e.target.value);
                  setShowUbiDropdown(true);
                }}
                onFocus={() => setShowUbiDropdown(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const typed = ubicacionInput.trim().toUpperCase();
                    if (!typed) {
                      handleClearUbicaciones();
                    } else {
                      const exactMatch = ubicacionesList.find((u) => u.toUpperCase() === typed);
                      if (exactMatch) {
                        handleToggleUbicacion(exactMatch);
                        setUbicacionInput('');
                      } else if (isUbicacionLocked(typed)) {
                        setNotification({
                          type: 'error',
                          text: `La localidad ${typed} está cerrada. Abre su candado 🔒 primero para seleccionarla.`,
                        });
                      } else {
                        setSelectedUbicaciones([typed]);
                        ejecutarBusqueda('', [typed]);
                      }
                    }
                  }
                }}
                className="w-full bg-[#0d1017] border border-white/15 rounded-xl pl-8 pr-8 py-2 text-xs text-white font-bold outline-none focus:border-amber-400 uppercase font-mono placeholder:normal-case placeholder:font-sans placeholder:font-normal placeholder:text-gray-400"
              />
              <MapPin className="w-3.5 h-3.5 text-amber-400 absolute left-2.5 top-2.5" />
              {selectedUbicaciones.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearUbicaciones}
                  title="Quitar ubicaciones seleccionadas"
                  className="absolute right-2 top-2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Chips rápidos de ubicaciones marcadas */}
            {selectedUbicaciones.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {selectedUbicaciones.map((ubi) => (
                  <span
                    key={ubi}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono font-bold text-amber-300"
                  >
                    <span>{ubi}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleUbicacion(ubi)}
                      className="hover:text-white cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* Dropdown Predictivo con Casillas + Candado por Localidad + Abrir/Cerrar Todo */}
            {showUbiDropdown && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-[#0d1017] border border-amber-500/30 rounded-xl shadow-2xl max-h-72 overflow-y-auto z-40 custom-scrollbar">
                <div className="px-3 py-2 text-xs text-gray-300 bg-[#12161f] border-b border-white/10 flex flex-wrap items-center justify-between gap-1.5 sticky top-0 z-10">
                  <button
                    type="button"
                    onClick={handleClearUbicaciones}
                    className="font-bold text-gray-300 hover:text-white cursor-pointer text-[11px]"
                  >
                    Ubicaciones ({ubicacionesList.length})
                    {totalCerradasCount > 0 && (
                      <span className="ml-1 text-[10px] font-mono text-rose-400">
                        • {totalCerradasCount} cerradas
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleOpenAllUbicaciones}
                      title="Abrir el candado de todas las localidades cerradas"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-black border border-emerald-500/40 text-[10px] font-black cursor-pointer transition-colors"
                    >
                      <Unlock className="w-2.5 h-2.5" />
                      <span>Abrir Todo</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleCloseAllUbicaciones}
                      title="Cerrar todas las localidades con candado"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-black cursor-pointer transition-colors"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>Cerrar Todas</span>
                    </button>

                    {selectedUbicaciones.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearUbicaciones}
                        className="text-[10px] font-black text-amber-300 hover:underline cursor-pointer ml-1"
                      >
                        Desmarcar ({selectedUbicaciones.length})
                      </button>
                    )}
                  </div>
                </div>

                {ubicacionesFiltradas.length > 0 ? (
                  ubicacionesFiltradas.slice(0, 80).map((ubi) => {
                    const isChecked = selectedUbicaciones.some(
                      (s) => s.toLowerCase() === ubi.toLowerCase()
                    );
                    const ubiLocked = isUbicacionLocked(ubi);
                    const stat = ubiStatsMap[ubi.trim().toUpperCase()];

                    return (
                      <div
                        key={ubi}
                        className={`px-3 py-1.5 text-xs font-mono transition-colors flex items-center justify-between gap-2 select-none border-b border-white/5 last:border-b-0 ${
                          ubiLocked
                            ? 'bg-rose-500/10 text-rose-300/80'
                            : isChecked
                            ? 'bg-amber-500/20 text-amber-300 font-bold'
                            : 'text-gray-300 hover:bg-white/5'
                        }`}
                      >
                        <label
                          className={`flex items-center gap-2.5 flex-1 truncate ${
                            ubiLocked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={ubiLocked}
                            onChange={() => handleToggleUbicacion(ubi)}
                            className="w-3.5 h-3.5 accent-amber-400 rounded cursor-pointer shrink-0 disabled:cursor-not-allowed"
                          />
                          <span className="truncate">{ubi}</span>
                          {stat && (
                            <span
                              className={`text-[10px] px-1.5 py-0.2 rounded ${
                                ubiLocked
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-white/5 text-gray-400'
                              }`}
                            >
                              {stat.closed}/{stat.total}
                            </span>
                          )}
                        </label>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleLockUbicacion(ubi);
                          }}
                          title={
                            ubiLocked
                              ? `Localidad ${ubi} cerrada. Clic aquí para abrir candado y permitir seleccionarla`
                              : `Clic para cerrar la localidad ${ubi} con candado`
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-sans font-bold transition-colors cursor-pointer shrink-0 ${
                            ubiLocked
                              ? 'bg-rose-500/20 hover:bg-emerald-500/25 text-rose-300 hover:text-emerald-300 border-rose-500/40 hover:border-emerald-400/50'
                              : 'bg-emerald-500/15 hover:bg-rose-500/20 text-emerald-300 hover:text-rose-300 border-emerald-500/35 hover:border-rose-500/40'
                          }`}
                        >
                          {ubiLocked ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Abrir</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3 h-3" />
                              <span>Cerrar</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="px-3 py-2 text-xs text-gray-500">Sin coincidencias</div>
                )}
              </div>
            )}
          </div>

          {/* Buscador Global Inteligente con Dropdown Predictivo Seguro */}
          <div className="sm:col-span-2 relative" ref={searchContainerRef}>
            <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">
              Escanear Pistola o Escribir Código / Estilo+Color (ej. M2606553W-38 B/RB/W/B)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Escribe código o estilo+color para ver sugerencias o presiona Enter..."
                  value={searchTerm}
                  onFocus={() => {
                    if (searchTerm.trim().length >= 2) setShowSearchDropdown(true);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchTerm(val);
                    setShowSearchDropdown(val.trim().length >= 2);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setShowSearchDropdown(false);
                      return;
                    }
                    if (e.key === 'Enter') {
                      if (!confirmDiscardUnsavedIfNeeded()) return;
                      ejecutarBusqueda();
                    }
                  }}
                  className="w-full bg-[#0d1017] border border-white/15 rounded-xl pl-9 pr-8 py-2 text-sm text-white placeholder-gray-500 outline-none focus:border-amber-400 font-mono"
                />
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setShowSearchDropdown(false);
                      searchInputRef.current?.focus();
                    }}
                    title="Limpiar búsqueda"
                    className="absolute right-2.5 top-2.5 text-gray-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {/* Dropdown Predictivo Seguro (No interrumpe edición actual hasta hacer clic) */}
                {showSearchDropdown && searchTerm.trim().length >= 2 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-[#0d1017] border border-amber-500/40 rounded-xl shadow-2xl max-h-80 overflow-y-auto z-40 custom-scrollbar divide-y divide-white/10">
                    {liveSearchSuggestions.breakdowns.length === 0 &&
                    liveSearchSuggestions.items.length === 0 ? (
                      <div className="p-3 flex items-center justify-between gap-2 text-xs text-gray-400">
                        <span>
                          Sin coincidencias para <strong className="text-white font-mono">"{searchTerm.trim()}"</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSearchDropdown(false);
                            abrirCrearNuevoSizeBreakdown(searchTerm.trim());
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe] hover:bg-[#00f2fe]/85 text-black font-black text-[11px] cursor-pointer shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Crear nuevo</span>
                        </button>
                      </div>
                    ) : (
                      <>
                        {liveSearchSuggestions.breakdowns.length > 0 && (
                          <div className="p-1.5 space-y-1">
                            <div className="px-2 py-1 text-[10px] font-black uppercase text-amber-400 tracking-wider flex items-center gap-1.5">
                              <Layers className="w-3 h-3" />
                              <span>Size Breakdowns ({liveSearchSuggestions.breakdowns.length})</span>
                            </div>
                            {liveSearchSuggestions.breakdowns.map((grp) => (
                              <button
                                key={grp.baseLabel}
                                type="button"
                                onClick={() => handleSelectBreakdownSuggestion(grp)}
                                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-amber-500/15 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <div className="truncate">
                                  <div className="font-mono text-xs font-black text-amber-300 truncate">
                                    {grp.baseLabel}
                                  </div>
                                  <div className="text-[10px] text-gray-400">
                                    {grp.items.length} tallas • NS Total: <strong className="text-white">{grp.totalNs}</strong>
                                  </div>
                                </div>
                                {grp.ubicaciones.length > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px] text-cyan-300 shrink-0">
                                    {grp.ubicaciones.join(', ')}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}

                        {liveSearchSuggestions.items.length > 0 && (
                          <div className="p-1.5 space-y-1">
                            <div className="px-2 py-1 text-[10px] font-black uppercase text-cyan-400 tracking-wider">
                              Artículos Individuales ({liveSearchSuggestions.items.length})
                            </div>
                            {liveSearchSuggestions.items.map((it) => {
                              const bal =
                                (Number(it.colE_Newsoft) || 0) -
                                (Number(it.colG_Salida) || 0) +
                                (Number(it.colN_Nave7) || 0);
                              return (
                                <button
                                  key={it.rowNumber}
                                  type="button"
                                  onClick={() => handleSelectSingleItemSuggestion(it)}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <div className="truncate pr-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-xs font-bold text-amber-400">
                                        {it.colB_Codigo}
                                      </span>
                                      <span className="text-xs text-gray-200 truncate">
                                        {it.colC_Item}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-gray-400">
                                      NS: <strong className="text-white">{it.colD_NetSuite}</strong> • Newsoft:{' '}
                                      <strong className="text-cyan-300">{bal}</strong>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {it.colH_Ubicacion && it.colH_Ubicacion !== '-' && (
                                      <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-gray-300">
                                        {it.colH_Ubicacion}
                                      </span>
                                    )}
                                    {it.colI_Candado ? (
                                      <Lock className="w-3 h-3 text-rose-400" />
                                    ) : it.colA_Validado ? (
                                      <Check className="w-3 h-3 text-emerald-400" />
                                    ) : null}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={() => {
                  if (!confirmDiscardUnsavedIfNeeded()) return;
                  ejecutarBusqueda();
                }}
                disabled={searching}
                className="px-5 py-2 bg-amber-500 text-black font-black text-xs rounded-xl hover:bg-amber-400 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${searching ? 'animate-spin' : ''}`} />
                <span>{searching ? 'Cargando...' : 'Buscar'}</span>
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Grid: Lista Izquierda | Formulario Derecho */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        
        {/* LADO IZQUIERDO: Artículos de las Ubicaciones Seleccionadas o Sizes Filtrados */}
        <div className="lg:col-span-5 bg-[#12161f] border border-white/10 rounded-2xl p-4 flex flex-col max-h-[750px]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10 mb-2">
            <span className="text-xs font-black uppercase text-white tracking-wider">
              {sizeBreakdownRows.length > 0 && !isCreatingBreakdown
                ? `Size Breakdown (${itemsList.length})`
                : `Artículos en Ubicación (${itemsList.length})`}
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {ubicacionesLabel && (
                <span className="text-[10px] bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded-full font-mono border border-amber-500/30 max-w-[160px] truncate">
                  {ubicacionesLabel}
                </span>
              )}

              {itemsList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPrintModal(true)}
                  title={`Imprimir listado de ${ubicacionesLabel || 'la ubicación seleccionada'}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-[#0b0e14] border border-[#00f2fe]/40 text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <Printer className="w-3 h-3" />
                  <span>Imprimir</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-y-auto space-y-2 flex-1 custom-scrollbar pr-1">
            {itemsList.length > 0 ? (
              itemsList.map((it) => {
                const draftMatch = sizeBreakdownRows.find(
                  (r) => !r.isNew && r.item.rowNumber === it.rowNumber
                );
                const effE = draftMatch ? Number(draftMatch.colE) || 0 : Number(it.colE_Newsoft) || 0;
                const effG = draftMatch ? Number(draftMatch.colG) || 0 : Number(it.colG_Salida) || 0;
                const effN = draftMatch ? Number(draftMatch.colN) || 0 : Number(it.colN_Nave7) || 0;
                const bal = (effE - effG) + effN;
                const dif = bal - (Number(it.colD_NetSuite) || 0);
                const itemEnRevision = !it.colI_Candado && tieneMarcaRevision(it.colL_Comentario);
                const isActiveBreakdownCursor =
                  Boolean(draftMatch) && focusedBreakdownRowKey === it.rowNumber;
                const isHighlighted =
                  selectedItem?.rowNumber === it.rowNumber || Boolean(draftMatch);

                return (
                  <div
                    key={it.rowNumber}
                    ref={(el) => {
                      leftListItemRefs.current[it.rowNumber] = el;
                    }}
                    onClick={() => seleccionarItemParaEditar(it)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      isActiveBreakdownCursor
                        ? 'bg-amber-400/25 border-amber-300 ring-2 ring-amber-400/60 shadow-[0_0_18px_rgba(245,158,11,0.45)]'
                        : isHighlighted
                        ? 'bg-amber-500/15 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
                        : itemEnRevision
                        ? 'bg-orange-500/5 border-orange-500/30 hover:border-orange-400/50'
                        : 'bg-[#0d1017] border-white/5 hover:border-white/20'
                    }`}
                  >
                    <div className="space-y-1 truncate pr-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400">{it.colB_Codigo}</span>
                        {it.colH_Ubicacion && (
                          <span className="px-1.5 py-0.2 rounded bg-white/10 text-[10px] font-mono text-gray-300">
                            {it.colH_Ubicacion}
                          </span>
                        )}
                        <span className="text-[11px] text-gray-300 font-medium truncate">{it.colC_Item}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-gray-400">
                        <span>NS: <strong className="text-white">{it.colD_NetSuite}</strong></span>
                        <span>Bal. Newsoft: <strong className="text-cyan-300">{bal}</strong></span>
                        {effN > 0 && (
                          <span>N7: <strong className="text-purple-400">+{effN}</strong></span>
                        )}
                        <span>DIF: <strong className={dif === 0 ? 'text-emerald-400' : 'text-rose-400'}>{dif}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {itemEnRevision && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-500/45 text-orange-300 text-[10px] font-black"
                          title={`Enviado a Revisión: ${it.colL_Comentario}`}
                        >
                          <AlertTriangle className="w-3 h-3 text-orange-400" />
                          <span>Revisión</span>
                        </span>
                      )}
                      {it.colA_Validado && (
                        <span className="p-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-400" title="Validado (Col A)">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {it.colI_Candado && (
                        <span className="p-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400" title="Candado Bloqueado (Col I)">
                          <Lock className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-16 text-gray-500 text-xs space-y-3">
                <p>Marca una o varias ubicaciones arriba o busca un estilo+color para cargar su Size Breakdown.</p>
                {lastNotFoundQuery && (
                  <button
                    type="button"
                    onClick={() => abrirCrearNuevoSizeBreakdown(lastNotFoundQuery)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 font-black text-xs transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear Nuevo Artículo / Size Breakdown</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* LADO DERECHO: Formulario por Size Breakdown (Edición o Creación) O Formulario Individual */}
        <div className="lg:col-span-7 relative">
          {sizeBreakdownRows.length > 0 ? (
            <div className="bg-[#12161f] border border-emerald-500/40 rounded-2xl p-4 shadow-xl space-y-4">
              {/* Cabecera del Modo Edición / Creación por Size Breakdown */}
              <div className="flex items-center justify-between gap-2">
                {breakdownAllRowsLocked ? (
                  <div className="flex-1 p-2.5 bg-rose-500/15 border border-rose-500/40 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Todas las tallas de este Size Breakdown están cerradas con candado.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPinModal(true)}
                      className="px-3 py-1 bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-rose-600 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Desbloquear con PIN</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-emerald-400 text-xs font-bold">
                    <div className="flex flex-wrap items-center gap-2">
                      {isCreatingBreakdown ? (
                        <Plus className="w-4 h-4 text-[#00f2fe]" />
                      ) : (
                        <Unlock className="w-4 h-4" />
                      )}
                      <span>
                        {isCreatingBreakdown
                          ? `Crear Nuevo • Size Breakdown (${sizeBreakdownRows.length})`
                          : `Modo Edición • Size Breakdown (${sizeBreakdownRows.length} tallas)`}
                      </span>
                      {!isCreatingBreakdown && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-300 font-mono text-[11px]">
                          {sizeBreakdownBaseLabel}
                        </span>
                      )}
                      {breakdownHasSomeLockedRows && (
                        <button
                          type="button"
                          onClick={() => setShowPinModal(true)}
                          title="Hay tallas cerradas con candado en esta lista. Haz clic para desbloquearlas con PIN."
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[10px] font-black cursor-pointer transition-colors"
                        >
                          <Lock className="w-3 h-3" />
                          <span>Desbloquear cerradas</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleAgregarFilaSize}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 text-[11px] font-black transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar Size</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCerrarFormulario}
                  title="Cerrar Formulario"
                  className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Si estamos creando un artículo/Size Breakdown nuevo, permitir editar el Estilo+Color base */}
              {isCreatingBreakdown && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-[#00f2fe] uppercase">
                    Estilo + Color / Nombre Base del Ítem (se le añadirá "-SIZE" si indicas talla)
                  </label>
                  <input
                    type="text"
                    value={sizeBreakdownBaseLabel}
                    onChange={(e) => {
                      setSizeBreakdownBaseLabel(e.target.value);
                      setBreakdownHasPendingChanges(true);
                    }}
                    placeholder="Ej. M2606553W-51 RB/GY/W/W"
                    className="w-full bg-[#0d1017] border border-[#00f2fe]/40 rounded-xl p-2 text-xs text-white font-mono uppercase outline-none focus:border-[#00f2fe]"
                  />
                </div>
              )}

              {/* Casillas globales para aplicar a todos los sizes al guardar */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-[#0d1017] rounded-xl border border-white/10">
                <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={breakdownAllRowsLocked}
                    checked={breakdownColA}
                    onChange={(e) => {
                      setBreakdownColA(e.target.checked);
                      setBreakdownHasPendingChanges(true);
                    }}
                    className="w-4 h-4 accent-[#00f2fe] rounded cursor-pointer"
                  />
                  <span>Col A: Marcar todos los Sizes como Validados</span>
                </label>

                {!isCreatingBreakdown && (
                  <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={breakdownAllRowsLocked}
                      checked={breakdownColI}
                      onChange={(e) => {
                        setBreakdownColI(e.target.checked);
                        setBreakdownHasPendingChanges(true);
                      }}
                      className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
                    />
                    <span>Col I: Cerrar Candado en los Sizes que cuadren</span>
                  </label>
                )}
              </div>

              {/* Tabla de Size Breakdown (Enter/↑/↓ sube o baja de fila; ←/→ ajusta cantidad ±1; incluye Nave 7 Col N) */}
              <div className="bg-[#0d1017] border border-white/10 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[360px] custom-scrollbar">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#161b26] border-b border-white/10 text-[10px] font-black uppercase text-gray-400 sticky top-0 z-10">
                        <th className="py-2.5 px-3">Size</th>
                        <th className="py-2.5 px-2">Código (Col B)</th>
                        <th className="py-2.5 px-2 text-center text-indigo-400">NS (D)</th>
                        <th className="py-2.5 px-2 text-center text-amber-400 w-24">Qty Almacén (E)</th>
                        <th className="py-2.5 px-2 text-center text-rose-400 w-20">Salida (G)</th>
                        <th className="py-2.5 px-2 text-center text-purple-400 w-20">Nave 7 (N)</th>
                        <th className="py-2.5 px-2 text-center text-cyan-400">Newsoft</th>
                        <th className="py-2.5 px-2 text-center text-[#00f2fe]">DIF (F)</th>
                        <th className="py-2.5 px-2 text-center">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {sizeBreakdownRows.map((draft, idx) => {
                        const it = draft.item;
                        const rowKey = draft.isNew ? (draft.tempId || idx) : it.rowNumber;
                        const ns = Number(draft.colD) || 0;
                        const alm = Number(draft.colE) || 0;
                        const sal = Number(draft.colG) || 0;
                        const n7 = Number(draft.colN) || 0;
                        const bal = (alm - sal) + n7;
                        const dif = bal - ns;
                        const rowLocked = Boolean(!draft.isNew && it.isLocked && !isUnlockedByPin);
                        const isRowActive = focusedBreakdownRowKey === rowKey;

                        const activateRowFocus = (e?: React.FocusEvent<HTMLInputElement>) => {
                          setFocusedBreakdownRowKey(rowKey);
                          if (!draft.isNew && it.rowNumber > 0) {
                            leftListItemRefs.current[it.rowNumber]?.scrollIntoView({
                              block: 'nearest',
                              behavior: 'smooth',
                            });
                          }
                          e?.target.select();
                        };

                        return (
                          <tr
                            key={rowKey}
                            onClick={() => setFocusedBreakdownRowKey(rowKey)}
                            className={`transition-colors ${
                              isRowActive
                                ? 'bg-amber-500/20 border-l-4 border-l-amber-400 shadow-[inset_0_0_18px_rgba(245,158,11,0.18)]'
                                : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <td className="py-2 px-3 font-black font-mono whitespace-nowrap">
                              {draft.isNew ? (
                                <input
                                  ref={(el) => {
                                    breakdownInputRefs.current[`sizeLabel_${idx}`] = el;
                                  }}
                                  type="text"
                                  value={draft.sizeLabel}
                                  placeholder="Ej. 11"
                                  onFocus={activateRowFocus}
                                  onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'sizeLabel')}
                                  onChange={(e) =>
                                    handleUpdateSizeBreakdownField(rowKey, 'sizeLabel', e.target.value)
                                  }
                                  className="w-16 bg-[#12161f] border border-[#00f2fe]/40 focus:border-[#00f2fe] rounded-lg py-1 px-2 text-xs font-mono font-black text-amber-300 uppercase outline-none"
                                />
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md ${
                                    isRowActive
                                      ? 'bg-amber-400 text-black font-black shadow-sm'
                                      : 'text-amber-300'
                                  }`}
                                >
                                  {draft.sizeLabel}
                                </span>
                              )}
                            </td>

                            <td
                              className={`py-2 px-2 font-mono text-[11px] ${
                                isRowActive ? 'text-white font-bold' : 'text-gray-300'
                              }`}
                            >
                              {draft.isNew ? (
                                <input
                                  ref={(el) => {
                                    breakdownInputRefs.current[`colB_${idx}`] = el;
                                  }}
                                  type="text"
                                  value={draft.colB}
                                  placeholder="Código Col B..."
                                  onFocus={activateRowFocus}
                                  onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colB')}
                                  onChange={(e) =>
                                    handleUpdateSizeBreakdownField(rowKey, 'colB', e.target.value)
                                  }
                                  className="w-28 bg-[#12161f] border border-[#00f2fe]/40 focus:border-[#00f2fe] rounded-lg py-1 px-2 text-xs font-mono text-white outline-none"
                                />
                              ) : (
                                draft.colB
                              )}
                            </td>

                            <td className="py-2 px-2 text-center font-bold text-indigo-300">
                              {draft.isNew ? (
                                <input
                                  ref={(el) => {
                                    breakdownInputRefs.current[`colD_${idx}`] = el;
                                  }}
                                  type="number"
                                  value={draft.colD}
                                  onFocus={activateRowFocus}
                                  onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colD')}
                                  onChange={(e) =>
                                    handleUpdateSizeBreakdownField(rowKey, 'colD', e.target.value)
                                  }
                                  className="w-16 bg-[#12161f] border border-indigo-500/40 focus:border-indigo-400 rounded-lg py-1 px-1.5 text-center font-bold text-white outline-none"
                                />
                              ) : (
                                ns
                              )}
                            </td>

                            <td className="py-1.5 px-2 text-center">
                              <input
                                ref={(el) => {
                                  breakdownInputRefs.current[`colE_${idx}`] = el;
                                }}
                                type="number"
                                disabled={rowLocked}
                                value={draft.colE}
                                tabIndex={idx + 1}
                                onFocus={activateRowFocus}
                                onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colE')}
                                onChange={(e) =>
                                  handleUpdateSizeBreakdownField(rowKey, 'colE', e.target.value)
                                }
                                className={`w-20 rounded-lg py-1.5 px-2 text-center font-black text-white outline-none disabled:opacity-50 transition-all ${
                                  isRowActive
                                    ? 'bg-[#0b0e14] border-2 border-amber-400 ring-2 ring-amber-400/30'
                                    : 'bg-[#12161f] border border-amber-500/40 focus:border-amber-400'
                                }`}
                              />
                            </td>

                            <td className="py-1.5 px-2 text-center">
                              <input
                                ref={(el) => {
                                  breakdownInputRefs.current[`colG_${idx}`] = el;
                                }}
                                type="number"
                                disabled={rowLocked}
                                value={draft.colG}
                                onFocus={activateRowFocus}
                                onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colG')}
                                onChange={(e) =>
                                  handleUpdateSizeBreakdownField(rowKey, 'colG', e.target.value)
                                }
                                className={`w-16 rounded-lg py-1.5 px-1.5 text-center font-bold text-white outline-none disabled:opacity-50 transition-all ${
                                  isRowActive
                                    ? 'bg-[#0b0e14] border border-rose-400'
                                    : 'bg-[#12161f] border border-rose-500/35 focus:border-rose-400'
                                }`}
                              />
                            </td>

                            <td className="py-1.5 px-2 text-center">
                              <input
                                ref={(el) => {
                                  breakdownInputRefs.current[`colN_${idx}`] = el;
                                }}
                                type="number"
                                disabled={rowLocked}
                                value={draft.colN}
                                onFocus={activateRowFocus}
                                onKeyDown={(e) => handleBreakdownCellKeyDown(e, idx, 'colN')}
                                onChange={(e) =>
                                  handleUpdateSizeBreakdownField(rowKey, 'colN', e.target.value)
                                }
                                className={`w-16 rounded-lg py-1.5 px-1.5 text-center font-bold text-white outline-none disabled:opacity-50 transition-all ${
                                  isRowActive
                                    ? 'bg-[#0b0e14] border border-purple-400'
                                    : 'bg-[#12161f] border border-purple-500/35 focus:border-purple-400'
                                }`}
                              />
                            </td>

                            <td className="py-2 px-2 text-center font-black text-cyan-300">
                              {bal}
                            </td>

                            <td className="py-2 px-2 text-center">
                              <span
                                className={`inline-block min-w-[34px] px-1.5 py-0.5 rounded font-black text-[11px] ${
                                  dif === 0
                                    ? 'bg-emerald-500/15 text-emerald-400'
                                    : 'bg-rose-500/15 text-rose-400'
                                }`}
                              >
                                {dif}
                              </span>
                            </td>

                            <td className="py-2 px-2 text-center">
                              {draft.isNew ? (
                                <div className="inline-flex items-center gap-1">
                                  <span className="px-1.5 py-0.5 rounded bg-[#00f2fe]/15 text-[#00f2fe] text-[10px] font-black">
                                    Nuevo
                                  </span>
                                  {sizeBreakdownRows.length > 1 && draft.tempId && (
                                    <button
                                      type="button"
                                      onClick={() => handleEliminarFilaNuevaSize(draft.tempId!)}
                                      title="Quitar fila nueva"
                                      className="text-gray-400 hover:text-rose-400 cursor-pointer p-0.5"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ) : it.colI_Candado ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-rose-400">
                                  <Lock className="w-3 h-3" /> Cerrado
                                </span>
                              ) : it.colA_Validado ? (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-400">
                                  <Check className="w-3 h-3" /> Validado
                                </span>
                              ) : (
                                <span className="text-[10px] text-gray-500">Pendiente</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#161b26] border-t border-white/15 font-black text-xs">
                        <td colSpan={2} className="py-2.5 px-3 text-gray-300 uppercase text-[10px]">
                          Totales Size Breakdown ({sizeBreakdownRows.length} sizes)
                        </td>
                        <td className="py-2.5 px-2 text-center text-indigo-300">
                          {breakdownTotals.sumNs}
                        </td>
                        <td className="py-2.5 px-2 text-center text-amber-300">
                          {breakdownTotals.sumAlm}
                        </td>
                        <td className="py-2.5 px-2 text-center text-rose-300">
                          {breakdownTotals.sumSal}
                        </td>
                        <td className="py-2.5 px-2 text-center text-purple-300">
                          {breakdownTotals.sumN7}
                        </td>
                        <td className="py-2.5 px-2 text-center text-cyan-300">
                          {breakdownTotals.sumBal}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`px-2 py-0.5 rounded ${
                              breakdownTotals.sumDif === 0
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {breakdownTotals.sumDif}
                          </span>
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Ubicación (escribible libremente con sugerencias) y Comentario general opcional */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-400" /> Col H: Ubicación (Size Breakdown)
                  </label>
                  <input
                    type="text"
                    list="pase-ubicaciones-datalist"
                    disabled={breakdownAllRowsLocked}
                    value={breakdownUbicacion}
                    onChange={(e) => {
                      setBreakdownUbicacion(e.target.value);
                      setBreakdownHasPendingChanges(true);
                    }}
                    placeholder="Escribe ubicación (ej. H-1-7)..."
                    className="w-full bg-[#0d1017] border border-white/10 focus:border-amber-400 rounded-xl p-2 text-xs text-white font-mono uppercase outline-none disabled:opacity-50"
                  />
                  <datalist id="pase-ubicaciones-datalist">
                    {ubicacionesList.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase">
                    Col L: Comentario general (opcional)
                  </label>
                  <input
                    type="text"
                    disabled={breakdownAllRowsLocked}
                    value={breakdownComentario}
                    onChange={(e) => {
                      setBreakdownComentario(e.target.value);
                      setBreakdownHasPendingChanges(true);
                    }}
                    placeholder="Aplicar observación a todas las tallas..."
                    className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Botonera Guardar Todos los Sizes */}
              <div className="pt-3 flex flex-wrap justify-between items-center gap-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={handleCerrarFormulario}
                  className="px-5 py-2.5 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={handleSaveSizeBreakdown}
                  disabled={saving || breakdownAllRowsLocked || !breakdownHasPendingChanges}
                  className="px-7 py-2.5 rounded-xl bg-emerald-500 text-black font-black text-xs hover:bg-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all cursor-pointer flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {saving
                      ? savingBreakdownProgress || 'Guardando...'
                      : !breakdownHasPendingChanges
                      ? 'Sin cambios pendientes'
                      : isCreatingBreakdown
                      ? `Crear & Guardar Size Breakdown (${sizeBreakdownRows.length})`
                      : `Confirmar & Guardar Size Breakdown (${sizeBreakdownRows.length})`}
                  </span>
                </button>
              </div>
            </div>
          ) : selectedItem ? (
            <div className="bg-[#12161f] border border-amber-500/30 rounded-2xl p-4 shadow-xl space-y-4">
              
              {/* Barra Superior con Estatus y Botón X de Cierre */}
              <div className="flex items-center justify-between gap-2">
                {isLocked ? (
                  <div className="flex-1 p-2.5 bg-rose-500/15 border border-rose-500/40 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-2 text-rose-300 text-xs font-bold">
                      <Lock className="w-4 h-4 shrink-0" />
                      <span>Registro Bloqueado (Col A & I activas). Campos protegidos.</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPinModal(true)}
                      className="px-3 py-1 bg-rose-500 text-white rounded-lg text-xs font-bold flex items-center gap-1 hover:bg-rose-600 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Desbloquear con PIN</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 text-emerald-400 text-xs font-bold">
                    <div className="flex flex-wrap items-center gap-2">
                      <Unlock className="w-4 h-4" />
                      <span>{isUnlockedByPin ? 'Desbloqueado temporalmente con PIN' : 'Modo Edición Abierto'}</span>
                      {selectedEnRevision && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/20 border border-orange-400/50 text-orange-300 text-[10px] font-black uppercase">
                          <AlertTriangle className="w-3 h-3 text-orange-400" />
                          <span>Enviado a Revisión</span>
                        </span>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2">
                      {activeItemBreakdownSiblingGroup ? (
                        <button
                          type="button"
                          onClick={() =>
                            abrirSizeBreakdownParaEditar(
                              activeItemBreakdownSiblingGroup.base,
                              activeItemBreakdownSiblingGroup.items
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-black border border-amber-400/40 text-xs font-black flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Ver Size Breakdown ({activeItemBreakdownSiblingGroup.items.length})</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            const { base } = splitItemBaseAndSize(selectedItem.colC_Item);
                            abrirSizeBreakdownParaEditar(base || selectedItem.colC_Item, [selectedItem]);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 text-xs font-black flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Size Breakdown / + Size</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowCalculator(!showCalculator)}
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                          showCalculator 
                            ? 'bg-[#00f2fe] text-black border-[#00f2fe]' 
                            : 'bg-white/5 border-white/10 text-gray-300 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <CalcIcon className="w-3.5 h-3.5" />
                        <span>Calculadora</span>
                      </button>
                      <span className="text-[10px] text-gray-400 font-normal">Fila #{selectedItem.rowNumber}</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCerrarFormulario}
                  title="Cerrar Formulario"
                  className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Popup Mini Calculadora */}
              {showCalculator && (
                <div className="bg-[#0b0e14] border border-[#00f2fe]/40 rounded-xl p-3 shadow-2xl max-w-xs ml-auto space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-gray-400 font-bold border-b border-white/10 pb-1">
                    <span>Calculadora Auxiliar</span>
                    <button type="button" onClick={() => setShowCalculator(false)} className="hover:text-white">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="bg-[#12161f] border border-white/10 rounded-lg p-2 text-right font-mono text-base font-bold text-[#00f2fe] overflow-x-auto min-h-[36px]">
                    {calcDisplay || '0'}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                    {['7','8','9','/','4','5','6','*','1','2','3','-','C','0','=','+'].map((btn) => (
                      <button
                        key={btn}
                        type="button"
                        onClick={() => handleCalcBtn(btn)}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          btn === '=' 
                            ? 'bg-emerald-500 text-black font-black col-span-1' 
                            : btn === 'C' 
                            ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30' 
                            : ['+','-','*','/'].includes(btn)
                            ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                            : 'bg-white/5 text-white hover:bg-white/10'
                        }`}
                      >
                        {btn}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Casillas Col A y Col I (Candado) */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-[#0d1017] rounded-xl border border-white/10">
                <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={colA}
                    onChange={(e) => setColA(e.target.checked)}
                    className="w-4 h-4 accent-[#00f2fe] rounded cursor-pointer"
                  />
                  <span>Col A: Validado</span>
                </label>

                <div>
                  <label className={`flex items-center gap-2 text-xs font-bold ${
                    cuadranCantidades ? 'text-white cursor-pointer' : 'text-gray-500 cursor-not-allowed opacity-50'
                  }`}>
                    <input
                      type="checkbox"
                      disabled={isLocked || !cuadranCantidades}
                      checked={colI}
                      onChange={(e) => {
                        if (!cuadranCantidades && e.target.checked) return;
                        setColI(e.target.checked);
                      }}
                      className="w-4 h-4 accent-amber-400 rounded cursor-pointer"
                    />
                    <span>Col I: Candado Bloqueo</span>
                  </label>
                  {!cuadranCantidades && (
                    <span className="text-[10px] text-rose-400 flex items-center gap-1 mt-1 font-semibold">
                      <ShieldAlert className="w-3 h-3 shrink-0" />
                      Requiere que Total Balance Newsoft cuadre con NetSuite para cerrar candado.
                    </span>
                  )}
                </div>
              </div>

              {/* Códigos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase">Col B: Código Componente</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={colB}
                    onChange={(e) => setColB(e.target.value)}
                    className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white font-mono disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-gray-400 uppercase">Col C: Ítems NT/NS</label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={colC}
                    onChange={(e) => setColC(e.target.value)}
                    className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Métricas */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-indigo-400 uppercase">NetSuite (D)</label>
                  <input
                    type="number"
                    disabled={isLocked}
                    value={colD}
                    onChange={(e) => setColD(e.target.value)}
                    className="w-full bg-[#0d1017] border border-indigo-500/40 rounded-xl p-2.5 text-xs text-center font-bold text-white outline-none focus:border-indigo-400 disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-amber-400 uppercase">Almacén (E)</label>
                  <input
                    type="number"
                    disabled={isLocked}
                    value={colE}
                    onChange={(e) => setColE(e.target.value)}
                    className="w-full bg-[#0d1017] border border-amber-500/40 rounded-xl p-2.5 text-xs text-center font-bold text-white outline-none focus:border-amber-400 disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-rose-400 uppercase">Salida (G)</label>
                  <input
                    type="number"
                    disabled={isLocked}
                    value={colG}
                    onChange={(e) => setColG(e.target.value)}
                    className="w-full bg-[#0d1017] border border-rose-500/40 rounded-xl p-2.5 text-xs text-center font-bold text-white outline-none focus:border-rose-400 disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-purple-400 uppercase">Nave 7 (N)</label>
                  <input
                    type="number"
                    disabled={isLocked}
                    value={colN}
                    onChange={(e) => setColN(e.target.value)}
                    className="w-full bg-[#0d1017] border border-purple-500/40 rounded-xl p-2.5 text-xs text-center font-bold text-white outline-none focus:border-purple-400 disabled:opacity-50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black text-cyan-400 uppercase truncate block text-center" title="Total Balance Disponible Newsoft ((E - G) + N)">
                    Tot. Bal. Newsoft
                  </label>
                  <div className="w-full bg-[#0d1017] border border-cyan-500/40 rounded-xl p-2.5 text-xs text-center font-black text-cyan-300">
                    {totalBalanceNewsoft}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-[#00f2fe] uppercase flex items-center justify-center gap-1">
                    <CalcIcon className="w-3 h-3" /> DIF (F)
                  </label>
                  <div className={`w-full rounded-xl p-2.5 text-xs text-center font-black border ${
                    cuadranCantidades 
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400' 
                      : 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                  }`}>
                    {diferenciaCalculada}
                  </div>
                </div>

              </div>

              {/* Ubicación (Col H) */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" /> Col H: Ubicación
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={colH}
                  onChange={(e) => setColH(e.target.value)}
                  className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white font-mono uppercase disabled:opacity-50"
                />
              </div>

              {/* Col L: Comentarios */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase">Col L: Comentarios</label>
                <textarea
                  rows={2}
                  disabled={isLocked}
                  value={colL}
                  onChange={(e) => setColL(e.target.value)}
                  placeholder="Observaciones de conteo o discrepancias..."
                  className="w-full bg-[#0d1017] border border-white/10 rounded-xl p-2 text-xs text-white disabled:opacity-50 custom-scrollbar"
                />
              </div>

              {/* Botonera: Cancelar, Mover a Pestaña 0 (si NS = 0 y Newsoft = 0), Slack & Confirmar */}
              <div className="pt-3 flex flex-wrap justify-between items-center gap-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={handleCerrarFormulario}
                  className="px-5 py-2.5 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:text-white hover:bg-white/5 transition-all cursor-pointer"
                >
                  Cancelar
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedIsEnCero && (
                    <button
                      type="button"
                      disabled={archivingZeroRows}
                      onClick={() => handlePromptArchiveZero(selectedItem)}
                      title='Eliminar de PROGRESO y guardar en la pestaña "ELIMINADOS EN 0" (NetSuite = 0 y Newsoft = 0)'
                      className="px-4 py-2.5 rounded-xl bg-slate-700/80 hover:bg-rose-600 text-slate-100 hover:text-white border border-slate-500/50 hover:border-rose-400 font-black text-xs transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50"
                    >
                      {archivingZeroRows ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Archive className="w-4 h-4" />
                      )}
                      <span>{archivingZeroRows ? 'Moviendo...' : 'A Pestaña 0'}</span>
                    </button>
                  )}

                  {!cuadranCantidades && (
                    <button
                      type="button"
                      onClick={handleSendSlackAlert}
                      disabled={sendingSlack}
                      title={
                        selectedEnRevision
                          ? 'Este artículo ya fue enviado a Revisión. Haz clic si deseas reenviar la alerta a Slack.'
                          : 'Reportar este descuadre en el canal #alerta-inventario-nave-6 de Slack y mover a Revisión'
                      }
                      className={`px-5 py-2.5 rounded-xl font-black text-xs transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50 border ${
                        selectedEnRevision
                          ? 'bg-orange-500/20 hover:bg-[#611f69] text-orange-200 hover:text-white border-orange-400/50 hover:border-purple-400/50'
                          : 'bg-[#4A154B] hover:bg-[#611f69] text-purple-100 border-purple-400/40'
                      }`}
                    >
                      {sendingSlack ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : selectedEnRevision ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-300" />
                      )}
                      <span>
                        {sendingSlack
                          ? 'Enviando a Slack...'
                          : selectedEnRevision
                          ? 'Enviado a Revisión • Reenviar'
                          : 'Reportar Descuadre a Slack'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || isLocked || !hasIndividualChanges}
                    className="px-7 py-2.5 rounded-xl bg-emerald-500 text-black font-black text-xs hover:bg-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all cursor-pointer flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {saving
                        ? 'Guardando en Sheets...'
                        : !hasIndividualChanges
                        ? 'Sin cambios pendientes'
                        : 'Confirmar & Guardar Conteo'}
                    </span>
                  </button>
                </div>
              </div>

            </div>
          ) : (
            <div className="bg-[#12161f] border border-white/10 rounded-2xl p-16 text-center text-gray-500 space-y-3">
              <Layers className="w-12 h-12 mx-auto opacity-20" />
              <p className="text-sm font-bold text-gray-400">Ningún artículo en edición</p>
              <p className="text-xs text-gray-500">
                Selecciona cualquier artículo del listado izquierdo o busca un estilo+color para cargar su Size Breakdown.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => abrirCrearNuevoSizeBreakdown(lastNotFoundQuery || searchTerm)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00f2fe]/15 hover:bg-[#00f2fe] text-[#00f2fe] hover:text-black border border-[#00f2fe]/40 font-black text-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {lastNotFoundQuery
                      ? `Crear "${lastNotFoundQuery}"`
                      : 'Crear Nuevo Artículo / Size Breakdown'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Modal de Selección de Qué Imprimir en la(s) Localidad(es) */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-[#00f2fe]/40 rounded-2xl p-5 max-w-md w-full space-y-4 shadow-[0_0_30px_rgba(0,242,254,0.25)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-[#00f2fe] font-black text-xs uppercase tracking-wider">
                <Printer className="w-4 h-4" />
                <span>Imprimir Localidad {ubicacionesLabel || ''}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300">
              ¿Qué artículos de <strong className="text-amber-400 font-mono">{selectedUbicaciones.length > 0 ? selectedUbicaciones.join(', ') : 'la ubicación seleccionada'}</strong> deseas incluir en la hoja de impresión?
            </p>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handlePrintUbicacion('PENDIENTE_VALIDAR')}
                disabled={faltanValidarList.length === 0}
                className="w-full p-3 rounded-xl bg-[#0d1017] hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-400/50 flex items-center justify-between text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div>
                  <div className="text-xs font-black text-white">Faltan por Validar (Col A)</div>
                  <div className="text-[11px] text-gray-400">Artículos que aún no tienen el check de validación</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 font-mono font-black text-xs">
                  {faltanValidarList.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePrintUbicacion('PENDIENTE_CERRAR')}
                disabled={faltanCerrarList.length === 0}
                className="w-full p-3 rounded-xl bg-[#0d1017] hover:bg-amber-500/15 border border-white/10 hover:border-amber-400/50 flex items-center justify-between text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div>
                  <div className="text-xs font-black text-white">Faltan por Cerrar Candado (Col I)</div>
                  <div className="text-[11px] text-gray-400">Artículos cuyo candado aún sigue abierto</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 font-mono font-black text-xs">
                  {faltanCerrarList.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handlePrintUbicacion('ALL')}
                className="w-full p-3 rounded-xl bg-[#0d1017] hover:bg-[#00f2fe]/15 border border-white/10 hover:border-[#00f2fe]/50 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <div>
                  <div className="text-xs font-black text-white">Todos los Artículos</div>
                  <div className="text-[11px] text-gray-400">Listado completo de las ubicaciones seleccionadas</div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-[#00f2fe]/20 text-[#00f2fe] font-mono font-black text-xs">
                  {itemsList.length}
                </span>
              </button>
            </div>

            <div className="pt-1 text-right">
              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="px-4 py-1.5 rounded-lg border border-white/10 text-xs font-bold text-gray-400 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmación + PIN 030621 para Mover Artículo en 0 a "ELIMINADOS EN 0" */}
      {archiveZeroTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="bg-[#12161f] border border-amber-500/50 rounded-2xl w-full max-w-md p-6 shadow-[0_0_35px_rgba(245,158,11,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs font-black uppercase text-amber-400 flex items-center gap-2">
                <Archive className="w-4 h-4" /> Mover a Pestaña "ELIMINADOS EN 0"
              </span>
              <button
                onClick={() => { setArchiveZeroTarget(null); setArchiveZeroPinInput(''); setArchiveZeroPinError(false); }}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-gray-300 space-y-2">
              <p>
                Se moverá este artículo con <strong className="text-cyan-300">NetSuite = 0</strong> y{' '}
                <strong className="text-cyan-300">Balance Newsoft = 0</strong> desde la hoja{' '}
                <strong className="text-white">PROGRESO</strong> hacia la pestaña de respaldo{' '}
                <strong className="text-amber-300">ELIMINADOS EN 0</strong> en Google Sheets.
              </p>

              <div className="p-2.5 rounded-xl bg-[#0d1017] border border-white/10 font-mono text-[11px]">
                <span className="text-amber-400 font-bold">{archiveZeroTarget.colB_Codigo}</span> •{' '}
                <span className="text-white">{archiveZeroTarget.colC_Item}</span> (Ubi:{' '}
                {archiveZeroTarget.colH_Ubicacion})
              </div>

              <p className="text-[11px] text-gray-400">
                Introduce el PIN maestro de 6 dígitos para confirmar esta operación:
              </p>
            </div>

            <input
              type="password"
              maxLength={6}
              value={archiveZeroPinInput}
              onChange={(e) => { setArchiveZeroPinInput(e.target.value); setArchiveZeroPinError(false); }}
              placeholder="••••••"
              className="w-full text-center text-xl tracking-[0.4em] py-2.5 rounded-xl bg-[#0d1017] border border-amber-500/40 text-white focus:border-amber-400 outline-none font-mono"
              onKeyDown={(e) => e.key === 'Enter' && handleConfirmArchiveZero()}
              autoFocus
            />

            {archiveZeroPinError && (
              <p className="text-xs text-rose-400 font-bold text-center">
                PIN maestro incorrecto. Inténtalo de nuevo.
              </p>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={() => { setArchiveZeroTarget(null); setArchiveZeroPinInput(''); setArchiveZeroPinError(false); }}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs font-bold text-gray-300 hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmArchiveZero}
                className="px-5 py-2 bg-rose-500 text-white font-black rounded-xl text-xs hover:bg-rose-600 flex items-center gap-1.5 cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Confirmar y Mover</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Emergente de Solicitud de PIN */}
      {showPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm">
          <div className="bg-[#12161f] border border-rose-500/50 rounded-2xl p-5 max-w-sm w-full space-y-4 shadow-[0_0_30px_rgba(244,63,94,0.3)]">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-xs">
                <KeyRound className="w-4 h-4" />
                <span>Desbloquear Candado</span>
              </div>
              <button onClick={() => setShowPinModal(false)} className="text-gray-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-gray-300">
              Introduce el PIN de 6 dígitos para desbloquear este registro:
            </p>

            <input
              type="password"
              maxLength={6}
              autoFocus
              placeholder="••••••"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleValidatePin()}
              className="w-full bg-[#0d1017] border border-rose-500/40 rounded-xl p-2.5 text-center text-lg tracking-[8px] text-white outline-none font-mono"
            />

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={handleValidatePin}
                className="w-full py-2 bg-rose-500 text-white font-bold rounded-xl text-xs hover:bg-rose-600 cursor-pointer"
              >
                Confirmar PIN
              </button>
              
              <button
                type="button"
                onClick={handleRequestPinByEmail}
                disabled={sendingPinEmail}
                className="text-[11px] text-gray-400 hover:text-[#00f2fe] flex items-center justify-center gap-1 py-1 cursor-pointer"
              >
                <Send className="w-3 h-3" />
                <span>{sendingPinEmail ? 'Enviando...' : '¿Olvidaste la clave? Enviar a mi correo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
