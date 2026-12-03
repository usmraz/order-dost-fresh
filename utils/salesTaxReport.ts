import type { Product } from "@/constants/defaultData";
import type { ArchivedOrder } from "@/context/AppDataContext";
import { round2 } from "@/utils/taxRates";

export interface SalesTaxProductRow {
  productCode: string;
  productName: string;
  afterDiscount: number;
  salesTax: number;
  furtherTax: number;
  wht: number;
  final: number;
}

export interface SalesTaxReportSummary {
  rows: SalesTaxProductRow[];
  orderCount: number;
  productCount: number;
  totalAfterDiscount: number;
  totalSalesTax: number;
  totalFurtherTax: number;
  totalWht: number;
  totalFinal: number;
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

export function buildSalesTaxReport(params: {
  orders: ArchivedOrder[];
  products?: Product[];
  year: number;
  month: number;
}): SalesTaxReportSummary {
  const catalogByCode = new Map<string, Product>();
  for (const p of params.products ?? []) {
    const norm = normalizeCode(p.code);
    if (norm) catalogByCode.set(norm, p);
  }

  const rowMap = new Map<string, SalesTaxProductRow>();
  let orderCount = 0;

  for (const order of params.orders) {
    if (isOrderSupersededPure(order, params.orders)) continue;
    const d = new Date(order.date);
    if (isNaN(d.getTime())) continue;
    if (d.getFullYear() !== params.year || d.getMonth() !== params.month) {
      continue;
    }

    orderCount += 1;
    const orderNetRatio = order.grossTotal > 0 ? order.netTotal / order.grossTotal : 1;
    const baseNets = order.items.map((it) =>
      it.pricePerPack !== undefined ? it.netValue : it.netValue * orderNetRatio
    );
    const itemsNetSum = baseNets.reduce((sum, v) => sum + v, 0);

    for (let idx = 0; idx < order.items.length; idx++) {
      const item = order.items[idx];
      const normCode = normalizeCode(item.productCode || "");
      const catalogMatch = normCode ? catalogByCode.get(normCode) : undefined;
      const productName = (catalogMatch?.name ?? item.productName).trim();

      const afterDiscount = round2(baseNets[idx]);
      const salesTax = round2(item.salesTaxAmount ?? 0);
      const furtherTax = round2(item.furtherTaxAmount ?? 0);

      let wht = 0;
      if (item.whtAmount !== undefined) {
        wht = round2(item.whtAmount);
      } else if (order.whtAmount !== undefined && itemsNetSum > 0) {
        wht = round2((baseNets[idx] / itemsNetSum) * order.whtAmount);
      }

      const final =
        item.finalValue !== undefined
          ? round2(item.finalValue)
          : order.finalAmount !== undefined &&
              order.salesTaxAmount === undefined &&
              order.furtherTaxAmount === undefined &&
              itemsNetSum > 0
            ? round2((baseNets[idx] / itemsNetSum) * order.finalAmount)
            : round2(afterDiscount + salesTax + furtherTax + wht);

      const key = normCode || productName.toLowerCase();
      const existing = rowMap.get(key);
      if (existing) {
        existing.afterDiscount = round2(existing.afterDiscount + afterDiscount);
        existing.salesTax = round2(existing.salesTax + salesTax);
        existing.furtherTax = round2(existing.furtherTax + furtherTax);
        existing.wht = round2(existing.wht + wht);
        existing.final = round2(existing.final + final);
      } else {
        rowMap.set(key, {
          productCode: item.productCode,
          productName,
          afterDiscount,
          salesTax,
          furtherTax,
          wht,
          final,
        });
      }
    }
  }

  const rows = Array.from(rowMap.values()).sort((a, b) => {
    if (Math.abs(b.final - a.final) > 0.01) return b.final - a.final;
    return a.productName.localeCompare(b.productName);
  });

  let totalAfterDiscount = 0;
  let totalSalesTax = 0;
  let totalFurtherTax = 0;
  let totalWht = 0;
  let totalFinal = 0;

  for (const row of rows) {
    totalAfterDiscount = round2(totalAfterDiscount + row.afterDiscount);
    totalSalesTax = round2(totalSalesTax + row.salesTax);
    totalFurtherTax = round2(totalFurtherTax + row.furtherTax);
    totalWht = round2(totalWht + row.wht);
    totalFinal = round2(totalFinal + row.final);
  }

  return {
    rows,
    orderCount,
    productCount: rows.length,
    totalAfterDiscount,
    totalSalesTax,
    totalFurtherTax,
    totalWht,
    totalFinal,
  };
}
