import type { Category, CategoryDiscountRates, Product } from "@/constants/defaultData";
import type { ABSPolicy, ArchivedOrder } from "@/context/AppDataContext";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import {
  computeProductSalesGroups,
  computeReportSummary,
  fmtRs,
  formatDateTime,
  getItemReportRows,
  getOrderFinancials,
  getOrderRevisionSummary,
  getOrderTypeBadge,
} from "./orderReport";
import { cartonsToPacks } from "./packQuantity";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildDiffHtml(order: ArchivedOrder, allOrders: ArchivedOrder[]): string {
  const rev = getOrderRevisionSummary(order, allOrders);
  if (!rev.hasRevisionDetails) {
    return `<div class="sub-box"><div class="sub-title">Revised Details</div><div>-</div></div>`;
  }

  const lines: string[] = [];
  if (rev.directionText) {
    lines.push(`<div><strong>${escapeHtml(rev.directionText)}</strong></div>`);
  }

  if (rev.diff) {
    const { removed, added, qtyChanged } = rev.diff;
    if (removed.length === 0 && added.length === 0 && qtyChanged.length === 0) {
      lines.push(`<div class="muted">No product quantity changes</div>`);
    } else {
      for (const r of removed) {
        lines.push(
          `<div class="danger">Removed: ${escapeHtml(r.productName)} - ${r.quantity} ${
            r.quantity === 1 ? "ctn" : "ctns"
          }</div>`
        );
      }
      for (const a of added) {
        lines.push(
          `<div class="success">Added: ${escapeHtml(a.productName)} - ${a.quantity} ${
            a.quantity === 1 ? "ctn" : "ctns"
          }</div>`
        );
      }
      for (const q of qtyChanged) {
        lines.push(
          `<div class="warn">Qty Changed: ${escapeHtml(q.productName)} ${q.oldQty} &rarr; ${
            q.newQty
          } ${q.newQty === 1 ? "ctn" : "ctns"}</div>`
        );
      }
    }
  } else {
    lines.push(`<div class="muted">Original order details unavailable</div>`);
  }

  return `<div class="sub-box"><div class="sub-title">Revised Details</div>${lines.join("")}</div>`;
}

function buildDeliveryHtml(order: ArchivedOrder): string {
  if (!order.deliveryCheck) {
    return `<div class="sub-box"><div class="sub-title">Delivery Details</div><div class="muted">Delivery Not Checked Yet</div></div>`;
  }

  const dc = order.deliveryCheck;
  const statusLabel = dc.status === "OK" ? "Received - OK" : "Received - With Changes";
  const rows = dc.items
    .map((i) => {
      const shortageText =
        i.shortageQty > 0
          ? `<span class="danger">Shortage: ${i.shortageQty} pack${
              i.shortageQty === 1 ? "" : "s"
            }${i.reason ? ` (${escapeHtml(i.reason)})` : ""}</span>`
          : i.excessQty > 0
            ? `<span class="warn">Excess: +${i.excessQty} pack${
                i.excessQty === 1 ? "" : "s"
              }</span>`
            : `<span class="success">OK</span>`;
      const orderedLabel = `${i.orderedQty} ctn${i.orderedQty === 1 ? "" : "s"}${
        typeof i.expectedPacks === "number"
          ? ` (${i.expectedPacks} pack${i.expectedPacks === 1 ? "" : "s"})`
          : ""
      }`;
      const receivedLabel = `${i.receivedQty} pack${i.receivedQty === 1 ? "" : "s"}`;
      return `<tr>
        <td>${escapeHtml(i.productName)}</td>
        <td class="num">${orderedLabel}</td>
        <td class="num">${receivedLabel}</td>
        <td>${shortageText}</td>
      </tr>`;
    })
    .join("");

  return `<div class="sub-box">
    <div class="sub-title">Delivery Details &middot; ${escapeHtml(statusLabel)} (${escapeHtml(
      formatDateTime(dc.checkedAt)
    )})</div>
    <table class="mini-table">
      <thead>
        <tr>
          <th>Product</th>
          <th class="num">Ordered</th>
          <th class="num">Received</th>
          <th>Status / Shortage &amp; Reason</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function buildOrderBlockHtml(
  order: ArchivedOrder,
  orderNumber: string,
  allOrders: ArchivedOrder[],
  products: Product[],
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[]
): string {
  const orderType = getOrderTypeBadge(order);
  const rev = getOrderRevisionSummary(order, allOrders);
  const deliveryStatus = order.deliveryCheck ? "Delivery Checked" : "Not Checked";
  const fin = getOrderFinancials(order);
  const itemRows = getItemReportRows(order, products, categoryDiscounts, absPolicies);

  const productsHtml = itemRows
    .map(
      (r) => `<tr>
        <td>#${escapeHtml(r.productCode)}</td>
        <td>${escapeHtml(r.productName)}</td>
        <td class="num">${escapeHtml(r.packSize)}</td>
        <td class="num">${cartonsToPacks(r.quantity, r.packSize)}</td>
        <td class="num">${r.pricePerPack !== null ? escapeHtml(fmtRs(r.pricePerPack)) : "-"}</td>
        <td class="num">${escapeHtml(r.discountLabel)}</td>
        <td class="num"><strong>${escapeHtml(fmtRs(r.netValue))}</strong></td>
      </tr>`
    )
    .join("");

  const policyText = order.absPolicyName
    ? ` <span class="muted">(${escapeHtml(order.absPolicyName)})</span>`
    : "";

  return `<div class="order-block">
    <table class="order-head-table">
      <thead>
        <tr>
          <th>Order #</th>
          <th>Date</th>
          <th>Order Type</th>
          <th>Revised Status</th>
          <th>Delivery Status</th>
          <th class="num">Final Amount</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${escapeHtml(orderNumber)}</strong></td>
          <td>${escapeHtml(formatDateTime(order.date))}</td>
          <td><span class="badge badge-${orderType.toLowerCase()}">${escapeHtml(orderType)}</span>${policyText}</td>
          <td>${escapeHtml(rev.statusLabel)}</td>
          <td>${escapeHtml(deliveryStatus)}</td>
          <td class="num"><strong>${escapeHtml(fmtRs(fin.finalAmount))}</strong></td>
        </tr>
      </tbody>
    </table>

    <table class="items-table">
      <thead>
        <tr>
          <th>Code</th>
          <th>Product</th>
          <th class="num">Pack</th>
          <th class="num">Qty (Packs)</th>
          <th class="num">Price</th>
          <th class="num">Discount</th>
          <th class="num">Net</th>
        </tr>
      </thead>
      <tbody>${productsHtml}</tbody>
    </table>

    <div class="totals-strip">
      <span><strong>Subtotal:</strong> ${escapeHtml(fmtRs(fin.grossTotal))}</span>
      <span><strong>Discount:</strong> -${escapeHtml(fmtRs(fin.baseDiscount))}</span>
      <span><strong>ABS Discount:</strong> -${escapeHtml(fmtRs(fin.absDiscount))}</span>
      <span><strong>After Discount:</strong> ${escapeHtml(fmtRs(fin.netTotal))}</span>
      <span><strong>Sales Tax:</strong> +${escapeHtml(fmtRs(fin.salesTaxAmount))}</span>
      <span><strong>Further Tax:</strong> +${escapeHtml(fmtRs(fin.furtherTaxAmount))}</span>
      <span><strong>WHT (${fin.whtRate}%):</strong> +${escapeHtml(fmtRs(fin.whtAmount))}</span>
      <span class="final-pill"><strong>Final Amount:</strong> ${escapeHtml(fmtRs(fin.finalAmount))}</span>
    </div>

    ${buildDeliveryHtml(order)}
    ${buildDiffHtml(order, allOrders)}

    <div class="sub-box">
      <div class="sub-title">SMS Text</div>
      <div class="sms-box">${escapeHtml(order.smsText || "-").replace(/\n/g, "<br/>")}</div>
    </div>
  </div>`;
}

export interface BuildReportPdfHtmlParams {
  reportTitle: string;
  dateRangeLabel: string;
  orders: ArchivedOrder[];
  allOrders: ArchivedOrder[];
  orderNumberMap: Map<string, string>;
  products: Product[];
  categoryDiscounts: Record<Category, CategoryDiscountRates>;
  absPolicies: ABSPolicy[];
}

export function buildOrderReportPdfHtml(params: BuildReportPdfHtmlParams): string {
  const {
    reportTitle,
    dateRangeLabel,
    orders,
    allOrders,
    orderNumberMap,
    products,
    categoryDiscounts,
    absPolicies,
  } = params;

  const summary = computeReportSummary(orders, products, categoryDiscounts, absPolicies);
  const productGroups = computeProductSalesGroups(
    orders,
    products,
    categoryDiscounts,
    absPolicies
  );
  const generatedOn = formatDateTime(new Date().toISOString());

  const productGroupsHtml =
    productGroups.length === 0
      ? ""
      : `<div class="summary-box">
          <div class="summary-title">Product Summary (Grouped by Product &amp; Packsize)</div>
          <table class="items-table">
            <thead>
              <tr>
                <th>Product &amp; Packsize</th>
                <th class="num">Qty (Packs)</th>
                <th class="num">Total Net</th>
              </tr>
            </thead>
            <tbody>
              ${productGroups
                .map((g) => {
                  const breakdown = g.codes
                    .map(
                      (c) =>
                        `#${escapeHtml(c.productCode)} (${c.isInactive ? "Inactive" : "Active"}): ${
                          c.totalPacks
                        } &middot; ${escapeHtml(fmtRs(c.totalNetValue))}`
                    )
                    .join("<br/>");
                  return `<tr>
                    <td><strong>${escapeHtml(g.displayTitle)}</strong><div class="muted" style="font-size:8px;margin-top:2px;">${breakdown}</div></td>
                    <td class="num"><strong>${g.totalPacks}</strong></td>
                    <td class="num"><strong>${escapeHtml(fmtRs(g.totalNetValue))}</strong></td>
                  </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>`;

  const orderBlocks =
    orders.length === 0
      ? `<div class="empty-msg">No orders match the selected filters.</div>`
      : orders
          .map((o) =>
            buildOrderBlockHtml(
              o,
              orderNumberMap.get(o.id) ?? "#---",
              allOrders,
              products,
              categoryDiscounts,
              absPolicies
            )
          )
          .join("");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Order Dost - Order Report</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 12mm 16mm 12mm;
      @bottom-left {
        content: "Order Dost - Naya Sawera Pesticides";
        font-family: Arial, Helvetica, sans-serif;
        font-size: 9px;
        color: #6b6470;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: Arial, Helvetica, sans-serif;
        font-size: 9px;
        color: #6b6470;
      }
    }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      font-size: 10px;
      color: #222222;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .doc-header {
      border-bottom: 2px solid #7A2B83;
      padding-bottom: 8px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .doc-brand {
      font-size: 16px;
      font-weight: 700;
      color: #7A2B83;
    }
    .doc-sub {
      font-size: 11px;
      font-weight: 600;
      color: #222222;
      margin-top: 2px;
    }
    .doc-meta {
      text-align: right;
      font-size: 9.5px;
      color: #555555;
      line-height: 1.45;
    }
    .summary-box {
      border: 1px solid #d5c9dc;
      background: #faf6fc;
      border-radius: 6px;
      padding: 8px 10px;
      margin-bottom: 12px;
      page-break-inside: avoid;
    }
    .summary-title {
      font-size: 10px;
      font-weight: 700;
      color: #7A2B83;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-bottom: 6px;
    }
    .summary-grid {
      width: 100%;
      border-collapse: collapse;
    }
    .summary-grid td {
      padding: 3px 6px;
      font-size: 9.5px;
      border: 1px solid #e6deeb;
      background: #ffffff;
      width: 20%;
    }
    .summary-label {
      display: block;
      font-size: 8px;
      color: #6b6470;
      text-transform: uppercase;
    }
    .summary-val {
      display: block;
      font-size: 10.5px;
      font-weight: 700;
      color: #222222;
      margin-top: 1px;
    }
    .order-block {
      border: 1px solid #d5c9dc;
      border-radius: 6px;
      padding: 8px;
      margin-bottom: 12px;
      background: #ffffff;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    .order-head-table th {
      background: #7A2B83;
      color: #ffffff;
      font-size: 8.5px;
      text-align: left;
      padding: 5px 6px;
    }
    .order-head-table td {
      background: #f5eff8;
      font-size: 9.5px;
      padding: 5px 6px;
      border-bottom: 1px solid #dcd8e0;
    }
    .items-table {
      margin-top: 6px;
    }
    .items-table th {
      background: #ede5f0;
      color: #222222;
      font-size: 8.5px;
      text-align: left;
      padding: 4px 5px;
      border: 1px solid #dcd8e0;
    }
    .items-table td {
      font-size: 9px;
      padding: 4px 5px;
      border: 1px solid #e7e2eb;
    }
    .mini-table {
      margin-top: 4px;
    }
    .mini-table th {
      background: #f2ebf5;
      font-size: 8px;
      text-align: left;
      padding: 3px 5px;
      border: 1px solid #dcd8e0;
    }
    .mini-table td {
      font-size: 8.5px;
      padding: 3px 5px;
      border: 1px solid #e7e2eb;
    }
    .num {
      text-align: right !important;
      white-space: nowrap;
    }
    .totals-strip {
      margin-top: 6px;
      padding: 5px 7px;
      background: #f8f5fa;
      border: 1px solid #dcd8e0;
      border-radius: 4px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 9px;
      align-items: center;
      page-break-inside: avoid;
    }
    .final-pill {
      color: #7A2B83;
      font-size: 10px;
      margin-left: auto;
    }
    .sub-box {
      margin-top: 6px;
      padding: 5px 7px;
      border: 1px solid #e7e2eb;
      border-radius: 4px;
      font-size: 9px;
      page-break-inside: avoid;
    }
    .sub-title {
      font-size: 8.5px;
      font-weight: 700;
      color: #6b6470;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .sms-box {
      font-family: monospace;
      font-size: 9px;
      line-height: 1.4;
      background: #fafafa;
      padding: 4px 6px;
      border-radius: 3px;
      word-break: break-word;
    }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 10px;
      font-size: 8.5px;
      font-weight: 700;
    }
    .badge-cash { background: #ede5f0; color: #7A2B83; }
    .badge-abs { background: #fef3c7; color: #92660a; }
    .badge-credit { background: #fce7f3; color: #C2185B; }
    .badge-bg { background: #dbeafe; color: #1976D2; }
    .muted { color: #6b6470; }
    .danger { color: #dc2626; font-weight: 600; }
    .success { color: #4f7942; font-weight: 600; }
    .warn { color: #b8860b; font-weight: 600; }
    .empty-msg {
      text-align: center;
      padding: 24px;
      color: #6b6470;
      border: 1px dashed #dcd8e0;
      border-radius: 6px;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div>
      <div class="doc-brand">Order Dost - Naya Sawera Pesticides</div>
      <div class="doc-sub">Report: ${escapeHtml(reportTitle)}</div>
    </div>
    <div class="doc-meta">
      <div><strong>Date Range:</strong> ${escapeHtml(dateRangeLabel)}</div>
      <div><strong>Generated On:</strong> ${escapeHtml(generatedOn)}</div>
    </div>
  </div>

  <div class="summary-box">
    <div class="summary-title">Summary</div>
    <table class="summary-grid">
      <tr>
        <td><span class="summary-label">Total Orders</span><span class="summary-val">${summary.totalOrders}</span></td>
        <td><span class="summary-label">Cash Total</span><span class="summary-val">${escapeHtml(fmtRs(summary.cashTotal))}</span></td>
        <td><span class="summary-label">ABS Total</span><span class="summary-val">${escapeHtml(fmtRs(summary.absTotal))}</span></td>
        <td><span class="summary-label">Credit Total</span><span class="summary-val">${escapeHtml(fmtRs(summary.creditTotal))}</span></td>
        <td><span class="summary-label">BG Total</span><span class="summary-val">${escapeHtml(fmtRs(summary.bgTotal))}</span></td>
      </tr>
      <tr>
        <td><span class="summary-label">Total Gross</span><span class="summary-val">${escapeHtml(fmtRs(summary.totalGross))}</span></td>
        <td><span class="summary-label">Total Discount</span><span class="summary-val">-${escapeHtml(fmtRs(summary.totalDiscount))}</span></td>
        <td><span class="summary-label">Total WHT</span><span class="summary-val">+${escapeHtml(fmtRs(summary.totalWht))}</span></td>
        <td><span class="summary-label">Total Final</span><span class="summary-val" style="color:#7A2B83;">${escapeHtml(fmtRs(summary.totalFinal))}</span></td>
        <td><span class="summary-label">Total Shortage Amount</span><span class="summary-val" style="color:#dc2626;">${escapeHtml(fmtRs(summary.totalShortageAmount))}</span></td>
      </tr>
    </table>
  </div>

  ${productGroupsHtml}

  ${orderBlocks}
</body>
</html>`;
}

export async function exportAndShareA4Pdf(html: string, fileName: string): Promise<void> {
  if (Platform.OS === "web") {
    await Print.printAsync({ html });
    return;
  }

  // A4 dimensions in points (72 dpi): 595 x 842
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
  });

  let shareUri = uri;
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (FileSystem.cacheDirectory) {
    const namedUri = `${FileSystem.cacheDirectory}${safeName}`;
    try {
      await FileSystem.copyAsync({ from: uri, to: namedUri });
      shareUri = namedUri;
    } catch {
      shareUri = uri;
    }
  }

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(shareUri, {
      mimeType: "application/pdf",
      dialogTitle: "Share or Save Order Report PDF",
      UTI: "com.adobe.pdf",
    });
  } else {
    await Print.printAsync({ html });
  }
}
