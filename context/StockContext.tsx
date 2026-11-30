import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useReducer } from "react";
import {
  applySalesDeductionInState,
  applyTargetStockQtyInState,
  CreateBatchInput,
  createStockBatchInState,
  getProductAppStock,
  StockAdjustment,
  StockAdjustmentMethod,
  StockBatch,
  StockStateData,
} from "@/utils/stock";

const STOCK_STORAGE_KEY = "order_dost_stock_v1";

interface InternalStockState extends StockStateData {
  loaded: boolean;
}

export interface SalesEntryUpdate {
  productCode: string;
  productName: string;
  quantitySold: number;
}

export interface TargetStockUpdate {
  productCode: string;
  productName: string;
  newQty: number;
  reason?: string;
}

type StockAction =
  | { action: "LOAD"; payload: StockStateData }
  | { action: "ADD_DELIVERY_BATCHES"; inputs: CreateBatchInput[] }
  | { action: "UPDATE_BATCH_EXPIRY"; batchId: string; expiryDate: string | null }
  | {
      action: "UPDATE_BATCH_DETAILS";
      batchId: string;
      batchNo: string;
      expiryDate: string | null;
    }
  | { action: "APPLY_SALES_ENTRIES"; date: string; entries: SalesEntryUpdate[] }
  | {
      action: "APPLY_TARGET_UPDATES";
      method: StockAdjustmentMethod;
      date: string;
      updates: TargetStockUpdate[];
    };

const initialStockState: InternalStockState = {
  batches: [],
  adjustments: [],
  nextBatchSequence: 1,
  loaded: false,
};

function persistStock(state: InternalStockState) {
  const { loaded, ...toSave } = state;
  AsyncStorage.setItem(STOCK_STORAGE_KEY, JSON.stringify(toSave)).catch(() => {});
}

function stockReducer(
  state: InternalStockState,
  dispatched: StockAction
): InternalStockState {
  let next: InternalStockState;
  switch (dispatched.action) {
    case "LOAD":
      return {
        batches: Array.isArray(dispatched.payload.batches)
          ? dispatched.payload.batches
          : [],
        adjustments: Array.isArray(dispatched.payload.adjustments)
          ? dispatched.payload.adjustments
          : [],
        nextBatchSequence:
          typeof dispatched.payload.nextBatchSequence === "number" &&
          dispatched.payload.nextBatchSequence >= 1
            ? dispatched.payload.nextBatchSequence
            : 1,
        loaded: true,
      };

    case "ADD_DELIVERY_BATCHES": {
      let current: StockStateData = {
        batches: state.batches,
        adjustments: state.adjustments,
        nextBatchSequence: state.nextBatchSequence,
      };
      for (const input of dispatched.inputs) {
        if (input.quantityReceived > 0) {
          current = createStockBatchInState(current, input).nextState;
        }
      }
      next = { ...current, loaded: state.loaded };
      break;
    }

    case "UPDATE_BATCH_EXPIRY": {
      next = {
        ...state,
        batches: state.batches.map((b) =>
          b.id === dispatched.batchId
            ? {
                ...b,
                expiryDate:
                  dispatched.expiryDate && dispatched.expiryDate.trim() !== ""
                    ? dispatched.expiryDate.trim()
                    : null,
              }
            : b
        ),
      };
      break;
    }

    case "UPDATE_BATCH_DETAILS": {
      const trimmedBatch = dispatched.batchNo.trim();
      next = {
        ...state,
        batches: state.batches.map((b) =>
          b.id === dispatched.batchId
            ? {
                ...b,
                batchNo: trimmedBatch !== "" ? trimmedBatch : b.batchNo,
                expiryDate:
                  dispatched.expiryDate && dispatched.expiryDate.trim() !== ""
                    ? dispatched.expiryDate.trim()
                    : null,
              }
            : b
        ),
      };
      break;
    }

    case "APPLY_SALES_ENTRIES": {
      let current: StockStateData = {
        batches: state.batches,
        adjustments: state.adjustments,
        nextBatchSequence: state.nextBatchSequence,
      };
      for (const entry of dispatched.entries) {
        current = applySalesDeductionInState(current, {
          productCode: entry.productCode,
          productName: entry.productName,
          quantitySold: entry.quantitySold,
          date: dispatched.date,
          reason: `Sales Entry (${dispatched.date})`,
        });
      }
      next = { ...current, loaded: state.loaded };
      break;
    }

    case "APPLY_TARGET_UPDATES": {
      let current: StockStateData = {
        batches: state.batches,
        adjustments: state.adjustments,
        nextBatchSequence: state.nextBatchSequence,
      };
      const defaultReason =
        dispatched.method === "PhotoSheet"
          ? "Photo Stock Sheet"
          : "Manual Stock Update";
      for (const upd of dispatched.updates) {
        current = applyTargetStockQtyInState(current, {
          productCode: upd.productCode,
          productName: upd.productName,
          newQty: upd.newQty,
          method: dispatched.method,
          date: dispatched.date,
          reason: upd.reason ?? defaultReason,
        });
      }
      next = { ...current, loaded: state.loaded };
      break;
    }

    default:
      return state;
  }
  persistStock(next);
  return next;
}

interface StockContextValue {
  batches: StockBatch[];
  adjustments: StockAdjustment[];
  nextBatchSequence: number;
  loaded: boolean;
  addDeliveryBatches: (inputs: CreateBatchInput[]) => void;
  updateBatchExpiry: (batchId: string, expiryDate: string | null) => void;
  updateBatchDetails: (
    batchId: string,
    batchNo: string,
    expiryDate: string | null
  ) => void;
  applySalesEntries: (date: string, entries: SalesEntryUpdate[]) => void;
  applyManualUpdates: (date: string, updates: TargetStockUpdate[]) => void;
  applyPhotoSheetUpdates: (date: string, updates: TargetStockUpdate[]) => void;
  getAppStock: (productCode: string) => number;
}

const StockContext = createContext<StockContextValue>({} as StockContextValue);

export function StockProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(stockReducer, initialStockState);

  useEffect(() => {
    AsyncStorage.getItem(STOCK_STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as StockStateData;
          dispatch({ action: "LOAD", payload: parsed });
          return;
        } catch {}
      }
      dispatch({
        action: "LOAD",
        payload: { batches: [], adjustments: [], nextBatchSequence: 1 },
      });
    });
  }, []);

  const addDeliveryBatches = useCallback((inputs: CreateBatchInput[]) => {
    dispatch({ action: "ADD_DELIVERY_BATCHES", inputs });
  }, []);

  const updateBatchExpiry = useCallback(
    (batchId: string, expiryDate: string | null) => {
      dispatch({ action: "UPDATE_BATCH_EXPIRY", batchId, expiryDate });
    },
    []
  );

  const updateBatchDetails = useCallback(
    (batchId: string, batchNo: string, expiryDate: string | null) => {
      dispatch({ action: "UPDATE_BATCH_DETAILS", batchId, batchNo, expiryDate });
    },
    []
  );

  const applySalesEntries = useCallback(
    (date: string, entries: SalesEntryUpdate[]) => {
      dispatch({ action: "APPLY_SALES_ENTRIES", date, entries });
    },
    []
  );

  const applyManualUpdates = useCallback(
    (date: string, updates: TargetStockUpdate[]) => {
      dispatch({
        action: "APPLY_TARGET_UPDATES",
        method: "ManualUpdate",
        date,
        updates,
      });
    },
    []
  );

  const applyPhotoSheetUpdates = useCallback(
    (date: string, updates: TargetStockUpdate[]) => {
      dispatch({
        action: "APPLY_TARGET_UPDATES",
        method: "PhotoSheet",
        date,
        updates,
      });
    },
    []
  );

  const getAppStock = useCallback(
    (productCode: string) => getProductAppStock(state.batches, productCode),
    [state.batches]
  );

  return (
    <StockContext.Provider
      value={{
        batches: state.batches,
        adjustments: state.adjustments,
        nextBatchSequence: state.nextBatchSequence,
        loaded: state.loaded,
        addDeliveryBatches,
        updateBatchExpiry,
        updateBatchDetails,
        applySalesEntries,
        applyManualUpdates,
        applyPhotoSheetUpdates,
        getAppStock,
      }}
    >
      {children}
    </StockContext.Provider>
  );
}

export function useStock() {
  return useContext(StockContext);
}
