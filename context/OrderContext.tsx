import { Category, CategoryDiscountRates, Product } from "@/constants/defaultData";
import type { ABSPolicy, DraftOrder } from "@/context/AppDataContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from "react";

export type PaymentMode = "Cash" | "BG" | "Credit";
export type CashType = "Regular" | "ABS";

export const DEFAULT_WHT_RATE = 0.5;

export interface OrderItem {
  product: Product;
  quantity: number;
  absPolicyId: string | null;
}

export interface RevisionInfo {
  fromOrderId: string;
  fromOrderDate: string;
}

export interface OrderState {
  items: OrderItem[];
  paymentMode: PaymentMode;
  cashType: CashType;
  selectedAbsPolicyId: string | null;
  whtRate: number;
  revisedFrom: RevisionInfo | null;
  activeDraftId: string | null;
}

export interface AutoDraftData {
  items: OrderItem[];
  paymentMode: PaymentMode;
  cashType: CashType;
  selectedAbsPolicyId: string | null;
  whtRate: number;
  revisedFrom: RevisionInfo | null;
  activeDraftId: string | null;
  updatedAt: string;
}

const AUTO_DRAFT_STORAGE_KEY = "order_dost_auto_draft_v1";

type OrderAction =
  | { type: "ADD_ITEM"; product: Product }
  | { type: "REMOVE_ITEM"; code: string }
  | { type: "SET_QUANTITY"; code: string; quantity: number }
  | { type: "SET_ITEM_POLICY"; code: string; policyId: string | null }
  | { type: "SET_QUANTITY_AND_POLICY"; code: string; quantity: number; policyId: string | null }
  | { type: "SET_PAYMENT_MODE"; mode: PaymentMode }
  | { type: "SET_CASH_TYPE"; cashType: CashType }
  | { type: "SET_ABS_POLICY"; policyId: string | null }
  | { type: "SET_WHT_RATE"; rate: number }
  | {
      type: "LOAD_ORDER_FOR_REVISION";
      items: OrderItem[];
      paymentMode: PaymentMode;
      cashType: CashType;
      selectedAbsPolicyId: string | null;
      whtRate: number;
      revisedFrom: RevisionInfo;
    }
  | {
      type: "LOAD_DRAFT";
      items: OrderItem[];
      paymentMode: PaymentMode;
      cashType: CashType;
      selectedAbsPolicyId: string | null;
      whtRate: number;
      revisedFrom: RevisionInfo | null;
      activeDraftId: string | null;
    }
  | { type: "SET_ACTIVE_DRAFT_ID"; activeDraftId: string | null }
  | { type: "CLEAR_ORDER" };

function orderReducer(state: OrderState, action: OrderAction): OrderState {
  switch (action.type) {
    case "ADD_ITEM": {
      const exists = state.items.find((i) => i.product.code === action.product.code);
      if (exists) return state;
      return { ...state, items: [...state.items, { product: action.product, quantity: 1, absPolicyId: null }] };
    }
    case "REMOVE_ITEM":
      return { ...state, items: state.items.filter((i) => i.product.code !== action.code) };
    case "SET_QUANTITY":
      return {
        ...state,
        items: state.items.map((i) =>
          i.product.code === action.code ? { ...i, quantity: action.quantity } : i
        ),
      };
    case "SET_ITEM_POLICY":
      return {
        ...state,
        items: state.items.map((i) =>
          i.product.code === action.code ? { ...i, absPolicyId: action.policyId } : i
        ),
      };
    case "SET_QUANTITY_AND_POLICY":
      return {
        ...state,
        items: state.items.map((i) =>
          i.product.code === action.code
            ? { ...i, quantity: action.quantity, absPolicyId: action.policyId }
            : i
        ),
      };
    case "SET_PAYMENT_MODE":
      return {
        ...state,
        paymentMode: action.mode,
        cashType: "Regular",
        selectedAbsPolicyId: null,
        items: state.items.map((i) => ({ ...i, absPolicyId: null })),
      };
    case "SET_CASH_TYPE":
      return { ...state, cashType: action.cashType, selectedAbsPolicyId: null };
    case "SET_ABS_POLICY":
      return { ...state, selectedAbsPolicyId: action.policyId };
    case "SET_WHT_RATE":
      return { ...state, whtRate: action.rate };
    case "LOAD_ORDER_FOR_REVISION":
      return {
        items: action.items,
        paymentMode: action.paymentMode,
        cashType: action.cashType,
        selectedAbsPolicyId: action.selectedAbsPolicyId,
        whtRate: action.whtRate,
        revisedFrom: action.revisedFrom,
        activeDraftId: null,
      };
    case "LOAD_DRAFT":
      return {
        items: action.items,
        paymentMode: action.paymentMode,
        cashType: action.cashType,
        selectedAbsPolicyId: action.selectedAbsPolicyId,
        whtRate: action.whtRate,
        revisedFrom: action.revisedFrom,
        activeDraftId: action.activeDraftId,
      };
    case "SET_ACTIVE_DRAFT_ID":
      return { ...state, activeDraftId: action.activeDraftId };
    case "CLEAR_ORDER":
      return { ...state, items: [], revisedFrom: null, activeDraftId: null };
    default:
      return state;
  }
}

export function getItemDiscountRate(
  item: OrderItem,
  state: OrderState,
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[],
  getEffectiveABSDiscount: (code: string, policies?: ABSPolicy[]) => { rate: number; policyName: string } | null
): number {
  const baseRates = categoryDiscounts[item.product.category] ?? { Cash: 0, BG: 0, Credit: 0 };
  const baseRate = baseRates[state.paymentMode === "Cash" ? "Cash" : state.paymentMode];

  if (state.paymentMode === "Cash" && item.absPolicyId) {
    const policy = absPolicies.find((p) => p.id === item.absPolicyId);
    if (policy) return baseRate + policy.extraDiscountPercent;
  }
  return baseRate;
}

export function calculateItemTotal(
  item: OrderItem,
  state: OrderState,
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[],
  getEffectiveABSDiscount: (code: string, policies?: ABSPolicy[]) => { rate: number; policyName: string } | null
): { grossValue: number; discount: number; discountRate: number; netValue: number } {
  const grossValue = item.product.pricePerPack * (Number(item.product.packSize) || 1) * item.quantity;
  const discountRate = getItemDiscountRate(item, state, categoryDiscounts, absPolicies, getEffectiveABSDiscount);
  const discount = (grossValue * discountRate) / 100;
  const netValue = grossValue - discount;
  return { grossValue, discount, discountRate, netValue };
}

export function calculateOrderTotal(
  state: OrderState,
  categoryDiscounts: Record<Category, CategoryDiscountRates>,
  absPolicies: ABSPolicy[],
  getEffectiveABSDiscount: (code: string, policies?: ABSPolicy[]) => { rate: number; policyName: string } | null
): { grossTotal: number; totalDiscount: number; netTotal: number; whtAmount: number; finalAmount: number } {
  let grossTotal = 0;
  let totalDiscount = 0;
  for (const item of state.items) {
    const { grossValue, discount } = calculateItemTotal(item, state, categoryDiscounts, absPolicies, getEffectiveABSDiscount);
    grossTotal += grossValue;
    totalDiscount += discount;
  }
  const netTotal = grossTotal - totalDiscount;
  const whtAmount = (netTotal * state.whtRate) / 100;
  const finalAmount = netTotal + whtAmount;
  return { grossTotal, totalDiscount, netTotal, whtAmount, finalAmount };
}

export function buildDraftOrder(
  state: OrderState,
  absPolicies: ABSPolicy[],
  totals: { grossTotal: number; totalDiscount: number; netTotal: number }
): DraftOrder {
  const absItem = state.items.find((i) => i.absPolicyId);
  const selectedPolicyId = absItem?.absPolicyId ?? state.selectedAbsPolicyId ?? null;
  const isAbs = state.paymentMode === "Cash" && (state.cashType === "ABS" || !!absItem);
  const absPolicyName = selectedPolicyId
    ? absPolicies.find((p) => p.id === selectedPolicyId)?.name
    : undefined;

  return {
    id: state.activeDraftId ?? Date.now().toString() + Math.random().toString(36).slice(2, 8),
    date: new Date().toISOString(),
    paymentMode: state.paymentMode,
    cashType: isAbs ? "ABS" : state.cashType,
    selectedAbsPolicyId: state.paymentMode === "Cash" ? selectedPolicyId : null,
    absPolicyName,
    whtRate: state.whtRate,
    items: state.items.map((i) => ({
      product: { ...i.product },
      quantity: i.quantity,
      absPolicyId: i.absPolicyId,
    })),
    grossTotal: totals.grossTotal,
    totalDiscount: totals.totalDiscount,
    netTotal: totals.netTotal,
    revisedFrom: state.revisedFrom,
  };
}

export interface SMSGroup {
  label: string;        // e.g. "ABS · Kharif Policy", "Cash", "BG", "Credit"
  policyId: string | null;
  policyName: string | null;
  smsText: string;
  items: OrderItem[];
}

/**
 * Splits order items into SMS groups using per-item absPolicyId:
 * - BG / Credit: always 1 group
 * - Cash: grouped by item.absPolicyId (set by user in AddItemCard)
 *   null absPolicyId → plain Cash group
 */
export function generateSMSGroups(
  state: OrderState,
  absPolicies: ABSPolicy[],
  getActivePolicies: () => ABSPolicy[]
): SMSGroup[] {
  if (state.items.length === 0) return [];

  const itemsStr = (items: OrderItem[]) =>
    items.map((i) => `${i.product.code} ${i.quantity}`).join(",");

  if (state.paymentMode === "BG") {
    return [{
      label: "BG Order",
      policyId: null,
      policyName: null,
      smsText: `BG ${itemsStr(state.items)}`,
      items: state.items,
    }];
  }

  if (state.paymentMode === "Credit") {
    return [{
      label: "Credit Order",
      policyId: null,
      policyName: null,
      smsText: `CR ${itemsStr(state.items)}`,
      items: state.items,
    }];
  }

  // Cash — group by per-item absPolicyId
  const groups = new Map<string, { policyId: string | null; policyName: string | null; items: OrderItem[] }>();

  for (const item of state.items) {
    const key = item.absPolicyId ?? "none";

    if (!groups.has(key)) {
      if (item.absPolicyId) {
        const policy = absPolicies.find((p) => p.id === item.absPolicyId);
        groups.set(key, { policyId: item.absPolicyId, policyName: policy?.name ?? null, items: [] });
      } else {
        groups.set(key, { policyId: null, policyName: null, items: [] });
      }
    }
    groups.get(key)!.items.push(item);
  }

  const result: SMSGroup[] = [];

  for (const [key, group] of groups.entries()) {
    if (key === "none") {
      result.push({
        label: "Cash Order",
        policyId: null,
        policyName: null,
        smsText: itemsStr(group.items),
        items: group.items,
      });
    } else {
      const suffix = group.policyName ? ` [${group.policyName}]` : "";
      result.push({
        label: `ABS · ${group.policyName ?? "Policy"}`,
        policyId: group.policyId,
        policyName: group.policyName,
        smsText: `ABS ${itemsStr(group.items)}${suffix}`,
        items: group.items,
      });
    }
  }

  return result;
}

// Keep for backward compatibility
export function generateSMS(
  state: OrderState,
  absPolicyName?: string
): string {
  if (state.items.length === 0) return "";
  const itemsStr = state.items.map((item) => `${item.product.code} ${item.quantity}`).join(",");
  if (state.paymentMode === "BG") return `BG ${itemsStr}`;
  if (state.paymentMode === "Credit") return `CR ${itemsStr}`;
  if (state.paymentMode === "Cash" && state.cashType === "ABS") {
    const suffix = absPolicyName ? ` [${absPolicyName}]` : "";
    return `ABS ${itemsStr}${suffix}`;
  }
  return itemsStr;
}

interface OrderContextValue {
  state: OrderState;
  addItem: (product: Product) => void;
  removeItem: (code: string) => void;
  setQuantity: (code: string, quantity: number) => void;
  setItemPolicy: (code: string, policyId: string | null) => void;
  setQuantityAndPolicy: (code: string, quantity: number, policyId: string | null) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  setCashType: (cashType: CashType) => void;
  setAbsPolicy: (policyId: string | null) => void;
  setWhtRate: (rate: number) => void;
  loadOrderForRevision: (payload: {
    items: OrderItem[];
    paymentMode: PaymentMode;
    cashType: CashType;
    selectedAbsPolicyId: string | null;
    whtRate: number;
    revisedFrom: RevisionInfo;
  }) => void;
  loadDraft: (payload: {
    items: OrderItem[];
    paymentMode: PaymentMode;
    cashType: CashType;
    selectedAbsPolicyId: string | null;
    whtRate: number;
    revisedFrom: RevisionInfo | null;
    activeDraftId: string | null;
  }) => void;
  setActiveDraftId: (activeDraftId: string | null) => void;
  markCartSavedAsDraft: (draftId: string) => void;
  clearOrder: () => void;
}

const OrderContext = createContext<OrderContextValue>({
  state: {
    items: [],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: DEFAULT_WHT_RATE,
    revisedFrom: null,
    activeDraftId: null,
  },
  addItem: () => {},
  removeItem: () => {},
  setQuantity: () => {},
  setItemPolicy: () => {},
  setQuantityAndPolicy: () => {},
  setPaymentMode: () => {},
  setCashType: () => {},
  setAbsPolicy: () => {},
  setWhtRate: () => {},
  loadOrderForRevision: () => {},
  loadDraft: () => {},
  setActiveDraftId: () => {},
  markCartSavedAsDraft: () => {},
  clearOrder: () => {},
});

export function OrderProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(orderReducer, {
    items: [],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: DEFAULT_WHT_RATE,
    revisedFrom: null,
    activeDraftId: null,
  });
  const [persistentOrderReady, setPersistentOrderReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(AUTO_DRAFT_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as AutoDraftData;
            if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
              dispatch({
                type: "LOAD_DRAFT",
                items: parsed.items,
                paymentMode: parsed.paymentMode ?? "Cash",
                cashType: parsed.cashType ?? "Regular",
                selectedAbsPolicyId: parsed.selectedAbsPolicyId ?? null,
                whtRate: typeof parsed.whtRate === "number" ? parsed.whtRate : DEFAULT_WHT_RATE,
                revisedFrom: parsed.revisedFrom ?? null,
                activeDraftId: parsed.activeDraftId ?? null,
              });
            }
          } catch {}
        }
      })
      .finally(() => {
        setPersistentOrderReady(true);
      });
  }, []);

  useEffect(() => {
    if (!persistentOrderReady) return;
    if (state.items.length === 0) {
      AsyncStorage.removeItem(AUTO_DRAFT_STORAGE_KEY).catch(() => {});
      return;
    }
    const payload: AutoDraftData = {
      items: state.items,
      paymentMode: state.paymentMode,
      cashType: state.cashType,
      selectedAbsPolicyId: state.selectedAbsPolicyId,
      whtRate: state.whtRate,
      revisedFrom: state.revisedFrom,
      activeDraftId: state.activeDraftId,
      updatedAt: new Date().toISOString(),
    };
    AsyncStorage.setItem(AUTO_DRAFT_STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
  }, [state, persistentOrderReady]);

  const addItem = useCallback((product: Product) => dispatch({ type: "ADD_ITEM", product }), []);
  const removeItem = useCallback((code: string) => dispatch({ type: "REMOVE_ITEM", code }), []);
  const setQuantity = useCallback((code: string, quantity: number) =>
    dispatch({ type: "SET_QUANTITY", code, quantity }), []);
  const setItemPolicy = useCallback((code: string, policyId: string | null) =>
    dispatch({ type: "SET_ITEM_POLICY", code, policyId }), []);
  const setQuantityAndPolicy = useCallback((code: string, quantity: number, policyId: string | null) =>
    dispatch({ type: "SET_QUANTITY_AND_POLICY", code, quantity, policyId }), []);
  const setPaymentMode = useCallback((mode: PaymentMode) =>
    dispatch({ type: "SET_PAYMENT_MODE", mode }), []);
  const setCashType = useCallback((cashType: CashType) =>
    dispatch({ type: "SET_CASH_TYPE", cashType }), []);
  const setAbsPolicy = useCallback((policyId: string | null) =>
    dispatch({ type: "SET_ABS_POLICY", policyId }), []);
  const setWhtRate = useCallback((rate: number) =>
    dispatch({ type: "SET_WHT_RATE", rate }), []);
  const loadOrderForRevision = useCallback(
    (payload: {
      items: OrderItem[];
      paymentMode: PaymentMode;
      cashType: CashType;
      selectedAbsPolicyId: string | null;
      whtRate: number;
      revisedFrom: RevisionInfo;
    }) => dispatch({ type: "LOAD_ORDER_FOR_REVISION", ...payload }),
    []
  );
  const loadDraft = useCallback(
    (payload: {
      items: OrderItem[];
      paymentMode: PaymentMode;
      cashType: CashType;
      selectedAbsPolicyId: string | null;
      whtRate: number;
      revisedFrom: RevisionInfo | null;
      activeDraftId: string | null;
    }) => {
      dispatch({ type: "LOAD_DRAFT", ...payload });
    },
    []
  );
  const setActiveDraftId = useCallback(
    (activeDraftId: string | null) => dispatch({ type: "SET_ACTIVE_DRAFT_ID", activeDraftId }),
    []
  );
  const markCartSavedAsDraft = useCallback((draftId: string) => {
    dispatch({ type: "SET_ACTIVE_DRAFT_ID", activeDraftId: draftId });
  }, []);
  const clearOrder = useCallback(() => {
    AsyncStorage.removeItem(AUTO_DRAFT_STORAGE_KEY).catch(() => {});
    dispatch({ type: "CLEAR_ORDER" });
  }, []);

  return (
    <OrderContext.Provider value={{
      state, addItem, removeItem, setQuantity, setItemPolicy, setQuantityAndPolicy,
      setPaymentMode, setCashType, setAbsPolicy, setWhtRate, loadOrderForRevision, loadDraft,
      setActiveDraftId, markCartSavedAsDraft, clearOrder,
    }}>
      {children}
    </OrderContext.Provider>
  );
}

export function useOrder() {
  return useContext(OrderContext);
}