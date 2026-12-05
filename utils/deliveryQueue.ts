import type { ArchivedOrder } from "@/context/AppDataContext";
import { isOrderSuperseded } from "@/context/AppDataContext";
import { sortByDate, SortDirection } from "@/utils/sortPreferences";
import type { CreateBatchInput } from "@/utils/stock";

export interface DeliveryBatchEntryDraft {
  id: string;
  batchNoText: string;
  expiryDate: string | null;
  qtyText: string;
}

/**
 * Sum valid positive pack quantities across batch entries for a product row.
 */
export function sumBatchEntryQty(
  batches: readonly DeliveryBatchEntryDraft[]
): number {
  let total = 0;
  for (const b of batches) {
    const parsed = parseInt(b.qtyText, 10);
    if (!isNaN(parsed) && parsed > 0) {
      total += parsed;
    }
  }
  return total;
}

/**
 * Build independent CreateBatchInput records for a delivery check row.
 * Preserves single-batch behaviour when there is only 1 entry, and emits one
 * independent record per positive-quantity entry when multiple batches exist.
 */
export function buildDeliveryBatchInputsForRow(params: {
  productCode: string;
  productName: string;
  receivedText: string;
  batches: readonly DeliveryBatchEntryDraft[];
  orderDate: string;
  deliveryDate: string;
}): CreateBatchInput[] {
  if (params.batches.length <= 1) {
    const receivedQty = parseInt(params.receivedText, 10);
    if (isNaN(receivedQty) || receivedQty <= 0) return [];
    const single = params.batches[0];
    return [
      {
        productCode: params.productCode,
        productName: params.productName,
        batchNoInput: single?.batchNoText ?? "",
        quantityReceived: receivedQty,
        expiryDate: single?.expiryDate ?? null,
        orderDate: params.orderDate,
        deliveryDate: params.deliveryDate,
      },
    ];
  }

  const inputs: CreateBatchInput[] = [];
  for (const entry of params.batches) {
    const qty = parseInt(entry.qtyText, 10);
    if (isNaN(qty) || qty <= 0) continue;
    inputs.push({
      productCode: params.productCode,
      productName: params.productName,
      batchNoInput: entry.batchNoText,
      quantityReceived: qty,
      expiryDate: entry.expiryDate,
      orderDate: params.orderDate,
      deliveryDate: params.deliveryDate,
    });
  }
  return inputs;
}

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
