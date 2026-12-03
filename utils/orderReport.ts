import { Category, CategoryDiscountRates, Product } from "@/constants/defaultData";
import { ABSPolicy, ArchivedOrder } from "@/context/AppDataContext";
import { DEFAULT_WHT_RATE } from "@/context/OrderContext";
import { cartonsToPacks } from "@/utils/packQuantity";
import { buildGroupKey, normalizeCode } from "@/utils/priceListPdf";
import { round2 } from "@/utils/taxRates";

export type ReportDatePreset = "today" | "week" | "month" | "custom";
export type ReportTypeFilter = "All" | "Cash" | "ABS" | "Credit" | "BG";
export type OrderTypeBadge = "ABS" | "CASH" | "CREDIT" | "BG";

export const REPORT_MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const REPORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toYMD(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function getTodayYMD(): string {
  const now = new Date();
  return toYMD(now.getFullYear(), now.getMonth(), now.getDate());
}

export function parseYMD(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function formatShortDate(iso: string): string {
  if (!iso) return "";
  const parsed = parseYMD(iso);
  const d = parsed ? new Date(parsed.year, parsed.month, parsed.day) : new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtRs(n: number): string {
  const clean = round2(n);
  const isWhole = Math.abs(clean - Math.round(clean)) < 0.005;
  return `Rs ${clean.toLocaleString("en-PK", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getReportDateRange(
  preset: ReportDatePreset,
  customStart: string,
  customEnd: string
): { start: Date; end: Date } {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { start, end: endOfToday };
  }
  if (preset === "week") {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek, 0, 0, 0, 0);
    return { start, end: endOfToday };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { start, end: endOfToday };
  }

  const parsedStart = parseYMD(customStart);
  const parsedEnd = parseYMD(customEnd);
  const start = parsedStart
    ? new Date(parsedStart.year, parsedStart.month, parsedStart.day, 0, 0, 0, 0)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = parsedEnd
    ? new Date(parsedEnd.year, parsedEnd.month, parsedEnd.day, 23, 59, 59, 999)
    : endOfToday;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function isOrderInRange(iso: string, start: Date, end: Date): boolean {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return d >= start && d <= end;
}

/**
 * Assigns stable sequential order numbers (#001 = oldest order) across all archived orders.
 */
export function buildOrderNumberMap(orders: ArchivedOrder[]): Map<string, string> {
  const indexed = orders.map((order, idx) => ({
    id: order.id,
    time: new Date(order.date).getTime() || 0,
    reverseIdx: orders.length - idx,
  }));

  indexed.sort((a, b) => {
    if (a.time !== b.time) return a.time - b.time;
    return a.reverseIdx - b.reverseIdx;
  });

  const map = new Map<string, string>();
  indexed.forEach((entry, i) => {
    map.set(entry.id, `#${String(i + 1).padStart(3, "0")}`);
  });
  return map;
}

export function getOrderTypeBadge(order: ArchivedOrder): OrderTypeBadge {
  if (order.paymentMode === "ABS") return "ABS";
  if (order.paymentMode === "BG") return "BG";
  if (order.paymentMode === "Credit") return "CREDIT";
  return "CASH";
}

export function getOrderTypeColor(typeBadge: OrderTypeBadge, primaryColor: string): string {
  if (typeBadge === "BG") return "#1976D2";
  if (typeBadge === "CREDIT") return "#C2185B";
  if (typeBadge === "ABS") return "#b8860b";
  return primaryColor;
}

export interface OrderFinancials {
  grossTotal: number;
  baseDiscount: number;
  absDiscount: number;
  totalDiscount: number;
  netTotal: number;
  salesTaxRate: number;
  furtherTaxRate: number;
  salesTaxAmount: number;
  furtherTaxAmount: number;
  whtRate: number;
  whtAmount: number;
  finalAmount: number;
}

export function getOrderFinancials(order: ArchivedOrder): OrderFinancials {
  const salesTaxRate = order.salesTaxRate ?? 0;
  const furtherTaxRate = order.furtherTaxRate ?? 0;
  const salesTaxAmount = order.salesTaxAmount ?? 0;
  const furtherTaxAmount = order.furtherTaxAmount ?? 0;
  const whtRate = order.whtRate ?? DEFAULT_WHT_RATE;
  const whtAmount =
    order.whtAmount !== undefined
      ? order.whtAmount
      : round2(((order.netTotal + salesTaxAmount + furtherTaxAmount) * whtRate) / 100);
  const finalAmount =
    order.finalAmount !== undefined
      ? order.finalAmount
      : round2(order.netTotal + salesTaxAmount + furtherTaxAmount + whtAmount);

  let absDiscount = 0;
  let hasPerItemRates = false;

  for (const item of order.items) {
    if (item.pricePerPack !== undefined && item.absDiscountPercent !== undefined) {
      hasPerItemRates = true;
      const itemGross = item.pricePerPack * (Number(item.packSize) || 1) * item.quantity;
      absDiscount += (itemGross * item.absDiscountPercent) / 100;
    }
  }

  const baseDiscount = hasPerItemRates
    ? Math.max(0, order.totalDiscount - absDiscount)
    : order.totalDiscount;

  return {
    grossTotal: order.grossTotal,
    baseDiscount,
    absDiscount,
    totalDiscount: order.totalDiscount,
    netTotal: order.netTotal,
    salesTaxRate,
    furtherTaxRate,
    salesTaxAmount,
    furtherTaxAmount,
    whtRate,
    whtAmount,
    finalAmount,
  };
}

export interface ItemReportRow {
  productCode: string;
  productName: string;
  packSize: string;
  quantity: number;
  pricePerPack: number | null;
  discountLabel: string;
  absPolicyName: string | null;
  netValue: number;
}

export function getItemReportRows(
  order: ArchivedOrder,
  products: Product[],
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[]
): ItemReportRow[] {
  const orderNetRatio = order.grossTotal > 0 ? order.netTotal / order.grossTotal : 1;

  return order.items.map((item) => {
    const catalogProduct = products.find((p) => p.code === item.productCode);
    const packSize = item.packSize ?? catalogProduct?.packSize ?? "-";

    // New orders save pricePerPack, categoryDiscountPercent, absDiscountPercent, and true discounted netValue
    if (item.pricePerPack !== undefined) {
      const basePct = item.categoryDiscountPercent ?? 0;
      const absPct = item.absDiscountPercent ?? 0;
      const discountLabel =
        absPct > 0
          ? `${basePct}% + ${absPct}% ABS`
          : `${basePct}%`;

      return {
        productCode: item.productCode,
        productName: item.productName,
        packSize,
        quantity: item.quantity,
        pricePerPack: item.pricePerPack,
        discountLabel,
        absPolicyName: item.absPolicyName ?? null,
        netValue: item.netValue,
      };
    }

    // Legacy orders: item.netValue stored gross list value; compute display values without mutating stored data
    const packNum = Number(packSize) || 1;
    const rawPerCarton =
      item.quantity > 0
        ? item.netValue / item.quantity
        : catalogProduct
          ? catalogProduct.pricePerPack * packNum
          : 0;
    const derivedPricePerPack =
      catalogProduct?.pricePerPack ?? (packNum > 0 ? Math.round(rawPerCarton / packNum) : null);

    let netValue: number;
    let discountLabel = "-";

    if (catalogProduct) {
      const baseRates = categoryDiscounts[catalogProduct.category] ?? { Cash: 0, BG: 0, Credit: 0 };
      const baseMode = order.paymentMode === "ABS" ? "Cash" : order.paymentMode;
      const baseRate = baseRates[baseMode];
      const absPolicyId =
        order.paymentMode === "Cash" || order.paymentMode === "ABS"
          ? item.absPolicyId ?? order.absPolicyId
          : null;
      const policy = absPolicyId ? absPolicies.find((p) => p.id === absPolicyId) : undefined;
      const extraRate = policy?.extraDiscountPercent ?? 0;
      netValue = rawPerCarton * item.quantity * (1 - (baseRate + extraRate) / 100);
      discountLabel = extraRate > 0 ? `${baseRate}% + ${extraRate}% ABS` : `${baseRate}%`;
    } else {
      netValue = item.netValue * orderNetRatio;
      const impliedPct = Math.round((1 - orderNetRatio) * 100);
      if (impliedPct > 0) discountLabel = `${impliedPct}%`;
    }

    return {
      productCode: item.productCode,
      productName: item.productName,
      packSize,
      quantity: item.quantity,
      pricePerPack: derivedPricePerPack,
      discountLabel,
      absPolicyName: item.absPolicyName ?? null,
      netValue,
    };
  });
}

export interface RevisionDiff {
  removed: { productName: string; quantity: number }[];
  added: { productName: string; quantity: number }[];
  qtyChanged: { productName: string; oldQty: number; newQty: number }[];
}

export function computeRevisionDiff(orig: ArchivedOrder, revised: ArchivedOrder): RevisionDiff {
  const origMap = new Map(orig.items.map((i) => [i.productCode, i]));
  const revMap = new Map(revised.items.map((i) => [i.productCode, i]));

  const removed: RevisionDiff["removed"] = [];
  const added: RevisionDiff["added"] = [];
  const qtyChanged: RevisionDiff["qtyChanged"] = [];

  for (const origItem of orig.items) {
    const revItem = revMap.get(origItem.productCode);
    if (!revItem) {
      removed.push({ productName: origItem.productName, quantity: origItem.quantity });
    } else if (origItem.quantity !== revItem.quantity) {
      qtyChanged.push({
        productName: revItem.productName,
        oldQty: origItem.quantity,
        newQty: revItem.quantity,
      });
    }
  }

  for (const revItem of revised.items) {
    if (!origMap.has(revItem.productCode)) {
      added.push({ productName: revItem.productName, quantity: revItem.quantity });
    }
  }

  return { removed, added, qtyChanged };
}

export interface OrderRevisionSummary {
  /** True ONLY when this order has been superseded by a newer revised order ("Revised"). */
  isRevised: boolean;
  /** True when this order is part of a revision chain (either older or latest revised order). */
  hasRevisionDetails: boolean;
  statusLabel: "Revised" | "Confirmed";
  revisedDateLabel: string | null;
  directionText: string | null;
  diff: RevisionDiff | null;
}

export function getOrderRevisionSummary(
  order: ArchivedOrder,
  allOrders: ArchivedOrder[]
): OrderRevisionSummary {
  const newer = allOrders.find((o) => o.revisedFromOrderId === order.id);
  const isSuperseded = order.status === "Revised" || Boolean(newer);

  // Older version(s) in the chain -> Status = "Revised"
  if (isSuperseded) {
    return {
      isRevised: true,
      hasRevisionDetails: true,
      statusLabel: "Revised",
      revisedDateLabel: newer ? formatDateTime(newer.date) : null,
      directionText: newer
        ? `Superseded by Revised Order on ${formatDateTime(newer.date)}`
        : "Revised - See New Order",
      diff: newer ? computeRevisionDiff(order, newer) : null,
    };
  }

  // Latest version in a revised chain -> Status = "Confirmed" (with revision diff details)
  if (order.revisedFromOrderId || order.revisedFromDate) {
    const orig = order.revisedFromOrderId
      ? allOrders.find((o) => o.id === order.revisedFromOrderId)
      : undefined;
    const dateStr = order.revisedFromDate ?? orig?.date ?? null;
    return {
      isRevised: false,
      hasRevisionDetails: true,
      statusLabel: "Confirmed",
      revisedDateLabel: dateStr ? formatDateTime(dateStr) : null,
      directionText: dateStr
        ? `Updated From Order Date: ${formatDateTime(dateStr)}`
        : "Updated Order",
      diff: orig ? computeRevisionDiff(orig, order) : null,
    };
  }

  // Standalone order never revised -> Status = "Confirmed"
  return {
    isRevised: false,
    hasRevisionDetails: false,
    statusLabel: "Confirmed",
    revisedDateLabel: null,
    directionText: null,
    diff: null,
  };
}

export function getOrderShortageAmount(
  order: ArchivedOrder,
  products: Product[],
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[]
): number {
  if (!order.deliveryCheck) return 0;
  const itemRows = getItemReportRows(order, products, categoryDiscounts, absPolicies);
  let shortageAmount = 0;

  for (const dItem of order.deliveryCheck.items) {
    if (dItem.shortageQty <= 0) continue;
    const row = itemRows.find((r) => r.productCode === dItem.productCode);
    const archivedItem = order.items.find((i) => i.productCode === dItem.productCode);
    const qty = archivedItem?.quantity ?? dItem.orderedQty;
    const netPerCarton = row && qty > 0 ? row.netValue / qty : 0;
    shortageAmount += netPerCarton * dItem.shortageQty;
  }

  return shortageAmount;
}

export interface ReportSummaryTotals {
  totalOrders: number;
  cashTotal: number;
  absTotal: number;
  creditTotal: number;
  bgTotal: number;
  totalGross: number;
  totalDiscount: number;
  totalSalesTax: number;
  totalFurtherTax: number;
  totalWht: number;
  totalFinal: number;
  totalShortageAmount: number;
}

export function computeReportSummary(
  orders: ArchivedOrder[],
  products: Product[],
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[]
): ReportSummaryTotals {
  let cashTotal = 0;
  let absTotal = 0;
  let creditTotal = 0;
  let bgTotal = 0;
  let totalGross = 0;
  let totalDiscount = 0;
  let totalSalesTax = 0;
  let totalFurtherTax = 0;
  let totalWht = 0;
  let totalFinal = 0;
  let totalShortageAmount = 0;

  for (const order of orders) {
    const fin = getOrderFinancials(order);
    const type = getOrderTypeBadge(order);

    if (type === "CASH") cashTotal += fin.finalAmount;
    else if (type === "ABS") absTotal += fin.finalAmount;
    else if (type === "CREDIT") creditTotal += fin.finalAmount;
    else if (type === "BG") bgTotal += fin.finalAmount;

    totalGross += fin.grossTotal;
    totalDiscount += fin.totalDiscount;
    totalSalesTax += fin.salesTaxAmount;
    totalFurtherTax += fin.furtherTaxAmount;
    totalWht += fin.whtAmount;
    totalFinal += fin.finalAmount;
    totalShortageAmount += getOrderShortageAmount(order, products, categoryDiscounts, absPolicies);
  }

  return {
    totalOrders: orders.length,
    cashTotal,
    absTotal,
    creditTotal,
    bgTotal,
    totalGross,
    totalDiscount,
    totalSalesTax,
    totalFurtherTax,
    totalWht,
    totalFinal,
    totalShortageAmount,
  };
}

export interface ProductCodeBreakdown {
  productCode: string;
  productName: string;
  isInactive: boolean;
  totalCtns: number;
  totalPacks: number;
  totalNetValue: number;
}

export interface ProductSalesGroup {
  groupKey: string;
  displayTitle: string;
  totalCtns: number;
  totalPacks: number;
  totalNetValue: number;
  orderCount: number;
  codes: ProductCodeBreakdown[];
}

export function resolveProductGroupDescriptor(
  productCode: string,
  fallbackName: string,
  products: Product[]
): {
  groupKey: string;
  displayTitle: string;
  isInactive: boolean;
} {
  const normCode = normalizeCode(productCode);
  const catalogProduct = products.find((p) => normalizeCode(p.code) === normCode);
  if (catalogProduct) {
    const baseName =
      (catalogProduct.baseName && catalogProduct.baseName.trim()) || catalogProduct.name;
    const unitSize = (catalogProduct.unitSize && catalogProduct.unitSize.trim()) || "";
    return {
      groupKey: buildGroupKey(baseName, unitSize),
      displayTitle: unitSize ? `${baseName} - ${unitSize}` : baseName,
      isInactive: Boolean(catalogProduct.archived),
    };
  }
  return {
    groupKey: buildGroupKey(fallbackName, ""),
    displayTitle: fallbackName,
    isInactive: true,
  };
}

export function computeProductSalesGroups(
  orders: ArchivedOrder[],
  products: Product[],
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[]
): ProductSalesGroup[] {
  const groupMap = new Map<
    string,
    {
      groupKey: string;
      displayTitle: string;
      totalCtns: number;
      totalPacks: number;
      totalNetValue: number;
      orderIds: Set<string>;
      codeMap: Map<string, ProductCodeBreakdown>;
    }
  >();

  for (const order of orders) {
    const rows = getItemReportRows(order, products, categoryDiscounts, absPolicies);
    for (const row of rows) {
      const rowPacks = cartonsToPacks(row.quantity, row.packSize);
      const desc = resolveProductGroupDescriptor(row.productCode, row.productName, products);
      let group = groupMap.get(desc.groupKey);
      if (!group) {
        group = {
          groupKey: desc.groupKey,
          displayTitle: desc.displayTitle,
          totalCtns: 0,
          totalPacks: 0,
          totalNetValue: 0,
          orderIds: new Set<string>(),
          codeMap: new Map<string, ProductCodeBreakdown>(),
        };
        groupMap.set(desc.groupKey, group);
      }

      group.totalCtns += row.quantity;
      group.totalPacks += rowPacks;
      group.totalNetValue += row.netValue;
      group.orderIds.add(order.id);

      const codeKey = normalizeCode(row.productCode);
      const existingCode = group.codeMap.get(codeKey);
      if (existingCode) {
        existingCode.totalCtns += row.quantity;
        existingCode.totalPacks += rowPacks;
        existingCode.totalNetValue += row.netValue;
      } else {
        group.codeMap.set(codeKey, {
          productCode: row.productCode,
          productName: row.productName,
          isInactive: desc.isInactive,
          totalCtns: row.quantity,
          totalPacks: rowPacks,
          totalNetValue: row.netValue,
        });
      }
    }
  }

  return Array.from(groupMap.values())
    .map((g) => ({
      groupKey: g.groupKey,
      displayTitle: g.displayTitle,
      totalCtns: g.totalCtns,
      totalPacks: g.totalPacks,
      totalNetValue: g.totalNetValue,
      orderCount: g.orderIds.size,
      codes: Array.from(g.codeMap.values()).sort((a, b) =>
        a.productCode.localeCompare(b.productCode)
      ),
    }))
    .sort((a, b) => {
      if (Math.abs(b.totalNetValue - a.totalNetValue) > 0.01) {
        return b.totalNetValue - a.totalNetValue;
      }
      return a.displayTitle.localeCompare(b.displayTitle);
    });
}
