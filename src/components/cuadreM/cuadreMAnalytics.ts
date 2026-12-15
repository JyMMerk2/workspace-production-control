import {
  DIAS_SEMANA,
  LINEAS_PRODUCCION,
  DiaSemana,
  LineaProduccion,
  CuadreLineRow,
  CuadreLineBlock,
  POOccurrenceDetail,
  POValidationStatus,
  ModuleMismatchAlert,
  SupervisorSheetData,
  ParsedSupervisorOrderRow,
  ParsedSupervisorView,
  roundCleanM,
  detectsTeamSpirit,
  detectsSharedComment,
  parsePriorWeekCapture,
  normalizeModuleCode,
} from './cuadreMTypes';
import {
  WipModuleOrderM,
  getActiveProductionWeekMetaM,
} from './cuadreMHelpers';

export interface WeeklyValidationResultM {
  statusByPO: Map<string, POValidationStatus>;
  activeDayAlerts: POValidationStatus[];
  moduleMismatchAlerts: ModuleMismatchAlert[];
  allWeekAlerts: POValidationStatus[];
  allWeekModuleMismatches: (ModuleMismatchAlert & { day: DiaSemana })[];
  alertCountByLine: Record<string, number>;
}

export interface FaltaPorCapturarResultM {
  modules: {
    module: LineaProduccion;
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

export function computeParsedSupervisorM(params: {
  supervisorSheet: SupervisorSheetData | null;
  selectedLine: LineaProduccion;
  selectedFileId: string;
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>;
  draftCells: Record<string, string>;
  activeFaltaAlmacenNum: number;
  isOrderExcludedFromReport: (lineKey: LineaProduccion, ordenRaw: string) => boolean;
  wipOrdersByLine: Partial<Record<LineaProduccion, WipModuleOrderM[]>>;
}): ParsedSupervisorView | null {
  const {
    supervisorSheet,
    selectedLine,
    selectedFileId,
    weekData,
    draftCells,
    activeFaltaAlmacenNum,
    isOrderExcludedFromReport,
    wipOrdersByLine,
  } = params;

  if (!supervisorSheet || !supervisorSheet.values || supervisorSheet.values.length < 18) {
    return null;
  }
  const vals = supervisorSheet.values;
  const title = (vals[1]?.[0] || supervisorSheet.sheetName || selectedLine).trim();
  const baseSubtitle = (vals[3]?.[0] || 'REPORTE POR SEMANA DE PRODUCCIÓN').trim();

  const activeWeekMeta = selectedFileId === '' ? getActiveProductionWeekMetaM() : null;
  const semana = activeWeekMeta ? activeWeekMeta.weekLabel : (vals[4]?.[0] || '').trim();

  const dayColStarts = [2, 4, 6, 8, 10, 12];
  const dayLabels = ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES', 'SÁBADO'];
  const dayHeaders = dayColStarts.map((colIdx, idx) => ({
    day: (vals[5]?.[colIdx] || dayLabels[idx]).trim(),
    date: activeWeekMeta ? activeWeekMeta.dayDates[idx] : (vals[6]?.[colIdx] || '').trim(),
  }));

  const supRow = vals[9] || [];
  const supervisorName = (supRow[0] || '').trim();
  const moduleNumber = (supRow[1] || '').trim();

  const liveReportedByContract = new Map<string, number>();
  const diagnosticNotes: string[] = [];

  const liveDaySums = DIAS_SEMANA.map((dayKey) => {
    const blk = weekData[dayKey]?.[selectedLine];
    if (!blk) return { sup: 0, ns: 0, hasData: false };

    let supSum = 0;
    let nsSum = 0;
    for (const r of blk.rows) {
      const ordenKey = `${dayKey}_${selectedLine}_${r.rowNumber}_orden`;
      const repKey = `${dayKey}_${selectedLine}_${r.rowNumber}_reportado`;
      const comKey = `${dayKey}_${selectedLine}_${r.rowNumber}_comentario`;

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
      const effCom =
        draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

      if (parsePriorWeekCapture(effCom).isPrior) continue;
      if (isOrderExcludedFromReport(selectedLine, effOrden)) continue;

      supSum += effRep;
      nsSum += effCap;

      if (effOrden && roundCleanM(effRep) !== roundCleanM(effCap) && diagnosticNotes.length < 4) {
        const capWhere = r.capturadoEn ? ` (Cap. en ${r.capturadoEn})` : '';
        diagnosticNotes.push(
          `${dayKey.slice(0, 3)} ${selectedLine} #${r.rowNumber} [${effOrden}]: Sup=${effRep} vs Cap=${effCap}${capWhere}`
        );
      }

      if (effOrden) {
        liveReportedByContract.set(
          effOrden,
          roundCleanM((liveReportedByContract.get(effOrden) || 0) + effRep)
        );
        const basePo = effOrden.replace(/[A-Z]+$/, '');
        if (basePo && basePo !== effOrden) {
          liveReportedByContract.set(
            basePo,
            roundCleanM((liveReportedByContract.get(basePo) || 0) + effRep)
          );
        }
      }
    }
    return { sup: roundCleanM(supSum), ns: roundCleanM(nsSum), hasData: true };
  });

  // REP. N/S (colIdx + 1) lee directamente la captura diaria por módulo desde la hoja CAPTURA
  const supervisorDayPairs = dayColStarts.map((colIdx, idx) => {
    const sheetSup = parseFloat(String(supRow[colIdx] || '0').replace(/,/g, '')) || 0;
    const sheetNs = parseFloat(String(supRow[colIdx + 1] || '0').replace(/,/g, '')) || 0;
    const live = liveDaySums[idx];
    return {
      sup: roundCleanM(live && live.hasData ? live.sup : sheetSup),
      ns: roundCleanM(sheetNs),
    };
  });

  const totRow = vals[10] || [];
  const totalsRow = dayColStarts.map((colIdx, idx) => {
    const sheetSup = parseFloat(String(totRow[colIdx] || '0').replace(/,/g, '')) || 0;
    const sheetNs = parseFloat(String(totRow[colIdx + 1] || '0').replace(/,/g, '')) || 0;
    const live = liveDaySums[idx];
    return {
      sup: roundCleanM(live && live.hasData ? live.sup : sheetSup),
      ns: roundCleanM(sheetNs),
    };
  });

  const prodTotalSup = roundCleanM(supervisorDayPairs.reduce((acc, d) => acc + d.sup, 0));
  const prodTotalNsBase = roundCleanM(supervisorDayPairs.reduce((acc, d) => acc + d.ns, 0));
  const prodTotalNs = roundCleanM(prodTotalNsBase + activeFaltaAlmacenNum);
  const diferencia = roundCleanM(prodTotalNs - prodTotalSup);

  const subtitle =
    diagnosticNotes.length > 0
      ? `${baseSubtitle} | DIFERENCIA EN CAPTURA: ${diagnosticNotes.join(' • ')}`
      : `${baseSubtitle} | ✓ CUADRADO CON BD CAPTURA`;

  const kpiBanner = (vals[13]?.[0] || '').trim();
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

  const wipListForLine = wipOrdersByLine[selectedLine] || [];
  const wipByContract = new Map<string, WipModuleOrderM>();
  for (const w of wipListForLine) {
    const cKey = (w.contrato || '').trim().toUpperCase();
    const pKey = (w.po || '').trim().toUpperCase();
    if (cKey) wipByContract.set(cKey, w);
    if (pKey && !wipByContract.has(pKey)) wipByContract.set(pKey, w);
  }

  const orderRows: ParsedSupervisorOrderRow[] = [];

  if (wipListForLine.length > 0) {
    wipListForLine.forEach((w, idx) => {
      const liveRepMatch = lookupLiveReported(w.contrato, w.po);
      const effectiveRepNum = liveRepMatch !== undefined ? liveRepMatch : 0;
      const baseWipPc = parseFloat(String(w.pc || '').replace(/,/g, ''));
      const hasValidBasePc = !Number.isNaN(baseWipPc);

      // El WIP (BUSCAR BP) ya trae el PC real pendiente; NO volver a restar effectiveRepNum
      const effectivePcNum = hasValidBasePc ? Math.max(0, roundCleanM(baseWipPc)) : 0;
      const effectivePcStr = hasValidBasePc ? String(effectivePcNum) : w.pc || '0';
      const isPcZero = hasValidBasePc && effectivePcNum === 0;

      orderRows.push({
        id: `wip_${idx}_${w.po}_${w.contrato}`,
        sheetRowIndex: idx + 6,
        orderNo: w.orderNo,
        shippingPo: w.po,
        shippingQty: w.qty,
        shippingStyle: w.style,
        shippingColor: w.color,
        contrato: w.contrato,
        reportado: String(effectiveRepNum),
        ed: w.ed || '0',
        pcRaw: effectivePcStr,
        pcNum: effectivePcNum,
        isPcZero,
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
      const edSheet = (row[8] || '').trim();
      const pcRawSheet = (row[9] || '').trim();

      if (!shippingPo && !contrato && !shippingStyle) continue;

      const wipMatch =
        wipByContract.get(contrato.toUpperCase()) ||
        wipByContract.get(shippingPo.toUpperCase());

      const sheetRepNum = parseFloat(reportadoSheet.replace(/,/g, '')) || 0;
      const liveRepMatch = lookupLiveReported(contrato, shippingPo);

      const effectiveRepNum =
        liveRepMatch !== undefined ? liveRepMatch : hasFullWeekLoaded ? 0 : sheetRepNum;
      const effectiveRepStr = String(effectiveRepNum);

      const rawPcSource = wipMatch ? wipMatch.pc : pcRawSheet;
      const parsedBasePc = parseFloat(String(rawPcSource || '').replace(/,/g, ''));
      const hasValidBasePc = !Number.isNaN(parsedBasePc);
      const effectivePcNum = hasValidBasePc ? Math.max(0, roundCleanM(parsedBasePc)) : 0;
      const effectivePcStr = hasValidBasePc ? String(effectivePcNum) : pcRawSheet;
      const isPcZero = hasValidBasePc && effectivePcNum === 0;

      orderRows.push({
        id: `${r}_${shippingPo}_${contrato}`,
        sheetRowIndex: r + 1,
        orderNo,
        shippingPo,
        shippingQty,
        shippingStyle,
        shippingColor,
        contrato,
        reportado: effectiveRepStr,
        ed: wipMatch?.ed || edSheet,
        pcRaw: effectivePcStr,
        pcNum: effectivePcNum,
        isPcZero,
      });
    }
  }

  return {
    title,
    subtitle,
    semana,
    dayHeaders,
    supervisorName,
    moduleNumber,
    supervisorDayPairs,
    totalsRow,
    prodTotalSup,
    prodTotalNs,
    diferencia,
    kpiBanner,
    orderRows,
  };
}

export function computeWeeklyValidationM(params: {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>;
  linesData: Record<string, CuadreLineBlock>;
  draftCells: Record<string, string>;
  selectedDay: DiaSemana;
  isOrderExcludedFromReport: (lineKey: LineaProduccion, ordenRaw: string) => boolean;
}): WeeklyValidationResultM {
  const { weekData, linesData, draftCells, selectedDay, isOrderExcludedFromReport } = params;

  const poMap = new Map<
    string,
    {
      po: string;
      totalReportadoWeek: number;
      maxPide: number;
      isTeamSpirit: boolean;
      isSharedPO: boolean;
      occurrences: POOccurrenceDetail[];
    }
  >();

  for (const dayKey of DIAS_SEMANA) {
    const dayBlocks = weekData[dayKey];
    if (!dayBlocks) continue;

    for (const lineKey of LINEAS_PRODUCCION) {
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

        if (parsePriorWeekCapture(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const rowIsTS = detectsTeamSpirit(effectiveOrden, effectiveCom, r.estilo);
        const rowIsShared = detectsSharedComment(effectiveCom);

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
        entry.totalReportadoWeek = roundCleanM(entry.totalReportadoWeek + effectiveRep);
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

  const statusByPO = new Map<string, POValidationStatus>();
  const activeDayAlerts: POValidationStatus[] = [];
  const allWeekAlerts: POValidationStatus[] = [];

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
      ? roundCleanM(entry.totalReportadoWeek - entry.maxPide)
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
        roundCleanM((capByModule.get(occ.line) || 0) + occ.capturado)
      );
      if (occ.capturadoEn) {
        const normCap = normalizeModuleCode(occ.capturadoEn);
        if (normCap && normCap !== occ.line && !capByModule.has(normCap)) {
          capByModule.set(normCap, 0);
        }
      }
    }
    const activeDayCapturedBreakdown: { label: string; qty: number }[] = [];
    capByModule.forEach((qty, label) => {
      activeDayCapturedBreakdown.push({ label, qty });
    });

    const status: POValidationStatus = {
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

  const moduleMismatchAlerts: ModuleMismatchAlert[] = [];
  const allWeekModuleMismatches: (ModuleMismatchAlert & { day: DiaSemana })[] = [];
  const alertCountByLine: Record<string, number> = {};

  for (const dayKey of DIAS_SEMANA) {
    const dBlocks = weekData[dayKey];
    if (!dBlocks) continue;
    for (const lineKey of LINEAS_PRODUCCION) {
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

        if (parsePriorWeekCapture(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
        const rowIsSharedComment =
          detectsSharedComment(effectiveCom) || Boolean(st?.isSharedPO);
        const capturedNorm = r.capturadoEn ? normalizeModuleCode(r.capturadoEn) : '';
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

  for (const lineKey of LINEAS_PRODUCCION) {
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

        if (parsePriorWeekCapture(effectiveCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effectiveOrden)) continue;

        const st = effectiveOrden ? statusByPO.get(effectiveOrden) : undefined;
        const hasDupOrExcess = Boolean(
          st && (st.isSameDayDuplicateInActiveDay || st.isOverPide)
        );

        const rowIsSharedComment =
          detectsSharedComment(effectiveCom) || Boolean(st?.isSharedPO);
        const capturedNorm = r.capturadoEn ? normalizeModuleCode(r.capturadoEn) : '';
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

export function computeFaltaPorCapturarM(params: {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>;
  draftCells: Record<string, string>;
  isOrderExcludedFromReport: (lineKey: LineaProduccion, ordenRaw: string) => boolean;
}): FaltaPorCapturarResultM {
  const { weekData, draftCells, isOrderExcludedFromReport } = params;

  const orderMap = new Map<
    string,
    {
      module: LineaProduccion;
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
    for (const lineKey of LINEAS_PRODUCCION) {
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
        if (parsePriorWeekCapture(effCom).isPrior) continue;
        if (isOrderExcludedFromReport(lineKey, effOrden)) continue;

        const effRep =
          draftCells[repKey] !== undefined
            ? parseFloat(draftCells[repKey]) || 0
            : Number(r.reportado) || 0;
        const effCap = Number(r.capturado) || 0;
        const isTS = detectsTeamSpirit(effOrden, effCom, r.estilo);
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
        item.reportado = roundCleanM(item.reportado + effRep);
        item.capturado = roundCleanM(item.capturado + effCap);
        if (!item.days.includes(dayKey.slice(0, 3))) item.days.push(dayKey.slice(0, 3));
      }
    }
  }

  const byModule: Record<
    LineaProduccion,
    {
      module: LineaProduccion;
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

  for (const m of LINEAS_PRODUCCION) {
    byModule[m] = { module: m, items: [], totalFalta: 0 };
  }

  let grandFaltaPcs = 0;
  let grandFaltaOrders = 0;

  orderMap.forEach((item) => {
    if (item.isTS && item.capturado > 0) return;
    const gap = roundCleanM(item.reportado - item.capturado);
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
      byModule[item.module].totalFalta = roundCleanM(
        byModule[item.module].totalFalta + pendingPcs
      );
      grandFaltaPcs = roundCleanM(grandFaltaPcs + pendingPcs);
      grandFaltaOrders++;
    }
  });

  return {
    modules: LINEAS_PRODUCCION.map((m) => byModule[m]),
    grandFaltaPcs,
    grandFaltaOrders,
  };
}

export function computeParallelPoRowsM(
  parallelEditingPo: string | null,
  weekData: Partial<Record<DiaSemana, Record<string, CuadreLineBlock>>>,
  draftCells: Record<string, string>
): { day: DiaSemana; line: LineaProduccion; row: CuadreLineRow }[] {
  if (!parallelEditingPo) return [];
  const targetPo = parallelEditingPo.trim().toUpperCase();
  const list: { day: DiaSemana; line: LineaProduccion; row: CuadreLineRow }[] = [];

  for (const dayKey of DIAS_SEMANA) {
    const dBlocks = weekData[dayKey];
    if (!dBlocks) continue;
    for (const lineKey of LINEAS_PRODUCCION) {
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
