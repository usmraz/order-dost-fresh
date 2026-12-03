import type { ArchivedOrder } from "@/context/AppDataContext";

export type TargetInputMode = "monthly" | "annual_split";

export const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export interface YearlySalesTarget {
  year: number;
  inputMode: TargetInputMode;
  annualInputTotal: number;
  monthlyTargets: number[];
  productTargets: Record<string, number>;
  categoryTargets: Record<string, number>;
  updatedAt: string;
}

export type SalesTargetsByYear = Record<string, YearlySalesTarget>;

export interface TargetAchievementMonthRow {
  monthIndex: number;
  monthName: string;
  target: number;
  achieved: number;
  remaining: number;
  percentAchieved: number | null;
  barPercent: number;
}

export interface TargetAchievementReport {
  year: number;
  hasTarget: boolean;
  rows: TargetAchievementMonthRow[];
  totalYear: {
    target: number;
    achieved: number;
    remaining: number;
    percentAchieved: number | null;
    barPercent: number;
  };
}

export interface HomeTargetProgress {
  year: number;
  monthIndex: number;
  hasYearTarget: boolean;
  hasMonthTarget: boolean;
  monthTarget: number;
  monthAchieved: number;
  monthRemaining: number;
  monthPercent: number | null;
  monthBarPercent: number;
  yearTarget: number;
  yearAchieved: number;
  yearRemaining: number;
  yearPercent: number | null;
  yearBarPercent: number;
}

function sanitizeAmount(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

function isOrderSupersededPure(order: ArchivedOrder, allOrders: ArchivedOrder[]): boolean {
  if (order.isSuperseded === true) return true;
  if (order.status === "Revised") return true;
  return allOrders.some((o) => o.revisedFromOrderId === order.id);
}

export function normalizeMonthlyTargets(input?: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < 12; i++) {
    out.push(sanitizeAmount(input?.[i]));
  }
  return out;
}

/**
 * Splits an annual Rs target evenly into 12 integer monthly targets whose sum equals annualTotal.
 */
export function splitAnnualTargetEqually(annualTotal: number): number[] {
  const cleanTotal = sanitizeAmount(annualTotal);
  const base = Math.floor(cleanTotal / 12);
  const remainder = cleanTotal - base * 12;
  const result: number[] = [];
  for (let i = 0; i < 12; i++) {
    result.push(i < remainder ? base + 1 : base);
  }
  return result;
}

export function sanitizeTargetMap(raw?: Record<string, number>): Record<string, number> {
  const clean: Record<string, number> = {};
  if (!raw || typeof raw !== "object") return clean;
  for (const [key, val] of Object.entries(raw)) {
    const amt = sanitizeAmount(val);
    if (amt > 0) clean[key] = amt;
  }
  return clean;
}

export function createYearlyTarget(params: {
  year: number;
  inputMode: TargetInputMode;
  annualInputTotal?: number;
  monthlyTargets?: number[];
  productTargets?: Record<string, number>;
  categoryTargets?: Record<string, number>;
}): YearlySalesTarget {
  const months = normalizeMonthlyTargets(params.monthlyTargets);
  const monthSum = months.reduce((sum, v) => sum + v, 0);
  const annualInputTotal =
    params.annualInputTotal !== undefined
      ? sanitizeAmount(params.annualInputTotal)
      : monthSum;

  return {
    year: params.year,
    inputMode: params.inputMode,
    annualInputTotal,
    monthlyTargets: months,
    productTargets: sanitizeTargetMap(params.productTargets),
    categoryTargets: sanitizeTargetMap(params.categoryTargets),
    updatedAt: new Date().toISOString(),
  };
}

export function upsertYearlyTarget(
  existing: SalesTargetsByYear,
  target: YearlySalesTarget
): SalesTargetsByYear {
  return {
    ...existing,
    [String(target.year)]: target,
  };
}

export function getYearlyTotalTarget(target?: YearlySalesTarget | null): number {
  if (!target) return 0;
  return normalizeMonthlyTargets(target.monthlyTargets).reduce((sum, v) => sum + v, 0);
}

/**
 * Computes actual monthly purchase totals (0..11) including Sales Tax, Further Tax & added WHT.
 */
export function computeMonthlyActualPurchases(
  orders: ArchivedOrder[],
  year: number
): number[] {
  const monthly = new Array<number>(12).fill(0);
  for (const o of orders) {
    if (isOrderSupersededPure(o, orders)) continue;
    const d = new Date(o.date);
    if (isNaN(d.getTime())) continue;
    if (d.getFullYear() === year) {
      const orderTotal =
        o.finalAmount !== undefined
          ? o.finalAmount
          : o.netTotal +
            (o.salesTaxAmount ?? 0) +
            (o.furtherTaxAmount ?? 0) +
            (o.whtAmount ?? 0);
      monthly[d.getMonth()] += orderTotal;
    }
  }
  return monthly;
}

function computeProgressMetrics(target: number, achieved: number): {
  remaining: number;
  percentAchieved: number | null;
  barPercent: number;
} {
  const cleanTarget = Math.max(0, target);
  const cleanAchieved = Math.max(0, achieved);
  const remaining = Math.max(0, cleanTarget - cleanAchieved);
  if (cleanTarget <= 0) {
    return {
      remaining: 0,
      percentAchieved: null,
      barPercent: 0,
    };
  }
  const rawPct = Math.round((cleanAchieved / cleanTarget) * 100);
  return {
    remaining,
    percentAchieved: rawPct,
    barPercent: Math.min(100, Math.max(0, (cleanAchieved / cleanTarget) * 100)),
  };
}

export function buildTargetAchievementReport(
  orders: ArchivedOrder[],
  yearTarget: YearlySalesTarget | undefined | null,
  year: number
): TargetAchievementReport {
  const monthlyTargets = normalizeMonthlyTargets(yearTarget?.monthlyTargets);
  const monthlyAchieved = computeMonthlyActualPurchases(orders, year);

  let totalTarget = 0;
  let totalAchieved = 0;

  const rows: TargetAchievementMonthRow[] = MONTH_LABELS.map((monthName, idx) => {
    const target = monthlyTargets[idx];
    const achieved = monthlyAchieved[idx];
    totalTarget += target;
    totalAchieved += achieved;
    const { remaining, percentAchieved, barPercent } = computeProgressMetrics(
      target,
      achieved
    );
    return {
      monthIndex: idx,
      monthName,
      target,
      achieved,
      remaining,
      percentAchieved,
      barPercent,
    };
  });

  const yearMetrics = computeProgressMetrics(totalTarget, totalAchieved);

  return {
    year,
    hasTarget: totalTarget > 0,
    rows,
    totalYear: {
      target: totalTarget,
      achieved: totalAchieved,
      remaining: yearMetrics.remaining,
      percentAchieved: yearMetrics.percentAchieved,
      barPercent: yearMetrics.barPercent,
    },
  };
}

export function getHomeTargetProgress(
  orders: ArchivedOrder[],
  targetsByYear: SalesTargetsByYear,
  referenceDate: Date = new Date()
): HomeTargetProgress {
  const year = referenceDate.getFullYear();
  const monthIndex = referenceDate.getMonth();
  const yearRecord = targetsByYear[String(year)];
  const report = buildTargetAchievementReport(orders, yearRecord, year);
  const monthRow = report.rows[monthIndex];

  return {
    year,
    monthIndex,
    hasYearTarget: report.totalYear.target > 0,
    hasMonthTarget: monthRow.target > 0,
    monthTarget: monthRow.target,
    monthAchieved: monthRow.achieved,
    monthRemaining: monthRow.remaining,
    monthPercent: monthRow.percentAchieved,
    monthBarPercent: monthRow.barPercent,
    yearTarget: report.totalYear.target,
    yearAchieved: report.totalYear.achieved,
    yearRemaining: report.totalYear.remaining,
    yearPercent: report.totalYear.percentAchieved,
    yearBarPercent: report.totalYear.barPercent,
  };
}

export function parseStoredSalesTargets(rawJson: string | null): SalesTargetsByYear {
  if (!rawJson) return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object") return {};
    const out: SalesTargetsByYear = {};
    for (const [yearKey, val] of Object.entries(parsed)) {
      if (!val || typeof val !== "object") continue;
      const v = val as Partial<YearlySalesTarget>;
      const yearNum = Number(v.year ?? yearKey);
      if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) continue;
      out[String(yearNum)] = createYearlyTarget({
        year: yearNum,
        inputMode: v.inputMode === "annual_split" ? "annual_split" : "monthly",
        annualInputTotal: v.annualInputTotal,
        monthlyTargets: Array.isArray(v.monthlyTargets) ? v.monthlyTargets : undefined,
        productTargets: v.productTargets,
        categoryTargets: v.categoryTargets,
      });
    }
    return out;
  } catch {
    return {};
  }
}
