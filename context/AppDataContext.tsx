import React, { createContext, useCallback, useContext, useEffect, useReducer } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  CategoryDiscountRates,
  DEFAULT_CATEGORY_DISCOUNTS,
  DEFAULT_PRODUCTS,
  Product,
  Category,
} from "@/constants/defaultData";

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
  paymentMode: "Cash" | "BG" | "Credit";
  cashType: "Regular" | "ABS";
  absPolicyId?: string;
  absPolicyName?: string;
  items: { productCode: string; productName: string; quantity: number; netValue: number }[];
  grossTotal: number;
  totalDiscount: number;
  netTotal: number;
  smsText: string;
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
  | { type: "DELETE_ORDER"; id: string }
  | { type: "IMPORT"; data: Omit<AppData, "loaded"> };

const STORAGE_KEY = "order_dost_app_data_v5";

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
  setProducts: (products: Product[]) => void;
  updateProduct: (product: Product) => void;
  addProduct: (product: Product) => void;
  deleteProduct: (code: string) => void;
  updateCategory: (category: Category, rates: CategoryDiscountRates) => void;
  addABSPolicy: (policy: ABSPolicy) => void;
  updateABSPolicy: (policy: ABSPolicy) => void;
  deleteABSPolicy: (id: string) => void;
  archiveOrder: (order: ArchivedOrder) => void;
  deleteOrder: (id: string) => void;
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
  }, []);

  const setProducts = useCallback((products: Product[]) => dispatch({ type: "SET_PRODUCTS", products }), []);
  const updateProduct = useCallback((product: Product) => dispatch({ type: "UPDATE_PRODUCT", product }), []);
  const addProduct = useCallback((product: Product) => dispatch({ type: "ADD_PRODUCT", product }), []);
  const deleteProduct = useCallback((code: string) => dispatch({ type: "DELETE_PRODUCT", code }), []);
  const updateCategory = useCallback((category: Category, rates: CategoryDiscountRates) =>
    dispatch({ type: "UPDATE_CATEGORY", category, rates }), []);
  const addABSPolicy = useCallback((policy: ABSPolicy) => dispatch({ type: "ADD_ABS_POLICY", policy }), []);
  const updateABSPolicy = useCallback((policy: ABSPolicy) => dispatch({ type: "UPDATE_ABS_POLICY", policy }), []);
  const deleteABSPolicy = useCallback((id: string) => dispatch({ type: "DELETE_ABS_POLICY", id }), []);
  const archiveOrder = useCallback((order: ArchivedOrder) => dispatch({ type: "ARCHIVE_ORDER", order }), []);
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
        setProducts,
        updateProduct,
        addProduct,
        deleteProduct,
        updateCategory,
        addABSPolicy,
        updateABSPolicy,
        deleteABSPolicy,
        archiveOrder,
        deleteOrder,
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
