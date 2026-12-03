import type { Category, Product } from "@/constants/defaultData";
import type { ArchivedOrder } from "@/context/AppDataContext";
import { cartonsToPacks } from "@/utils/packQuantity";
import type { SortDirection, TotalPurchasesSortBy } from "@/utils/sortPreferences";
import { round2 } from "@/utils/taxRates";

export type TotalPurchasesDatePreset = "today" | "week" | "month" | "all" | "custom";
export type TotalPurchasesPaymentFilter = "All" | "Cash" | "ABS" | "Credit" | "BG";
export type TotalPurchasesCategoryFilter = "All" | Category;

export interface TotalPurchasesProductRow {
  productCode: string;
  productName: string;
  category: string;
  qty: number;
  amount: number;
}

export interface TotalPurchasesReportSummary {
  rows: TotalPurchasesProductRow[];
  totalProductsCount: number;
  grandTotalQty: number;
  grandTotalAmount: number;
  rangeLabel: { start: Date | null; end: Date | null };
}

function parseYMDLocal(iso: string): { year: number; month: number; day: number } | null {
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

function isOrderSupersededPure(order: ArchivedOrder, allOrders: ArchivedOrder[]): boolean {
  if (order.isSuperseded === true) return true;
  if (order.status === "Revised") return true;
  return allOrders.some((o) => o.revisedFromOrderId === order.id);
}

function normalizeCode(code: string): string {
  const trimmed = code.trim().toUpperCase();
  if (/^\d+$/.test(trimmed)) {
    return trimmed.replace(/^0+/, "") || "0";
  }
  return trimmed;
}

export function getOrderPaymentModeLabel(
  order: ArchivedOrder
): "Cash" | "ABS" | "Credit" | "BG" {
  if (order.paymentMode === "ABS" || (order.paymentMode === "Cash" && order.cashType === "ABS")) {
    return "ABS";
  }
  return order.paymentMode;
}

function getItemPaymentModeLabel(
  item: ArchivedOrder["items"][number],
  order: ArchivedOrder
): "Cash" | "ABS" | "Credit" | "BG" {
  if (item.paymentMode === "ABS" || item.cashType === "ABS") return "ABS";
  if (item.paymentMode === "Cash" || item.paymentMode === "Credit" || item.paymentMode === "BG") {
    return item.paymentMode;
  }
  return getOrderPaymentModeLabel(order);
}

export function resolveDateBounds(
  preset: TotalPurchasesDatePreset,
  customStartDate: string,
  customEndDate: string,
  referenceDate: Date = new Date()
): { start: Date | null; end: Date | null } {
  if (preset === "all") {
    return { start: null, end: null };
  }
  const endOfToday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    23,
    59,
    59,
    999
  );
  if (preset === "today") {
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      0,
      0,
      0,
      0
    );
    return { start, end: endOfToday };
  }
  if (preset === "week") {
    const dayOfWeek = (referenceDate.getDay() + 6) % 7;
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - dayOfWeek,
      0,
      0,
      0,
      0
    );
    return { start, end: endOfToday };
  }
  if (preset === "month") {
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      1,
      0,
      0,
      0,
      0
    );
    return { start, end: endOfToday };
  }

  const parsedStart = parseYMDLocal(customStartDate);
  const parsedEnd = parseYMDLocal(customEndDate);
  const start = parsedStart
    ? new Date(parsedStart.year, parsedStart.month, parsedStart.day, 0, 0, 0, 0)
    : new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth(),
        referenceDate.getDate(),
        0,
        0,
        0,
        0
      );
  const end = parsedEnd
    ? new Date(parsedEnd.year, parsedEnd.month, parsedEnd.day, 23, 59, 59, 999)
    : endOfToday;
  return start <= end ? { start, end } : { start: end, end: start };
}

/**
 * Aggregates purchases by product (Qty & Amount) for the selected period, payment mode,
 * category, and product search query, sorted by Amount / Qty / Product Name.
 */
export function buildTotalPurchasesReport(params: {
  orders: ArchivedOrder[];
  products?: Product[];
  datePreset: TotalPurchasesDatePreset;
  customStartDate: string;
  customEndDate: string;
  paymentFilter: TotalPurchasesPaymentFilter;
  categoryFilter?: TotalPurchasesCategoryFilter;
  searchQuery?: string;
  sortBy?: TotalPurchasesSortBy;
  sortOrder?: SortDirection;
  referenceDate?: Date;
}): TotalPurchasesReportSummary {
  const referenceDate = params.referenceDate ?? new Date();
  const { start, end } = resolveDateBounds(
    params.datePreset,
    params.customStartDate,
    params.customEndDate,
    referenceDate
  );

  const catalogByCode = new Map<string, Product>();
  for (const p of params.products ?? []) {
    catalogByCode.set(normalizeCode(p.code), p);
  }

  const categoryFilter = params.categoryFilter ?? "All";
  const searchNorm = (params.searchQuery ?? "").trim().toLowerCase();
  const productMap = new Map<string, TotalPurchasesProductRow>();

  for (const order of params.orders) {
    if (isOrderSupersededPure(order, params.orders)) continue;

    if (start && end) {
      const orderDate = new Date(order.date);
      if (isNaN(orderDate.getTime()) || orderDate < start || orderDate > end) {
        continue;
      }
    }

    const orderNetRatio = order.grossTotal > 0 ? order.netTotal / order.grossTotal : 1;
    const itemBaseAmounts = order.items.map((it) =>
      it.pricePerPack !== undefined ? it.netValue : it.netValue * orderNetRatio
    );
    const itemsNetSum = itemBaseAmounts.reduce((sum, v) => sum + v, 0);

    for (let idx = 0; idx < order.items.length; idx++) {
      const item = order.items[idx];
      if (params.paymentFilter !== "All") {
        const mode = getItemPaymentModeLabel(item, order);
        if (mode !== params.paymentFilter) continue;
      }

      const normCode = normalizeCode(item.productCode || "");
      const catalogMatch = normCode ? catalogByCode.get(normCode) : undefined;
      const productName = (catalogMatch?.name ?? item.productName).trim();
      const category = item.category ?? catalogMatch?.category ?? "";

      if (categoryFilter !== "All" && category !== categoryFilter) {
        continue;
      }

      if (
        searchNorm &&
        !productName.toLowerCase().includes(searchNorm) &&
        !(item.productCode || "").toLowerCase().includes(searchNorm)
      ) {
        continue;
      }

      const baseItemNet = itemBaseAmounts[idx];
      let itemAmount: number;
      if (item.finalValue !== undefined) {
        itemAmount = item.finalValue;
      } else if (order.finalAmount !== undefined && itemsNetSum > 0) {
        itemAmount = round2((baseItemNet / itemsNetSum) * order.finalAmount);
      } else {
        itemAmount = baseItemNet;
      }
      const itemQtyPacks = cartonsToPacks(
        item.quantity,
        catalogMatch?.packSize ?? item.packSize
      );
      const key = normCode || productName.toLowerCase();

      const existing = productMap.get(key);
      if (existing) {
        existing.qty += itemQtyPacks;
        existing.amount = round2(existing.amount + itemAmount);
      } else {
        productMap.set(key, {
          productCode: item.productCode,
          productName,
          category,
          qty: itemQtyPacks,
          amount: round2(itemAmount),
        });
      }
    }
  }

  const sortBy: TotalPurchasesSortBy = params.sortBy ?? "amount";
  const sortOrder: SortDirection = params.sortOrder ?? "desc";
  const sign = sortOrder === "desc" ? -1 : 1;

  const rows = Array.from(productMap.values()).sort((a, b) => {
    if (sortBy === "product") {
      const cmp = a.productName.localeCompare(b.productName) * sign;
      if (cmp !== 0) return cmp;
      return b.amount - a.amount;
    }
    if (sortBy === "qty") {
      if (a.qty !== b.qty) return (a.qty - b.qty) * sign;
      if (Math.abs(a.amount - b.amount) > 0.01) return (a.amount - b.amount) * sign;
      return a.productName.localeCompare(b.productName);
    }
    if (Math.abs(a.amount - b.amount) > 0.01) {
      return (a.amount - b.amount) * sign;
    }
    if (a.qty !== b.qty) return (a.qty - b.qty) * sign;
    return a.productName.localeCompare(b.productName);
  });

  let grandTotalQty = 0;
  let grandTotalAmount = 0;
  for (const r of rows) {
    grandTotalQty += r.qty;
    grandTotalAmount += r.amount;
  }

  return {
    rows,
    totalProductsCount: rows.length,
    grandTotalQty,
    grandTotalAmount,
    rangeLabel: { start, end },
  };
}
