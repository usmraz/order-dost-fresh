import type { ArchivedOrder } from "@/context/AppDataContext";
import { isOrderSuperseded } from "@/context/AppDataContext";
import { sortByDate, SortDirection } from "@/utils/sortPreferences";

export type DeliveryQueueRowStatus = "Checked" | "Partial" | "Not Checked";

/**
 * Return all active (non-superseded) orders pending delivery check, sorted latest first by default.
 */
export function getPendingDeliveryOrders(
  orders: ArchivedOrder[],
  sortOrder: SortDirection = "desc"
): ArchivedOrder[] {
  const pending = orders.filter(
    (order) => !order.deliveryCheck && !isOrderSuperseded(order, orders)
  );
  return sortByDate(pending, (order) => order.date, sortOrder);
}

/**
 * Resolve row status badge for Check Deliveries list view.
 */
export function getDeliveryQueueRowStatus(
  order: ArchivedOrder,
  sessionCheckedSet: ReadonlySet<string>
): DeliveryQueueRowStatus {
  if (sessionCheckedSet.has(order.id)) return "Checked";
  if (order.deliveryCheck?.status === "With Changes") return "Partial";
  return "Not Checked";
}

/**
 * Find the next pending order immediately after saving justCheckedOrderId.
 */
export function getNextPendingOrderAfterSave(
  orders: ArchivedOrder[],
  justCheckedOrderId: string,
  sortOrder: SortDirection = "desc"
): ArchivedOrder | null {
  const pending = getPendingDeliveryOrders(orders, sortOrder);
  return pending.find((order) => order.id !== justCheckedOrderId) ?? null;
}

/**
 * Compute queue progress ("Order X of Y") for the active pending order.
 */
export function getDeliveryProgress(
  pendingCount: number,
  checkedInSessionCount: number
): { current: number; total: number } {
  const total = Math.max(1, checkedInSessionCount + pendingCount);
  const current = Math.min(total, checkedInSessionCount + 1);
  return { current, total };
}
