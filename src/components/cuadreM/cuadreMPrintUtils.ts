import {
  MatchFilterStateM,
  MatchCategoryFilterM,
  MatchBlockM,
  ParsedSupervisorView,
  ParsedSupervisorOrderRow,
  ScreenshotItem,
  escapeHtml,
} from './cuadreMTypes';

export function printCuadreMMatch(params: {
  matchBlock: MatchBlockM;
  supervisorTabName: string;
  authenticatedUser?: string | null;
  matchFilter: MatchFilterStateM;
  matchCategoryFilter: MatchCategoryFilterM;
  matchSelectedStyles: string[];
  matchSearchTerm: string;
  onBlockedPopup: () => void;
}) {
  const {
    matchBlock,
    supervisorTabName,
    authenticatedUser,
    matchFilter,
    matchCategoryFilter,
    matchSelectedStyles,
    matchSearchTerm,
    onBlockedPopup,
  } = params;

  const nowFormatted = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const filterLabelMap: Record<MatchFilterStateM, string> = {
    ALL: 'Todos los estados',
    MATCHED: 'Reportado y Capturado (Verde)',
    ONLY_CAPTURED: 'Solo Capturado (Amarillo)',
    ONLY_REPORTED: 'Falta por Capturar (Blanco)',
  };

  const catLabelMap: Record<MatchCategoryFilterM, string> = {
    ALL: 'Todas las categorías',
    CUSTOM: 'Personalizadas (CTM)',
    SIZING_PACK: 'Sizing Packs',
    STOCK: 'Stock',
    TS: 'TS (Team Spirit)',
  };

  const q = matchSearchTerm.trim().toLowerCase();

  const filteredCap = matchBlock.capturedRows.filter((item) => {
    if (
      q &&
      !item.po.toLowerCase().includes(q) &&
      !item.estilo.toLowerCase().includes(q) &&
      !item.color.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
    if (matchFilter === 'ONLY_CAPTURED' && item.status !== 'ONLY_CAPTURED') return false;
    if (matchFilter === 'ONLY_REPORTED') return false;
    if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) return false;
    if (
      matchSelectedStyles.length > 0 &&
      !matchSelectedStyles.includes(item.estilo.toUpperCase())
    ) {
      return false;
    }
    return true;
  });

  const filteredRep = matchBlock.reportedRows.filter((item) => {
    if (
      q &&
      !item.po.toLowerCase().includes(q) &&
      !item.estilo.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (matchFilter === 'MATCHED' && item.status !== 'MATCHED') return false;
    if (matchFilter === 'ONLY_REPORTED' && item.status !== 'ONLY_REPORTED') return false;
    if (matchFilter === 'ONLY_CAPTURED') return false;
    if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) return false;
    if (
      matchSelectedStyles.length > 0 &&
      !matchSelectedStyles.includes(item.estilo.toUpperCase())
    ) {
      return false;
    }
    return true;
  });

  const capRowsHtml =
    filteredCap.length === 0
      ? `<tr><td colspan="5" style="border:1px solid #94a3b8;padding:8px;text-align:center;color:#64748b;">Sin registros con el filtro seleccionado</td></tr>`
      : filteredCap
          .map(
            (c) => `<tr>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;">${escapeHtml(c.ts)}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                c.status === 'MATCHED' ? 'background:#bbf7d0;' : 'background:#fef08a;'
              }">${escapeHtml(c.po)}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtml(c.estilo)}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtml(c.color)}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtml(c.capturado)}</td>
            </tr>`
          )
          .join('');

  const repRowsHtml =
    filteredRep.length === 0
      ? `<tr><td colspan="3" style="border:1px solid #94a3b8;padding:8px;text-align:center;color:#64748b;">Sin registros con el filtro seleccionado</td></tr>`
      : filteredRep
          .map(
            (r) => `<tr>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                r.status === 'MATCHED' ? 'background:#bbf7d0;' : 'background:#ffffff;'
              }">${escapeHtml(r.po)}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtml(r.estilo || '—')}</td>
              <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtml(r.qty)}</td>
            </tr>`
          )
          .join('');

  const printWin = window.open('', '_blank', 'width=1250,height=850');
  if (!printWin) {
    onBlockedPopup();
    return;
  }

  const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Auditoría Match Cuadre M - ${escapeHtml(supervisorTabName)}</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 8px; }
    .title-main { font-size: 15px; font-weight: 900; }
    .sub-info { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 3px 9px; border-radius: 6px; text-align: right; font-size: 9.5px; font-weight: 800; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • AUDITORÍA / MATCH CUADRE M (${escapeHtml(supervisorTabName)})</div>
      <div class="sub-info">Impreso por: ${escapeHtml(authenticatedUser || 'OPERADOR')} • ${escapeHtml(nowFormatted)} • Estado: ${escapeHtml(filterLabelMap[matchFilter])} • Categoría: ${escapeHtml(catLabelMap[matchCategoryFilter])}${matchSelectedStyles.length > 0 ? ` • Estilos: ${escapeHtml(matchSelectedStyles.join(', '))}` : ''}${q ? ` • Búsqueda: "${escapeHtml(q)}"` : ''}</div>
    </div>
    <div class="badge-box">
      <div>CAPTURADO EN NEWSOFT VS REPORTADO</div>
      <div style="font-size:8.5px;color:#334155;">Verde: Match | Amarillo: Solo Capturado | Blanco: Falta Capturar</div>
    </div>
  </div>

  <div style="background:#1e3a8a;color:#fff;padding:5px 8px;font-weight:900;font-size:11px;display:flex;justify-content:space-between;border:1px solid #0f172a;margin-bottom:6px;">
    <span>LÍNEA: ${escapeHtml(matchBlock.title)}</span>
    <span>Total Cap: ${escapeHtml(matchBlock.totalCapturado)} | Pers: ${escapeHtml(matchBlock.personalizadas)} (${escapeHtml(matchBlock.percent)}) | Stock: ${escapeHtml(matchBlock.stock)} | Meta: ${escapeHtml(matchBlock.meta)} | Falta: ${escapeHtml(matchBlock.falta)}</span>
  </div>

  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;">
    <table style="width:58%;border-collapse:collapse;font-size:10px;">
      <thead>
        <tr><th colspan="5" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">CAPTURADO EN NEWSOFT (${filteredCap.length})</th></tr>
        <tr>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">TS</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PO CAPTURADO</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ESTILO</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">COLOR</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;"># CAPTURADO</th>
        </tr>
      </thead>
      <tbody>${capRowsHtml}</tbody>
    </table>
    <table style="width:40%;border-collapse:collapse;font-size:10px;">
      <thead>
        <tr><th colspan="3" style="background:#4338ca;color:#fff;padding:4px;border:1px solid #1e293b;">REPORTADO POR SUPERVISOR (${filteredRep.length})</th></tr>
        <tr>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PO REPORTADO</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ESTILO</th>
          <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">QTY REPORTADA</th>
        </tr>
      </thead>
      <tbody>${repRowsHtml}</tbody>
    </table>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(htmlDoc);
  printWin.document.close();
}

export function printCuadreMSupervisor(params: {
  mode: 'filtered' | 'all';
  parsedSupervisor: ParsedSupervisorView;
  supervisorTabName: string;
  selectedDay: string;
  authenticatedUser?: string | null;
  visibleSupervisorOrders: ParsedSupervisorOrderRow[];
  activeFaltaAlmacenNum: number;
  activeScreenshotsList: ScreenshotItem[];
  onBlockedPopup: () => void;
}) {
  const {
    mode,
    parsedSupervisor,
    supervisorTabName,
    selectedDay,
    authenticatedUser,
    visibleSupervisorOrders,
    activeFaltaAlmacenNum,
    activeScreenshotsList,
    onBlockedPopup,
  } = params;

  const rowsToPrint =
    mode === 'filtered' ? visibleSupervisorOrders : parsedSupervisor.orderRows;
  const lineTitle = parsedSupervisor.title || supervisorTabName;
  const nowFormatted = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const printWin = window.open('', '_blank', 'width=1150,height=850');
  if (!printWin) {
    onBlockedPopup();
    return;
  }

  const dayHeadersHtml = parsedSupervisor.dayHeaders
    .map(
      (dh) =>
        `<th colspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:10px;">
          <div>${escapeHtml(dh.day)}</div>
          <div style="font-size:9px;font-weight:normal;color:#dbeafe;">${escapeHtml(dh.date)}</div>
        </th>`
    )
    .join('');

  const daySubHeadersHtml = parsedSupervisor.dayHeaders
    .map(
      () =>
        `<th style="background:#2563eb;color:#fff;padding:3px 4px;border:1px solid #1e293b;font-size:8.5px;">REP. SUP</th>
         <th style="background:#2563eb;color:#fff;padding:3px 4px;border:1px solid #1e293b;font-size:8.5px;">REP. N/S</th>`
    )
    .join('');

  const supPairsHtml = parsedSupervisor.supervisorDayPairs
    .map(
      (p) =>
        `<td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:700;">${p.sup}</td>
         <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:700;">${p.ns}</td>`
    )
    .join('');

  const totalsPairsHtml = parsedSupervisor.totalsRow
    .map(
      (p) =>
        `<td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:800;background:#f1f5f9;">${p.sup}</td>
         <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:800;background:#f1f5f9;">${p.ns}</td>`
    )
    .join('');

  const ordersHtml = rowsToPrint
    .map(
      (r, idx) => `
      <tr>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtml(r.orderNo || String(idx + 1))}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtml(r.shippingPo)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtml(r.shippingQty)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtml(r.shippingStyle)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtml(r.shippingColor)}</td>
        <td style="border:none;width:14px;"></td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtml(r.contrato)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtml(r.reportado)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtml(r.ed)}</td>
        <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;${
          r.isPcZero ? 'background:#bbf7d0;color:#14532d;' : ''
        }">${escapeHtml(r.pcRaw)}</td>
      </tr>`
    )
    .join('');

  const screenshotHtml =
    activeScreenshotsList.length > 0
      ? `<div style="margin-top:16px;display:grid;grid-template-columns:${
          activeScreenshotsList.length > 1 ? '1fr 1fr' : '1fr'
        };gap:12px;page-break-inside:avoid;">
          ${activeScreenshotsList
            .map(
              (item) => `
            <div style="border:1px solid #cbd5e1;padding:6px;text-align:center;border-radius:4px;">
              <div style="font-size:10px;font-weight:900;color:#1e3a8a;margin-bottom:4px;text-transform:uppercase;">${escapeHtml(item.label)}</div>
              <img src="${item.dataUrl}" style="max-width:100%;max-height:240px;object-fit:contain;" />
            </div>`
            )
            .join('')}
         </div>`
      : '';

  const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Control de Producción - ${escapeHtml(lineTitle)} (${escapeHtml(selectedDay)})</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 12px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
    .title-main { font-size: 16px; font-weight: 900; letter-spacing: 0.4px; }
    .sub-info { font-size: 10px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 4px 10px; border-radius: 6px; text-align: right; font-size: 10px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
    .banner-blue { background: #1d4ed8; color: #fff; font-weight: 900; text-align: center; padding: 5px; font-size: 12px; letter-spacing: 0.5px; border: 1px solid #1e293b; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • HOJA DEL SUPERVISOR (${escapeHtml(lineTitle)})</div>
      <div class="sub-info">Impreso por: ${escapeHtml(authenticatedUser || 'OPERADOR')} • ${escapeHtml(nowFormatted)} • Semana: ${escapeHtml(parsedSupervisor.semana || 'Actual')}</div>
    </div>
    <div class="badge-box">
      <div>MÓDULO: ${escapeHtml(lineTitle)} (${escapeHtml(selectedDay)})</div>
      <div style="font-size:9px;color:#334155;">Órdenes impresas: ${rowsToPrint.length} de ${parsedSupervisor.orderRows.length}</div>
    </div>
  </div>

  <div class="banner-blue">${escapeHtml(parsedSupervisor.subtitle)} — ${escapeHtml(lineTitle)}</div>
  <table style="margin-bottom:12px;">
    <thead>
      <tr>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9.5px;">NOMBRE SUPERVISOR</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9.5px;">NO. MÓDULO</th>
        ${dayHeadersHtml}
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9px;">PROD. TOTAL SUP.</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9px;">PROD. DIGITADA N/S</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9px;">DIFERENCIA</th>
        <th rowspan="2" style="background:#b45309;color:#fff;padding:4px 6px;border:1px solid #1e293b;font-size:9px;">FALTA POR ALMACÉN</th>
      </tr>
      <tr>
        ${daySubHeadersHtml}
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:800;">${escapeHtml(parsedSupervisor.supervisorName)}</td>
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:800;">${escapeHtml(parsedSupervisor.moduleNumber)}</td>
        ${supPairsHtml}
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:800;">${parsedSupervisor.prodTotalSup}</td>
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:800;">${parsedSupervisor.prodTotalNs}</td>
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:800;">${parsedSupervisor.diferencia}</td>
        <td style="padding:5px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#fef3c7;color:#92400e;">${activeFaltaAlmacenNum}</td>
      </tr>
      <tr>
        <td colspan="2" style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#f1f5f9;">TOTAL</td>
        ${totalsPairsHtml}
        <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#f1f5f9;">${parsedSupervisor.prodTotalSup}</td>
        <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#f1f5f9;">${parsedSupervisor.prodTotalNs}</td>
        <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#f1f5f9;">${parsedSupervisor.diferencia}</td>
        <td style="padding:4px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#fef3c7;color:#92400e;">${activeFaltaAlmacenNum}</td>
      </tr>
    </tbody>
  </table>

  <table>
    <thead>
      <tr>
        <th style="background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e293b;font-size:9.5px;">ORDERS</th>
        <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;font-size:10px;">DATOS QUE VAN PARA EL SHIPPING</th>
        <th style="border:none;width:14px;"></th>
        <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;font-size:10px;">${escapeHtml(lineTitle)}</th>
      </tr>
      <tr>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">#</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">PO</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">QTY</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">STYLE</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">COLOR</th>
        <th style="border:none;width:14px;"></th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">CONTRATO</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">REPORTADO</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">ED</th>
        <th style="background:#e2e8f0;color:#0f172a;padding:4px;border:1px solid #94a3b8;font-size:9.5px;">PC</th>
      </tr>
    </thead>
    <tbody>
      ${ordersHtml}
    </tbody>
  </table>

  ${screenshotHtml}

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(htmlDoc);
  printWin.document.close();
}

export function printCuadreMSummaryTab(params: {
  filteredSummaryRows: string[][];
  activeView: string;
  activeFileName: string;
  authenticatedUser?: string | null;
  onBlockedPopup: () => void;
}) {
  const {
    filteredSummaryRows,
    activeView,
    activeFileName,
    authenticatedUser,
    onBlockedPopup,
  } = params;

  const nonEmptyRows = filteredSummaryRows.filter((r) =>
    r.some((cell) => String(cell || '').trim() !== '')
  );
  if (nonEmptyRows.length === 0) return;

  const nowFormatted = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  let maxUsedCol = 0;
  nonEmptyRows.forEach((r) => {
    for (let c = r.length - 1; c >= 0; c--) {
      if (String(r[c] || '').trim() !== '') {
        if (c > maxUsedCol) maxUsedCol = c;
        break;
      }
    }
  });

  const tableRowsHtml = nonEmptyRows
    .map((rowVals, rIdx) => {
      const isHeaderRow = rIdx < 2;
      const cellsHtml = rowVals
        .slice(0, maxUsedCol + 1)
        .map((cellVal) => {
          const txt = String(cellVal || '').trim();
          const isTotal = txt.toUpperCase().includes('TOTAL');
          return `<td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;${
            isHeaderRow
              ? 'background:#1e3a8a;color:#fff;font-weight:900;font-size:9.5px;'
              : isTotal
              ? 'background:#f1f5f9;font-weight:900;'
              : 'font-weight:600;'
          }">${escapeHtml(txt)}</td>`;
        })
        .join('');
      return `<tr>${cellsHtml}</tr>`;
    })
    .join('');

  const printWin = window.open('', '_blank', 'width=1200,height=850');
  if (!printWin) {
    onBlockedPopup();
    return;
  }

  const htmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Reporte ${escapeHtml(activeView)} - Boombah Workspace</title>
  <style>
    @page { size: landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 12px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
    .title-main { font-size: 16px; font-weight: 900; }
    .sub-info { font-size: 10px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 4px 10px; border-radius: 6px; text-align: right; font-size: 10px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • ${escapeHtml(activeView)}</div>
      <div class="sub-info">Impreso por: ${escapeHtml(authenticatedUser || 'OPERADOR')} • ${escapeHtml(nowFormatted)} • Archivo: ${escapeHtml(activeFileName)}</div>
    </div>
    <div class="badge-box">
      <div>PESTAÑA: ${escapeHtml(activeView)}</div>
      <div style="font-size:9px;color:#334155;">Filas impresas: ${nonEmptyRows.length}</div>
    </div>
  </div>
  <table>
    <tbody>
      ${tableRowsHtml}
    </tbody>
  </table>
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(htmlDoc);
  printWin.document.close();
}
