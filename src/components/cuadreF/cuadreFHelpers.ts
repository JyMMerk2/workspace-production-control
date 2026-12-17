import {
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  DiaSemana,
  LineaCuadreF,
  MasterCatalogPayload,
  CuadreFLineBlock,
  roundCleanF,
  evaluateMasterPoNsF,
} from './cuadreFTypes';

export const WIP_BUSCAR_FD_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1w8FY2PMwmNhEi0K9BwUoSoMV-w9EMLHm4njpS3eoi1o/export?format=csv&gid=2100961227';

export interface WipModuleOrderF {
  orderNo: string;
  po: string;
  qty: string;
  style: string;
  color: string;
  contrato: string;
  ed: string;
  pc: string;
}

export function parseCsvRowsSimpleF(text: string): string[][] {
  if (!text || typeof text !== 'string') return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"' && inQuotes && next === '"') {
      current += '"';
      i++;
    } else if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuotes) {
      if (ch === '\r' && next === '\n') i++;
      row.push(current.trim());
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current !== '' || row.length > 0) {
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

export function mapWipBlockHeaderToLineF(rawHeader: string): LineaCuadreF | null {
  const h = (rawHeader || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!h) return null;
  if (h.includes('CELDA 1')) return 'CELDA 1';
  if (h.includes('CELDA 2')) return 'CELDA 2';
  if (h.includes('CELDA 3') || h === 'C3') return 'C3';
  if (h.includes('CELDA 4') || h === 'C4') return 'C4';
  if (h.includes('PLANCHA 1') || h === 'P1') return 'P1';
  if (h.includes('PLANCHA 2') || h === 'P2') return 'P2';
  if (h.includes('HATS') || h === 'H') return 'H';
  return null;
}

export function extractWipOrdersByLineF(
  csvText: string
): Partial<Record<LineaCuadreF, WipModuleOrderF[]>> {
  const grid = parseCsvRowsSimpleF(csvText);
  const result: Partial<Record<LineaCuadreF, WipModuleOrderF[]>> = {};

  for (let r = 0; r < Math.min(12, grid.length); r++) {
    const row = Array.isArray(grid[r]) ? grid[r] : [];
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] || '').trim();
      const mappedLine = mapWipBlockHeaderToLineF(cell);
      if (!mappedLine) continue;

      let contratoCol = -1;
      let edCol = -1;
      let pcCol = -1;
      for (let offset = -1; offset <= 4; offset++) {
        const subHdr = (grid[r + 1]?.[c + offset] || '').toUpperCase().trim();
        if (subHdr.includes('CONTRATO')) contratoCol = c + offset;
        else if (subHdr === 'ED') edCol = c + offset;
        else if (subHdr === 'PC') pcCol = c + offset;
      }
      if (contratoCol === -1) continue;
      if (edCol === -1) edCol = contratoCol + 1;
      if (pcCol === -1) pcCol = contratoCol + 2;

      let poCol = -1;
      for (let back = 1; back <= 7; back++) {
        const leftHdr = (grid[r + 1]?.[contratoCol - back] || '').toUpperCase().trim();
        if (leftHdr === 'PO' || leftHdr.includes('PO')) {
          poCol = contratoCol - back;
          break;
        }
      }
      if (poCol === -1) poCol = Math.max(0, contratoCol - 5);

      const list: WipModuleOrderF[] = [];
      for (let dataR = r + 2; dataR < grid.length; dataR++) {
        const dRow = Array.isArray(grid[dataR]) ? grid[dataR] : [];
        const orderNo = (dRow[poCol - 1] || '').trim();
        const po = (dRow[poCol] || '').trim();
        const qty = (dRow[poCol + 1] || '').trim();
        const style = (dRow[poCol + 2] || '').trim();
        const color = (dRow[poCol + 3] || '').trim();
        const contrato = (dRow[contratoCol] || '').trim();
        const ed = (dRow[edCol] || '').trim();
        const pc = (dRow[pcCol] || '').trim();

        if (!po && !contrato) {
          if (list.length > 0) break;
          continue;
        }
        if (contrato.toUpperCase().includes('CONTRATO') || po.toUpperCase() === 'PO') continue;

        list.push({
          orderNo: orderNo || String(list.length + 1),
          po,
          qty,
          style,
          color,
          contrato: contrato || po,
          ed,
          pc,
        });
      }

      if (list.length > 0) {
        result[mappedLine] = list;
      }
    }
  }
  return result;
}

export function getActiveProductionWeekMeta(): {
  weekLabel: string;
  dayDates: string[];
} {
  const now = new Date();
  const dow = now.getDay();
  const diffToMon = dow === 0 ? 6 : dow - 1;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
  const saturday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 5);

  const fmt = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
  const dayDates = Array.from({ length: 6 }, (_, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    return fmt(dt);
  });

  const jan1 = new Date(monday.getFullYear(), 0, 1);
  const daysSinceJan1 = Math.floor((monday.getTime() - jan1.getTime()) / 86400000);
  const weekNum = Math.ceil((daysSinceJan1 + jan1.getDay() + 1) / 7);

  return {
    weekLabel: `SEMANA ${weekNum} (${fmt(monday)} - ${fmt(saturday)})`,
    dayDates,
  };
}

export function enrichDayBlocksWithMasterCatalogF(
  dayBlocks: Record<string, CuadreFLineBlock>,
  catalog: MasterCatalogPayload | null
): Record<string, CuadreFLineBlock> {
  if (!dayBlocks || typeof dayBlocks !== 'object') return {};
  if (!catalog || !catalog.contracts) return dayBlocks;

  const nextBlocks: Record<string, CuadreFLineBlock> = {};

  for (const lineKey of LINEAS_CUADRE_F) {
    const blk = dayBlocks[lineKey];
    if (!blk || !Array.isArray(blk.rows)) continue;

    let sumCapReal = 0;
    let sumPide = 0;
    const nextRows = blk.rows.map((r) => {
      if (!r || typeof r !== 'object') {
        return {
          rowNumber: 0,
          orden: '',
          estilo: '',
          color: '',
          pide: 0,
          capturadoEn: '',
          capturado: 0,
          reportado: 0,
          rev: 0,
          fbRev: 0,
          falditas: 0,
          comentario: '',
          isEmpty: true,
        };
      }

      const cleanOrd = String(r.orden || '').trim().toUpperCase();
      if (!cleanOrd) {
        sumPide += Number(r.pide) || 0;
        return r;
      }
      const contractInfo = catalog.contracts[cleanOrd];
      const estilo = (contractInfo ? contractInfo[0] : '') || r.estilo || '';
      const color = (contractInfo ? contractInfo[1] : '') || r.color || '';
      const pide =
        contractInfo && Number(contractInfo[2]) > 0
          ? Number(contractInfo[2])
          : Number(r.pide) || 0;

      const poEval = evaluateMasterPoNsF(cleanOrd, lineKey, r.comentario || '', catalog);
      const existsInMasterPoNs = Boolean(catalog.poNsF && catalog.poNsF[cleanOrd]);

      const capturadoEn = existsInMasterPoNs
        ? poEval.capturadoEn || r.capturadoEn || ''
        : r.capturadoEn && r.capturadoEn !== '#N/A' && r.capturadoEn !== '#REF!'
        ? r.capturadoEn
        : '';

      const capturado = existsInMasterPoNs
        ? poEval.capturado
        : Number(r.capturado) || 0;

      sumPide += pide;
      sumCapReal += existsInMasterPoNs
        ? poEval.capturadoRealPoNs
        : Number(r.capturado) || 0;

      return {
        ...r,
        estilo,
        color,
        pide,
        capturadoEn,
        capturado,
      };
    });

    nextBlocks[lineKey] = {
      ...blk,
      rows: nextRows,
      sumPide: roundCleanF(sumPide),
      sumCapturado: roundCleanF(sumCapReal),
    };
  }
  return nextBlocks;
}

export function enrichWeekDataWithMasterCatalogF(
  rawWeek: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>,
  catalog: MasterCatalogPayload | null
): Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>> {
  if (!rawWeek || typeof rawWeek !== 'object') return {};
  if (!catalog || !catalog.contracts) return rawWeek;

  const nextWeek: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>> = {};

  for (const dayKey of DIAS_SEMANA) {
    const dayBlocks = rawWeek[dayKey];
    if (!dayBlocks || typeof dayBlocks !== 'object') continue;
    nextWeek[dayKey] = enrichDayBlocksWithMasterCatalogF(dayBlocks, catalog);
  }
  return nextWeek;
}
