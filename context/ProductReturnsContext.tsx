import { useStock } from "@/context/StockContext";
import {
  buildReturnBatchDeductions,
  completeProductReturnInState,
  deleteProductReturnDraftInState,
  PRODUCT_RETURNS_STORAGE_KEY,
  ProductReturnRecord,
  ProductReturnsStateData,
  saveProductReturnDraftInState,
  SaveProductReturnDraftInput,
} from "@/utils/productReturns";
import { getTodayYMDLocal, ReturnStockValidationError } from "@/utils/stock";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export type DispatchReturnOutcome =
  | { ok: true; record: ProductReturnRecord }
  | {
      ok: false;
      reason: "not_found" | "already_dispatched" | "empty_items" | "insufficient_stock";
      stockError?: ReturnStockValidationError;
    };

interface ProductReturnsContextValue {
  records: ProductReturnRecord[];
  nextReturnSequence: number;
  loaded: boolean;
  saveDraft: (input: SaveProductReturnDraftInput) => ProductReturnRecord;
  deleteDraft: (returnId: string) => void;
  dispatchReturn: (returnId: string, dispatchDate?: string) => DispatchReturnOutcome;
  markVendorProcessed: (params: {
    returnId: string;
    processedDate: string;
    vendorReference?: string;
    vendorRemarks?: string;
  }) => boolean;
}

const ProductReturnsContext = createContext<ProductReturnsContextValue>(
  {} as ProductReturnsContextValue
);

const INITIAL_STATE: ProductReturnsStateData = {
  records: [],
  nextReturnSequence: 1,
};

function persistReturns(state: ProductReturnsStateData) {
  AsyncStorage.setItem(PRODUCT_RETURNS_STORAGE_KEY, JSON.stringify(state)).catch(
    () => {}
  );
}

export function ProductReturnsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { applyProductReturnDeductions } = useStock();
  const [state, setState] = useState<ProductReturnsStateData>(INITIAL_STATE);
  const [loaded, setLoaded] = useState(false);

  const stateRef = useRef<ProductReturnsStateData>(INITIAL_STATE);
  stateRef.current = state;

  useEffect(() => {
    AsyncStorage.getItem(PRODUCT_RETURNS_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as Partial<ProductReturnsStateData>;
            const nextState: ProductReturnsStateData = {
              records: Array.isArray(parsed.records) ? parsed.records : [],
              nextReturnSequence:
                typeof parsed.nextReturnSequence === "number" &&
                parsed.nextReturnSequence >= 1
                  ? parsed.nextReturnSequence
                  : 1,
            };
            stateRef.current = nextState;
            setState(nextState);
          } catch {}
        }
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
      });
  }, []);

  const saveDraft = useCallback(
    (input: SaveProductReturnDraftInput): ProductReturnRecord => {
      const { nextState, savedRecord } = saveProductReturnDraftInState(
        stateRef.current,
        input
      );
      stateRef.current = nextState;
      setState(nextState);
      persistReturns(nextState);
      return savedRecord;
    },
    []
  );

  const deleteDraft = useCallback((returnId: string) => {
    const nextState = deleteProductReturnDraftInState(stateRef.current, returnId);
    stateRef.current = nextState;
    setState(nextState);
    persistReturns(nextState);
  }, []);

  const dispatchReturn = useCallback(
    (returnId: string, dispatchDate?: string): DispatchReturnOutcome => {
      const target = stateRef.current.records.find((r) => r.id === returnId);
      if (!target) {
        return { ok: false, reason: "not_found" };
      }
      if (target.status !== "Draft" || target.stockDeducted) {
        return { ok: false, reason: "already_dispatched" };
      }

      const deductions = buildReturnBatchDeductions(target);
      if (deductions.length === 0) {
        return { ok: false, reason: "empty_items" };
      }

      const effectiveDate = dispatchDate || getTodayYMDLocal();
      const stockError = applyProductReturnDeductions({
        date: effectiveDate,
        referenceNo: target.referenceNo,
        reason: target.reason,
        deductions,
      });

      if (stockError) {
        return { ok: false, reason: "insufficient_stock", stockError };
      }

      const nowIso = new Date().toISOString();
      const dispatchedRecord: ProductReturnRecord = {
        ...target,
        status: "Dispatched – Awaiting Credit",
        dispatchDate: effectiveDate,
        dispatchedAt: nowIso,
        stockDeducted: true,
        updatedAt: nowIso,
      };

      const nextState: ProductReturnsStateData = {
        ...stateRef.current,
        records: stateRef.current.records.map((r) =>
          r.id === target.id ? dispatchedRecord : r
        ),
      };
      stateRef.current = nextState;
      setState(nextState);
      persistReturns(nextState);

      return { ok: true, record: dispatchedRecord };
    },
    [applyProductReturnDeductions]
  );

  const markVendorProcessed = useCallback(
    (params: {
      returnId: string;
      processedDate: string;
      vendorReference?: string;
      vendorRemarks?: string;
    }): boolean => {
      const result = completeProductReturnInState(stateRef.current, params);
      if (!result.ok) return false;
      stateRef.current = result.nextState;
      setState(result.nextState);
      persistReturns(result.nextState);
      return true;
    },
    []
  );

  return (
    <ProductReturnsContext.Provider
      value={{
        records: state.records,
        nextReturnSequence: state.nextReturnSequence,
        loaded,
        saveDraft,
        deleteDraft,
        dispatchReturn,
        markVendorProcessed,
      }}
    >
      {children}
    </ProductReturnsContext.Provider>
  );
}

export function useProductReturns() {
  return useContext(ProductReturnsContext);
}
