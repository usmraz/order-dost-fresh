import { Category, CategoryDiscountRates, Product } from "@/constants/defaultData";
import { ABSPolicy } from "@/context/AppDataContext";
import React, { createContext, useCallback, useContext, useReducer } from "react";

export type PaymentMode = "Cash" | "BG" | "Credit";
export type CashType = "Regular" | "ABS";

export const DEFAULT_WHT_RATE = 0.5;

export interface OrderItem {
  product: Product;
  quantity: number;
}

export interface OrderState {
  items: OrderItem[];
  paymentMode: PaymentMode;
  cashType: CashType;
  selectedAbsPolicyId: string | null;
  whtRate: number;
}

type OrderAction =
  | { type: "ADD_ITEM"; product: Product }
  | { type: "REMOVE_ITEM"; code: string }
  | { type: "SET_QUANTITY"; code: string; quantity: number }
  | { type: "SET_PAYMENT_MODE"; mode: PaymentMode }
  | { type: "SET_CASH_TYPE"; cashType: CashType }
  | { type: "SET_ABS_POLICY"; policyId: string | null }
  | { type: "SET_WHT_RATE"; rate: number }
  | { type: "CLEAR_ORDER" };

function orderReducer(state: OrderState, action: OrderAction): OrderState {
  switch (action.type) {
    case "ADD_ITEM": {
      const exists = state.items.find((i) => i.product.code === action.product.code);
      if (exists) return state;
      return { ...state, items: [...state.items, { product: action.product, quantity: 1 }] };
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
    case "SET_PAYMENT_MODE":
      return { ...state, paymentMode: action.mode, cashType: "Regular", selectedAbsPolicyId: null };
    case "SET_CASH_TYPE":
      return { ...state, cashType: action.cashType, selectedAbsPolicyId: null };
    case "SET_ABS_POLICY":
      return { ...state, selectedAbsPolicyId: action.policyId };
    case "SET_WHT_RATE":
      return { ...state, whtRate: action.rate };
    case "CLEAR_ORDER":
      return { ...state, items: [] };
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

  if (state.paymentMode === "Cash" && state.cashType === "ABS") {
    let activePolicies = absPolicies;
    if (state.selectedAbsPolicyId) {
      activePolicies = absPolicies.filter((p) => p.id === state.selectedAbsPolicyId);
    }
    const absResult = getEffectiveABSDiscount(item.product.code, activePolicies);
    if (absResult) {
      return baseRate + absResult.rate;
    }
    return baseRate;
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

export function generateSMS(
  state: OrderState,
  absPolicyName?: string
): string {
  if (state.items.length === 0) return "";
  const itemsStr = state.items.map((item) => `${item.product.code} ${item.quantity}`).join(", ");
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
  setPaymentMode: (mode: PaymentMode) => void;
  setCashType: (cashType: CashType) => void;
  setAbsPolicy: (policyId: string | null) => void;
  setWhtRate: (rate: number) => void;
  clearOrder: () => void;
}

const OrderContext = createContext<OrderContextValue>({
  state: { items: [], paymentMode: "Cash", cashType: "Regular", selectedAbsPolicyId: null, whtRate: DEFAULT_WHT_RATE },
  addItem: () => {},
  removeItem: () => {},
  setQuantity: () => {},
  setPaymentMode: () => {},
  setCashType: () => {},
  setAbsPolicy: () => {},
  setWhtRate: () => {},
  clearOrder: () => {},
});

export function OrderProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(orderReducer, {
    items: [],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: DEFAULT_WHT_RATE,
  });

  const addItem = useCallback((product: Product) => dispatch({ type: "ADD_ITEM", product }), []);
  const removeItem = useCallback((code: string) => dispatch({ type: "REMOVE_ITEM", code }), []);
  const setQuantity = useCallback((code: string, quantity: number) =>
    dispatch({ type: "SET_QUANTITY", code, quantity }), []);
  const setPaymentMode = useCallback((mode: PaymentMode) =>
    dispatch({ type: "SET_PAYMENT_MODE", mode }), []);
  const setCashType = useCallback((cashType: CashType) =>
    dispatch({ type: "SET_CASH_TYPE", cashType }), []);
  const setAbsPolicy = useCallback((policyId: string | null) =>
    dispatch({ type: "SET_ABS_POLICY", policyId }), []);
  const setWhtRate = useCallback((rate: number) =>
    dispatch({ type: "SET_WHT_RATE", rate }), []);
  const clearOrder = useCallback(() => dispatch({ type: "CLEAR_ORDER" }), []);

  return (
    <OrderContext.Provider value={{
      state, addItem, removeItem, setQuantity,
      setPaymentMode, setCashType, setAbsPolicy, setWhtRate, clearOrder,
    }}>
      {children}
    </OrderContext.Provider>
  );
}

export function useOrder() {
  return useContext(OrderContext);
}