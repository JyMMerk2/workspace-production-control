import { ArchivedZeroItem, SheetRowItem } from './desgloseTypes';
import { escapeHtml } from './desgloseHelpers';

function escapeXML(val: string | number): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTabToCsv(
  rowsToExport: SheetRowItem[],
  filePrefix: string,
  getEstadoLabel?: (row: SheetRowItem) => string
): void {
  if (rowsToExport.length === 0) return;

  const headers = [
    'Fila Sheet',
    'Estado',
    'Digitado Newsoft (Col O)',
    'Código Componente',
    'Item NT/NS Descripción',
    'Cantidad NetSuite',
    'Cantidad Inventario (Col E)',
    'Salida (Col G)',
    'Nave 7 (Col N)',
    'Total Balance Disponible Newsoft',
    'Diferencia',
    'Ubicación',
    'Comentarios',
  ];

  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rowsToExport.map((row) => {
      const estadoTexto = getEstadoLabel
        ? getEstadoLabel(row)
        : row.validado && row.candado
        ? 'Cerrado'
        : row.enRevision
        ? 'Revisión'
        : row.cantidadActualizada
        ? 'Cant. Actualizada'
        : row.validado
        ? 'Validado OK'
        : 'Pendiente';

      return [
        row.rowNumber,
        estadoTexto,
        row.digitado ? 'SÍ' : 'NO',
        row.codigo,
        row.item,
        Number(row.ns) || 0,
        Number(row.almacen) || 0,
        Number(row.salida) || 0,
        Number(row.nave7) || 0,
        Number(row.newsoft) || 0,
        row.dif,
        row.ubicacion,
        row.comentario,
      ]
        .map(escapeCsvCell)
        .join(',');
    }),
  ];

  // BOM (\uFEFF) para que Excel abra acentos y la letra ñ correctamente
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });

  const now = new Date();
  const fechaStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(
    2,
    '0'
  )}${String(now.getMinutes()).padStart(2, '0')}`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filePrefix}_${fechaStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToExcelXML(
  rowsToExport: SheetRowItem[],
  sheetName: string,
  filePrefix: string,
  getEstadoLabel?: (row: SheetRowItem) => string
): void {
  const headers = [
    'Fila Sheet',
    'Estado',
    'Digitado Newsoft (Col O)',
    'Código Componente',
    'Item NT/NS Descripción',
    'Cantidad NetSuite',
    'Cantidad Inventario (Col E)',
    'Salida (Col G)',
    'Nave 7 (Col N)',
    'Total Balance Disponible Newsoft',
    'Diferencia',
    'Ubicación',
    'Comentarios',
  ];

  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXML(h)}</Data></Cell>`
    )
    .join('');

  const dataRows = rowsToExport
    .map((row) => {
      const estadoTexto = getEstadoLabel
        ? getEstadoLabel(row)
        : row.validado && row.candado
        ? 'Cerrado'
        : row.enRevision
        ? 'Revisión'
        : row.cantidadActualizada
        ? 'Cant. Actualizada'
        : row.validado
        ? 'Validado OK'
        : 'Pendiente';

      const difNum = typeof row.dif === 'number' ? row.dif : Number(row.dif);
      const difCell = !isNaN(difNum)
        ? `<Cell><Data ss:Type="Number">${difNum}</Data></Cell>`
        : `<Cell><Data ss:Type="String">${escapeXML(row.dif)}</Data></Cell>`;

      return `<Row>
        <Cell><Data ss:Type="Number">${row.rowNumber}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXML(estadoTexto)}</Data></Cell>
        <Cell><Data ss:Type="String">${row.digitado ? 'SÍ' : 'NO'}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXML(row.codigo)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXML(row.item)}</Data></Cell>
        <Cell><Data ss:Type="Number">${Number(row.ns) || 0}</Data></Cell>
        <Cell><Data ss:Type="Number">${Number(row.almacen) || 0}</Data></Cell>
        <Cell><Data ss:Type="Number">${Number(row.salida) || 0}</Data></Cell>
        <Cell><Data ss:Type="Number">${Number(row.nave7) || 0}</Data></Cell>
        <Cell><Data ss:Type="Number">${Number(row.newsoft) || 0}</Data></Cell>
        ${difCell}
        <Cell><Data ss:Type="String">${escapeXML(row.ubicacion)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXML(row.comentario)}</Data></Cell>
      </Row>`;
    })
    .join('');

  const xmlExcel = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${escapeXML(sheetName)}">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xmlExcel], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });

  const now = new Date();
  const fechaStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(
    2,
    '0'
  )}${String(now.getMinutes()).padStart(2, '0')}`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filePrefix}_${fechaStr}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadTrashExcel(trashItems: ArchivedZeroItem[]): void {
  if (trashItems.length === 0) return;

  const headers = [
    'Fila Original',
    'Código Componente',
    'Item NT/NS Descripción',
    'NetSuite',
    'Almacén',
    'Ubicación',
    'Comentarios',
    'Eliminado Por',
    'Fecha Eliminación',
  ];

  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXML(h)}</Data></Cell>`
    )
    .join('');

  const dataRows = trashItems
    .map(
      (t) => `<Row>
      <Cell><Data ss:Type="Number">${t.filaOriginal}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.codigo)}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.item)}</Data></Cell>
      <Cell><Data ss:Type="Number">${t.ns}</Data></Cell>
      <Cell><Data ss:Type="Number">${t.almacen}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.ubicacion)}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.comentario)}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.eliminadoPor)}</Data></Cell>
      <Cell><Data ss:Type="String">${escapeXML(t.fechaEliminacion)}</Data></Cell>
    </Row>`
    )
    .join('');

  const xmlExcel = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#1E293B" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Eliminados en 0">
    <Table>
      <Row>${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([xmlExcel], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const now = new Date();
  const fechaStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `Papelera_Inventario_Nave6_${fechaStr}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function triggerNewsoftCsvFileDownload(
  rows: { codigo: string; cantidad: number }[],
  fileName: string
): void {
  const escapeCsvField = (val: string | number) => {
    const str = String(val ?? '').trim();
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    'CODIGO_ARTICULO,CANTIDAD',
    ...rows.map((r) => `${escapeCsvField(r.codigo)},${Number(r.cantidad) || 0}`),
  ];
  const blob = new Blob([csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', fileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function openDesglosePrintWindow(params: {
  targetRows: SheetRowItem[];
  activeTabLabel: string;
  scopeLabel: string;
  activeUserLabel: string;
  ubiNote: string;
  searchNote: string;
}): boolean {
  const { targetRows, activeTabLabel, scopeLabel, activeUserLabel, ubiNote, searchNote } =
    params;

  const fechaHora = new Date().toLocaleString('es-DO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const sumNs = targetRows.reduce((acc, r) => acc + (Number(r.ns) || 0), 0);
  const sumAlm = targetRows.reduce((acc, r) => acc + (Number(r.almacen) || 0), 0);
  const sumSal = targetRows.reduce((acc, r) => acc + (Number(r.salida) || 0), 0);
  const sumNav7 = targetRows.reduce((acc, r) => acc + (Number(r.nave7) || 0), 0);
  const sumNewsoft = targetRows.reduce((acc, r) => acc + (Number(r.newsoft) || 0), 0);

  const rowsHtml = targetRows
    .map((row, idx) => {
      const estadoTexto =
        row.validado && row.candado
          ? 'CERRADO'
          : row.enRevision
          ? 'REVISIÓN'
          : row.cantidadActualizada
          ? 'ACTUALIZADA'
          : row.validado
          ? 'OK'
          : 'PENDIENTE';

      const difNum = typeof row.dif === 'number' ? row.dif : Number(row.dif);
      const difColor =
        !isNaN(difNum) && difNum === 0
          ? '#047857'
          : String(row.dif).trim() === '0'
          ? '#047857'
          : '#be123c';

      return `
        <tr>
          <td style="text-align:center;">${idx + 1}</td>
          <td style="text-align:center;font-size:9px;font-weight:bold;">${estadoTexto}</td>
          <td style="text-align:center;font-size:9px;font-weight:bold;">${row.digitado ? 'SÍ' : 'NO'}</td>
          <td style="font-family:monospace;font-weight:bold;">${escapeHtml(row.codigo)}</td>
          <td>${escapeHtml(row.item)}</td>
          <td style="text-align:right;font-weight:bold;">${(Number(row.ns) || 0).toLocaleString()}</td>
          <td style="text-align:right;font-weight:bold;">${(Number(row.almacen) || 0).toLocaleString()}</td>
          <td style="text-align:right;">${(Number(row.salida) || 0).toLocaleString()}</td>
          <td style="text-align:right;">${(Number(row.nave7) || 0).toLocaleString()}</td>
          <td style="text-align:right;font-weight:bold;">${(Number(row.newsoft) || 0).toLocaleString()}</td>
          <td style="text-align:center;font-weight:bold;color:${difColor};">${escapeHtml(row.dif)}</td>
          <td style="text-align:center;font-family:monospace;font-weight:bold;">${escapeHtml(row.ubicacion)}</td>
          <td style="width:72px;"></td>
          <td style="font-size:9.5px;">${escapeHtml(row.comentario)}</td>
        </tr>`;
    })
    .join('');

  const printWindow = window.open('', '_blank', 'width=1180,height=800');
  if (!printWindow) return false;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Desglose Operativo Nave 6 - Pestaña ${escapeHtml(activeTabLabel)}</title>
      <style>
        @page { size: letter landscape; margin: 10mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 0; padding: 10px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111827; padding-bottom: 8px; margin-bottom: 10px; }
        .title { font-size: 16px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.4px; margin: 0; }
        .subtitle { font-size: 11px; color: #4b5563; margin-top: 3px; }
        .badge-tab { font-size: 14px; font-weight: 900; border: 2px solid #111827; padding: 4px 12px; border-radius: 6px; background: #f3f4f6; text-align: right; max-width: 460px; }
        .badge-scope { display: block; font-size: 10px; color: #b91c1c; margin-top: 2px; }
        .summary { display: flex; flex-wrap: wrap; gap: 18px; font-size: 11px; margin-bottom: 10px; background: #f9fafb; padding: 6px 10px; border: 1px solid #d1d5db; border-radius: 4px; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th { background: #111827; color: #ffffff; text-transform: uppercase; font-size: 8.5px; letter-spacing: 0.3px; padding: 5px 4px; border: 1px solid #111827; }
        td { border: 1px solid #9ca3af; padding: 4px; vertical-align: middle; }
        tr:nth-child(even) { background: #f9fafb; }
        .signatures { display: flex; justify-content: space-between; gap: 40px; margin-top: 24px; font-size: 11px; }
        .sig-box { flex: 1; border-top: 1px solid #111827; padding-top: 4px; text-align: center; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="header">
        <div>
          <h1 class="title">Boombah Workspace • Desglose Operativo de Inventario (Nave 6)</h1>
          <div class="subtitle">Impreso por: <strong>${escapeHtml(activeUserLabel)}</strong> • ${escapeHtml(fechaHora)}${escapeHtml(ubiNote)}${escapeHtml(searchNote)}</div>
        </div>
        <div class="badge-tab">
          PESTAÑA: ${escapeHtml(activeTabLabel.toUpperCase())}
          <span class="badge-scope">${escapeHtml(scopeLabel)}</span>
        </div>
      </div>

      <div class="summary">
        <div><strong>Ítems Impresos:</strong> ${targetRows.length.toLocaleString()}</div>
        <div><strong>Suma NetSuite:</strong> ${sumNs.toLocaleString()}</div>
        <div><strong>Suma Inv. (Col E):</strong> ${sumAlm.toLocaleString()}</div>
        <div><strong>Suma Salida (Col G):</strong> ${sumSal.toLocaleString()}</div>
        <div><strong>Suma Nave 7 (Col N):</strong> ${sumNav7.toLocaleString()}</div>
        <div><strong>Suma Bal. Newsoft:</strong> ${sumNewsoft.toLocaleString()}</div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:26px;">#</th>
            <th style="width:58px;">Estado</th>
            <th style="width:36px;">Dig.</th>
            <th style="width:74px;">Código</th>
            <th>Item NT/NS Descripción</th>
            <th style="width:48px;">NS</th>
            <th style="width:52px;">Inv. (E)</th>
            <th style="width:44px;">Sal.</th>
            <th style="width:44px;">Nav.7</th>
            <th style="width:58px;">Newsoft</th>
            <th style="width:62px;">Diferencia</th>
            <th style="width:62px;">Ubicación</th>
            <th style="width:72px;">Conteo Físico</th>
            <th style="width:130px;">Comentarios</th>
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
  return true;
}
