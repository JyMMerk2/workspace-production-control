export type EditableColKey = 'ns' | 'almacen' | 'salida' | 'nave7' | 'ubicacion' | 'comentario';

export const EDITABLE_COL_ORDER: EditableColKey[] = [
  'ns',
  'almacen',
  'salida',
  'nave7',
  'ubicacion',
  'comentario',
];

export const SYNC_LOCK_MAX_AGE_MS = 5 * 60 * 1000;

export const esCantidadActualizada = (comentario: string): boolean => {
  const c = String(comentario || '');
  return (
    /\[CANTIDAD\s+(ACTUALIZAD|SUMAD)/i.test(c) ||
    /\[NETSUITE\s+ACTUALIZAD/i.test(c) ||
    /(?:cantid[a-z]{1,4}|qty)\s*(?:actualizad[oa]s?|sumad[oa]s?)/i.test(c) ||
    /\bactualizad[oa]s?\b/i.test(c)
  );
};

export const limpiarEtiquetaActualizado = (comentario: string): string => {
  return String(comentario || '')
    .replace(/\[CANTIDAD\s+(ACTUALIZAD|SUMAD)[^\]]*\]/gi, '')
    .replace(/\[NETSUITE\s+ACTUALIZAD[^\]]*\]/gi, '')
    .replace(/(?:cantid[a-z]{1,4}|qty)\s*(?:actualizad[oa]s?|sumad[oa]s?)/gi, '')
    .replace(/\bactualizad[oa]s?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-•,|/]+|[\s\-•,|/]+$/g, '')
    .trim();
};

export const tieneMarcaRevision = (comentario: string): boolean => {
  return /\[?revisi[óo]n/i.test(String(comentario || ''));
};

export const limpiarEtiquetaRevision = (comentario: string): string => {
  return String(comentario || '')
    .replace(/\[REVISI[ÓO]N[^\]]*\]/gi, '')
    .replace(/\bREVISI[ÓO]N(?:\s+SLACK)?\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-•,|/]+|[\s\-•,|/]+$/g, '')
    .trim();
};

export const esSoloEnNetSuite = (comentario: string): boolean => {
  return /\[?solo\s+en\s+netsuite\]?/i.test(String(comentario || ''));
};

export const esSoloEnProgreso = (comentario: string): boolean => {
  return /\[?solo\s+en\s+progreso\]?/i.test(String(comentario || ''));
};
