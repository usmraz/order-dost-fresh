import {
  ArchivedOrder,
  computeCreditDueDateYMD,
  getCreditDaysRemaining,
  isOrderSuperseded,
  toLocalCalendarParts,
} from "@/context/AppDataContext";
import { toYMD } from "@/utils/orderReport";

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatCreditShortDate(ymd: string): string {
  const parts = toLocalCalendarParts(ymd);
  if (!parts) return ymd;
  const dd = String(parts.day).padStart(2, "0");
  const mmm = SHORT_MONTHS[parts.month];
  return `${dd} ${mmm} ${parts.year}`;
}

export type CreditUrgencyLevel = "overdue" | "due_soon" | "ok";

export interface CreditSnapshotSummary {
  unpaidOrdersCount: number;
  totalCreditDue: number;
  totalPaid: number;
  totalOriginal: number;
  paidPercent: number;
  clampedPaidPercent: number;
  overdueCount: number;
  nextDueDateYMD: string | null;
  formattedNextDueDate: string | null;
  nextDueDaysLeft: number | null;
  urgencyLevel: CreditUrgencyLevel;
}

/**
 * Computes Home Credit Snapshot from Unpaid + Partial Credit orders
 * reusing AppDataContext's computeCreditDueDateYMD, getCreditDaysRemaining,
 * and toLocalCalendarParts (no new credit calculation logic).
 */
export function buildCreditSnapshotSummary(
  orders: ArchivedOrder[],
  referenceDate: Date = new Date()
): CreditSnapshotSummary {
  let unpaidOrdersCount = 0;
  let totalCreditDue = 0;
  let totalPaid = 0;
  let overdueCount = 0;
  let earliestDueYMD: string | null = null;
  let earliestDaysLeft: number | null = null;

  for (const order of orders) {
    if (isOrderSuperseded(order, orders)) continue;
    if (order.paymentMode !== "Credit") continue;

    const creditStatus: "Unpaid" | "Partial" | "Paid" = order.creditStatus ?? "Unpaid";
    if (creditStatus === "Paid") continue;

    const creditTotal = order.creditTotal ?? order.finalAmount ?? order.netTotal;
    const creditPaidAmount = order.creditPaidAmount ?? 0;
    const creditRemaining = Math.max(0, creditTotal - creditPaidAmount);

    const dueParts = order.creditDueDate
      ? toLocalCalendarParts(order.creditDueDate)
      : null;
    const dueDateYMD = dueParts
      ? toYMD(dueParts.year, dueParts.month, dueParts.day)
      : computeCreditDueDateYMD(order.date);

    const daysRemaining = getCreditDaysRemaining(dueDateYMD, referenceDate);

    unpaidOrdersCount += 1;
    totalCreditDue += creditRemaining;
    totalPaid += creditPaidAmount;

    if (daysRemaining < 0) {
      overdueCount += 1;
    }

    if (earliestDueYMD === null || dueDateYMD.localeCompare(earliestDueYMD) < 0) {
      earliestDueYMD = dueDateYMD;
      earliestDaysLeft = daysRemaining;
    }
  }

  const totalOriginal = totalCreditDue + totalPaid;
  const rawPercent = totalOriginal > 0 ? (totalPaid / totalOriginal) * 100 : 0;
  const paidPercent = Math.round(rawPercent);
  const clampedPaidPercent = Math.min(100, Math.max(0, rawPercent));

  const urgencyLevel: CreditUrgencyLevel =
    overdueCount > 0
      ? "overdue"
      : earliestDaysLeft !== null && earliestDaysLeft <= 7
        ? "due_soon"
        : "ok";

  return {
    unpaidOrdersCount,
    totalCreditDue,
    totalPaid,
    totalOriginal,
    paidPercent,
    clampedPaidPercent,
    overdueCount,
    nextDueDateYMD: earliestDueYMD,
    formattedNextDueDate: earliestDueYMD ? formatCreditShortDate(earliestDueYMD) : null,
    nextDueDaysLeft: earliestDaysLeft,
    urgencyLevel,
  };
}
