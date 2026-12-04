import { formatStockDate } from "./stock";
import { exportAndShareA4Pdf } from "./orderReportPdf";

export interface ActiveStockPrintRow {
  productName: string;
  qty: number;
  expiryLabel: string;
  batchNo: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates clean white-background, black-text A4 HTML for Active Stock printing/sharing.
 */
export function buildActiveStockReportHtml(
  rows: ActiveStockPrintRow[],
  generatedAt: Date = new Date()
): string {
  const isoYmd = `${generatedAt.getFullYear()}-${String(
    generatedAt.getMonth() + 1
  ).padStart(2, "0")}-${String(generatedAt.getDate()).padStart(2, "0")}`;
  const todayLabel = formatStockDate(isoYmd);

  const tableRowsHtml =
    rows.length === 0
      ? `<tr><td colspan="4" class="empty-cell">No active stock items.</td></tr>`
      : rows
          .map(
            (r) => `<tr>
        <td class="wrap-cell">${escapeHtml(r.productName)}</td>
        <td class="num">${Math.round(r.qty)}</td>
        <td class="wrap-cell">${escapeHtml(r.expiryLabel)}</td>
        <td class="wrap-cell">${escapeHtml(r.batchNo)}</td>
      </tr>`
          )
          .join("");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    @page {
      size: A4;
      margin: 14mm;
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      background-color: #ffffff;
      color: #111111;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.4;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #111111;
      padding-bottom: 8px;
      margin-bottom: 14px;
    }
    .title {
      font-size: 20px;
      font-weight: 700;
      color: #111111;
      margin: 0;
    }
    .subtitle {
      font-size: 11px;
      color: #333333;
      margin-top: 2px;
    }
    .date-label {
      font-size: 11px;
      font-weight: 600;
      color: #111111;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    col.col-product { width: 46%; }
    col.col-qty { width: 14%; }
    col.col-expiry { width: 22%; }
    col.col-batch { width: 18%; }
    thead th {
      background-color: #f4f4f5;
      color: #111111;
      font-weight: 700;
      text-align: left;
      padding: 8px 6px;
      border-top: 1px solid #111111;
      border-bottom: 1.5px solid #111111;
      font-size: 11px;
    }
    thead th.num,
    tbody td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    tbody td {
      padding: 7px 6px;
      border-bottom: 1px solid #d4d4d8;
      color: #111111;
      vertical-align: top;
    }
    .wrap-cell {
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .empty-cell {
      text-align: center;
      padding: 18px;
      color: #555555;
    }
    .footer {
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1.5px solid #111111;
      display: flex;
      justify-content: space-between;
      font-size: 11.5px;
      font-weight: 700;
      color: #111111;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">Active Stock Report</h1>
      <div class="subtitle">Order Dost</div>
    </div>
    <div class="date-label">Date: ${escapeHtml(todayLabel)}</div>
  </div>

  <table>
    <colgroup>
      <col class="col-product" />
      <col class="col-qty" />
      <col class="col-expiry" />
      <col class="col-batch" />
    </colgroup>
    <thead>
      <tr>
        <th>Product Name</th>
        <th class="num">Qty</th>
        <th>Expiry</th>
        <th>Batch</th>
      </tr>
    </thead>
    <tbody>
      ${tableRowsHtml}
    </tbody>
  </table>

  <div class="footer">
    <span>Total items: ${rows.length}</span>
    <span>Generated on ${escapeHtml(todayLabel)}</span>
  </div>
</body>
</html>`;
}

export async function exportActiveStockA4Pdf(
  rows: ActiveStockPrintRow[],
  generatedAt: Date = new Date()
): Promise<void> {
  const html = buildActiveStockReportHtml(rows, generatedAt);
  const stamp = `${generatedAt.getFullYear()}-${String(
    generatedAt.getMonth() + 1
  ).padStart(2, "0")}-${String(generatedAt.getDate()).padStart(2, "0")}`;
  await exportAndShareA4Pdf(html, `Active_Stock_Report_${stamp}.pdf`);
}


export interface ProductStockPrintRow {
  productName: string;
  qty: number;
  expiryLabel: string;
}

export interface DetailedStockPrintRow {
  productName: string;
  totalQty: number;
  batches: { batchNo: string; qty: number; expiryLabel: string }[];
}

function buildTwoColumnPages(
  rows: ProductStockPrintRow[],
  title: string,
  includeBatch: boolean
): string {
  const rowsPerColumn = 24;
  const rowsPerPage = rowsPerColumn * 2;
  const pages: string[] = [];
  const pageCount = Math.max(1, Math.ceil(rows.length / rowsPerPage));
  for (let page = 0; page < pageCount; page++) {
    const pageRows = rows.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
    const left = pageRows.slice(0, rowsPerColumn);
    const right = pageRows.slice(rowsPerColumn);
    const table = (items: ProductStockPrintRow[]) => `<table>
      <thead><tr><th>Product name</th><th class="num">Qty</th><th>Expiry</th></tr></thead>
      <tbody>${items.map((r) => `<tr><td>${escapeHtml(r.productName)}</td><td class="num">${Math.round(r.qty)}</td><td>${escapeHtml(r.expiryLabel)}</td></tr>`).join("")}</tbody>
    </table>`;
    pages.push(`<section class="page ${page < pageCount - 1 ? "page-break" : ""}">
      <header><h1>${escapeHtml(title)}</h1><span>Date: ${escapeHtml(formatStockDate(`${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,"0")}-${String(new Date().getDate()).padStart(2,"0")}`))}</span></header>
      <div class="columns"><div>${table(left)}</div><div>${table(right)}</div></div>
      <footer>Products: ${rows.length} <span>Page ${page + 1} of ${pageCount}</span></footer>
    </section>`);
  }
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;margin:0;font-size:9px}
    .page{page-break-after:avoid;break-after:avoid}.page-break{page-break-after:always;break-after:page}
    header{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1.5px solid #111;padding-bottom:5px;margin-bottom:8px}
    h1{font-size:16px;margin:0}.columns{display:grid;grid-template-columns:1fr 1fr;gap:6mm;align-items:start}
    table{width:100%;border-collapse:collapse;table-layout:fixed}th{font-size:9px;text-align:left;background:#eee;border:1px solid #222;padding:4px 3px}
    td{border:1px solid #aaa;padding:4px 3px;vertical-align:top;overflow-wrap:anywhere}th:first-child{width:55%}th:nth-child(2){width:16%}th:nth-child(3){width:29%}
    .num{text-align:right;font-variant-numeric:tabular-nums}footer{display:flex;justify-content:space-between;border-top:1px solid #222;margin-top:8px;padding-top:5px;font-weight:bold}
  </style></head><body>${pages.join("")}</body></html>`;
}

export function buildCompactStockReportHtml(
  rows: ProductStockPrintRow[],
  generatedAt: Date = new Date()
): string {
  const normalized = rows.map((r) => ({ ...r, expiryLabel: r.expiryLabel || "Not Entered" }));
  const html = buildTwoColumnPages(normalized, "Active Stock Report", false);
  return html.replace(/Date: [^<]*/, `Date: ${escapeHtml(formatStockDate(`${generatedAt.getFullYear()}-${String(generatedAt.getMonth()+1).padStart(2,"0")}-${String(generatedAt.getDate()).padStart(2,"0")}`))}`);
}

export function buildDetailedStockReportHtml(
  rows: DetailedStockPrintRow[],
  generatedAt: Date = new Date()
): string {
  const dateLabel = formatStockDate(`${generatedAt.getFullYear()}-${String(generatedAt.getMonth()+1).padStart(2,"0")}-${String(generatedAt.getDate()).padStart(2,"0")}`);
  const body = rows.map((product) => `<tr class="product"><td>${escapeHtml(product.productName)}</td><td class="num">${Math.round(product.totalQty)}</td><td></td><td></td></tr>${product.batches.map((batch) => `<tr class="batch"><td>↳ ${escapeHtml(batch.batchNo)}</td><td class="num">${Math.round(batch.qty)}</td><td>${escapeHtml(batch.expiryLabel)}</td><td>${escapeHtml(batch.batchNo)}</td></tr>`).join("")}`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    @page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;font-size:10px}
    header{display:flex;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:12px}h1{font-size:18px;margin:0}
    table{width:100%;border-collapse:collapse}th{background:#eee;text-align:left}th,td{border:1px solid #999;padding:6px 5px}
    th:first-child{width:42%}th:nth-child(2){width:14%}th:nth-child(3){width:24%}th:nth-child(4){width:20%}
    .num{text-align:right;font-variant-numeric:tabular-nums}.product{font-weight:bold;background:#f6f6f6}.batch td:first-child{padding-left:18px;font-weight:normal}
  </style></head><body><header><h1>Stock with Batch Report</h1><strong>Date: ${escapeHtml(dateLabel)}</strong></header>
  <table><thead><tr><th>Product name</th><th>Qty</th><th>Expiry</th><th>Batch no.</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
}

export async function exportCompactStockA4Pdf(rows: ProductStockPrintRow[], generatedAt: Date = new Date()): Promise<void> {
  const html = buildCompactStockReportHtml(rows, generatedAt);
  const stamp = `${generatedAt.getFullYear()}-${String(generatedAt.getMonth()+1).padStart(2,"0")}-${String(generatedAt.getDate()).padStart(2,"0")}`;
  await exportAndShareA4Pdf(html, `Active_Stock_Summary_${stamp}.pdf`);
}

export async function exportDetailedStockA4Pdf(rows: DetailedStockPrintRow[], generatedAt: Date = new Date()): Promise<void> {
  const html = buildDetailedStockReportHtml(rows, generatedAt);
  const stamp = `${generatedAt.getFullYear()}-${String(generatedAt.getMonth()+1).padStart(2,"0")}-${String(generatedAt.getDate()).padStart(2,"0")}`;
  await exportAndShareA4Pdf(html, `Stock_With_Batch_${stamp}.pdf`);
}
