import {
  applyBatchDeductionsForReturnInState,
  ReturnBatchDeductionInput,
  ReturnStockValidationError,
  StockStateData,
} from "@/utils/stock";

export const PRODUCT_RETURNS_STORAGE_KEY = "order_dost_product_returns_v1";

export type ProductReturnStatus =
  | "Draft"
  | "Dispatched – Awaiting Credit"
  | "Completed";

export interface ProductReturnBatchLine {
  id: string;
  batchId: string;
  batchNo: string;
  expiryDate: string | null;
  availableQtyAtEdit: number;
  returnQty: number;
}

export interface ProductReturnItem {
  id: string;
  productCode: string;
  productName: string;
  batches: ProductReturnBatchLine[];
}

export interface ProductReturnRecord {
  id: string;
  referenceNo: string;
  returnDate: string;
  status: ProductReturnStatus;
  items: ProductReturnItem[];
  referenceAmount?: string;
  reason: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  dispatchedAt?: string;
  dispatchDate?: string;
  stockDeducted?: boolean;
  processedDate?: string;
  vendorReference?: string;
  vendorRemarks?: string;
  completedAt?: string;
}

export interface ProductReturnsStateData {
  records: ProductReturnRecord[];
  nextReturnSequence: number;
}

export interface SaveProductReturnDraftInput {
  id?: string;
  returnDate: string;
  items: ProductReturnItem[];
  referenceAmount?: string;
  reason: string;
  notes?: string;
  nowIso?: string;
}

export function formatReturnReferenceNo(seq: number): string {
  return `PR-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

export function genProductReturnId(): string {
  return `pr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getReturnTotalPacks(record: ProductReturnRecord): number {
  let total = 0;
  for (const item of record.items) {
    for (const batch of item.batches) {
      total += Math.max(0, Math.round(batch.returnQty));
    }
  }
  return total;
}

export function getReturnStatusCounts(records: readonly ProductReturnRecord[]): {
  draft: number;
  dispatched: number;
  completed: number;
  total: number;
} {
  let draft = 0;
  let dispatched = 0;
  let completed = 0;
  for (const r of records) {
    if (r.status === "Draft") draft += 1;
    else if (r.status === "Dispatched – Awaiting Credit") dispatched += 1;
    else if (r.status === "Completed") completed += 1;
  }
  return { draft, dispatched, completed, total: records.length };
}

export function buildReturnBatchDeductions(
  record: ProductReturnRecord
): ReturnBatchDeductionInput[] {
  const deductions: ReturnBatchDeductionInput[] = [];
  for (const item of record.items) {
    for (const batch of item.batches) {
      deductions.push({
        batchId: batch.batchId,
        productCode: item.productCode,
        productName: item.productName,
        batchNo: batch.batchNo,
        quantity: batch.returnQty,
      });
    }
  }
  return deductions;
}

export function saveProductReturnDraftInState(
  state: ProductReturnsStateData,
  input: SaveProductReturnDraftInput
): { nextState: ProductReturnsStateData; savedRecord: ProductReturnRecord } {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const normalizedRefAmount = input.referenceAmount?.trim() || undefined;
  const normalizedNotes = input.notes?.trim() || undefined;
  const normalizedReason = input.reason.trim();

  if (input.id) {
    const existing = state.records.find((r) => r.id === input.id);
    if (existing && existing.status === "Draft") {
      const updated: ProductReturnRecord = {
        ...existing,
        returnDate: input.returnDate,
        items: input.items,
        referenceAmount: normalizedRefAmount,
        reason: normalizedReason,
        notes: normalizedNotes,
        updatedAt: nowIso,
      };
      return {
        savedRecord: updated,
        nextState: {
          ...state,
          records: state.records.map((r) => (r.id === existing.id ? updated : r)),
        },
      };
    }
  }

  const seq = Math.max(1, state.nextReturnSequence);
  const created: ProductReturnRecord = {
    id: genProductReturnId(),
    referenceNo: formatReturnReferenceNo(seq),
    returnDate: input.returnDate,
    status: "Draft",
    items: input.items,
    referenceAmount: normalizedRefAmount,
    reason: normalizedReason,
    notes: normalizedNotes,
    createdAt: nowIso,
    updatedAt: nowIso,
    stockDeducted: false,
  };

  return {
    savedRecord: created,
    nextState: {
      records: [created, ...state.records],
      nextReturnSequence: seq + 1,
    },
  };
}

export function deleteProductReturnDraftInState(
  state: ProductReturnsStateData,
  returnId: string
): ProductReturnsStateData {
  const target = state.records.find((r) => r.id === returnId);
  if (!target || target.status !== "Draft") {
    return state;
  }
  return {
    ...state,
    records: state.records.filter((r) => r.id !== returnId),
  };
}

export type DispatchReturnResult =
  | {
      ok: true;
      nextReturnsState: ProductReturnsStateData;
      nextStockState: StockStateData;
      dispatchedRecord: ProductReturnRecord;
    }
  | {
      ok: false;
      reason: "not_found" | "already_dispatched" | "empty_items" | "insufficient_stock";
      stockError?: ReturnStockValidationError;
      nextReturnsState: ProductReturnsStateData;
      nextStockState: StockStateData;
    };

export function dispatchProductReturnInState(
  returnsState: ProductReturnsStateData,
  stockState: StockStateData,
  params: {
    returnId: string;
    dispatchDate: string;
    nowIso?: string;
  }
): DispatchReturnResult {
  const target = returnsState.records.find((r) => r.id === params.returnId);
  if (!target) {
    return {
      ok: false,
      reason: "not_found",
      nextReturnsState: returnsState,
      nextStockState: stockState,
    };
  }
  if (target.status !== "Draft" || target.stockDeducted) {
    return {
      ok: false,
      reason: "already_dispatched",
      nextReturnsState: returnsState,
      nextStockState: stockState,
    };
  }

  const deductions = buildReturnBatchDeductions(target);
  if (deductions.length === 0) {
    return {
      ok: false,
      reason: "empty_items",
      nextReturnsState: returnsState,
      nextStockState: stockState,
    };
  }

  const stockResult = applyBatchDeductionsForReturnInState(stockState, {
    date: params.dispatchDate,
    referenceNo: target.referenceNo,
    reason: target.reason,
    deductions,
  });

  if (stockResult.error) {
    return {
      ok: false,
      reason: "insufficient_stock",
      stockError: stockResult.error,
      nextReturnsState: returnsState,
      nextStockState: stockState,
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const dispatchedRecord: ProductReturnRecord = {
    ...target,
    status: "Dispatched – Awaiting Credit",
    dispatchDate: params.dispatchDate,
    dispatchedAt: nowIso,
    stockDeducted: true,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    dispatchedRecord,
    nextStockState: stockResult.nextState,
    nextReturnsState: {
      ...returnsState,
      records: returnsState.records.map((r) =>
        r.id === target.id ? dispatchedRecord : r
      ),
    },
  };
}

export function completeProductReturnInState(
  state: ProductReturnsStateData,
  params: {
    returnId: string;
    processedDate: string;
    vendorReference?: string;
    vendorRemarks?: string;
    nowIso?: string;
  }
): { ok: boolean; nextState: ProductReturnsStateData; completedRecord?: ProductReturnRecord } {
  const target = state.records.find((r) => r.id === params.returnId);
  if (!target || target.status !== "Dispatched – Awaiting Credit") {
    return { ok: false, nextState: state };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const completedRecord: ProductReturnRecord = {
    ...target,
    status: "Completed",
    processedDate: params.processedDate,
    vendorReference: params.vendorReference?.trim() || undefined,
    vendorRemarks: params.vendorRemarks?.trim() || undefined,
    completedAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    completedRecord,
    nextState: {
      ...state,
      records: state.records.map((r) =>
        r.id === target.id ? completedRecord : r
      ),
    },
  };
}
