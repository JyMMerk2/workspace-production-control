import {
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  DiaSemana,
  LineaCuadreF,
  CuadreFLineRow,
  CuadreFLineBlock,
  POOccurrenceDetailF,
  POValidationStatusF,
  ModuleMismatchAlertF,
  SupervisorSheetDataF,
  SupervisorSubRowF,
  ParsedSupervisorOrderRowF,
  ParsedSupervisorViewF,
  roundCleanF,
  detectsTeamSpiritF,
  detectsSharedCommentF,
  parsePriorWeekCaptureF,
  normalizeModuleCodeF,
} from './cuadreFTypes';
import {
  WipModuleOrderF,
  getActiveProductionWeekMeta,
} from './cuadreFHelpers';

export interface WeeklyValidationResultF {
  statusByPO: Map<string, POValidationStatusF>;
  activeDayAlerts: POValidationStatusF[];
  moduleMismatchAlerts: ModuleMismatchAlertF[];
  allWeekAlerts: POValidationStatusF[];
  allWeekModuleMismatches: (ModuleMismatchAlertF & { day: DiaSemana })[];
  alertCountByLine: Record<string, number>;
}

export interface FaltaPorCapturarResultF {
  modules: {
    module: LineaCuadreF;
    items: {
      orden: string;
      estilo: string;
      color: string;
      reportado: number;
      capturado: number;
      falta: number;
      days: string[];
    }[];
    totalFalta: number;
  }[];
  grandFaltaPcs: number;
  grandFaltaOrders: number;
}

export function computeParsedSupervisorF(params: {
  supervisorSheet: SupervisorSheetDataF | null;
  selectedLine: LineaCuadreF;
  selectedFileId: string;
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
  draftCells: Record<string, string>;
  faltaAlmacenByLine: Record<string, string>;
  getAlmacenKeyForLine: (line: LineaCuadreF) => string;
  isOrderExcludedFromReport: (lineKey: LineaCuadreF, ordenRaw: string) => boolean;
  wipOrdersByLine: Partial<Record<LineaCuadreF, WipModuleOrderF[]>>;
}): ParsedSupervisorViewF | null {
  const {
    supervisorSheet,
    selectedLine,
    selectedFileId,
    weekData,
    draftCells,
    faltaAlmacenByLine,
    getAlmacenKeyForLine,
    isOrderExcludedFromReport,
    wipOrdersByLine,
  } = params;

  if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 18) {
    return null;
  }
  const vals = supervisorSheet.values;
  const isDualC1C2 = selectedLine === 'CELDA 1' || selectedLine === 'CELDA 2';
  const title = isDualC1C2
    ? 'CELDA 1 / CELDA 2'
    : (vals[1]?.[0] || supervisorSheet.sheetName || selectedLine).trim();
  const baseSubtitle = (vals[3]?.[0] || 'REPORTE POR SEMANA DE PRODUCCIÓN').trim();

  const activeWeekMeta = selectedFileId === '' ? getActiveProductionWeekMeta() : null;
  const semana = activeWeekMeta ? activeWeekMeta.weekLabel : (vals[4]?.[0] || '').trim();

  const dayColStarts = [2, 4, 6, 8, 10, 12];
  const dayLabels = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
  const dayHeaders = dayColStarts.map((colIdx, idx) => ({
    day: (vals[5]?.[colIdx] || dayLabels[idx]).trim(),
    date: activeWeekMeta ? activeWeekMeta.dayDates[idx] : (vals[6]?.[colIdx] || '').trim(),
  }));

  const liveReportedByContract = new Map<string, number>();
  const diagnosticNotes: string[] = [];

  const calcLineMetrics = (targetL: LineaCuadreF) => {
    return DIAS_SEMANA.map((dayKey) => {
      const blk = weekData[dayKey]?.[targetL];
      if (!blk) return { sup: 0, ns: 0, rev: 0, fbRev: 0, falditas: 0, hasData: false };
      let supSum = 0;
      let nsSum = 0;
      let revSum = 0;
      let fbRevSum = 0;
      let falditasSum = 0;

      for (const r of blk.rows) {
        const ordenKey = `${dayKey}_${targetL}_${r.rowNumber}_orden`;
        const repKey = `${dayKey}_${targetL}_${r.rowNumber}_reportado`;
        const revKey = `${dayKey}_${targetL}_${r.rowNumber}_rev`;
        const fbRevKey = `${dayKey}_${targetL}_${r.rowNumber}_fbRev`;
        const falditasKey = `${dayKey}_${targetL}_${r.rowNumber}_falditas`;
        const comKey = `${dayKey}_${targetL}_${r.rowNumber}_comentario`;

        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        const effRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effCap = Number(r.capturado) || 0;
        const effRev =
          draftCells[revKey] !== undefined
            ? parseFloat(draftCells[revKey]) || 0
            : Number(r.rev) || 0;
        const effFbRev =
          draftCells[fbRevKey] !== undefined
            ? parseFloat(draftCells[fbRevKey]) || 0
            : Number(r.fbRev) || 0;
        const effFalditas =
          draftCells[falditasKey] !== undefined
            ? parseFloat(draftCells[falditasKey]) || 0
            : Number(r.falditas) || 0;
        const effCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

        if (parsePriorWeekCaptureF(effCom).isPrior) continue;
        if (isOrderExcludedFromReport(targetL, effOrden)) continue;

        supSum += effRep;
        nsSum += effCap;
        revSum += effRev;
        fbRevSum += effFbRev;
        falditasSum += effFalditas;

        if (effOrden && roundCleanF(effRep) !== roundCleanF(effCap) && diagnosticNotes.length < 4) {
          const capWhere = r.capturadoEn ? ` (Cap. en ${r.capturadoEn})` : '';
          diagnosticNotes.push(
            `${dayKey.slice(0, 3)} ${targetL} #${r.rowNumber} [${effOrden}]: Sup=${effRep} vs Cap=${effCap}${capWhere}`
          );
        }

        if (effOrden) {
          liveReportedByContract.set(
            effOrden,
            roundCleanF((liveReportedByContract.get(effOrden) || 0) + effRep)
          );
          const basePo = effOrden.replace(/[A-Z]+$/, '');
          if (basePo && basePo !== effOrden) {
            liveReportedByContract.set(
              basePo,
              roundCleanF((liveReportedByContract.get(basePo) || 0) + effRep)
            );
          }
        }
      }
      return {
        sup: roundCleanF(supSum),
        ns: roundCleanF(nsSum),
        rev: roundCleanF(revSum),
        fbRev: roundCleanF(fbRevSum),
        falditas: roundCleanF(falditasSum),
        hasData: true,
      };
    });
  };

  const summaryRowsList: SupervisorSubRowF[] = [];
  const totalPlusRevHeaderTop = (vals[6]?.[18] || 'TOTAL + REVERSIBLES').trim();
  const sheetS8Raw = (vals[7]?.[18] || '').trim();
  let totalPlusRevHeaderValue = sheetS8Raw !== '' ? sheetS8Raw : '0';

  if (isDualC1C2) {
    const c1Days = calcLineMetrics('CELDA 1');
    const c2Days = calcLineMetrics('CELDA 2');

    const almacenC1 = roundCleanF(
      parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 1')] || '0') || 0
    );
    const almacenC2 = roundCleanF(
      parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine('CELDA 2')] || '0') || 0
    );

    const r9 = vals[8] || [];
    const r10 = vals[9] || [];
    const r11 = vals[10] || [];
    const r13 = vals[12] || [];
    const r14 = vals[13] || [];
    const r15 = vals[14] || [];
    const r16 = vals[15] || [];

    const supNameC1 = (r9[0] || 'ELVIS').trim();
    const supNameC2 = (r13[0] || supNameC1).trim();

    const metaC1 = roundCleanF(parseFloat(String(r9[14] || '1705').replace(/,/g, '')) || 0);
    const metaC2 = roundCleanF(parseFloat(String(r13[14] || '780').replace(/,/g, '')) || 0);

    // REP. N/S (colIdx + 1) lee directamente la captura diaria por módulo desde la hoja CAPTURA
    const c1Pairs = dayColStarts.map((colIdx, idx) => {
      const live = c1Days[idx];
      const sheetNs = parseFloat(String(r9[colIdx + 1] || '0').replace(/,/g, '')) || 0;
      return {
        sup: roundCleanF(
          live.hasData ? live.sup : parseFloat(String(r9[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: roundCleanF(sheetNs),
      };
    });
    const c1TotSup = roundCleanF(c1Pairs.reduce((a, b) => a + b.sup, 0));
    const c1TotNs = roundCleanF(c1Pairs.reduce((a, b) => a + b.ns, 0) + almacenC1);

    const revPairs = dayColStarts.map((colIdx, idx) => {
      const live = c1Days[idx];
      return {
        sup: roundCleanF(
          live.hasData ? live.rev : parseFloat(String(r10[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: 0,
      };
    });
    const revTotSup = roundCleanF(revPairs.reduce((a, b) => a + b.sup, 0));

    const fbRevPairs = dayColStarts.map((colIdx, idx) => {
      const live = c1Days[idx];
      return {
        sup: roundCleanF(
          live.hasData
            ? live.fbRev
            : parseFloat(String(r11[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: 0,
      };
    });
    const fbRevTotSup = roundCleanF(fbRevPairs.reduce((a, b) => a + b.sup, 0));

    // REP. N/S (colIdx + 1) lee directamente la captura diaria por módulo desde la hoja CAPTURA
    const c2Pairs = dayColStarts.map((colIdx, idx) => {
      const live = c2Days[idx];
      const sheetNs = parseFloat(String(r13[colIdx + 1] || '0').replace(/,/g, '')) || 0;
      return {
        sup: roundCleanF(
          live.hasData
            ? live.sup
            : parseFloat(String(r13[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: roundCleanF(sheetNs),
      };
    });
    const c2TotSup = roundCleanF(c2Pairs.reduce((a, b) => a + b.sup, 0));
    const c2TotNs = roundCleanF(c2Pairs.reduce((a, b) => a + b.ns, 0) + almacenC2);

    const faldPairs = dayColStarts.map((colIdx, idx) => {
      const live = c2Days[idx];
      return {
        sup: roundCleanF(
          live.hasData
            ? live.falditas
            : parseFloat(String(r14[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: 0,
      };
    });
    const faldTotSup = roundCleanF(faldPairs.reduce((a, b) => a + b.sup, 0));

    const totalRevCelda1 = roundCleanF(revTotSup + fbRevTotSup);
    const totalPlusRevC1 = roundCleanF(c1TotNs + totalRevCelda1);
    totalPlusRevHeaderValue = String(totalPlusRevC1);

    const s9Val = (r9[18] || '').trim();
    const s10Val = String(revTotSup);
    const s11Val = String(fbRevTotSup);
    const s12Val = String(totalRevCelda1);
    const s13Val = (r13[18] || '').trim() || 'REVERSIBLES C2';
    const s14Val = String(faldTotSup);
    const s15Val = (r15[18] || '').trim();
    const s16Val = (r16[18] || '').trim() || '0';

    summaryRowsList.push(
      {
        id: 'c1_main',
        lineKey: 'CELDA 1',
        supervisorName: supNameC1,
        moduleLabel: (r9[1] || 'CELDA 1 - APPAREL').trim(),
        dayPairs: c1Pairs,
        meta: metaC1,
        prodTotalSup: c1TotSup,
        prodTotalNs: c1TotNs,
        diferencia: roundCleanF(c1TotNs - c1TotSup),
        faltaAlmacen: almacenC1,
        extraSVal: s9Val,
      },
      {
        id: 'c1_rev',
        supervisorName: '',
        moduleLabel: 'REVERSIBLE',
        isSubMetric: true,
        dayPairs: revPairs,
        meta: 0,
        prodTotalSup: revTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s10Val,
      },
      {
        id: 'c1_fbrev',
        supervisorName: '',
        moduleLabel: 'FB. REV.',
        isSubMetric: true,
        dayPairs: fbRevPairs,
        meta: 0,
        prodTotalSup: fbRevTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s11Val,
      },
      {
        id: 'c1_subtotal',
        supervisorName: '',
        moduleLabel: 'TOTAL CELDA 1',
        isSubTotal: true,
        dayPairs: c1Pairs,
        meta: metaC1,
        prodTotalSup: c1TotSup,
        prodTotalNs: c1TotNs,
        diferencia: roundCleanF(c1TotNs - c1TotSup),
        faltaAlmacen: almacenC1,
        extraSVal: s12Val,
      },
      {
        id: 'c2_main',
        lineKey: 'CELDA 2',
        supervisorName: supNameC2,
        moduleLabel: (r13[1] || 'CELDA 2 - APPAREL').trim(),
        dayPairs: c2Pairs,
        meta: metaC2,
        prodTotalSup: c2TotSup,
        prodTotalNs: c2TotNs,
        diferencia: roundCleanF(c2TotNs - c2TotSup),
        faltaAlmacen: almacenC2,
        extraSVal: s13Val,
      },
      {
        id: 'c2_falditas',
        supervisorName: '',
        moduleLabel: 'FALDITAS',
        isSubMetric: true,
        dayPairs: faldPairs,
        meta: 0,
        prodTotalSup: faldTotSup,
        prodTotalNs: 0,
        diferencia: 0,
        faltaAlmacen: 0,
        extraSVal: s14Val,
      },
      {
        id: 'c2_subtotal',
        supervisorName: '',
        moduleLabel: 'TOTAL CELDA 2',
        isSubTotal: true,
        dayPairs: c2Pairs,
        meta: metaC2,
        prodTotalSup: c2TotSup,
        prodTotalNs: c2TotNs,
        diferencia: roundCleanF(c2TotNs - c2TotSup),
        faltaAlmacen: almacenC2,
        extraSVal: s15Val,
      }
    );

    const grandPairs = dayColStarts.map((_, idx) => ({
      sup: roundCleanF(c1Pairs[idx].sup + c2Pairs[idx].sup),
      ns: roundCleanF(c1Pairs[idx].ns + c2Pairs[idx].ns),
    }));
    const grandSup = roundCleanF(c1TotSup + c2TotSup);
    const grandNs = roundCleanF(c1TotNs + c2TotNs);
    summaryRowsList.push({
      id: 'c1c2_grand_total',
      supervisorName: 'TOTAL',
      moduleLabel: 'C1 + C2',
      isGrandTotal: true,
      dayPairs: grandPairs,
      meta: roundCleanF(metaC1 + metaC2),
      prodTotalSup: grandSup,
      prodTotalNs: grandNs,
      diferencia: roundCleanF(grandNs - grandSup),
      faltaAlmacen: roundCleanF(almacenC1 + almacenC2),
      extraSVal: s16Val,
    });
  } else {
    const lineDays = calcLineMetrics(selectedLine);
    const almacenSingle = roundCleanF(
      parseFloat(faltaAlmacenByLine[getAlmacenKeyForLine(selectedLine)] || '0') || 0
    );
    const supRow = vals[9] || [];
    const supName = (supRow[0] || '').trim();
    const modNum = (supRow[1] || selectedLine).trim();
    const metaVal = roundCleanF(parseFloat(String(supRow[14] || '0').replace(/,/g, '')) || 0);

    // REP. N/S (colIdx + 1) lee directamente la captura diaria por módulo desde la hoja CAPTURA
    const pairs = dayColStarts.map((colIdx, idx) => {
      const live = lineDays[idx];
      const sheetNs = parseFloat(String(supRow[colIdx + 1] || '0').replace(/,/g, '')) || 0;
      return {
        sup: roundCleanF(
          live.hasData
            ? live.sup
            : parseFloat(String(supRow[colIdx] || '0').replace(/,/g, '')) || 0
        ),
        ns: roundCleanF(sheetNs),
      };
    });
    const totSup = roundCleanF(pairs.reduce((a, b) => a + b.sup, 0));
    const totNs = roundCleanF(pairs.reduce((a, b) => a + b.ns, 0) + almacenSingle);

    summaryRowsList.push(
      {
        id: 'single_main',
        lineKey: selectedLine,
        supervisorName: supName,
        moduleLabel: modNum,
        dayPairs: pairs,
        meta: metaVal,
        prodTotalSup: totSup,
        prodTotalNs: totNs,
        diferencia: roundCleanF(totNs - totSup),
        faltaAlmacen: almacenSingle,
      },
      {
        id: 'single_total',
        supervisorName: 'TOTAL',
        moduleLabel: modNum,
        isGrandTotal: true,
        dayPairs: pairs,
        meta: metaVal,
        prodTotalSup: totSup,
        prodTotalNs: totNs,
        diferencia: roundCleanF(totNs - totSup),
        faltaAlmacen: almacenSingle,
      }
    );
  }

  const subtitle =
    diagnosticNotes.length > 0
      ? `${baseSubtitle} | DIFERENCIA EN CAPTURA: ${diagnosticNotes.join(' • ')}`
      : `${baseSubtitle} | ✓ CUADRADO CON BD CAPTURA`;

  const c1OrdersList: ParsedSupervisorOrderRowF[] = [];
  const c2OrdersList: ParsedSupervisorOrderRowF[] = [];
  const singleOrdersList: ParsedSupervisorOrderRowF[] = [];
  const hasFullWeekLoaded = DIAS_SEMANA.every((d) => Boolean(weekData[d]));

  const lookupLiveReported = (contractRaw: string, poRaw = '') => {
    const cUpper = contractRaw.trim().toUpperCase();
    const pUpper = poRaw.trim().toUpperCase();
    if (cUpper && liveReportedByContract.has(cUpper)) {
      return liveReportedByContract.get(cUpper)!;
    }
    if (pUpper && liveReportedByContract.has(pUpper)) {
      return liveReportedByContract.get(pUpper)!;
    }
    const baseFromContract = cUpper.replace(/[A-Z]+$/, '');
    if (baseFromContract && liveReportedByContract.has(baseFromContract)) {
      return liveReportedByContract.get(baseFromContract)!;
    }
    return undefined;
  };

  const wipC1 = wipOrdersByLine['CELDA 1'] || [];
  const wipC2 = wipOrdersByLine['CELDA 2'] || [];
  const wipSingle = wipOrdersByLine[selectedLine] || [];

  if (isDualC1C2) {
    if (wipC1.length > 0) {
      wipC1.forEach((w, idx) => {
        const liveRep = lookupLiveReported(w.contrato, w.po);
        const repNum = liveRep !== undefined ? liveRep : 0;
        const baseWipPc = parseFloat(String(w.pc || '').replace(/,/g, ''));
        const hasValidBasePc = !Number.isNaN(baseWipPc);
        const pcNum = hasValidBasePc ? Math.max(0, roundCleanF(baseWipPc)) : 0;
        c1OrdersList.push({
          id: `wip_c1_${idx}_${w.contrato}`,
          orderNo: w.orderNo,
          shippingPo: w.po,
          shippingQty: w.qty,
          shippingStyle: w.style,
          shippingColor: w.color,
          contrato: w.contrato,
          reportado: String(repNum),
          ed: w.ed || '0',
          pcRaw: hasValidBasePc ? String(pcNum) : w.pc || '0',
          pcNum,
          isPcZero: hasValidBasePc && pcNum === 0,
        });
      });
    } else {
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];
        const c1Ord = (row[0] || '').trim();
        const c1Cont = (row[1] || '').trim();
        const c1RepSheet = (row[2] || '').trim();
        const c1Ed = (row[3] || '').trim();
        const c1PcSheet = (row[4] || '').trim();

        if (c1Cont && c1Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = lookupLiveReported(c1Cont);
          const sheetRepNum = parseFloat(c1RepSheet.replace(/,/g, '')) || 0;
          const resolvedRep =
            liveRep !== undefined ? liveRep : hasFullWeekLoaded ? 0 : sheetRepNum;
          const repStr = String(resolvedRep);
          const pcNum = parseFloat(c1PcSheet.replace(/,/g, ''));
          const isZero = c1PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
          c1OrdersList.push({
            id: `c1_${r}_${c1Cont}`,
            orderNo: c1Ord,
            shippingPo: '',
            shippingQty: '',
            shippingStyle: '',
            shippingColor: '',
            contrato: c1Cont,
            reportado: repStr,
            ed: c1Ed,
            pcRaw: c1PcSheet,
            pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
            isPcZero: isZero,
          });
        }
      }
    }

    if (wipC2.length > 0) {
      wipC2.forEach((w, idx) => {
        const liveRep = lookupLiveReported(w.contrato, w.po);
        const repNum = liveRep !== undefined ? liveRep : 0;
        const baseWipPc = parseFloat(String(w.pc || '').replace(/,/g, ''));
        const hasValidBasePc = !Number.isNaN(baseWipPc);
        const pcNum = hasValidBasePc ? Math.max(0, roundCleanF(baseWipPc)) : 0;
        c2OrdersList.push({
          id: `wip_c2_${idx}_${w.contrato}`,
          orderNo: w.orderNo,
          shippingPo: w.po,
          shippingQty: w.qty,
          shippingStyle: w.style,
          shippingColor: w.color,
          contrato: w.contrato,
          reportado: String(repNum),
          ed: w.ed || '0',
          pcRaw: hasValidBasePc ? String(pcNum) : w.pc || '0',
          pcNum,
          isPcZero: hasValidBasePc && pcNum === 0,
        });
      });
    } else {
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];
        const c2Ord = (row[6] || '').trim();
        const c2Cont = (row[7] || '').trim();
        const c2RepSheet = (row[8] || '').trim();
        const c2Ed = (row[9] || '').trim();
        const c2PcSheet = (row[10] || '').trim();

        if (c2Cont && c2Cont.toUpperCase() !== 'CONTRATO.') {
          const liveRep = lookupLiveReported(c2Cont);
          const sheetRepNum = parseFloat(c2RepSheet.replace(/,/g, '')) || 0;
          const resolvedRep =
            liveRep !== undefined ? liveRep : hasFullWeekLoaded ? 0 : sheetRepNum;
          const repStr = String(resolvedRep);
          const pcNum = parseFloat(c2PcSheet.replace(/,/g, ''));
          const isZero = c2PcSheet !== '' && !Number.isNaN(pcNum) && pcNum === 0;
          c2OrdersList.push({
            id: `c2_${r}_${c2Cont}`,
            orderNo: c2Ord,
            shippingPo: '',
            shippingQty: '',
            shippingStyle: '',
            shippingColor: '',
            contrato: c2Cont,
            reportado: repStr,
            ed: c2Ed,
            pcRaw: c2PcSheet,
            pcNum: Number.isNaN(pcNum) ? 0 : pcNum,
            isPcZero: isZero,
          });
        }
      }
    }
  } else if (wipSingle.length > 0) {
    wipSingle.forEach((w, idx) => {
      const liveRepMatch = lookupLiveReported(w.contrato, w.po);
      const effectiveRepNum = liveRepMatch !== undefined ? liveRepMatch : 0;
      const baseWipPc = parseFloat(String(w.pc || '').replace(/,/g, ''));
      const hasValidBasePc = !Number.isNaN(baseWipPc);
      const effectivePcNum = hasValidBasePc ? Math.max(0, roundCleanF(baseWipPc)) : 0;

      singleOrdersList.push({
        id: `wip_s_${idx}_${w.po}_${w.contrato}`,
        orderNo: w.orderNo,
        shippingPo: w.po,
        shippingQty: w.qty,
        shippingStyle: w.style,
        shippingColor: w.color,
        contrato: w.contrato,
        reportado: String(effectiveRepNum),
        ed: w.ed || '0',
        pcRaw: hasValidBasePc ? String(effectivePcNum) : w.pc || '0',
        pcNum: effectivePcNum,
        isPcZero: hasValidBasePc && effectivePcNum === 0,
      });
    });
  } else {
    for (let r = 16; r < vals.length; r++) {
      const row = vals[r] || [];
      const orderNo = (row[0] || '').trim();
      const shippingPo = (row[1] || '').trim();
      const shippingQty = (row[2] || '').trim();
      const shippingStyle = (row[3] || '').trim();
      const shippingColor = (row[4] || '').trim();
      const contrato = (row[6] || '').trim();
      const reportadoSheet = (row[7] || '').trim();
      const ed = (row[8] || '').trim();
      const pcRawSheet = (row[9] || '').trim();

      if (!shippingPo && !contrato && !shippingStyle) continue;
      if (contrato.toUpperCase() === 'CONTRATO.') continue;

      const sheetRepNum = parseFloat(reportadoSheet.replace(/,/g, '')) || 0;
      const liveRepMatch = lookupLiveReported(contrato, shippingPo);

      const effectiveRepNum =
        liveRepMatch !== undefined ? liveRepMatch : hasFullWeekLoaded ? 0 : sheetRepNum;
      const effectiveRepStr = String(effectiveRepNum);

      const parsedBasePc = parseFloat(pcRawSheet.replace(/,/g, ''));
      const hasValidBasePc = !Number.isNaN(parsedBasePc);
      const effectivePcNum = hasValidBasePc ? Math.max(0, roundCleanF(parsedBasePc)) : 0;
      const effectivePcStr = hasValidBasePc ? String(effectivePcNum) : pcRawSheet;
      const isPcZero = hasValidBasePc && effectivePcNum === 0;

      singleOrdersList.push({
        id: `s_${r}_${shippingPo}_${contrato}`,
        orderNo,
        shippingPo,
        shippingQty,
        shippingStyle,
        shippingColor,
        contrato,
        reportado: effectiveRepStr,
        ed,
        pcRaw: effectivePcStr,
        pcNum: effectivePcNum,
        isPcZero,
      });
    }
  }

  return {
    isDualC1C2,
    title,
    subtitle,
    semana,
    dayHeaders,
    totalPlusRevHeaderTop,
    totalPlusRevHeaderValue,
    summaryRows: summaryRowsList,
    singleOrders: singleOrdersList,
    c1Title: (vals[17]?.[1] || 'FULL DYE CELDA 1').trim(),
    c1Orders: c1OrdersList,
    c2Title: (vals[17]?.[7] || 'FULL DYE CELDA 2').trim(),
    c2Orders: c2OrdersList,
  };
}

export function computeWeeklyValidationF(params: {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
  linesData: Record<string, CuadreFLineBlock>;
  draftCells: Record<string, string>;
  selectedDay: DiaSemana;
  isOrderExcludedFromReport: (lineKey: LineaCuadreF, ordenRaw: string) => boolean;
}): WeeklyValidationResultF {
  const { weekData, linesData, draftCells, selectedDay, isOrderExcludedFromReport } = params;

  const poMap = new Map<
    string,
    {
      po: string;
      totalReportadoWeek: number;
      maxPide: number;
      isTeamSpirit: boolean;
      isSharedPO: boolean;
      occurrences: POOccurrenceDetailF[];
    }
  >();

  for (const dayKey of DIAS_SEMANA) {
    const dayBlocks = weekData[dayKey];
    if (!dayBlocks) continue;

    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = dayBlocks[lineKey];
      if (!blk) continue;

      for (const r of blk.rows) {
        const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
        const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
        const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();

        if (!effectiveOrden) continue;

        const effectiveRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effectiveCap = Number(r.capturado) || 0;
        const effectivePide = Number(r.pide) || 0;
        const effectiveCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

        if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const rowIsTS = detectsTeamSpiritF(effectiveOrden, effectiveCom, r.estilo);
        const rowIsShared = detectsSharedCommentF(effectiveCom);

        if (!poMap.has(effectiveOrden)) {
          poMap.set(effectiveOrden, {
            po: effectiveOrden,
            totalReportadoWeek: 0,
            maxPide: 0,
            isTeamSpirit: rowIsTS,
            isSharedPO: rowIsShared,
            occurrences: [],
          });
        }

        const entry = poMap.get(effectiveOrden)!;
        entry.totalReportadoWeek = roundCleanF(entry.totalReportadoWeek + effectiveRep);
        if (rowIsTS) entry.isTeamSpirit = true;
        if (rowIsShared) entry.isSharedPO = true;
        if (effectivePide > entry.maxPide) entry.maxPide = effectivePide;
        entry.occurrences.push({
          day: dayKey,
          line: lineKey,
          rowNumber: r.rowNumber,
          reportado: effectiveRep,
          capturado: effectiveCap,
          capturadoEn: (r.capturadoEn || '').trim(),
          pide: effectivePide,
          isTeamSpirit: rowIsTS,
        });
      }
    }
  }

  const statusByPO = new Map<string, POValidationStatusF>();
  const activeDayAlerts: POValidationStatusF[] = [];
  const allWeekAlerts: POValidationStatusF[] = [];

  poMap.forEach((entry, po) => {
    const countByDay = new Map<DiaSemana, number>();
    for (const occ of entry.occurrences) {
      countByDay.set(occ.day, (countByDay.get(occ.day) || 0) + 1);
    }

    const sameDayDuplicateDays: DiaSemana[] = [];
    countByDay.forEach((cnt, d) => {
      if (cnt > 1) sameDayDuplicateDays.push(d);
    });

    const isSameDayDuplicateInActiveDay =
      !entry.isSharedPO && !entry.isTeamSpirit && (countByDay.get(selectedDay) || 0) > 1;

    const isOverPide =
      !entry.isTeamSpirit && entry.maxPide > 0 && entry.totalReportadoWeek > entry.maxPide;
    const excessAmount = isOverPide
      ? roundCleanF(entry.totalReportadoWeek - entry.maxPide)
      : 0;

    const isMultiDayValidPartial =
      !entry.isTeamSpirit &&
      !entry.isSharedPO &&
      entry.occurrences.length > 1 &&
      sameDayDuplicateDays.length === 0 &&
      !isOverPide;

    const capByModule = new Map<string, number>();
    const activeDayOccs = entry.occurrences.filter((o) => o.day === selectedDay);
    for (const occ of activeDayOccs) {
      capByModule.set(
        occ.line,
        roundCleanF((capByModule.get(occ.line) || 0) + occ.capturado)
      );
      if (occ.capturadoEn) {
        const normCap = normalizeModuleCodeF(occ.capturadoEn);
        if (normCap && normCap !== occ.line && !capByModule.has(normCap)) {
          capByModule.set(normCap, 0);
        }
      }
    }
    const activeDayCapturedBreakdown: { label: string; qty: number }[] = [];
    capByModule.forEach((qty, label) => {
      activeDayCapturedBreakdown.push({ label, qty });
    });

    const status: POValidationStatusF = {
      po,
      totalReportadoWeek: entry.totalReportadoWeek,
      maxPide: entry.maxPide,
      occurrences: entry.occurrences,
      activeDayCapturedBreakdown,
      sameDayDuplicateDays,
      isSameDayDuplicateInActiveDay,
      isTeamSpirit: entry.isTeamSpirit,
      isSharedPO: entry.isSharedPO,
      isOverPide,
      isMultiDayValidPartial,
      excessAmount,
    };

    statusByPO.set(po, status);

    const appearsInActiveDay = entry.occurrences.some((o) => o.day === selectedDay);
    if (appearsInActiveDay && (isSameDayDuplicateInActiveDay || isOverPide)) {
      activeDayAlerts.push(status);
    }
    if (
      (!entry.isSharedPO && !entry.isTeamSpirit && sameDayDuplicateDays.length > 0) ||
      isOverPide
    ) {
      allWeekAlerts.push(status);
    }
  });

  const moduleMismatchAlerts: ModuleMismatchAlertF[] = [];
  const allWeekModuleMismatches: (ModuleMismatchAlertF & { day: DiaSemana })[] = [];
  const alertCountByLine: Record<string, number> = {};

  for (const dayKey of DIAS_SEMANA) {
    const dBlocks = weekData[dayKey];
    if (!dBlocks) continue;
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = dBlocks[lineKey];
      if (!blk) continue;
      for (const r of blk.rows) {
        const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
        const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
        const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        const effectiveRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effectiveCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

        if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
        const rowIsSharedComment =
          detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
        const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
        const hasModuleMismatch = Boolean(
          !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
        );

        if (hasModuleMismatch) {
          allWeekModuleMismatches.push({
            day: dayKey,
            po: effectiveOrden,
            rowNumber: r.rowNumber,
            reportedIn: lineKey,
            capturedIn: r.capturadoEn.trim(),
            reportado: effectiveRep,
          });
          if (dayKey === selectedDay) {
            moduleMismatchAlerts.push({
              po: effectiveOrden,
              rowNumber: r.rowNumber,
              reportedIn: lineKey,
              capturedIn: r.capturadoEn.trim(),
              reportado: effectiveRep,
            });
          }
        }
      }
    }
  }

  for (const lineKey of LINEAS_CUADRE_F) {
    let count = 0;
    const blk = linesData[lineKey];
    if (blk) {
      for (const r of blk.rows) {
        const ordenKey = `${selectedDay}_${lineKey}_${r.rowNumber}_orden`;
        const comKey = `${selectedDay}_${lineKey}_${r.rowNumber}_comentario`;

        const effectiveOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        const effectiveCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

        if (parsePriorWeekCaptureF(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
        const hasDupOrExcess = Boolean(
          st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
        );

        const rowIsSharedComment =
          detectsSharedCommentF(effectiveCom) || Boolean(st?.isSharedPO);
        const capturedNorm = r.capturadoEn ? normalizeModuleCodeF(r.capturadoEn) : '';
        const hasModuleMismatch = Boolean(
          !rowIsSharedComment && effectiveOrden && capturedNorm && capturedNorm !== lineKey
        );

        if (hasDupOrExcess || hasModuleMismatch) count++;
      }
    }
    alertCountByLine[lineKey] = count;
  }

  return {
    statusByPO,
    activeDayAlerts,
    moduleMismatchAlerts,
    allWeekAlerts,
    allWeekModuleMismatches,
    alertCountByLine,
  };
}

export function computeFaltaPorCapturarF(params: {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
  draftCells: Record<string, string>;
  isOrderExcludedFromReport: (lineKey: LineaCuadreF, ordenRaw: string) => boolean;
}): FaltaPorCapturarResultF {
  const { weekData, draftCells, isOrderExcludedFromReport } = params;

  const orderMap = new Map<
    string,
    {
      module: LineaCuadreF;
      orden: string;
      estilo: string;
      color: string;
      reportado: number;
      capturado: number;
      falta: number;
      days: string[];
      isTS: boolean;
    }
  >();

  for (const dayKey of DIAS_SEMANA) {
    const dayBlocks = weekData[dayKey];
    if (!dayBlocks) continue;
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = dayBlocks[lineKey];
      if (!blk) continue;
      for (const r of blk.rows) {
        const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
        const repKey = `${dayKey}_${lineKey}_${r.rowNumber}_reportado`;
        const comKey = `${dayKey}_${lineKey}_${r.rowNumber}_comentario`;

        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        if (!effOrden) continue;
        const effCom =
          draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;
        if (parsePriorWeekCaptureF(effCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effOrden)) continue;

        const effRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effCap = Number(r.capturado) || 0;
        const isTS = detectsTeamSpiritF(effOrden, effCom, r.estilo);
        const k = `${lineKey}::${effOrden}`;

        if (!orderMap.has(k)) {
          orderMap.set(k, {
            module: lineKey,
            orden: effOrden,
            estilo: r.estilo || '',
            color: r.color || '',
            reportado: 0,
            capturado: 0,
            falta: 0,
            days: [],
            isTS,
          });
        }
        const item = orderMap.get(k)!;
        item.reportado = roundCleanF(item.reportado + effRep);
        item.capturado = roundCleanF(item.capturado + effCap);
        if (!item.days.includes(dayKey.slice(0, 3))) item.days.push(dayKey.slice(0, 3));
      }
    }
  }

  const byModule: Record<
    LineaCuadreF,
    {
      module: LineaCuadreF;
      items: {
        orden: string;
        estilo: string;
        color: string;
        reportado: number;
        capturado: number;
        falta: number;
        days: string[];
      }[];
      totalFalta: number;
    }
  > = {} as any;

  for (const m of LINEAS_CUADRE_F) {
    byModule[m] = { module: m, items: [], totalFalta: 0 };
  }

  let grandFaltaPcs = 0;
  let grandFaltaOrders = 0;

  orderMap.forEach((item) => {
    if (item.isTS && item.capturado > 0) return;
    const gap = roundCleanF(item.reportado - item.capturado);
    if (gap > 0 || (item.reportado > 0 && item.capturado === 0)) {
      const pendingPcs = gap > 0 ? gap : item.reportado;
      byModule[item.module].items.push({
        orden: item.orden,
        estilo: item.estilo,
        color: item.color,
        reportado: item.reportado,
        capturado: item.capturado,
        falta: pendingPcs,
        days: item.days,
      });
      byModule[item.module].totalFalta = roundCleanF(
        byModule[item.module].totalFalta + pendingPcs
      );
      grandFaltaPcs = roundCleanF(grandFaltaPcs + pendingPcs);
      grandFaltaOrders++;
    }
  });

  return {
    modules: LINEAS_CUADRE_F.map((m) => byModule[m]),
    grandFaltaPcs,
    grandFaltaOrders,
  };
}

export function computeParallelPoRowsF(
  parallelEditingPo: string | null,
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>,
  draftCells: Record<string, string>
): { day: DiaSemana; line: LineaCuadreF; row: CuadreFLineRow }[] {
  if (!parallelEditingPo) return [];
  const targetPo = parallelEditingPo.trim().toUpperCase();
  const list: { day: DiaSemana; line: LineaCuadreF; row: CuadreFLineRow }[] = [];

  for (const dayKey of DIAS_SEMANA) {
    const dBlocks = weekData[dayKey];
    if (!dBlocks) continue;
    for (const lineKey of LINEAS_CUADRE_F) {
      const blk = dBlocks[lineKey];
      if (!blk) continue;
      for (const r of blk.rows) {
        const ordenKey = `${dayKey}_${lineKey}_${r.rowNumber}_orden`;
        const effOrden = (
          draftCells[ordenKey] !== undefined ? draftCells[ordenKey] : r.orden
        )
          .trim()
          .toUpperCase();
        if (effOrden === targetPo) {
          list.push({ day: dayKey, line: lineKey, row: r });
        }
      }
    }
  }
  return list;
}
