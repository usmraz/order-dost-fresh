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
import type { SavedSmsProgress } from "@/utils/smsWorkflow";
import { parseYMD, toYMD } from "@/utils/orderReport";
import { normalizeCode } from "@/utils/priceListPdf";
import type { TaxType } from "@/utils/taxRates";

export interface ABSPolicy {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  active: boolean;
  extraDiscountPercent: number;
  absAmount: number;
  productCodes: string[];
}

export interface CreditPaymentEntry {
  id: string;
  date: string;
  amount: number;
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
  salesTaxRate?: number;
  furtherTaxRate?: number;
  salesTaxAmount?: number;
  furtherTaxAmount?: number;
  finalAmount?: number;
  creditTotal?: number;
  creditStatus?: "Unpaid" | "Partial" | "Paid";
  creditDueDate?: string;
  creditPaidAmount?: number;
  creditPayments?: CreditPaymentEntry[];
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
    baseDiscount?: number;
    absDiscount?: number;
    netValue: number;
    taxType?: TaxType;
    salesTaxAmount?: number;
    furtherTaxAmount?: number;
    whtAmount?: number;
    finalValue?: number;
    paymentMode?: "Cash" | "BG" | "Credit" | "ABS";
    cashType?: "Regular" | "ABS";
    category?: Category;
  }[];
  grossTotal: number;
  totalDiscount: number;
  netTotal: number;
  smsText: string;
  status?: "Revised";
  isSuperseded?: boolean;
  supersededByOrderId?: string;
  supersededDate?: string;
  revisedFromOrderId?: string;
  revisedFromDate?: string;
  deliveryCheck?: DeliveryCheckData;
}

export function isOrderSuperseded(
  order: ArchivedOrder,
  allOrders: ArchivedOrder[]
): boolean {
  if (order.isSuperseded === true) return true;
  if (order.status === "Revised") return true;
  return allOrders.some((o) => o.revisedFromOrderId === order.id);
}

export function resolveLatestOrderInChain(
  order: ArchivedOrder,
  allOrders: ArchivedOrder[]
): ArchivedOrder {
  let current = order;
  const visited = new Set<string>([current.id]);
  while (true) {
    const next =
      (current.supersededByOrderId
        ? allOrders.find((o) => o.id === current.supersededByOrderId)
        : undefined) ??
      allOrders.find((o) => o.revisedFromOrderId === current.id);
    if (!next || visited.has(next.id)) break;
    visited.add(next.id);
    current = next;
  }
  return current;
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
  expectedPacks?: number;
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
  salesTaxRate?: number;
  furtherTaxRate?: number;
  items: OrderItem[];
  grossTotal: number;
  totalDiscount: number;
  netTotal: number;
  revisedFrom?: RevisionInfo | null;
  smsProgress?: SavedSmsProgress | null;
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
  | {
      type: "MARK_ORDER_REVISED";
      id: string;
      supersededByOrderId?: string;
      supersededDate?: string;
    }
  | { type: "SAVE_DELIVERY_CHECK"; orderId: string; deliveryCheck: DeliveryCheckData }
  | { type: "REVERT_DELIVERY_CHECK"; orderId: string; previousDeliveryCheck?: DeliveryCheckData }
  | { type: "RECORD_CREDIT_PAYMENT"; orderId: string; amount: number; paymentDate?: string }
  | { type: "MARK_CREDIT_ORDER_PAID"; orderId: string }
  | {
      type: "RESTORE_CREDIT_STATE";
      orderId: string;
      creditTotal?: number;
      creditStatus?: "Unpaid" | "Partial" | "Paid";
      creditPaidAmount?: number;
      creditDueDate?: string;
      creditPayments?: CreditPaymentEntry[];
    }
  | { type: "DELETE_ORDER"; id: string }
  | { type: "RESTORE_DELETED_ORDER"; order: ArchivedOrder; previousIndex?: number }
  | { type: "IMPORT"; data: Omit<AppData, "loaded"> };

const STORAGE_KEY = "order_dost_app_data_v5";
const DRAFTS_STORAGE_KEY = "order_dost_drafts_v1";
const WELCOME_SUMMARY_STORAGE_KEY = "order_dost_welcome_summary_v1";

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatDDMMMYYYY(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mmm = SHORT_MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  return `${dd}-${mmm}-${yyyy}`;
}

export function formatDeliveryDiscrepancyText(items: DeliveryCheckItem[]): string {
  const lines: string[] = [];
  for (const i of items) {
    const hasShort = i.shortageQty > 0;
    const hasExtra = i.excessQty > 0;
    if (hasShort && hasExtra) {
      lines.push(
        `${i.productName} - ${i.shortageQty} ${
          i.shortageQty === 1 ? "pack" : "packs"
        } Short, ${i.excessQty} ${i.excessQty === 1 ? "pack" : "packs"} Extra`
      );
    } else if (hasShort) {
      lines.push(
        `${i.productName} - ${i.shortageQty} ${
          i.shortageQty === 1 ? "pack" : "packs"
        } Short`
      );
    } else if (hasExtra) {
      lines.push(
        `${i.productName} - ${i.excessQty} ${
          i.excessQty === 1 ? "pack" : "packs"
        } Extra`
      );
    }
  }
  return lines.length > 0 ? lines.join("\n") : "All delivered OK";
}

export function formatUnavailableRemovedText(
  origItems: ArchivedOrder["items"],
  revOrder: ArchivedOrder
): string {
  const revCodes = new Set(revOrder.items.map((i) => i.productCode));
  const removed = origItems.filter((i) => !revCodes.has(i.productCode));
  if (removed.length === 0) return "No unavailable products";
  const revDateLabel = formatDDMMMYYYY(revOrder.date);
  return removed.map((r) => `${r.productName} - On ${revDateLabel}`).join("\n");
}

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
    if (isOrderSuperseded(o, orders)) continue;
    const d = new Date(o.date);
    if (isNaN(d.getTime())) continue;
    const orderTotal =
      o.finalAmount !== undefined
        ? o.finalAmount
        : o.netTotal +
          (o.salesTaxAmount ?? 0) +
          (o.furtherTaxAmount ?? 0) +
          (o.whtAmount ?? 0);
    if (d.getFullYear() === curYear) {
      purchasedThisYear += orderTotal;
      if (d.getMonth() === curMonth) {
        purchasedThisMonth += orderTotal;
      }
    }
  }

  // Latest delivery-checked active (non-superseded) order
  const checkedOrders = orders
    .filter((o) => !!o.deliveryCheck && !isOrderSuperseded(o, orders))
    .sort((a, b) =>
      (b.deliveryCheck!.checkedAt || b.date).localeCompare(a.deliveryCheck!.checkedAt || a.date)
    );
  let lastNotDeliveredText = "All delivered OK";
  if (checkedOrders.length > 0) {
    lastNotDeliveredText = formatDeliveryDiscrepancyText(
      checkedOrders[0].deliveryCheck!.items
    );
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
      lastNotAvailableText = formatUnavailableRemovedText(orig.items, rev);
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

function migrateProduct(p: Product): Product {
  return {
    ...p,
    unitSize: typeof p.unitSize === "string" ? p.unitSize : "",
    baseName: typeof p.baseName === "string" && p.baseName.trim() !== "" ? p.baseName : p.name,
  };
}

function migrateABSPolicy(p: ABSPolicy): ABSPolicy {
  return {
    ...p,
    absAmount:
      typeof p.absAmount === "number" && !isNaN(p.absAmount) && p.absAmount >= 0
        ? p.absAmount
        : 0,
  };
}

function reducer(state: AppData, action: AppDataAction): AppData {
  let next: AppData;
  switch (action.type) {
    case "LOAD":
      return {
        ...action.data,
        products: Array.isArray(action.data.products)
          ? action.data.products.map(migrateProduct)
          : DEFAULT_PRODUCTS.map(migrateProduct),
        absPolicies: Array.isArray(action.data.absPolicies)
          ? action.data.absPolicies.map(migrateABSPolicy)
          : [],
        loaded: true,
      };
    case "SET_PRODUCTS":
      next = { ...state, products: action.products.map(migrateProduct) };
      break;
    case "UPDATE_PRODUCT": {
      const normalized = migrateProduct(action.product);
      next = {
        ...state,
        products: state.products.map((p) => (p.code === normalized.code ? normalized : p)),
      };
      break;
    }
    case "ADD_PRODUCT":
      next = { ...state, products: [...state.products, migrateProduct(action.product)] };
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
      next = { ...state, absPolicies: [...state.absPolicies, migrateABSPolicy(action.policy)] };
      break;
    case "UPDATE_ABS_POLICY":
      next = {
        ...state,
        absPolicies: state.absPolicies.map((p) =>
          p.id === action.policy.id ? migrateABSPolicy(action.policy) : p
        ),
      };
      break;
    case "DELETE_ABS_POLICY":
      next = { ...state, absPolicies: state.absPolicies.filter((p) => p.id !== action.id) };
      break;
    case "ARCHIVE_ORDER": {
      const updatedExisting = action.order.revisedFromOrderId
        ? state.orders.map((o) =>
            o.id === action.order.revisedFromOrderId
              ? {
                  ...o,
                  status: "Revised" as const,
                  isSuperseded: true,
                  supersededByOrderId: action.order.id,
                  supersededDate: o.supersededDate ?? action.order.date,
                }
              : o
          )
        : state.orders;
      next = { ...state, orders: [action.order, ...updatedExisting] };
      break;
    }
    case "MARK_ORDER_REVISED":
      next = {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.id
            ? {
                ...o,
                status: "Revised",
                isSuperseded: true,
                supersededDate:
                  o.supersededDate ?? action.supersededDate ?? new Date().toISOString(),
                ...(action.supersededByOrderId
                  ? { supersededByOrderId: action.supersededByOrderId }
                  : {}),
              }
            : o
        ),
      };
      break;
    case "SAVE_DELIVERY_CHECK": {
      const target = state.orders.find((o) => o.id === action.orderId);
      if (target && isOrderSuperseded(target, state.orders)) {
        return state;
      }
      next = {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.orderId ? { ...o, deliveryCheck: action.deliveryCheck } : o
        ),
      };
      break;
    }
    case "REVERT_DELIVERY_CHECK":
      next = {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.orderId
            ? { ...o, deliveryCheck: action.previousDeliveryCheck }
            : o
        ),
      };
      break;
    case "RECORD_CREDIT_PAYMENT":
      next = {
        ...state,
        orders: state.orders.map((o) => {
          if (o.id !== action.orderId) return o;
          const total = o.creditTotal ?? o.finalAmount ?? o.netTotal;
          const prevStatus = o.creditStatus ?? "Unpaid";
          const prevPaid = o.creditPaidAmount ?? (prevStatus === "Paid" ? total : 0);
          const prevRemaining = Math.max(0, total - prevPaid);
          const paymentAmount = Math.min(prevRemaining, Math.max(0, action.amount));
          if (paymentAmount <= 0) return o;

          const nextPaid = prevPaid + paymentAmount;
          const nextRemaining = Math.max(0, total - nextPaid);
          const isFullyPaid = nextRemaining <= 0.0001;
          const paymentEntry: CreditPaymentEntry = {
            id: Date.now().toString() + Math.random().toString(36).slice(2, 8),
            date: action.paymentDate ?? new Date().toISOString(),
            amount: paymentAmount,
          };
          const existingPayments = Array.isArray(o.creditPayments) ? o.creditPayments : [];
          return {
            ...o,
            creditTotal: total,
            creditPaidAmount: isFullyPaid ? total : nextPaid,
            creditStatus: isFullyPaid ? "Paid" : "Partial",
            creditPayments: [...existingPayments, paymentEntry],
          };
        }),
      };
      break;
    case "MARK_CREDIT_ORDER_PAID":
      next = {
        ...state,
        orders: state.orders.map((o) => {
          if (o.id !== action.orderId) return o;
          const total = o.creditTotal ?? o.finalAmount ?? o.netTotal;
          const prevStatus = o.creditStatus ?? "Unpaid";
          const prevPaid = o.creditPaidAmount ?? (prevStatus === "Paid" ? total : 0);
          const remaining = Math.max(0, total - prevPaid);
          const existingPayments = Array.isArray(o.creditPayments) ? o.creditPayments : [];
          const nextPayments: CreditPaymentEntry[] =
            remaining > 0
              ? [
                  ...existingPayments,
                  {
                    id: Date.now().toString() + Math.random().toString(36).slice(2, 8),
                    date: new Date().toISOString(),
                    amount: remaining,
                  },
                ]
              : existingPayments;
          return {
            ...o,
            creditTotal: total,
            creditStatus: "Paid",
            creditPaidAmount: total,
            creditPayments: nextPayments,
          };
        }),
      };
      break;
    case "RESTORE_CREDIT_STATE":
      next = {
        ...state,
        orders: state.orders.map((o) => {
          if (o.id !== action.orderId) return o;
          return {
            ...o,
            creditTotal: action.creditTotal ?? o.creditTotal ?? o.finalAmount ?? o.netTotal,
            creditStatus: action.creditStatus ?? "Unpaid",
            creditPaidAmount: action.creditPaidAmount ?? 0,
            creditDueDate: action.creditDueDate,
            creditPayments: action.creditPayments ?? [],
          };
        }),
      };
      break;
    case "DELETE_ORDER":
      next = { ...state, orders: state.orders.filter((o) => o.id !== action.id) };
      break;
    case "RESTORE_DELETED_ORDER": {
      if (state.orders.some((o) => o.id === action.order.id)) {
        return state;
      }
      const nextOrders = [...state.orders];
      const idx =
        action.previousIndex !== undefined &&
        action.previousIndex >= 0 &&
        action.previousIndex <= nextOrders.length
          ? action.previousIndex
          : 0;
      nextOrders.splice(idx, 0, action.order);
      next = { ...state, orders: nextOrders };
      break;
    }
    case "IMPORT":
      next = {
        ...action.data,
        products: Array.isArray(action.data.products)
          ? action.data.products.map(migrateProduct)
          : state.products,
        loaded: true,
      };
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
  revertDeliveryCheck: (orderId: string, previousDeliveryCheck?: DeliveryCheckData) => void;
  recordCreditPayment: (orderId: string, amount: number) => void;
  markCreditOrderPaid: (orderId: string) => void;
  restoreCreditOrderState: (
    orderId: string,
    snapshot: {
      creditTotal?: number;
      creditStatus?: "Unpaid" | "Partial" | "Paid";
      creditPaidAmount?: number;
      creditDueDate?: string;
      creditPayments?: CreditPaymentEntry[];
    }
  ) => void;
  deleteOrder: (id: string) => void;
  restoreDeletedOrder: (order: ArchivedOrder, previousIndex?: number) => void;
  saveDraft: (draft: DraftOrder) => void;
  deleteDraft: (id: string) => void;
  importData: (data: Omit<AppData, "loaded">) => void;
  exportData: () => Omit<AppData, "loaded">;
  getActivePolicies: () => ABSPolicy[];
  getEffectiveABSDiscount: (
    productCode: string,
    policies?: ABSPolicy[]
  ) => { rate: number; policyName: string; policyId: string } | null;
}

const AppDataContext = createContext<AppDataContextValue>({} as AppDataContextValue);

const initialState: AppData = {
  products: DEFAULT_PRODUCTS.map(migrateProduct),
  categoryDiscounts: DEFAULT_CATEGORY_DISCOUNTS,
  absPolicies: [],
  orders: [],
  loaded: false,
};

export function toLocalCalendarParts(
  dateStr: string
): { year: number; month: number; day: number } | null {
  const parsed = parseYMD(dateStr);
  if (parsed) return parsed;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate() };
}

export function computeCreditDueDateYMD(orderDateStr: string): string {
  const parts = toLocalCalendarParts(orderDateStr);
  const base = parts
    ? new Date(parts.year, parts.month, parts.day + 90)
    : new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
  return toYMD(base.getFullYear(), base.getMonth(), base.getDate());
}

export function getCreditDaysRemaining(
  dueDateStr: string,
  referenceDate: Date = new Date()
): number {
  const dueParts = toLocalCalendarParts(dueDateStr);
  if (!dueParts) return 0;
  const dueUtcDay = Date.UTC(dueParts.year, dueParts.month, dueParts.day);
  const todayUtcDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  return Math.round((dueUtcDay - todayUtcDay) / (24 * 60 * 60 * 1000));
}

export function normalizeABSProductCode(code: string): string {
  const normalized = normalizeCode(code);
  if (!normalized) return "";
  return normalized.replace(/^0+(?=.)/, "");
}

export function isProductCoveredByPolicy(productCode: string, policy: ABSPolicy): boolean {
  if (policy.productCodes.length === 0) return true;
  const target = normalizeABSProductCode(productCode);
  if (!target) return false;
  return policy.productCodes.some((c) => normalizeABSProductCode(c) === target);
}

function parsePolicyLocalDate(dateStr: string, endOfDay: boolean): Date | null {
  const parsed = parseYMD(dateStr);
  if (parsed) {
    return endOfDay
      ? new Date(parsed.year, parsed.month, parsed.day, 23, 59, 59, 999)
      : new Date(parsed.year, parsed.month, parsed.day, 0, 0, 0, 0);
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  if (endOfDay) d.setHours(23, 59, 59, 999);
  else d.setHours(0, 0, 0, 0);
  return d;
}

function isPolicyExpired(policy: ABSPolicy): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = parsePolicyLocalDate(policy.endDate, true);
  if (!end) return true;
  return today > end;
}

export function isPolicyActiveNow(policy: ABSPolicy): boolean {
  if (!policy.active) return false;
  if (isPolicyExpired(policy)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parsePolicyLocalDate(policy.startDate, false);
  if (!start) return false;
  return today >= start;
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
          if (Array.isArray(saved.orders)) {
            const computed = computeWelcomeSummaryFromOrders(saved.orders);
            setWelcomeSummary(computed);
            persistWelcomeSummary(computed);
          }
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
  }, [persistWelcomeSummary]);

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
      const updatedExisting = order.revisedFromOrderId
        ? data.orders.map((o) =>
            o.id === order.revisedFromOrderId
              ? {
                  ...o,
                  status: "Revised" as const,
                  isSuperseded: true,
                  supersededByOrderId: order.id,
                  supersededDate: o.supersededDate ?? order.date,
                }
              : o
          )
        : data.orders;
      const computed = computeWelcomeSummaryFromOrders([order, ...updatedExisting]);
      setWelcomeSummary(computed);
      persistWelcomeSummary(computed);
    },
    [data.orders, persistWelcomeSummary]
  );

  const markOrderRevised = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      dispatch({ type: "MARK_ORDER_REVISED", id, supersededDate: nowIso });
      const nextOrders = data.orders.map((o) =>
        o.id === id
          ? {
              ...o,
              status: "Revised" as const,
              isSuperseded: true,
              supersededDate: o.supersededDate ?? nowIso,
            }
          : o
      );
      const computed = computeWelcomeSummaryFromOrders(nextOrders);
      setWelcomeSummary(computed);
      persistWelcomeSummary(computed);
    },
    [data.orders, persistWelcomeSummary]
  );

  const saveDeliveryCheck = useCallback(
    (orderId: string, deliveryCheck: DeliveryCheckData) => {
      const target = data.orders.find((o) => o.id === orderId);
      if (target && isOrderSuperseded(target, data.orders)) {
        return;
      }
      dispatch({ type: "SAVE_DELIVERY_CHECK", orderId, deliveryCheck });
      const nextNotDelivered = formatDeliveryDiscrepancyText(deliveryCheck.items);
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
    [data.orders, persistWelcomeSummary]
  );

  const revertDeliveryCheck = useCallback(
    (orderId: string, previousDeliveryCheck?: DeliveryCheckData) => {
      dispatch({ type: "REVERT_DELIVERY_CHECK", orderId, previousDeliveryCheck });
      const nextOrders = data.orders.map((o) =>
        o.id === orderId ? { ...o, deliveryCheck: previousDeliveryCheck } : o
      );
      const computed = computeWelcomeSummaryFromOrders(nextOrders);
      setWelcomeSummary(computed);
      persistWelcomeSummary(computed);
    },
    [data.orders, persistWelcomeSummary]
  );

  const recalculateWelcomeSummary = useCallback(() => {
    const computed = computeWelcomeSummaryFromOrders(data.orders);
    setWelcomeSummary(computed);
    persistWelcomeSummary(computed);
  }, [data.orders, persistWelcomeSummary]);

  const recordCreditPayment = useCallback((orderId: string, amount: number) => {
    dispatch({ type: "RECORD_CREDIT_PAYMENT", orderId, amount });
  }, []);

  const markCreditOrderPaid = useCallback((orderId: string) => {
    dispatch({ type: "MARK_CREDIT_ORDER_PAID", orderId });
  }, []);

  const restoreCreditOrderState = useCallback(
    (
      orderId: string,
      snapshot: {
        creditTotal?: number;
        creditStatus?: "Unpaid" | "Partial" | "Paid";
        creditPaidAmount?: number;
        creditDueDate?: string;
        creditPayments?: CreditPaymentEntry[];
      }
    ) => {
      dispatch({
        type: "RESTORE_CREDIT_STATE",
        orderId,
        creditTotal: snapshot.creditTotal,
        creditStatus: snapshot.creditStatus,
        creditPaidAmount: snapshot.creditPaidAmount,
        creditDueDate: snapshot.creditDueDate,
        creditPayments: snapshot.creditPayments,
      });
    },
    []
  );

  const deleteOrder = useCallback(
    (id: string) => {
      dispatch({ type: "DELETE_ORDER", id });
      const remaining = data.orders.filter((o) => o.id !== id);
      const computed = computeWelcomeSummaryFromOrders(remaining);
      setWelcomeSummary(computed);
      persistWelcomeSummary(computed);
    },
    [data.orders, persistWelcomeSummary]
  );

  const restoreDeletedOrder = useCallback(
    (order: ArchivedOrder, previousIndex?: number) => {
      dispatch({ type: "RESTORE_DELETED_ORDER", order, previousIndex });
      if (!data.orders.some((o) => o.id === order.id)) {
        const nextOrders = [...data.orders];
        const idx =
          previousIndex !== undefined &&
          previousIndex >= 0 &&
          previousIndex <= nextOrders.length
            ? previousIndex
            : 0;
        nextOrders.splice(idx, 0, order);
        const computed = computeWelcomeSummaryFromOrders(nextOrders);
        setWelcomeSummary(computed);
        persistWelcomeSummary(computed);
      }
    },
    [data.orders, persistWelcomeSummary]
  );
  const importData = useCallback(
    (d: Omit<AppData, "loaded">) => {
      dispatch({ type: "IMPORT", data: d });
      if (Array.isArray(d.orders)) {
        const computed = computeWelcomeSummaryFromOrders(d.orders);
        setWelcomeSummary(computed);
        persistWelcomeSummary(computed);
      }
    },
    [persistWelcomeSummary]
  );
  const exportData = useCallback(() => {
    const { loaded, ...exportable } = data;
    return exportable;
  }, [data]);

  const getActivePolicies = useCallback((): ABSPolicy[] => {
    return data.absPolicies.filter((p) => isPolicyActiveNow(p));
  }, [data.absPolicies]);

  const getEffectiveABSDiscount = useCallback(
    (
      productCode: string,
      policies?: ABSPolicy[]
    ): { rate: number; policyName: string; policyId: string } | null => {
      const candidatePolicies = policies
        ? policies.filter((p) => isPolicyActiveNow(p))
        : getActivePolicies();
      const matching = candidatePolicies.filter((p) => isProductCoveredByPolicy(productCode, p));
      if (matching.length === 0) return null;
      const best = matching.reduce((max, p) =>
        p.extraDiscountPercent > max.extraDiscountPercent ? p : max
      );
      return { rate: best.extraDiscountPercent, policyName: best.name, policyId: best.id };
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
        revertDeliveryCheck,
        recordCreditPayment,
        markCreditOrderPaid,
        restoreCreditOrderState,
        deleteOrder,
        restoreDeletedOrder,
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
