import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  Search,
  Printer,
  Calendar,
  X,
  Info,
  Maximize2,
} from 'lucide-react';
import {
  DIAS_SEMANA,
  LINEAS_CUADRE_F,
  SUPERVISOR_TAB_BY_LINE_F,
  DiaSemana,
  LineaCuadreF,
  CuadreFLineBlock,
  CuadreFLineRow,
  SupervisorSheetDataF,
  POValidationStatusF,
  ModuleMismatchAlertF,
  ModoCuadreConsolidatedOrderF,
  ModoCuadreDayGroupF,
  ModoCuadreModuleGroupF,
  buildModoCuadreOrderKeyF,
  roundCleanF,
  detectsTeamSpiritF,
  parsePriorWeekCaptureF,
  escapeHtmlF,
} from './cuadreFTypes';
import {
  logProductionActivity,
  publishProductionPresence,
  normalizeProdUser,
} from '../../utils/productionActivityTracker';

interface CuadreFModoCuadreViewProps {
  weekData: Partial<Record<DiaSemana, Record<string, CuadreFLineBlock>>>;
  draftCells: Record<string, string>;
  setDraftCells: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  supervisorCache: Record<string, SupervisorSheetDataF>;
  supervisorCacheVersion: number;
  selectedFileId: string;
  activeFileName: string;
  isReadOnlyBackup: boolean;
  authenticatedUser?: string | null;
  loadingDay: boolean;
  loadingAllSupervisors: boolean;
  readyOrderKeys: Record<string, boolean>;
  excludedOrderKeys: Record<string, boolean>;
  weeklyValidation?: {
    statusByPO: Map<string, POValidationStatusF>;
    activeDayAlerts?: POValidationStatusF[];
    moduleMismatchAlerts?: ModuleMismatchAlertF[];
    allWeekAlerts?: POValidationStatusF[];
    allWeekModuleMismatches?: (ModuleMismatchAlertF & { day: DiaSemana })[];
    alertCountByLine: Record<string, number>;
  };
  onToggleReadyOrder: (orderKey: string) => void;
  onToggleExcludedOrder: (orderKey: string) => void;
  onRefreshAll: () => void;
  onClose: () => void;
  onNavigateToCell: (day: DiaSemana, line: LineaCuadreF) => void;
  commitCellChange: (
    row: CuadreFLineRow,
    field: 'orden' | 'reportado' | 'rev' | 'fbRev' | 'falditas' | 'comentario',
    rawInputValue: string,
    targetLine?: LineaCuadreF,
    targetDay?: DiaSemana
  ) => void;
}

export const CuadreFModoCuadreView: React.FC<CuadreFModoCuadreViewProps> = ({
  weekData,
  draftCells,
  setDraftCells,
  supervisorCache,
  supervisorCacheVersion,
  selectedFileId,
  activeFileName,
  isReadOnlyBackup,
  authenticatedUser,
  loadingDay,
  loadingAllSupervisors,
  readyOrderKeys,
  excludedOrderKeys,
  onToggleReadyOrder,
  onToggleExcludedOrder,
  onRefreshAll,
  onClose,
  onNavigateToCell,
  commitCellChange,
}) => {
  const [moduleFilter, setModuleFilter] = useState<'ALL' | LineaCuadreF>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showExcluded, setShowExcluded] = useState<boolean>(true);
  const [hideReady, setHideReady] = useState<boolean>(false);

  const currentUserNorm = useMemo(
    () => normalizeProdUser(authenticatedUser || sessionStorage.getItem('authenticated_user')),
    [authenticatedUser]
  );

  // Publicar presencia activa en Modo Cuadre F
  useEffect(() => {
    const activeModLabel =
      moduleFilter === 'ALL' ? 'MODO CUADRE (TODOS)' : `MODO CUADRE (${moduleFilter})`;
    publishProductionPresence(currentUserNorm, 'CUADRE_F', 'SEMANA', activeModLabel);
    const iv = setInterval(() => {
      publishProductionPresence(currentUserNorm, 'CUADRE_F', 'SEMANA', activeModLabel);
    }, 6000);
    return () => clearInterval(iv);
  }, [currentUserNorm, moduleFilter]);

  // Limpiar draftCells solo cuando weekData ya reflejó el valor guardado en servidor
  useEffect(() => {
    const keys = Object.keys(draftCells);
    if (keys.length === 0) return;

    const toClear: string[] = [];
    for (const key of keys) {
      const parts = key.split('_');
      if (parts.length < 4) continue;
      const [dia, lineKey, rowNumStr, field] = parts;
      const rowNum = Number(rowNumStr);
      const blk = weekData[dia as DiaSemana]?.[lineKey];
      const row = blk?.rows.find((r) => r.rowNumber === rowNum);
      if (!row) continue;

      const draftVal = draftCells[key];
      if (field === 'reportado') {
        if (roundCleanF(Number(draftVal) || 0) === roundCleanF(Number(row.reportado) || 0)) {
          toClear.push(key);
        }
      } else if (field === 'comentario') {
        if (draftVal.trim() === String(row.comentario || '').trim()) {
          toClear.push(key);
        }
      }
    }

    if (toClear.length > 0) {
      setDraftCells((prev) => {
        const next = { ...prev };
        for (const k of toClear) delete next[k];
        return next;
      });
    }
  }, [weekData, draftCells, setDraftCells]);

  // Cerrar pantalla completa con Escape (si no se está escribiendo en un input) y bloquear scroll del body
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          (e.target as HTMLElement).blur();
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const consolidatedData = useMemo(() => {
    const orderMap = new Map<string, ModoCuadreConsolidatedOrderF>();

    // 1. Barrer todos los días de la semana (LUNES a SABADO) en los 7 módulos (Captura Diaria = Reporte)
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

          const effRep =
            draftCells[repKey] !== undefined
              ? parseFloat(draftCells[repKey]) || 0
              : Number(r.reportado) || 0;
          const effCap = Number(r.capturado) || 0;
          const effPide = Number(r.pide) || 0;
          const effCom =
            draftCells[comKey] !== undefined ? draftCells[comKey] : r.comentario;

          if (parsePriorWeekCaptureF(effCom).isPrior) continue;

          const rowIsTS = detectsTeamSpiritF(effOrden, effCom, r.estilo);
          const mapKey = buildModoCuadreOrderKeyF(lineKey, effOrden);

          if (!orderMap.has(mapKey)) {
            orderMap.set(mapKey, {
              key: mapKey,
              module: lineKey,
              orden: effOrden,
              estilo: (r.estilo || '').trim(),
              color: (r.color || '').trim(),
              primaryDay: dayKey,
              reportedDays: [],
              occurrences: [],
              reportCount: 0,
              totalReportado: 0,
              totalCapturado: 0,
              maxPide: 0,
              supervisorPc: 0,
              supervisorEd: 0,
              faltaPorCapturar: 0,
              sourceType: 'REPORTE',
              capturadoEnList: [],
              combinedComentarios: '',
              isTeamSpirit: rowIsTS,
            });
          }

          const entry = orderMap.get(mapKey)!;
          if (!entry.estilo && r.estilo) entry.estilo = r.estilo.trim();
          if (!entry.color && r.color) entry.color = r.color.trim();
          if (rowIsTS) entry.isTeamSpirit = true;
          if (!entry.reportedDays.includes(dayKey)) {
            entry.reportedDays.push(dayKey);
          }
          if (effRep > 0 || entry.occurrences.length === 0) {
            entry.reportCount += 1;
          }
          entry.totalReportado = roundCleanF(entry.totalReportado + effRep);
          entry.totalCapturado = roundCleanF(entry.totalCapturado + effCap);
          if (effPide > entry.maxPide) entry.maxPide = effPide;

          const capEnClean = (r.capturadoEn || '').trim();
          if (capEnClean && !entry.capturadoEnList.includes(capEnClean)) {
            entry.capturadoEnList.push(capEnClean);
          }

          if (effCom.trim()) {
            const parts = entry.combinedComentarios
              ? entry.combinedComentarios.split(' | ')
              : [];
            if (!parts.includes(effCom.trim())) {
              parts.push(effCom.trim());
              entry.combinedComentarios = parts.join(' | ');
            }
          }

          entry.occurrences.push({
            day: dayKey,
            line: lineKey,
            rowNumber: r.rowNumber,
            rowRef: r,
            reportado: effRep,
            capturado: effCap,
            pide: effPide,
            capturadoEn: capEnClean,
            comentario: effCom,
            estilo: (r.estilo || '').trim(),
            color: (r.color || '').trim(),
          });
        }
      }
    }

    // 2. Unir con las órdenes de la parte inferior (WIP / Hoja del Supervisor)
    const mergeWipOrder = (
      targetLine: LineaCuadreF,
      contratoRaw: string,
      repSheetRaw: string,
      edSheetRaw: string,
      pcSheetRaw: string,
      estiloRaw = '',
      colorRaw = ''
    ) => {
      const ordenUp = contratoRaw.trim().toUpperCase();
      if (!ordenUp || ordenUp === 'CONTRATO.') return;

      const pcNum = parseFloat(String(pcSheetRaw || '').replace(/,/g, ''));
      const edNum = parseFloat(String(edSheetRaw || '').replace(/,/g, '')) || 0;
      const repSheetNum = parseFloat(String(repSheetRaw || '').replace(/,/g, '')) || 0;
      const hasPendingPc = !Number.isNaN(pcNum) && pcNum > 0;
      const isTsFromWip = detectsTeamSpiritF(ordenUp, '', estiloRaw);

      const mapKey = buildModoCuadreOrderKeyF(targetLine, ordenUp);
      const existing = orderMap.get(mapKey);

      if (existing) {
        existing.sourceType = 'REPORTE_WIP';
        if (!existing.estilo && estiloRaw) existing.estilo = estiloRaw.trim();
        if (!existing.color && colorRaw) existing.color = colorRaw.trim();
        if (isTsFromWip) existing.isTeamSpirit = true;
        if (hasPendingPc) existing.supervisorPc = roundCleanF(pcNum);
        if (edNum > 0) existing.supervisorEd = roundCleanF(edNum);
        if (existing.totalReportado === 0 && repSheetNum > 0) {
          existing.totalReportado = roundCleanF(repSheetNum);
        }
      } else if (hasPendingPc) {
        orderMap.set(mapKey, {
          key: mapKey,
          module: targetLine,
          orden: ordenUp,
          estilo: estiloRaw.trim(),
          color: colorRaw.trim(),
          primaryDay: 'HOJA_SUPERVISOR',
          reportedDays: [],
          occurrences: [],
          reportCount: repSheetNum > 0 ? 1 : 0,
          totalReportado: roundCleanF(repSheetNum),
          totalCapturado: 0,
          maxPide: roundCleanF(repSheetNum + pcNum + edNum),
          supervisorPc: roundCleanF(pcNum),
          supervisorEd: roundCleanF(edNum),
          faltaPorCapturar: roundCleanF(pcNum),
          sourceType: 'WIP',
          capturadoEnList: [],
          combinedComentarios: '',
          isTeamSpirit: isTsFromWip,
        });
      }
    };

    const prefix = `${selectedFileId || 'active'}_`;
    const c1c2Sheet = supervisorCache[`${prefix}C1 y C2`];
    if (c1c2Sheet && Array.isArray(c1c2Sheet.values)) {
      const vals = c1c2Sheet.values;
      for (let r = 19; r < vals.length; r++) {
        const row = vals[r] || [];
        if (row[1]) {
          mergeWipOrder('CELDA 1', row[1], row[2] || '', row[3] || '', row[4] || '');
        }
        if (row[7]) {
          mergeWipOrder('CELDA 2', row[7], row[8] || '', row[9] || '', row[10] || '');
        }
      }
    }

    (['C3', 'C4', 'P1', 'P2', 'H'] as LineaCuadreF[]).forEach((lineKey) => {
      const supData = supervisorCache[`${prefix}${lineKey}`];
      if (!supData || !Array.isArray(supData.values)) return;
      const vals = supData.values;
      for (let r = 16; r < vals.length; r++) {
        const row = vals[r] || [];
        const contrato = (row[6] || row[1] || '').trim();
        if (!contrato) continue;
        mergeWipOrder(
          lineKey,
          contrato,
          row[7] || '',
          row[8] || '',
          row[9] || '',
          row[3] || '',
          row[4] || ''
        );
      }
    });

    // 3. Filtrar órdenes pendientes aplicando la regla de TS (Team Spirit)
    const pendingOrders: ModoCuadreConsolidatedOrderF[] = [];
    orderMap.forEach((entry) => {
      if (entry.isTeamSpirit) {
        const hasAnyCapture =
          entry.totalCapturado > 0 || entry.capturadoEnList.length > 0;
        if (hasAnyCapture) {
          return;
        }
        entry.faltaPorCapturar =
          entry.totalReportado > 0
            ? entry.totalReportado
            : entry.supervisorPc > 0
            ? entry.supervisorPc
            : 0;
        if (entry.faltaPorCapturar > 0 || entry.occurrences.length > 0) {
          pendingOrders.push(entry);
        }
        return;
      }

      const gapFromCapture = roundCleanF(entry.totalReportado - entry.totalCapturado);
      const hasUnmatchedCapture =
        entry.occurrences.length > 0 &&
        entry.totalCapturado === 0 &&
        entry.capturadoEnList.length === 0;
      const hasPendingSupervisor = entry.supervisorPc > 0;

      if (gapFromCapture > 0 || hasUnmatchedCapture || hasPendingSupervisor) {
        entry.faltaPorCapturar =
          gapFromCapture > 0
            ? gapFromCapture
            : entry.supervisorPc > 0
            ? entry.supervisorPc
            : entry.totalReportado;
        pendingOrders.push(entry);
      }
    });

    // 4. Agrupar por Módulo (Nivel 1) y dividir por Día Reportado (Nivel 2)
    const moduleGroups: ModoCuadreModuleGroupF[] = [];
    let grandTotalOrders = 0;
    let grandTotalReportado = 0;
    let grandTotalCapturado = 0;
    let grandTotalFalta = 0;
    let grandExcludedCount = 0;

    for (const lineKey of LINEAS_CUADRE_F) {
      const modOrders = pendingOrders.filter((o) => o.module === lineKey);
      if (modOrders.length === 0) continue;

      const dayOrderKeys: (DiaSemana | 'HOJA_SUPERVISOR')[] = [
        ...DIAS_SEMANA,
        'HOJA_SUPERVISOR',
      ];
      const dayGroups: ModoCuadreDayGroupF[] = [];

      for (const dKey of dayOrderKeys) {
        const dOrders = modOrders
          .filter((o) => o.primaryDay === dKey)
          .sort((a, b) => a.orden.localeCompare(b.orden));
        if (dOrders.length === 0) continue;

        const countedDayOrders = dOrders.filter((o) => !excludedOrderKeys[o.key]);
        const dRep = roundCleanF(
          countedDayOrders.reduce((acc, o) => acc + o.totalReportado, 0)
        );
        const dCap = roundCleanF(
          countedDayOrders.reduce((acc, o) => acc + o.totalCapturado, 0)
        );
        const dFalta = roundCleanF(
          countedDayOrders.reduce((acc, o) => acc + o.faltaPorCapturar, 0)
        );

        dayGroups.push({
          dayKey: dKey,
          dayLabel:
            dKey === 'HOJA_SUPERVISOR'
              ? 'PENDIENTES DEL WIP (SIN DÍA EN REPORTE)'
              : `REPORTADO EL ${dKey}`,
          orders: dOrders,
          totalReportado: dRep,
          totalCapturado: dCap,
          totalFalta: dFalta,
        });
      }

      const countedModOrders = modOrders.filter((o) => !excludedOrderKeys[o.key]);
      const modExcluded = modOrders.length - countedModOrders.length;
      const modRep = roundCleanF(
        countedModOrders.reduce((acc, o) => acc + o.totalReportado, 0)
      );
      const modCap = roundCleanF(
        countedModOrders.reduce((acc, o) => acc + o.totalCapturado, 0)
      );
      const modFalta = roundCleanF(
        countedModOrders.reduce((acc, o) => acc + o.faltaPorCapturar, 0)
      );

      grandExcludedCount += modExcluded;
      grandTotalOrders += countedModOrders.length;
      grandTotalReportado = roundCleanF(grandTotalReportado + modRep);
      grandTotalCapturado = roundCleanF(grandTotalCapturado + modCap);
      grandTotalFalta = roundCleanF(grandTotalFalta + modFalta);

      moduleGroups.push({
        module: lineKey,
        dayGroups,
        totalOrders: countedModOrders.length,
        totalReportado: modRep,
        totalCapturado: modCap,
        totalFalta: modFalta,
      });
    }

    return {
      moduleGroups,
      grandTotalOrders,
      grandTotalReportado,
      grandTotalCapturado,
      grandTotalFalta,
      grandExcludedCount,
    };
  }, [weekData, draftCells, selectedFileId, supervisorCache, supervisorCacheVersion, excludedOrderKeys]);

  const filteredModules = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return consolidatedData.moduleGroups
      .filter((mg) => moduleFilter === 'ALL' || mg.module === moduleFilter)
      .map((mg) => {
        const filteredDays = mg.dayGroups
          .map((dg) => ({
            ...dg,
            orders: dg.orders.filter((o) => {
              if (!showExcluded && excludedOrderKeys[o.key]) return false;
              if (hideReady && readyOrderKeys[o.key]) return false;
              if (!q) return true;
              return (
                o.orden.toLowerCase().includes(q) ||
                o.estilo.toLowerCase().includes(q) ||
                o.color.toLowerCase().includes(q) ||
                o.combinedComentarios.toLowerCase().includes(q) ||
                o.reportedDays.some((d) => d.toLowerCase().includes(q))
              );
            }),
          }))
          .filter((dg) => dg.orders.length > 0);

        const countedVisible = filteredDays.flatMap((d) =>
          d.orders.filter((o) => !excludedOrderKeys[o.key])
        );

        return {
          ...mg,
          dayGroups: filteredDays,
          totalOrders: countedVisible.length,
          totalReportado: roundCleanF(
            countedVisible.reduce((acc, o) => acc + o.totalReportado, 0)
          ),
          totalCapturado: roundCleanF(
            countedVisible.reduce((acc, o) => acc + o.totalCapturado, 0)
          ),
          totalFalta: roundCleanF(
            countedVisible.reduce((acc, o) => acc + o.faltaPorCapturar, 0)
          ),
        };
      })
      .filter((mg) => mg.dayGroups.length > 0);
  }, [
    consolidatedData,
    moduleFilter,
    searchTerm,
    showExcluded,
    hideReady,
    excludedOrderKeys,
    readyOrderKeys,
  ]);

  const executePrintModoCuadre = () => {
    if (filteredModules.length === 0) return;

    const nowFormatted = new Date().toLocaleString('es-DO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const modulesHtml = filteredModules
      .map((mg) => {
        const daySectionsHtml = mg.dayGroups
          .map((dg) => {
            const rowsHtml = dg.orders
              .filter((o) => !excludedOrderKeys[o.key])
              .map((o, idx) => {
                const origenLabel =
                  o.sourceType === 'REPORTE_WIP'
                    ? 'Reporte + WIP'
                    : o.sourceType === 'WIP'
                    ? 'Del WIP'
                    : 'Reporte';
                const isReady = Boolean(readyOrderKeys[o.key]);
                return `<tr style="${isReady ? 'background:#dcfce7;' : ''}">
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${
                    idx + 1
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${
                    isReady ? '✓ LISTO' : 'PEND.'
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:900;">${escapeHtmlF(
                    o.orden
                  )}${o.isTeamSpirit ? ' [TS]' : ''}${
                  o.reportCount > 1 ? ` (x${o.reportCount})` : ''
                }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtmlF(
                    origenLabel
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(
                    o.estilo || '—'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(
                    o.color || '—'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;font-weight:800;">${
                    o.totalReportado
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;">${
                    o.totalCapturado
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:right;font-weight:900;background:#fee2e2;color:#991b1b;">${
                    o.faltaPorCapturar
                  }</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-size:9px;">${escapeHtmlF(
                    o.reportedDays.join(', ') || 'WIP'
                  )}</td>
                  <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:left;font-size:9.5px;">${escapeHtmlF(
                    o.combinedComentarios
                  )}</td>
                </tr>`;
              })
              .join('');

            return `<tr>
              <td colspan="11" style="background:#e2e8f0;color:#0f172a;font-weight:900;padding:5px 8px;border:1px solid #64748b;text-align:left;font-size:10px;">
                📅 ${escapeHtmlF(dg.dayLabel)} — Reportado: ${dg.totalReportado} | Falta: ${
              dg.totalFalta
            }
              </td>
            </tr>${rowsHtml}`;
          })
          .join('');

        return `<div style="margin-bottom:14px;page-break-inside:avoid;">
          <div style="background:#0f172a;color:#fff;padding:5px 8px;font-weight:900;font-size:11px;display:flex;justify-content:space-between;">
            <span>MÓDULO: ${escapeHtmlF(mg.module)}</span>
            <span>Órdenes: ${mg.totalOrders} | Total Reportado: ${mg.totalReportado} | Capturado: ${
          mg.totalCapturado
        } | Falta:${mg.totalFalta}</span>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:10px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="border:1px solid #94a3b8;padding:4px;">#</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ESTADO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ORDEN / CONTRATO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ORIGEN</th>
                <th style="border:1px solid #94a3b8;padding:4px;">ESTILO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">COLOR</th>
                <th style="border:1px solid #94a3b8;padding:4px;">TOTAL REPORTADO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">CAPTURADO</th>
                <th style="border:1px solid #94a3b8;padding:4px;">FALTA</th>
                <th style="border:1px solid #94a3b8;padding:4px;">DÍAS REPORTADOS</th>
                <th style="border:1px solid #94a3b8;padding:4px;">COMENTARIO / SEGUIMIENTO</th>
              </tr>
            </thead>
            <tbody>${daySectionsHtml}</tbody>
          </table>
        </div>`;
      })
      .join('');

    const printWin = window.open('', '_blank', 'width=1250,height=850');
    if (!printWin) return;

    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Modo Cuadre Semanal - Cuadre F (6.1)</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:6px;margin-bottom:10px;">
    <div>
      <div style="font-size:15px;font-weight:900;">BOOMBAH WORKSPACE • MODO CUADRE SEMANAL (CUADRE F 6.1)</div>
      <div style="font-size:10px;color:#475569;">Impreso por: ${escapeHtmlF(
        authenticatedUser || 'OPERADOR'
      )} • ${escapeHtmlF(nowFormatted)} • Órdenes faltantes por capturar (Lunes a Sábado)</div>
    </div>
    <div style="font-size:10px;font-weight:800;text-align:right;">
      <div>Archivo: ${escapeHtmlF(activeFileName)}</div>
      <div>Órdenes Activas: ${consolidatedData.grandTotalOrders} • Total Falta: ${
      consolidatedData.grandTotalFalta
    }</div>
    </div>
  </div>
  ${modulesHtml}
  <script>
    window.onload = function() {
      setTimeout(function() { window.focus(); window.print(); }, 250);
    };
  </script>
</body>
</html>`);
    printWin.document.close();
  };

  return createPortal(
    <div className="fixed inset-0 w-screen h-dvh z-[9999] overflow-y-auto bg-white text-slate-950 cuadre-led-frame p-4 md:p-6">
      <div className="max-w-[1750px] mx-auto space-y-4 pb-10">
        {/* Encabezado Modo Cuadre en Pantalla Completa */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-300 pb-3.5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-700 text-white shadow-sm">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black uppercase tracking-tight text-slate-950">
                  MODO CUADRE SEMANAL • SEGUIMIENTO DE ÓRDENES FALTANTES
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900 text-white font-mono text-[11px] font-black">
                  <Maximize2 className="w-3 h-3 text-emerald-400" />
                  PANTALLA COMPLETA • LUNES A SÁBADO
                </span>
                {(loadingDay || loadingAllSupervisors) && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-400 text-[11px] font-bold">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Sincronizando...
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-700 font-medium mt-0.5">
                Archivo: <strong className="text-slate-950">{activeFileName}</strong> • Organizado por{' '}
                <strong className="text-slate-950">Módulo</strong> y dividido por{' '}
                <strong className="text-slate-950">Día Reportado</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefreshAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-950 border border-slate-300 font-black text-xs transition-all cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  loadingDay || loadingAllSupervisors ? 'animate-spin text-emerald-700' : ''
                }`}
              />
              <span>Sincronizar Todo</span>
            </button>

            <button
              type="button"
              onClick={executePrintModoCuadre}
              disabled={filteredModules.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-xs transition-all cursor-pointer disabled:opacity-40"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimir Modo Cuadre</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs transition-all cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Salir de Modo Cuadre (Esc)</span>
            </button>
          </div>
        </div>

        {/* Leyenda Completa de Abreviaturas, Orígenes y Casillas */}
        <div className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-900">
          <div className="inline-flex items-center gap-1.5 font-black uppercase text-slate-950">
            <Info className="w-4 h-4 text-blue-700 shrink-0" />
            <span>Leyenda:</span>
          </div>

          <span className="inline-flex items-center gap-1">
            <strong className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-950 border border-blue-300">
              Reporte
            </strong>
            <span>= Viene de la tabla superior (Captura Diaria)</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-950 border border-purple-300">
              Del WIP
            </strong>
            <span>= Viene de la parte inferior (Hoja Supervisor / Shipping)</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-950 border border-emerald-400">
              Reporte + WIP
            </strong>
            <span>= Coincide en ambas tablas</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-950 border border-sky-400">
              TS
            </strong>
            <span>= Team Spirit (solo pendiente si está en 0)</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong className="px-1.5 py-0.5 rounded bg-blue-700 text-white">x2 SUMA</strong>
            <span>= Reportado varias veces (suma total)</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong>LUN / MAR / MIE / JUE / VIE / SAB</strong>
            <span>= Día reportado •</span>
            <strong>PC</strong>
            <span>= Pendiente por Capturar</span>
          </span>

          <span className="inline-flex items-center gap-1">
            <strong className="text-emerald-800">[✓ Listo]</strong>
            <span>= Verificado •</span>
            <strong className="text-rose-800">[✕ No sumar]</strong>
            <span>= Quita la orden de los totales del Modo Cuadre y del Reporte</span>
          </span>
        </div>

        {/* KPIs Resumen Semanal */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
            <div className="text-[10px] font-black uppercase text-slate-600">
              Órdenes Activas Faltantes
            </div>
            <div className="text-2xl font-black font-mono text-slate-950 mt-0.5">
              {consolidatedData.grandTotalOrders.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
            <div className="text-[10px] font-black uppercase text-slate-600">
              Total Reportado (Sumado)
            </div>
            <div className="text-2xl font-black font-mono text-blue-800 mt-0.5">
              {consolidatedData.grandTotalReportado.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
            <div className="text-[10px] font-black uppercase text-slate-600">
              Capturado en estas Órdenes
            </div>
            <div className="text-2xl font-black font-mono text-emerald-800 mt-0.5">
              {consolidatedData.grandTotalCapturado.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3">
            <div className="text-[10px] font-black uppercase text-rose-800">
              Piezas Faltantes
            </div>
            <div className="text-2xl font-black font-mono text-rose-700 mt-0.5">
              {consolidatedData.grandTotalFalta.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
            <div className="text-[10px] font-black uppercase text-amber-900">
              Quitadas (No Sumar)
            </div>
            <div className="text-2xl font-black font-mono text-amber-800 mt-0.5">
              {consolidatedData.grandExcludedCount.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Filtros por Módulo + Opciones de Vista + Buscador */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-100 p-3 rounded-xl border border-slate-300">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-black uppercase text-slate-700 mr-1">Módulo:</span>
            <button
              type="button"
              onClick={() => setModuleFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                moduleFilter === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-900 border-slate-300 hover:bg-slate-200'
              }`}
            >
              Todos ({consolidatedData.grandTotalOrders})
            </button>
            {LINEAS_CUADRE_F.map((modKey) => {
              const mg = consolidatedData.moduleGroups.find((m) => m.module === modKey);
              const count = mg ? mg.totalOrders : 0;
              return (
                <button
                  key={modKey}
                  type="button"
                  onClick={() => setModuleFilter(modKey)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer flex items-center gap-1.5 ${
                    moduleFilter === modKey
                      ? 'bg-emerald-700 text-white border-emerald-800'
                      : 'bg-white text-slate-950 border-slate-300 hover:bg-slate-200'
                  }`}
                >
                  <span>{modKey}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                      moduleFilter === modKey
                        ? 'bg-white text-emerald-950'
                        : count > 0
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={hideReady}
                onChange={(e) => setHideReady(e.target.checked)}
                className="accent-emerald-700 cursor-pointer"
              />
              <span>Ocultar marcadas "Listo"</span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={showExcluded}
                onChange={(e) => setShowExcluded(e.target.checked)}
                className="accent-rose-700 cursor-pointer"
              />
              <span>Mostrar quitadas ({consolidatedData.grandExcludedCount})</span>
            </label>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar orden, estilo, día o nota..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 pr-7 py-1.5 rounded-lg bg-white border border-slate-400 focus:border-emerald-700 text-xs font-bold text-slate-950 placeholder-slate-500 outline-none w-60"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tablas Organizadas por Módulo y Divididas por Día Reportado */}
        {filteredModules.length === 0 ? (
          <div className="py-16 text-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 space-y-1">
            <CheckCircle2 className="w-9 h-9 text-emerald-600 mx-auto" />
            <div className="text-sm font-black text-slate-950">
              ¡Todo cuadrado o sin órdenes pendientes con el filtro actual!
            </div>
            <p className="text-xs text-slate-600">
              No hay órdenes faltantes por capturar en este criterio.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredModules.map((mg) => (
              <div
                key={mg.module}
                className="rounded-xl border-2 border-slate-400 overflow-hidden shadow-sm bg-white"
              >
                {/* Encabezado del Módulo */}
                <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="px-3 py-1 rounded-md bg-emerald-500 text-slate-950 font-black text-xs uppercase tracking-wider">
                      MÓDULO: {mg.module}
                    </span>
                    <span className="text-xs font-bold text-slate-200">
                      {mg.totalOrders} orden(es) activa(s)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                    <span>
                      Reportado: <strong className="text-sky-300">{mg.totalReportado}</strong>
                    </span>
                    <span>
                      Capturado: <strong className="text-emerald-300">{mg.totalCapturado}</strong>
                    </span>
                    <span className="px-2.5 py-0.5 rounded bg-rose-600 text-white font-black">
                      Falta: {mg.totalFalta}
                    </span>
                  </div>
                </div>

                {/* Tabla Cuadrícula tipo Google Sheets */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse font-mono">
                    <thead>
                      <tr className="bg-slate-200 text-slate-950 border-b-2 border-slate-400 font-sans font-black uppercase text-[10px]">
                        <th className="py-2.5 px-2 border-r border-slate-300 text-center w-9">
                          #
                        </th>
                        <th className="py-2.5 px-2 border-r border-slate-300 text-center w-16 bg-emerald-100/80 text-emerald-950">
                          Listo
                        </th>
                        <th className="py-2.5 px-2 border-r border-slate-300 text-center w-24 bg-rose-100/80 text-rose-950">
                          No Sumar
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-300">
                          Orden / Contrato
                        </th>
                        <th className="py-2.5 px-2.5 border-r border-slate-300 text-center">
                          Origen
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-300">Estilo</th>
                        <th className="py-2.5 px-2.5 border-r border-slate-300">Color</th>
                        <th className="py-2.5 px-3 border-r border-slate-300 text-right bg-blue-100/80 text-blue-950">
                          Total Reportado (Editable)
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-300 text-right">
                          Capturado
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-300 text-right bg-rose-100/80 text-rose-950">
                          Falta
                        </th>
                        <th className="py-2.5 px-3 border-r border-slate-300">
                          Días Reportados / Fila
                        </th>
                        <th className="py-2.5 px-3">Comentario / Seguimiento (Editable)</th>
                      </tr>
                    </thead>

                    <tbody>
                      {mg.dayGroups.map((dg) => (
                        <React.Fragment key={dg.dayKey}>
                          {/* División por Día Reportado */}
                          <tr className="bg-amber-100 border-y-2 border-amber-400">
                            <td colSpan={12} className="py-2 px-3.5 font-sans">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <Calendar className="w-3.5 h-3.5 text-amber-900" />
                                  <span className="font-black text-xs uppercase text-slate-950 tracking-wide">
                                    {dg.dayLabel}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                                    {dg.orders.length} orden(es)
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 font-mono text-[11px] font-black text-slate-950">
                                  <span>Reportado Día: {dg.totalReportado}</span>
                                  <span className="text-rose-800">Falta Día: {dg.totalFalta}</span>
                                </div>
                              </div>
                            </td>
                          </tr>

                          {/* Filas de Órdenes */}
                          {dg.orders.map((orderItem, idx) => {
                            const primaryOcc = orderItem.occurrences[0];
                            const hasSingleOcc = orderItem.occurrences.length === 1;
                            const isReady = Boolean(readyOrderKeys[orderItem.key]);
                            const isExcluded = Boolean(excludedOrderKeys[orderItem.key]);

                            const singleRepKey = primaryOcc
                              ? `${primaryOcc.day}_${primaryOcc.line}_${primaryOcc.rowNumber}_reportado`
                              : '';
                            const singleComKey = primaryOcc
                              ? `${primaryOcc.day}_${primaryOcc.line}_${primaryOcc.rowNumber}_comentario`
                              : '';

                            const singleRepVal =
                              primaryOcc && draftCells[singleRepKey] !== undefined
                                ? draftCells[singleRepKey]
                                : primaryOcc
                                ? String(primaryOcc.reportado)
                                : String(orderItem.totalReportado);

                            const singleComVal =
                              primaryOcc && draftCells[singleComKey] !== undefined
                                ? draftCells[singleComKey]
                                : primaryOcc
                                ? primaryOcc.comentario
                                : orderItem.combinedComentarios;

                            return (
                              <tr
                                key={orderItem.key}
                                className={`border-b border-slate-300 transition-colors ${
                                  isExcluded
                                    ? 'bg-rose-50/90 text-slate-500 line-through opacity-75'
                                    : isReady
                                    ? 'bg-emerald-100/75 text-slate-950'
                                    : 'bg-white hover:bg-slate-50 text-slate-950'
                                }`}
                              >
                                <td className="py-2 px-2 border-r border-slate-300 text-center font-bold text-slate-700">
                                  {idx + 1}
                                </td>

                                {/* Casilla 1: Listo */}
                                <td className="py-2 px-2 border-r border-slate-300 text-center bg-emerald-50/60">
                                  <input
                                    type="checkbox"
                                    checked={isReady}
                                    onChange={() => {
                                      onToggleReadyOrder(orderItem.key);
                                      logProductionActivity({
                                        user: currentUserNorm,
                                        module: 'CUADRE_F',
                                        action: 'CUADRE',
                                        line: orderItem.module,
                                        po: orderItem.orden,
                                        pieces: orderItem.totalReportado,
                                        details: !isReady
                                          ? 'Marcada Listo en Modo Cuadre'
                                          : 'Desmarcada Listo en Modo Cuadre',
                                      });
                                    }}
                                    title="Marcar esta orden como Lista / Revisada"
                                    className="w-4 h-4 accent-emerald-700 cursor-pointer"
                                  />
                                </td>

                                {/* Casilla 2: No sumar / Quitar (se refleja en el reporte) */}
                                <td className="py-2 px-2 border-r border-slate-300 text-center bg-rose-50/60">
                                  <label className="inline-flex items-center gap-1 cursor-pointer font-sans text-[10px] font-black text-rose-900">
                                    <input
                                      type="checkbox"
                                      checked={isExcluded}
                                      onChange={() => {
                                        onToggleExcludedOrder(orderItem.key);
                                        logProductionActivity({
                                          user: currentUserNorm,
                                          module: 'CUADRE_F',
                                          action: 'CUADRE',
                                          line: orderItem.module,
                                          po: orderItem.orden,
                                          pieces: orderItem.totalReportado,
                                          details: !isExcluded
                                            ? 'Excluida (No Sumar) en Modo Cuadre'
                                            : 'Restaurada en Modo Cuadre',
                                        });
                                      }}
                                      title="No sumar esta orden ni en el Modo Cuadre ni en los totales del Reporte"
                                      className="w-4 h-4 accent-rose-700 cursor-pointer"
                                    />
                                    <span>{isExcluded ? 'Quitada' : 'Quitar'}</span>
                                  </label>
                                </td>

                                <td className="py-2 px-3 border-r border-slate-300">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-black text-sm text-slate-950">
                                      {orderItem.orden}
                                    </span>
                                    {orderItem.isTeamSpirit && (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-950 border border-sky-400 font-sans font-black text-[10px]">
                                        TS (En 0)
                                      </span>
                                    )}
                                    {orderItem.reportCount > 1 && (
                                      <span
                                        title={`Reportado ${orderItem.reportCount} veces en la semana — Suma total: ${orderItem.totalReportado}`}
                                        className="px-1.5 py-0.5 rounded bg-blue-700 text-white font-sans font-black text-[10px]"
                                      >
                                        x{orderItem.reportCount} SUMA
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Origen: Reporte / Del WIP / Reporte + WIP */}
                                <td className="py-2 px-2.5 border-r border-slate-300 text-center font-sans">
                                  {orderItem.sourceType === 'REPORTE_WIP' ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-950 border border-emerald-400 font-black text-[10px] whitespace-nowrap">
                                      Reporte + WIP
                                    </span>
                                  ) : orderItem.sourceType === 'WIP' ? (
                                    <span className="px-2 py-0.5 rounded bg-purple-100 text-purple-950 border border-purple-400 font-black text-[10px] whitespace-nowrap">
                                      Del WIP
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-950 border border-blue-300 font-black text-[10px] whitespace-nowrap">
                                      Reporte
                                    </span>
                                  )}
                                </td>

                                <td className="py-2 px-3 border-r border-slate-300 font-bold text-slate-950">
                                  {orderItem.estilo || '—'}
                                </td>

                                <td className="py-2 px-2.5 border-r border-slate-300 text-slate-900 font-semibold">
                                  {orderItem.color || '—'}
                                </td>

                                {/* Total Reportado (Editable y Sincronizado) */}
                                <td className="py-2 px-3 border-r border-slate-300 text-right bg-blue-50/60">
                                  {hasSingleOcc && primaryOcc && !isReadOnlyBackup ? (
                                    <input
                                      type="number"
                                      value={singleRepVal}
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [singleRepKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        if (
                                          roundCleanF(Number(val) || 0) !==
                                          roundCleanF(Number(primaryOcc.rowRef.reportado) || 0)
                                        ) {
                                          setDraftCells((prev) => ({
                                            ...prev,
                                            [singleRepKey]: val,
                                          }));
                                          commitCellChange(
                                            primaryOcc.rowRef,
                                            'reportado',
                                            val,
                                            primaryOcc.line,
                                            primaryOcc.day
                                          );
                                          logProductionActivity({
                                            user: currentUserNorm,
                                            module: 'CUADRE_F',
                                            action: 'CUADRE',
                                            day: primaryOcc.day,
                                            line: primaryOcc.line,
                                            rowNumber: primaryOcc.rowNumber,
                                            po: orderItem.orden,
                                            pieces: Number(val) || 0,
                                            details: `Reportado ajustado a ${val} en Modo Cuadre`,
                                          });
                                        } else {
                                          setDraftCells((prev) => {
                                            const next = { ...prev };
                                            delete next[singleRepKey];
                                            return next;
                                          });
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.target as HTMLInputElement).blur();
                                        }
                                      }}
                                      className="w-20 px-2 py-1 text-right rounded border border-blue-400 focus:border-blue-700 bg-white text-blue-950 font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                  ) : orderItem.occurrences.length > 1 ? (
                                    <div className="space-y-1">
                                      <div className="font-black text-sm text-blue-950">
                                        {orderItem.totalReportado.toLocaleString()}
                                      </div>
                                      {!isReadOnlyBackup && (
                                        <div className="flex flex-col items-end gap-1">
                                          {orderItem.occurrences.map((occ) => {
                                            const occRepKey = `${occ.day}_${occ.line}_${occ.rowNumber}_reportado`;
                                            const occVal =
                                              draftCells[occRepKey] !== undefined
                                                ? draftCells[occRepKey]
                                                : String(occ.reportado);
                                            return (
                                              <div
                                                key={occRepKey}
                                                className="inline-flex items-center gap-1 text-[10px]"
                                              >
                                                <span className="text-slate-700 font-bold">
                                                  {occ.day.slice(0, 3)} #{occ.rowNumber}:
                                                </span>
                                                <input
                                                  type="number"
                                                  value={occVal}
                                                  onChange={(e) =>
                                                    setDraftCells((prev) => ({
                                                      ...prev,
                                                      [occRepKey]: e.target.value,
                                                    }))
                                                  }
                                                  onBlur={(e) => {
                                                    const val = e.target.value;
                                                    if (
                                                      roundCleanF(Number(val) || 0) !==
                                                      roundCleanF(Number(occ.rowRef.reportado) || 0)
                                                    ) {
                                                      setDraftCells((prev) => ({
                                                        ...prev,
                                                        [occRepKey]: val,
                                                      }));
                                                      commitCellChange(
                                                        occ.rowRef,
                                                        'reportado',
                                                        val,
                                                        occ.line,
                                                        occ.day
                                                      );
                                                      logProductionActivity({
                                                        user: currentUserNorm,
                                                        module: 'CUADRE_F',
                                                        action: 'CUADRE',
                                                        day: occ.day,
                                                        line: occ.line,
                                                        rowNumber: occ.rowNumber,
                                                        po: orderItem.orden,
                                                        pieces: Number(val) || 0,
                                                        details: `Reportado ajustado a ${val} en Modo Cuadre`,
                                                      });
                                                    } else {
                                                      setDraftCells((prev) => {
                                                        const next = { ...prev };
                                                        delete next[occRepKey];
                                                        return next;
                                                      });
                                                    }
                                                  }}
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      (e.target as HTMLInputElement).blur();
                                                    }
                                                  }}
                                                  className="w-14 px-1.5 py-0.5 text-right rounded border border-slate-400 bg-white text-slate-950 font-black outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                />
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="font-black text-blue-950">
                                      {orderItem.totalReportado.toLocaleString()}
                                    </span>
                                  )}
                                </td>

                                <td className="py-2 px-3 border-r border-slate-300 text-right font-bold text-emerald-900">
                                  {orderItem.totalCapturado.toLocaleString()}
                                </td>

                                <td className="py-2 px-3 border-r border-slate-300 text-right bg-rose-50/70">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded font-black ${
                                      isExcluded
                                        ? 'bg-slate-400 text-white'
                                        : 'bg-rose-600 text-white'
                                    }`}
                                  >
                                    {isExcluded
                                      ? '0 (Quitada)'
                                      : orderItem.faltaPorCapturar.toLocaleString()}
                                  </span>
                                </td>

                                {/* Días Reportados + Salto directo */}
                                <td className="py-2 px-3 border-r border-slate-300 font-sans">
                                  {orderItem.occurrences.length > 0 ? (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {orderItem.occurrences.map((occ) => (
                                        <button
                                          key={`${occ.day}_${occ.rowNumber}`}
                                          type="button"
                                          onClick={() => onNavigateToCell(occ.day, occ.line)}
                                          title={`Ir a ${occ.day} • ${occ.line} Fila #${occ.rowNumber}`}
                                          className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-900 text-slate-950 hover:text-white border border-slate-400 font-mono font-bold text-[10px] transition-colors cursor-pointer"
                                        >
                                          {occ.day.slice(0, 3)} #{occ.rowNumber} ({occ.reportado})
                                        </button>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="text-[11px] font-bold text-purple-950">
                                      WIP {SUPERVISOR_TAB_BY_LINE_F[orderItem.module]} (PC:{' '}
                                      {orderItem.supervisorPc})
                                    </span>
                                  )}
                                </td>

                                {/* Comentario / Seguimiento (Editable y Sincronizado) */}
                                <td className="py-2 px-3 font-sans">
                                  {primaryOcc && !isReadOnlyBackup ? (
                                    <input
                                      type="text"
                                      value={singleComVal}
                                      placeholder="Escribir nota de seguimiento..."
                                      onChange={(e) =>
                                        setDraftCells((prev) => ({
                                          ...prev,
                                          [singleComKey]: e.target.value,
                                        }))
                                      }
                                      onBlur={(e) => {
                                        const val = e.target.value;
                                        if (
                                          val.trim() !==
                                          String(primaryOcc.rowRef.comentario || '').trim()
                                        ) {
                                          setDraftCells((prev) => ({
                                            ...prev,
                                            [singleComKey]: val,
                                          }));
                                          commitCellChange(
                                            primaryOcc.rowRef,
                                            'comentario',
                                            val,
                                            primaryOcc.line,
                                            primaryOcc.day
                                          );
                                          logProductionActivity({
                                            user: currentUserNorm,
                                            module: 'CUADRE_F',
                                            action: 'CUADRE',
                                            day: primaryOcc.day,
                                            line: primaryOcc.line,
                                            rowNumber: primaryOcc.rowNumber,
                                            po: orderItem.orden,
                                            details: `Nota en Modo Cuadre: ${val}`,
                                          });
                                        } else {
                                          setDraftCells((prev) => {
                                            const next = { ...prev };
                                            delete next[singleComKey];
                                            return next;
                                          });
                                        }
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          (e.target as HTMLInputElement).blur();
                                        }
                                      }}
                                      className="w-full min-w-[180px] px-2.5 py-1 rounded border border-slate-400 focus:border-emerald-700 bg-white text-slate-950 font-semibold text-xs placeholder-slate-400 outline-none"
                                    />
                                  ) : (
                                    <span className="text-xs text-slate-900 font-semibold">
                                      {orderItem.combinedComentarios || '—'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
