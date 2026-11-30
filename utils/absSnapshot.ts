import type { ABSPolicy, ArchivedOrder } from "@/context/AppDataContext";

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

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

export function parsePolicyBoundLocal(dateStr: string, endOfDay: boolean): Date | null {
  const parsed = parseYMDLocal(dateStr);
  if (parsed) {
    return endOfDay
      ? new Date(parsed.year, parsed.month, parsed.day, 23, 59, 59, 999)
      : new Date(parsed.year, parsed.month, parsed.day, 0, 0, 0, 0);
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  if (endOfDay) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
}

export function parseOrderDateLocal(dateStr: string): Date | null {
  const parsed = parseYMDLocal(dateStr);
  if (parsed) {
    return new Date(parsed.year, parsed.month, parsed.day, 12, 0, 0, 0);
  }
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Existing ABS Consumption Tracker logic:
 * Used = sum(item.netValue) where item.absPolicyId matches policy.id
 * and non-revised order date falls within [policy.startDate, policy.endDate].
 */
export function computeAbsConsumptionMap(
  policies: ABSPolicy[],
  orders: ArchivedOrder[]
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const policy of policies) {
    const startBound = parsePolicyBoundLocal(policy.startDate, false);
    const endBound = parsePolicyBoundLocal(policy.endDate, true);
    if (!startBound || !endBound) {
      totals[policy.id] = 0;
      continue;
    }

    let sum = 0;
    for (const order of orders) {
      if (
        order.isSuperseded === true ||
        order.status === "Revised" ||
        orders.some((o) => o.revisedFromOrderId === order.id)
      ) {
        continue;
      }
      const orderDate = parseOrderDateLocal(order.date);
      if (!orderDate || orderDate < startBound || orderDate > endBound) continue;

      for (const item of order.items) {
        if (item.absPolicyId === policy.id) {
          sum += item.netValue;
        }
      }
    }
    totals[policy.id] = sum;
  }
  return totals;
}

export function isPolicyActiveAtDate(
  policy: ABSPolicy,
  referenceDate: Date = new Date()
): boolean {
  if (!policy.active) return false;
  const start = parsePolicyBoundLocal(policy.startDate, false);
  const end = parsePolicyBoundLocal(policy.endDate, true);
  if (!start || !end) return false;
  const todayStart = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );
  return todayStart >= start && todayStart <= end;
}

export function getAbsEndDaysRemaining(
  endDateStr: string,
  referenceDate: Date = new Date()
): number | null {
  const parsed = parseYMDLocal(endDateStr);
  let y: number;
  let m: number;
  let day: number;
  if (parsed) {
    y = parsed.year;
    m = parsed.month;
    day = parsed.day;
  } else {
    const d = new Date(endDateStr);
    if (isNaN(d.getTime())) return null;
    y = d.getFullYear();
    m = d.getMonth();
    day = d.getDate();
  }
  const endUtcDay = Date.UTC(y, m, day);
  const todayUtcDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  return Math.round((endUtcDay - todayUtcDay) / (24 * 60 * 60 * 1000));
}

export function formatAbsEndDate(endDateStr: string): string {
  const parsed = parseYMDLocal(endDateStr);
  const d = parsed
    ? new Date(parsed.year, parsed.month, parsed.day)
    : new Date(endDateStr);
  if (isNaN(d.getTime())) return endDateStr;
  const dd = String(d.getDate()).padStart(2, "0");
  const mmm = SHORT_MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  return `${dd} ${mmm} ${yyyy}`;
}

export interface AbsSnapshotItem {
  policy: ABSPolicy;
  absAmount: number;
  used: number;
  remaining: number;
  usedPercent: number;
  clampedPercent: number;
  isLowRemaining: boolean;
  daysLeft: number | null;
  isEndSoon: boolean;
  formattedEndDate: string;
}

export function buildAbsSnapshotItems(
  policies: ABSPolicy[],
  orders: ArchivedOrder[],
  referenceDate: Date = new Date()
): AbsSnapshotItem[] {
  const activePolicies = policies
    .filter((p) => isPolicyActiveAtDate(p, referenceDate))
    .sort((a, b) => {
      const aEnd = parsePolicyBoundLocal(a.endDate, false)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bEnd = parsePolicyBoundLocal(b.endDate, false)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (aEnd !== bEnd) return aEnd - bEnd;
      return a.name.localeCompare(b.name);
    });

  const consumptionMap = computeAbsConsumptionMap(activePolicies, orders);

  return activePolicies.map((policy) => {
    const absAmount =
      typeof policy.absAmount === "number" && !isNaN(policy.absAmount)
        ? policy.absAmount
        : 0;
    const used = consumptionMap[policy.id] ?? 0;
    const remaining = absAmount - used;
    const rawPercent =
      absAmount > 0 ? (used / absAmount) * 100 : used > 0 ? 100 : 0;
    const usedPercent = Math.round(rawPercent);
    const clampedPercent = Math.min(100, Math.max(0, rawPercent));
    const isLowRemaining =
      absAmount > 0 ? remaining < 0.2 * absAmount : remaining <= 0;
    const daysLeft = getAbsEndDaysRemaining(policy.endDate, referenceDate);
    const isEndSoon = daysLeft !== null && daysLeft <= 7;

    return {
      policy,
      absAmount,
      used,
      remaining,
      usedPercent,
      clampedPercent,
      isLowRemaining,
      daysLeft,
      isEndSoon,
      formattedEndDate: formatAbsEndDate(policy.endDate),
    };
  });
}
