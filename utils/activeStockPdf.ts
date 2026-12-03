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
