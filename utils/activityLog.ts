import type { ArchivedOrder, CreditPaymentEntry, DeliveryCheckData } from "@/context/AppDataContext";
import type { OrderState } from "@/context/OrderContext";
import type { StockBatch } from "@/utils/stock";

export const ACTIVITY_LOG_STORAGE_KEY = "order_dost_activity_log_v1";
export const UNDO_TOAST_DURATION_MS = 8000;

export interface CreditSnapshotState {
  creditTotal?: number;
  creditStatus?: "Unpaid" | "Partial" | "Paid";
  creditPaidAmount?: number;
  creditDueDate?: string;
  creditPayments?: CreditPaymentEntry[];
}

export type ActivityRevertPayload =
  | {
      kind: "credit_state";
      orderId: string;
      previousCredit: CreditSnapshotState;
    }
  | {
      kind: "delivery_state";
      orderId: string;
      previousDeliveryCheck?: DeliveryCheckData;
      checkedAtCreatedBatches?: string;
      prevBatchIds?: string[];
    }
  | {
      kind: "deleted_order";
      order: ArchivedOrder;
      previousIndex?: number;
    }
  | {
      kind: "duplicate_order";
      previousCartState: OrderState;
    }
  | {
      kind: "stock_update";
      productCodes: string[];
      previousBatches: StockBatch[];
      prevAdjustmentIds: string[];
      prevNextBatchSequence?: number;
    }
  | {
      kind: "none";
    };

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  action: string;
  amountText: string;
  targetLabel: string;
  previousValue: string;
  newValue: string;
  revertedAt?: string;
  revertPayload: ActivityRevertPayload;
}

export interface CreateActivityLogInput {
  action: string;
  amountText: string;
  targetLabel: string;
  previousValue: string;
  newValue: string;
  revertPayload: ActivityRevertPayload;
  timestamp?: string;
}

export function createActivityLogEntry(
  input: CreateActivityLogInput
): ActivityLogEntry {
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
    action: input.action,
    amountText: input.amountText,
    targetLabel: input.targetLabel,
    previousValue: input.previousValue,
    newValue: input.newValue,
    revertPayload: input.revertPayload,
  };
}

/**
 * Marks the reverted entry with `revertedAt` and prepends a new permanent `"Reverted"` log entry.
 * Never hard-deletes existing log history.
 */
export function markEntryRevertedAndAppendLog(
  logs: ActivityLogEntry[],
  revertedEntryId: string,
  revertedAtIso: string = new Date().toISOString()
): ActivityLogEntry[] {
  const original = logs.find((entry) => entry.id === revertedEntryId);
  if (!original || original.revertedAt) return logs;

  const updatedLogs = logs.map((entry) =>
    entry.id === revertedEntryId ? { ...entry, revertedAt: revertedAtIso } : entry
  );

  const revertedEntry = createActivityLogEntry({
    action: "Reverted",
    amountText: original.amountText,
    targetLabel: original.targetLabel,
    previousValue: original.newValue,
    newValue: original.previousValue,
    timestamp: revertedAtIso,
    revertPayload: { kind: "none" },
  });

  return [revertedEntry, ...updatedLogs];
}

function normCode(code: string): string {
  const t = code.trim().toUpperCase();
  if (/^\d+$/.test(t)) return t.replace(/^0+/, "") || "0";
  return t;
}

export function buildScopedStockSnapshot(
  productCodes: string[],
  batches: StockBatch[],
  adjustments: { id: string }[],
  nextBatchSequence: number
): ActivityRevertPayload {
  const codeSet = new Set(productCodes.map(normCode));
  return {
    kind: "stock_update",
    productCodes,
    previousBatches: batches
      .filter((b) => codeSet.has(normCode(b.productCode)))
      .map((b) => ({ ...b })),
    prevAdjustmentIds: adjustments.map((a) => a.id),
    prevNextBatchSequence: nextBatchSequence,
  };
}
