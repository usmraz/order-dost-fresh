import { Product } from "@/constants/defaultData";
import { exportAndShareA4Pdf } from "@/utils/orderReportPdf";
import { getProductAppStock, getTodayYMDLocal, StockBatch } from "@/utils/stock";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getStockSheetProducts(
  products: Product[],
  batches: StockBatch[],
  includeZeroStock: boolean
): Product[] {
  return products
    .filter((p) => {
      if (p.archived) return false;
      if (!includeZeroStock) {
        return getProductAppStock(batches, p.code) > 0;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

const DIGIT_BOXES_HTML = `<div class="boxes"><span class="box"></span><span class="box"></span><span class="box"></span><span class="box"></span></div>`;

interface SheetRowItem {
  name: string;
  isBlank: boolean;
}

function buildTableHtml(rows: SheetRowItem[]): string {
  const rowsHtml = rows
    .map(
      (r) => `<tr>
        <td class="name-col">${r.isBlank ? `<div class="blank-line"></div>` : escapeHtml(r.name)}</td>
        <td class="qty-col">${DIGIT_BOXES_HTML}</td>
      </tr>`
    )
    .join("");

  return `<table>
    <thead>
      <tr>
        <th class="name-head">PRODUCT NAME</th>
        <th class="qty-head">QTY IN HAND (PACKS)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>`;
}

function buildHeaderHtml(): string {
  return `<div class="header">
    <div class="title">Order Dost - Stock Count Sheet</div>
    <div class="date-line">Date: __ / __ / ____</div>
  </div>`;
}

function buildFooterHtml(includeSignOff: boolean): string {
  const signOffHtml = includeSignOff
    ? `<div class="signoff">
        <div class="signoff-line">Notes: ______________________________________________________________</div>
        <div class="signoff-row">
          <span>Counted By: ______________________</span>
          <span>Checked By: ______________________</span>
        </div>
      </div>`
    : "";

  return `<div class="footer">
    <div class="instruction">Write only QTY IN HAND (in packs). Leave blank if no change.</div>
    ${signOffHtml}
  </div>`;
}

/**
 * Generates printable A4 Black & White Stock Count Sheet with adaptive layout:
 * - <= 30 in-stock products: 1 column, top half of page only (no row stretching), bottom blank for Notes/Sign-off
 * - 31 to 70 products: 2 columns side-by-side on 1 page
 * - > 70 products: 2 pages, preserving full readable font and 7mm x 7mm boxes
 */
export function buildSetFormatSheetHtml(
  products: Product[],
  batches: StockBatch[],
  includeZeroStock = false
): string {
  const selected = getStockSheetProducts(products, batches, includeZeroStock);
  const productCount = selected.length;

  const allRows: SheetRowItem[] = [
    ...selected.map((p) => ({ name: p.name, isBlank: false })),
    ...Array.from({ length: 5 }, () => ({ name: "", isBlank: true })),
  ];

  let bodyHtml = "";
  let rowHeightMm = 12;
  let productFontPt = 14;
  let isSingleColumnHalfPage = false;

  if (productCount <= 30) {
    // 1 column, natural 12mm rows, half-page layout when few products, bottom left open for Notes
    isSingleColumnHalfPage = true;
    bodyHtml = `
      ${buildHeaderHtml()}
      ${buildTableHtml(allRows)}
      ${buildFooterHtml(true)}
    `;
  } else if (productCount <= 70) {
    // 2 columns side-by-side on 1 single page; keep font/boxes large, trim row height slightly only if needed
    const rowsPerSide = Math.ceil(allRows.length / 2);
    const leftRows = allRows.slice(0, rowsPerSide);
    const rightRows = allRows.slice(rowsPerSide);
    if (rowsPerSide > 20) {
      // Fit within ~242mm usable table body height on 1 A4 page while keeping 7mm boxes
      const computedMm = Math.floor((240 / rowsPerSide) * 10) / 10;
      rowHeightMm = Math.max(8, Math.min(12, computedMm));
    }
    if (rowsPerSide > 28) {
      productFontPt = 11.5;
    } else if (rowsPerSide > 22) {
      productFontPt = 12.5;
    }
    bodyHtml = `
      ${buildHeaderHtml()}
      <div class="two-col">
        <div class="col">${buildTableHtml(leftRows)}</div>
        <div class="col">${buildTableHtml(rightRows)}</div>
      </div>
      ${buildFooterHtml(true)}
    `;
  } else {
    // > 70 products: allow 2 pages (2 columns per page), keeping readable font and 7mm x 7mm boxes
    const pageMid = Math.ceil(allRows.length / 2);
    const page1Rows = allRows.slice(0, pageMid);
    const page2Rows = allRows.slice(pageMid);
    const maxRowsPerSide = Math.ceil(Math.max(page1Rows.length, page2Rows.length) / 2);
    if (maxRowsPerSide > 20) {
      rowHeightMm = Math.max(8.5, Math.min(12, Math.floor((236 / maxRowsPerSide) * 10) / 10));
    }

    const renderTwoColPage = (rows: SheetRowItem[], withPageBreak: boolean, withFooter: boolean) => {
      const mid = Math.ceil(rows.length / 2);
      const left = rows.slice(0, mid);
      const right = rows.slice(mid);
      return `<div class="${withPageBreak ? "page-break" : ""}">
        ${buildHeaderHtml()}
        <div class="two-col">
          <div class="col">${buildTableHtml(left)}</div>
          <div class="col">${right.length > 0 ? buildTableHtml(right) : ""}</div>
        </div>
        ${withFooter ? buildFooterHtml(true) : ""}
      </div>`;
    };

    bodyHtml =
      renderTwoColPage(page1Rows, page2Rows.length > 0, page2Rows.length === 0) +
      (page2Rows.length > 0 ? renderTwoColPage(page2Rows, false, true) : "");
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Order Dost - Stock Count Sheet</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
      background: #FFFFFF;
      margin: 0;
      padding: 0;
    }
    .page-break {
      page-break-after: always;
      break-after: page;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 1.5pt solid #000000;
      padding-bottom: 2.5mm;
      margin-bottom: 3mm;
    }
    .title {
      font-size: 18pt;
      font-weight: 700;
      color: #000000;
      line-height: 1.15;
    }
    .date-line {
      font-size: 12pt;
      font-weight: 600;
      color: #000000;
      white-space: nowrap;
    }
    .two-col {
      display: flex;
      gap: 5mm;
      align-items: flex-start;
    }
    .col {
      flex: 1;
      min-width: 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      background: #FFFFFF;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    th {
      background: #FFFFFF;
      color: #000000;
      border: 1pt solid #000000;
      padding: 2mm 3mm;
      font-size: 12pt;
      font-weight: 700;
      text-align: left;
    }
    th.qty-head {
      text-align: center;
      width: ${isSingleColumnHalfPage ? "44mm" : "40mm"};
      white-space: nowrap;
    }
    td {
      background: #FFFFFF;
      color: #000000;
      border: 1pt solid #000000;
      padding: 1.2mm 3mm;
      height: ${rowHeightMm}mm;
      min-height: ${rowHeightMm}mm;
      vertical-align: middle;
    }
    .name-col {
      font-size: ${productFontPt}pt;
      font-weight: 700;
      line-height: 1.15;
    }
    .qty-col {
      width: ${isSingleColumnHalfPage ? "44mm" : "40mm"};
      text-align: center;
      padding: 1mm 2mm;
    }
    .boxes {
      display: inline-flex;
      gap: 2mm;
      align-items: center;
      justify-content: center;
    }
    .box {
      display: inline-block;
      width: 7mm;
      height: 7mm;
      border: 1pt solid #000000;
      background: #FFFFFF;
    }
    .blank-line {
      height: ${Math.max(5, rowHeightMm - 4)}mm;
      border-bottom: 1pt solid #000000;
      width: 100%;
    }
    .footer {
      margin-top: 4mm;
      padding-top: 2.5mm;
      border-top: 1pt solid #000000;
      color: #000000;
    }
    .instruction {
      font-size: 11pt;
      font-weight: 600;
      color: #000000;
    }
    .signoff {
      margin-top: 4mm;
      font-size: 11pt;
      font-weight: 600;
      color: #000000;
      display: flex;
      flex-direction: column;
      gap: 4mm;
    }
    .signoff-row {
      display: flex;
      justify-content: space-between;
      gap: 8mm;
    }
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

export async function downloadSetFormatSheetPdf(
  products: Product[],
  batches: StockBatch[],
  includeZeroStock = false
): Promise<void> {
  const html = buildSetFormatSheetHtml(products, batches, includeZeroStock);
  await exportAndShareA4Pdf(html, `OrderDost-Stock-Sheet-${getTodayYMDLocal()}.pdf`);
}
