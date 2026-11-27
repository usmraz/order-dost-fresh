import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CategoryDiscountRates,
  DEFAULT_CATEGORY_DISCOUNTS,
  DEFAULT_PRODUCTS,
  Product,
  Category,
} from "@/constants/defaultData";
import type { OrderItem, RevisionInfo } from "@/context/OrderContext";

export interface ABSPolicy {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  active: boolean;
  extraDiscountPercent: number;
  productCodes: string[];
}

export interface ArchivedOrder {
  id: string;
  date: string;
  paymentMode: "Cash" | "BG" | "Credit" | "ABS";
  cashType: "Regular" | "ABS";
  absPolicyId?: string;
  absPolicyName?: string;
  absPolicyNames?: string[];
  whtRate?: number;
  whtAmount?: number;
  finalAmount?: number;
  creditTotal?: number;
  creditStatus?: "Unpaid" | "Paid";
  items: {
    productCode: string;
    productName: string;
    quantity: number;
    packSize?: string;
    pricePerPack?: number;
    categoryDiscountPercent?: number;
    absPolicyId?: string | null;
    absPolicyName?: string | null;
    absDiscountPercent?: number;
    netValue: number;
  }[];
  grossTotal: number;
  totalDiscount: number;
  netTotal: number;
  smsText: string;
  status?: "Revised";
  revisedFromOrderId?: string;
  revisedFromDate?: string;
  deliveryCheck?: DeliveryCheckData;
}

export type DeliveryShortageReason =
  | "Not Available"
  | "Short Supply"
  | "Damaged"
  | "Missing";

export type DeliveryStatus = "OK" | "With Changes";

export interface DeliveryCheckItem {
  productCode: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  shortageQty: number;
  excessQty: number;
  reason?: DeliveryShortageReason;
}

export interface DeliveryCheckData {
  status: DeliveryStatus;
  checkedAt: string;
  items: DeliveryCheckItem[];
}

export interface WelcomeSummary {
  lastNotDeliveredText: string;
  lastNotAvailableText: string;
  purchasedThisMonth: number;
  purchasedThisYear: number;
  monthKey: string;
  yearKey: string;
  updatedAt: string;
}

export interface DraftOrder {
  id: string;
  date: string;
  paymentMode: "Cash" | "BG" | "Credit";
  cashType: "Regular" | "ABS";
  selectedAbsPolicyId: string | null;
  absPolicyName?: string;
  whtRate: number;
  items: OrderItem[];
  grossTotal: number;
  totalDiscount: number;
  netTotal: number;
  revisedFrom?: RevisionInfo | null;
}

interface AppData {
  products: Product[];
  categoryDiscounts: Record<Category, CategoryDiscountRates>;
  absPolicies: ABSPolicy[];
  orders: ArchivedOrder[];
  loaded: boolean;
}

type AppDataAction =
  | { type: "LOAD"; data: Omit<AppData, "loaded"> }
  | { type: "SET_PRODUCTS"; products: Product[] }
  | { type: "UPDATE_PRODUCT"; product: Product }
  | { type: "ADD_PRODUCT"; product: Product }
  | { type: "DELETE_PRODUCT"; code: string }
  | { type: "SET_CATEGORY_DISCOUNTS"; discounts: Record<Category, CategoryDiscountRates> }
  | { type: "UPDATE_CATEGORY"; category: Category; rates: CategoryDiscountRates }
  | { type: "ADD_ABS_POLICY"; policy: ABSPolicy }
  | { type: "UPDATE_ABS_POLICY"; policy: ABSPolicy }
  | { type: "DELETE_ABS_POLICY"; id: string }
  | { type: "ARCHIVE_ORDER"; order: ArchivedOrder }
  | { type: "MARK_ORDER_REVISED"; id: string }
  | { type: "SAVE_DELIVERY_CHECK"; orderId: string; deliveryCheck: DeliveryCheckData }
  | { type: "DELETE_ORDER"; id: string }
  | { type: "IMPORT"; data: Omit<AppData, "loaded"> };

const STORAGE_KEY = "order_dost_app_data_v5";
const DRAFTS_STORAGE_KEY = "order_dost_drafts_v1";
const WELCOME_SUMMARY_STORAGE_KEY = "order_dost_welcome_summary_v1";

function getCurrentMonthYearKeys(): { monthKey: string; yearKey: string } {
  const now = new Date();
  const yearKey = String(now.getFullYear());
  const monthKey = `${yearKey}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return { monthKey, yearKey };
}

function createDefaultWelcomeSummary(): WelcomeSummary {
  const { monthKey, yearKey } = getCurrentMonthYearKeys();
  return {
    lastNotDeliveredText: "All delivered OK",
    lastNotAvailableText: "No unavailable products",
    purchasedThisMonth: 0,
    purchasedThisYear: 0,
    monthKey,
    yearKey,
    updatedAt: new Date().toISOString(),
  };
}

function computeWelcomeSummaryFromOrders(orders: ArchivedOrder[]): WelcomeSummary {
  const { monthKey, yearKey } = getCurrentMonthYearKeys();
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();

  let purchasedThisMonth = 0;
  let purchasedThisYear = 0;

  for (const o of orders) {
    if (o.status === "Revised") continue;
    const d = new Date(o.date);
    if (isNaN(d.getTime())) continue;
    if (d.getFullYear() === curYear) {
      purchasedThisYear += o.netTotal;
      if (d.getMonth() === curMonth) {
        purchasedThisMonth += o.netTotal;
      }
    }
  }

  // Latest delivery-checked order
  const checkedOrders = orders
    .filter((o) => !!o.deliveryCheck)
    .sort((a, b) =>
      (b.deliveryCheck!.checkedAt || b.date).localeCompare(a.deliveryCheck!.checkedAt || a.date)
    );
  let lastNotDeliveredText = "All delivered OK";
  if (checkedOrders.length > 0) {
    const missing = checkedOrders[0].deliveryCheck!.items.filter((i) => i.shortageQty > 0);
    if (missing.length > 0) {
      lastNotDeliveredText = missing
        .map((i) => `${i.productName} - ${i.shortageQty} ${i.shortageQty === 1 ? "ctn" : "ctns"} missing`)
        .join(", ");
    }
  }

  // Latest revised order
  const revisedOrders = orders
    .filter((o) => !!o.revisedFromOrderId)
    .sort((a, b) => b.date.localeCompare(a.date));
  let lastNotAvailableText = "No unavailable products";
  if (revisedOrders.length > 0) {
    const rev = revisedOrders[0];
    const orig = orders.find((o) => o.id === rev.revisedFromOrderId);
    if (orig) {
      const revCodes = new Set(rev.items.map((i) => i.productCode));
      const removed = orig.items.filter((i) => !revCodes.has(i.productCode));
      if (removed.length > 0) {
        lastNotAvailableText = removed
          .map((r) => `${r.productName} - Removed in Revised Order`)
          .join(", ");
      }
    }
  }

  return {
    lastNotDeliveredText,
    lastNotAvailableText,
    purchasedThisMonth,
    purchasedThisYear,
    monthKey,
    yearKey,
    updatedAt: new Date().toISOString(),
  };
}

function reducer(state: AppData, action: AppDataAction): AppData {
  let next: AppData;
  switch (action.type) {
    case "LOAD":
      return { ...action.data, loaded: true };
    case "SET_PRODUCTS":
      next = { ...state, products: action.products };
      break;
    case "UPDATE_PRODUCT":
      next = {
        ...state,
        products: state.products.map((p) => (p.code === action.product.code ? action.product : p)),
      };
      break;
    case "ADD_PRODUCT":
      next = { ...state, products: [...state.products, action.product] };
      break;
    case "DELETE_PRODUCT":
      next = { ...state, products: state.products.filter((p) => p.code !== action.code) };
      break;
    case "SET_CATEGORY_DISCOUNTS":
      next = { ...state, categoryDiscounts: action.discounts };
      break;
    case "UPDATE_CATEGORY":
      next = {
        ...state,
        categoryDiscounts: { ...state.categoryDiscounts, [action.category]: action.rates },
      };
      break;
    case "ADD_ABS_POLICY":
      next = { ...state, absPolicies: [...state.absPolicies, action.policy] };
      break;
    case "UPDATE_ABS_POLICY":
      next = {
        ...state,
        absPolicies: state.absPolicies.map((p) => (p.id === action.policy.id ? action.policy : p)),
      };
      break;
    case "DELETE_ABS_POLICY":
      next = { ...state, absPolicies: state.absPolicies.filter((p) => p.id !== action.id) };
      break;
    case "ARCHIVE_ORDER":
      next = { ...state, orders: [action.order, ...state.orders] };
      break;
    case "MARK_ORDER_REVISED":
      next = {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.id ? { ...o, status: "Revised" } : o
        ),
      };
      break;
    case "SAVE_DELIVERY_CHECK":
      next = {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.orderId ? { ...o, deliveryCheck: action.deliveryCheck } : o
        ),
      };
      break;
    case "DELETE_ORDER":
      next = { ...state, orders: state.orders.filter((o) => o.id !== action.id) };
      break;
    case "IMPORT":
      next = { ...action.data, loaded: true };
      break;
    default:
      return state;
  }
  persist(next);
  return next;
}

async function persist(state: AppData) {
  const { loaded, ...data } = state;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

interface AppDataContextValue {
  data: AppData;
  drafts: DraftOrder[];
  welcomeSummary: WelcomeSummary;
  welcomeSummaryLoaded: boolean;
  recalculateWelcomeSummary: () => void;
  setProducts: (products: Product[]) => void;
  updateProduct: (product: Product) => void;
  addProduct: (product: Product) => void;
  deleteProduct: (code: string) => void;
  updateCategory: (category: Category, rates: CategoryDiscountRates) => void;
  addABSPolicy: (policy: ABSPolicy) => void;
  updateABSPolicy: (policy: ABSPolicy) => void;
  deleteABSPolicy: (id: string) => void;
  archiveOrder: (order: ArchivedOrder) => void;
  markOrderRevised: (id: string) => void;
  saveDeliveryCheck: (orderId: string, deliveryCheck: DeliveryCheckData) => void;
  deleteOrder: (id: string) => void;
  saveDraft: (draft: DraftOrder) => void;
  deleteDraft: (id: string) => void;
  importData: (data: Omit<AppData, "loaded">) => void;
  exportData: () => Omit<AppData, "loaded">;
  getActivePolicies: () => ABSPolicy[];
  getEffectiveABSDiscount: (productCode: string, policies?: ABSPolicy[]) => { rate: number; policyName: string } | null;
}

const AppDataContext = createContext<AppDataContextValue>({} as AppDataContextValue);

const initialState: AppData = {
  products: DEFAULT_PRODUCTS,
  categoryDiscounts: DEFAULT_CATEGORY_DISCOUNTS,
  absPolicies: [],
  orders: [],
  loaded: false,
};

function isPolicyExpired(policy: ABSPolicy): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(policy.endDate);
  end.setHours(23, 59, 59, 999);
  return today > end;
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const [data, dispatch] = useReducer(reducer, initialState);
  const [drafts, setDrafts] = useState<DraftOrder[]>([]);
  const [welcomeSummary, setWelcomeSummary] = useState<WelcomeSummary>(createDefaultWelcomeSummary);
  const [welcomeSummaryLoaded, setWelcomeSummaryLoaded] = useState(false);

  const persistWelcomeSummary = useCallback((summary: WelcomeSummary) => {
    AsyncStorage.setItem(WELCOME_SUMMARY_STORAGE_KEY, JSON.stringify(summary)).catch(() => {});
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const saved = JSON.parse(raw);
          dispatch({ type: "LOAD", data: saved });
        } catch {
          dispatch({ type: "LOAD", data: initialState });
        }
      } else {
        dispatch({ type: "LOAD", data: initialState });
      }
    });

    AsyncStorage.getItem(DRAFTS_STORAGE_KEY).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setDrafts(parsed);
        } catch {}
      }
    });

    AsyncStorage.getItem(WELCOME_SUMMARY_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as WelcomeSummary;
            if (parsed && typeof parsed.purchasedThisMonth === "number") {
              const { monthKey, yearKey } = getCurrentMonthYearKeys();
              setWelcomeSummary({
                ...parsed,
                purchasedThisMonth: parsed.monthKey === monthKey ? parsed.purchasedThisMonth : 0,
                purchasedThisYear: parsed.yearKey === yearKey ? parsed.purchasedThisYear : 0,
                monthKey,
                yearKey,
              });
            }
          } catch {}
        }
      })
      .finally(() => {
        setWelcomeSummaryLoaded(true);
      });
  }, []);

  const persistDrafts = useCallback((nextDrafts: DraftOrder[]) => {
    AsyncStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(nextDrafts)).catch(() => {});
  }, []);

  const saveDraft = useCallback(
    (draft: DraftOrder) => {
      setDrafts((prev) => {
        const exists = prev.some((d) => d.id === draft.id);
        const next = exists
          ? [draft, ...prev.filter((d) => d.id !== draft.id)]
          : [draft, ...prev];
        persistDrafts(next);
        return next;
      });
    },
    [persistDrafts]
  );

  const deleteDraft = useCallback(
    (id: string) => {
      setDrafts((prev) => {
        const next = prev.filter((d) => d.id !== id);
        persistDrafts(next);
        return next;
      });
    },
    [persistDrafts]
  );

  const setProducts = useCallback((products: Product[]) => dispatch({ type: "SET_PRODUCTS", products }), []);
  const updateProduct = useCallback((product: Product) => dispatch({ type: "UPDATE_PRODUCT", product }), []);
  const addProduct = useCallback((product: Product) => dispatch({ type: "ADD_PRODUCT", product }), []);
  const deleteProduct = useCallback((code: string) => dispatch({ type: "DELETE_PRODUCT", code }), []);
  const updateCategory = useCallback((category: Category, rates: CategoryDiscountRates) =>
    dispatch({ type: "UPDATE_CATEGORY", category, rates }), []);
  const addABSPolicy = useCallback((policy: ABSPolicy) => dispatch({ type: "ADD_ABS_POLICY", policy }), []);
  const updateABSPolicy = useCallback((policy: ABSPolicy) => dispatch({ type: "UPDATE_ABS_POLICY", policy }), []);
  const deleteABSPolicy = useCallback((id: string) => dispatch({ type: "DELETE_ABS_POLICY", id }), []);
  const archiveOrder = useCallback(
    (order: ArchivedOrder) => {
      dispatch({ type: "ARCHIVE_ORDER", order });
      const { monthKey, yearKey } = getCurrentMonthYearKeys();
      const now = new Date();
      const orderDate = new Date(order.date);
      const isSameYear = !isNaN(orderDate.getTime()) && orderDate.getFullYear() === now.getFullYear();
      const isSameMonth = isSameYear && orderDate.getMonth() === now.getMonth();

      let nextNotAvailable: string | undefined;
      if (order.revisedFromOrderId) {
        const orig = data.orders.find((o) => o.id === order.revisedFromOrderId);
        if (orig) {
          const revCodes = new Set(order.items.map((i) => i.productCode));
          const removed = orig.items.filter((i) => !revCodes.has(i.productCode));
          nextNotAvailable =
            removed.length > 0
              ? removed.map((r) => `${r.productName} - Removed in Revised Order`).join(", ")
              : "No unavailable products";
        }
      }

      setWelcomeSummary((prev) => {
        const baseMonth = prev.monthKey === monthKey ? prev.purchasedThisMonth : 0;
        const baseYear = prev.yearKey === yearKey ? prev.purchasedThisYear : 0;
        const next: WelcomeSummary = {
          lastNotDeliveredText: prev.lastNotDeliveredText,
          lastNotAvailableText: nextNotAvailable ?? prev.lastNotAvailableText,
          purchasedThisMonth: isSameMonth ? baseMonth + order.netTotal : baseMonth,
          purchasedThisYear: isSameYear ? baseYear + order.netTotal : baseYear,
          monthKey,
          yearKey,
          updatedAt: new Date().toISOString(),
        };
        persistWelcomeSummary(next);
        return next;
      });
    },
    [data.orders, persistWelcomeSummary]
  );

  const markOrderRevised = useCallback(
    (id: string) => {
      dispatch({ type: "MARK_ORDER_REVISED", id });
      const orig = data.orders.find((o) => o.id === id);
      if (orig && orig.status !== "Revised") {
        const { monthKey, yearKey } = getCurrentMonthYearKeys();
        const now = new Date();
        const origDate = new Date(orig.date);
        const isSameYear = !isNaN(origDate.getTime()) && origDate.getFullYear() === now.getFullYear();
        const isSameMonth = isSameYear && origDate.getMonth() === now.getMonth();
        if (isSameYear || isSameMonth) {
          setWelcomeSummary((prev) => {
            const baseMonth = prev.monthKey === monthKey ? prev.purchasedThisMonth : 0;
            const baseYear = prev.yearKey === yearKey ? prev.purchasedThisYear : 0;
            const next: WelcomeSummary = {
              ...prev,
              purchasedThisMonth: isSameMonth ? Math.max(0, baseMonth - orig.netTotal) : baseMonth,
              purchasedThisYear: isSameYear ? Math.max(0, baseYear - orig.netTotal) : baseYear,
              monthKey,
              yearKey,
              updatedAt: new Date().toISOString(),
            };
            persistWelcomeSummary(next);
            return next;
          });
        }
      }
    },
    [data.orders, persistWelcomeSummary]
  );

  const saveDeliveryCheck = useCallback(
    (orderId: string, deliveryCheck: DeliveryCheckData) => {
      dispatch({ type: "SAVE_DELIVERY_CHECK", orderId, deliveryCheck });
      const missing = deliveryCheck.items.filter((i) => i.shortageQty > 0);
      const nextNotDelivered =
        missing.length > 0
          ? missing
              .map((i) => `${i.productName} - ${i.shortageQty} ${i.shortageQty === 1 ? "ctn" : "ctns"} missing`)
              .join(", ")
          : "All delivered OK";
      setWelcomeSummary((prev) => {
        const next: WelcomeSummary = {
          ...prev,
          lastNotDeliveredText: nextNotDelivered,
          updatedAt: new Date().toISOString(),
        };
        persistWelcomeSummary(next);
        return next;
      });
    },
    [persistWelcomeSummary]
  );

  const recalculateWelcomeSummary = useCallback(() => {
    const computed = computeWelcomeSummaryFromOrders(data.orders);
    setWelcomeSummary(computed);
    persistWelcomeSummary(computed);
  }, [data.orders, persistWelcomeSummary]);
  const deleteOrder = useCallback((id: string) => dispatch({ type: "DELETE_ORDER", id }), []);
  const importData = useCallback((d: Omit<AppData, "loaded">) => dispatch({ type: "IMPORT", data: d }), []);
  const exportData = useCallback(() => {
    const { loaded, ...exportable } = data;
    return exportable;
  }, [data]);

  const getActivePolicies = useCallback((): ABSPolicy[] => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return data.absPolicies.filter((p) => {
      if (!p.active) return false;
      if (isPolicyExpired(p)) return false;
      const start = new Date(p.startDate);
      start.setHours(0, 0, 0, 0);
      return today >= start;
    });
  }, [data.absPolicies]);

  const getEffectiveABSDiscount = useCallback(
    (productCode: string, policies?: ABSPolicy[]): { rate: number; policyName: string } | null => {
      const activePolicies = policies ?? getActivePolicies();
      const matching = activePolicies.filter((p) => p.productCodes.includes(productCode));
      if (matching.length === 0) return null;
      const best = matching.reduce((max, p) =>
        p.extraDiscountPercent > max.extraDiscountPercent ? p : max
      );
      return { rate: best.extraDiscountPercent, policyName: best.name };
    },
    [getActivePolicies]
  );

  return (
    <AppDataContext.Provider
      value={{
        data,
        drafts,
        welcomeSummary,
        welcomeSummaryLoaded,
        recalculateWelcomeSummary,
        setProducts,
        updateProduct,
        addProduct,
        deleteProduct,
        updateCategory,
        addABSPolicy,
        updateABSPolicy,
        deleteABSPolicy,
        archiveOrder,
        markOrderRevised,
        saveDeliveryCheck,
        deleteOrder,
        saveDraft,
        deleteDraft,
        importData,
        exportData,
        getActivePolicies,
        getEffectiveABSDiscount,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  return useContext(AppDataContext);
}
