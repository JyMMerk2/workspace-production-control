import {
  MatchFilterState,
  MatchCategoryFilter,
  MatchBlockF,
  ParsedSupervisorViewF,
  ParsedSupervisorOrderRowF,
  ScreenshotItem,
  escapeHtmlF,
} from './cuadreFTypes';

export function printCuadreFMatch(params: {
  matchBlocks: MatchBlockF[];
  supervisorTabName: string;
  authenticatedUser?: string | null;
  matchFilter: MatchFilterState;
  matchCategoryFilter: MatchCategoryFilter;
  matchSelectedStyles: string[];
  matchSearchTerm: string;
  onBlockedPopup: () => void;
}) {
  const {
    matchBlocks,
    supervisorTabName,
    authenticatedUser,
    matchFilter,
    matchCategoryFilter,
    matchSelectedStyles,
    matchSearchTerm,
    onBlockedPopup,
  } = params;

  if (matchBlocks.length === 0) return;

  const nowFormatted = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const filterLabelMap: Record<MatchFilterState, string> = {
    ALL: 'Todos los estados',
    MATCHED: 'Reportado y Capturado (Verde)',
    ONLY_CAPTURED: 'Solo Capturado (Amarillo)',
    ONLY_REPORTED: 'Falta por Capturar (Blanco)',
  };

  const catLabelMap: Record<MatchCategoryFilter, string> = {
    ALL: 'Todas las categorías',
    CUSTOM: 'Personalizadas (CTM)',
    SIZING_PACK: 'Sizing Packs',
    STOCK: 'Stock',
    TS: 'TS (Team Spirit)',
  };

  const q = matchSearchTerm.trim().toLowerCase();

  const blocksHtml = matchBlocks
    .map((blk) => {
      const filteredCap = blk.capturedRows.filter((item) => {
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
        if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) {
          return false;
        }
        if (
          matchSelectedStyles.length > 0 &&
          !matchSelectedStyles.includes(item.estilo.toUpperCase())
        ) {
          return false;
        }
        return true;
      });

      const filteredRep = blk.reportedRows.filter((item) => {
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
        if (matchCategoryFilter !== 'ALL' && item.category !== matchCategoryFilter) {
          return false;
        }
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
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;">${escapeHtmlF(c.ts)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                    c.status === 'MATCHED' ? 'background:#bbf7d0;' : 'background:#fef08a;'
                  }">${escapeHtmlF(c.po)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(c.estilo)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(c.color)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtmlF(c.capturado)}</td>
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
                  }">${escapeHtmlF(r.po)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.estilo)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:right;font-weight:800;">${escapeHtmlF(r.qty)}</td>
                </tr>`
              )
              .join('');

      return `<div style="margin-bottom:16px;page-break-inside:avoid;">
        <div style="background:#1e3a8a;color:#fff;padding:5px 8px;font-weight:900;font-size:11px;display:flex;justify-content:space-between;border:1px solid #0f172a;">
          <span>MÓDULO: ${escapeHtmlF(blk.title)}</span>
          <span>Total Cap: ${escapeHtmlF(blk.totalCapturado)} | Pers: ${escapeHtmlF(blk.personalizadas)} (${escapeHtmlF(blk.percent)}) | Stock: ${escapeHtmlF(blk.stock)} | Meta: ${escapeHtmlF(blk.meta)} | Falta: ${escapeHtmlF(blk.falta)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-top:6px;">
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
      </div>`;
    })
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
  <title>Auditoría Match Cuadre F - ${escapeHtmlF(supervisorTabName)}</title>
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
      <div class="title-main">BOOMBAH WORKSPACE • AUDITORÍA / MATCH CUADRE F (${escapeHtmlF(supervisorTabName)})</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Estado: ${escapeHtmlF(filterLabelMap[matchFilter])} • Categoría: ${escapeHtmlF(catLabelMap[matchCategoryFilter])}${matchSelectedStyles.length > 0 ? ` • Estilos: ${escapeHtmlF(matchSelectedStyles.join(', '))}` : ''}${q ? ` • Búsqueda: "${escapeHtmlF(q)}"` : ''}</div>
    </div>
    <div class="badge-box">
      <div>CAPTURADO EN NEWSOFT VS REPORTADO</div>
      <div style="font-size:8.5px;color:#334155;">Verde: Match | Amarillo: Solo Capturado | Blanco: Falta Capturar</div>
    </div>
  </div>
  ${blocksHtml}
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

export function printCuadreFSupervisor(params: {
  mode: 'filtered' | 'all';
  parsedSupervisor: ParsedSupervisorViewF;
  supervisorTabName: string;
  selectedDay: string;
  authenticatedUser?: string | null;
  visibleC1Orders: ParsedSupervisorOrderRowF[];
  visibleC2Orders: ParsedSupervisorOrderRowF[];
  visibleSingleOrders: ParsedSupervisorOrderRowF[];
  visibleOrdersCount: number;
  totalOrdersCount: number;
  activeScreenshotsList: ScreenshotItem[];
  onBlockedPopup: () => void;
}) {
  const {
    mode,
    parsedSupervisor,
    supervisorTabName,
    selectedDay,
    authenticatedUser,
    visibleC1Orders,
    visibleC2Orders,
    visibleSingleOrders,
    visibleOrdersCount,
    totalOrdersCount,
    activeScreenshotsList,
    onBlockedPopup,
  } = params;

  const nowFormatted = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const printWin = window.open('', '_blank', 'width=1250,height=850');
  if (!printWin) {
    onBlockedPopup();
    return;
  }

  const dayHeadersHtml = parsedSupervisor.dayHeaders
    .map(
      (dh) =>
        `<th colspan="2" style="background:#1e3a8a;color:#fff;padding:4px 5px;border:1px solid #1e293b;font-size:9.5px;">
          <div>${escapeHtmlF(dh.day)}</div>
          <div style="font-size:8.5px;font-weight:normal;color:#dbeafe;">${escapeHtmlF(dh.date)}</div>
        </th>`
    )
    .join('');

  const daySubHeadersHtml = parsedSupervisor.dayHeaders
    .map(
      () =>
        `<th style="background:#2563eb;color:#fff;padding:2px 4px;border:1px solid #1e293b;font-size:8px;">REP. SUP</th>
         <th style="background:#2563eb;color:#fff;padding:2px 4px;border:1px solid #1e293b;font-size:8px;">REP. N/S</th>`
    )
    .join('');

  const extraColHeaderHtml = parsedSupervisor.isDualC1C2
    ? `<th rowspan="2" style="background:#4338ca;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">
         <div>${escapeHtmlF(parsedSupervisor.totalPlusRevHeaderTop)}</div>
         <div style="font-size:10px;color:#fef08a;margin-top:2px;">${escapeHtmlF(parsedSupervisor.totalPlusRevHeaderValue)}</div>
       </th>`
    : '';

  const summaryBodyHtml = parsedSupervisor.summaryRows
    .map((sr) => {
      const bg = sr.isGrandTotal
        ? 'background:#dbeafe;font-weight:900;'
        : sr.isSubTotal
        ? 'background:#f1f5f9;font-weight:800;'
        : sr.isSubMetric
        ? 'background:#f8fafc;color:#475569;font-size:9px;'
        : 'font-weight:700;';

      const pairsHtml = sr.dayPairs
        .map(
          (p) =>
            `<td style="padding:3px 4px;border:1px solid #94a3b8;text-align:center;${bg}">${p.sup}</td>
             <td style="padding:3px 4px;border:1px solid #94a3b8;text-align:center;${bg}">${
               sr.isSubMetric ? '' : p.ns
             }</td>`
        )
        .join('');

      const extraCellHtml = parsedSupervisor.isDualC1C2
        ? `<td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;font-weight:800;background:#eef2ff;color:#1e1b4b;font-size:9px;">${escapeHtmlF(
            sr.extraSVal || ''
          )}</td>`
        : '';

      return `<tr>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${escapeHtmlF(sr.supervisorName)}</td>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${escapeHtmlF(sr.moduleLabel)}</td>
        ${pairsHtml}
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${sr.meta || ''}</td>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${sr.prodTotalSup}</td>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${
          sr.isSubMetric ? '' : sr.prodTotalNs
        }</td>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;${bg}">${
          sr.isSubMetric ? '' : sr.diferencia
        }</td>
        <td style="padding:3px 5px;border:1px solid #94a3b8;text-align:center;font-weight:900;background:#fef3c7;color:#92400e;">${
          sr.isSubMetric ? '' : sr.faltaAlmacen
        }</td>
        ${extraCellHtml}
      </tr>`;
    })
    .join('');

  let ordersSectionHtml = '';

  if (parsedSupervisor.isDualC1C2) {
    const c1List = mode === 'filtered' ? visibleC1Orders : parsedSupervisor.c1Orders;
    const c2List = mode === 'filtered' ? visibleC2Orders : parsedSupervisor.c2Orders;

    const renderMiniOrderTable = (blockTitle: string, list: ParsedSupervisorOrderRowF[]) => {
      const rowsHtml =
        list.length === 0
          ? `<tr><td colspan="5" style="border:1px solid #94a3b8;padding:6px;text-align:center;color:#64748b;">Sin órdenes pendientes</td></tr>`
          : list
              .map(
                (r, i) => `<tr>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:700;">${escapeHtmlF(r.orderNo || String(i + 1))}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;">${escapeHtmlF(r.contrato)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.reportado)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;">${escapeHtmlF(r.ed)}</td>
                  <td style="border:1px solid #94a3b8;padding:3px 5px;text-align:center;font-weight:800;${
                    r.isPcZero ? 'background:#bbf7d0;color:#14532d;' : ''
                  }">${escapeHtmlF(r.pcRaw)}</td>
                </tr>`
              )
              .join('');

      return `<table style="width:48.5%;border-collapse:collapse;font-size:10px;">
        <thead>
          <tr>
            <th style="background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e293b;">Orders (${list.length})</th>
            <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">${escapeHtmlF(blockTitle)}</th>
          </tr>
          <tr>
            <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">#</th>
            <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">CONTRATO</th>
            <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">REPORTADO</th>
            <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">ED</th>
            <th style="background:#e2e8f0;padding:3px;border:1px solid #94a3b8;">PC</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>`;
    };

    ordersSectionHtml = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;">
      ${renderMiniOrderTable(parsedSupervisor.c1Title, c1List)}
      ${renderMiniOrderTable(parsedSupervisor.c2Title, c2List)}
    </div>`;
  } else {
    const sList = mode === 'filtered' ? visibleSingleOrders : parsedSupervisor.singleOrders;
    const rowsHtml = sList
      .map(
        (r, idx) => `<tr>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtmlF(r.orderNo || String(idx + 1))}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtmlF(r.shippingPo)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.shippingQty)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:700;">${escapeHtmlF(r.shippingStyle)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.shippingColor)}</td>
          <td style="border:none;width:14px;"></td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;">${escapeHtmlF(r.contrato)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.reportado)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;">${escapeHtmlF(r.ed)}</td>
          <td style="border:1px solid #94a3b8;padding:4px 6px;text-align:center;font-weight:800;${
            r.isPcZero ? 'background:#bbf7d0;color:#14532d;' : ''
          }">${escapeHtmlF(r.pcRaw)}</td>
        </tr>`
      )
      .join('');

    ordersSectionHtml = `<table>
      <thead>
        <tr>
          <th style="background:#1e3a8a;color:#fff;padding:4px;border:1px solid #1e293b;">ORDERS</th>
          <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">DATOS QUE VAN PARA EL SHIPPING</th>
          <th style="border:none;width:14px;"></th>
          <th colspan="4" style="background:#1d4ed8;color:#fff;padding:4px;border:1px solid #1e293b;">${escapeHtmlF(parsedSupervisor.title)}</th>
        </tr>
        <tr>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">#</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">PO</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">QTY</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">STYLE</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">COLOR</th>
          <th style="border:none;width:14px;"></th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">CONTRATO</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">REPORTADO</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">ED</th>
          <th style="background:#e2e8f0;padding:4px;border:1px solid #94a3b8;">PC</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
  }

  const screenshotsHtml =
    activeScreenshotsList.length > 0
      ? `<div style="margin-top:14px;display:grid;grid-template-columns:${
          activeScreenshotsList.length > 1 ? '1fr 1fr' : '1fr'
        };gap:12px;page-break-inside:avoid;">
          ${activeScreenshotsList
            .map(
              (item) => `
            <div style="border:1px solid #cbd5e1;padding:6px;text-align:center;border-radius:4px;">
              <div style="font-size:10px;font-weight:900;color:#1e3a8a;margin-bottom:4px;text-transform:uppercase;">${escapeHtmlF(item.label)}</div>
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
  <title>Cuadre F - ${escapeHtmlF(supervisorTabName)} (${escapeHtmlF(selectedDay)})</title>
  <style>
    @page { size: landscape; margin: 9mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 10px; background: #fff; }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 8px; }
    .title-main { font-size: 15px; font-weight: 900; }
    .sub-info { font-size: 9.5px; color: #475569; margin-top: 2px; }
    .badge-box { border: 1.5px solid #0f172a; padding: 3px 9px; border-radius: 6px; text-align: right; font-size: 9.5px; font-weight: 800; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; }
    .banner-blue { background: #1d4ed8; color: #fff; font-weight: 900; text-align: center; padding: 4px; font-size: 11px; border: 1px solid #1e293b; }
  </style>
</head>
<body>
  <div class="top-bar">
    <div>
      <div class="title-main">BOOMBAH WORKSPACE • CUADRE F HOJA DEL SUPERVISOR (${escapeHtmlF(supervisorTabName)})</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Semana: ${escapeHtmlF(parsedSupervisor.semana || 'Actual')}</div>
    </div>
    <div class="badge-box">
      <div>PESTAÑA: ${escapeHtmlF(supervisorTabName)} (${escapeHtmlF(selectedDay)})</div>
      <div style="font-size:8.5px;color:#334155;">Órdenes impresas: ${visibleOrdersCount} de ${totalOrdersCount}</div>
    </div>
  </div>

  <div class="banner-blue">${escapeHtmlF(parsedSupervisor.subtitle)} — ${escapeHtmlF(parsedSupervisor.title)}</div>
  <table style="margin-bottom:10px;">
    <thead>
      <tr>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:9px;">SUPERVISOR</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:9px;">NO. MÓDULO</th>
        ${dayHeadersHtml}
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">META</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">PROD. TOTAL SUP.</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">PROD. DIGITADA N/S</th>
        <th rowspan="2" style="background:#1e3a8a;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">DIFERENCIA</th>
        <th rowspan="2" style="background:#b45309;color:#fff;padding:3px 5px;border:1px solid #1e293b;font-size:8.5px;">FALTA POR ALMACÉN</th>
        ${extraColHeaderHtml}
      </tr>
      <tr>
        ${daySubHeadersHtml}
      </tr>
    </thead>
    <tbody>
      ${summaryBodyHtml}
    </tbody>
  </table>

  ${ordersSectionHtml}
  ${screenshotsHtml}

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

export function printCuadreFSummaryTab(params: {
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
          }">${escapeHtmlF(txt)}</td>`;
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
  <title>Cuadre F ${escapeHtmlF(activeView)} - Boombah Workspace</title>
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
      <div class="title-main">BOOMBAH WORKSPACE • CUADRE F • ${escapeHtmlF(activeView)}</div>
      <div class="sub-info">Impreso por: ${escapeHtmlF(authenticatedUser || 'OPERADOR')} • ${escapeHtmlF(nowFormatted)} • Archivo: ${escapeHtmlF(activeFileName)}</div>
    </div>
    <div class="badge-box">
      <div>PESTAÑA: ${escapeHtmlF(activeView)}</div>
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
