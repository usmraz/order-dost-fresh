import { useCallback, useEffect, useState } from "react";
import type { ArchivedOrder } from "@/context/AppDataContext";

export type SortDirection = "desc" | "asc";
export type StockSortBy = "expiry" | "product" | "quantity";
export type TotalPurchasesSortBy = "amount" | "qty" | "product";

export const SORT_STORAGE_KEY = "order_dost_sort_prefs_v1";

const DEFAULT_DIR: SortDirection = "desc";
const sortStore = new Map<string, SortDirection>();
const stockSortStore: { by: StockSortBy; dir: SortDirection } = {
  by: "expiry",
  dir: "desc",
};
const totalPurchasesSortStore: { by: TotalPurchasesSortBy; dir: SortDirection } = {
  by: "amount",
  dir: "desc",
};
let storageHydrated = false;
const listeners = new Set<() => void>();

function getStorage() {
  try {
    // Lazy require keeps pure Node test runs independent of React Native native bindings
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@react-native-async-storage/async-storage");
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

async function ensureHydrated(): Promise<void> {
  if (storageHydrated) return;
  storageHydrated = true;
  const storage = getStorage();
  if (!storage?.getItem) return;
  try {
    const raw = await storage.getItem(SORT_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") {
      for (const [key, val] of Object.entries(parsed)) {
        if (key === "__stock_by") {
          if (val === "expiry" || val === "product" || val === "quantity") {
            stockSortStore.by = val;
          }
        } else if (key === "__stock_dir") {
          if (val === "asc" || val === "desc") {
            stockSortStore.dir = val;
          }
        } else if (key === "__tp_by") {
          if (val === "amount" || val === "qty" || val === "product") {
            totalPurchasesSortStore.by = val;
          }
        } else if (key === "__tp_dir") {
          if (val === "asc" || val === "desc") {
            totalPurchasesSortStore.dir = val;
          }
        } else if ((val === "asc" || val === "desc") && !sortStore.has(key)) {
          sortStore.set(key, val);
        }
      }
      listeners.forEach((fn) => fn());
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistAll(): void {
  const storage = getStorage();
  if (!storage?.setItem) return;
  try {
    const payload: Record<string, string> = {
      __stock_by: stockSortStore.by,
      __stock_dir: stockSortStore.dir,
      __tp_by: totalPurchasesSortStore.by,
      __tp_dir: totalPurchasesSortStore.dir,
    };
    for (const [k, v] of sortStore.entries()) {
      payload[k] = v;
    }
    storage.setItem(SORT_STORAGE_KEY, JSON.stringify(payload)).catch(() => {});
  } catch {
    // Ignore storage write errors
  }
}

export function getStoredSortDirection(
  screenKey: string,
  defaultDir: SortDirection = DEFAULT_DIR
): SortDirection {
  return sortStore.get(screenKey) ?? defaultDir;
}

export function setStoredSortDirection(
  screenKey: string,
  direction: SortDirection
): void {
  sortStore.set(screenKey, direction);
  persistAll();
  listeners.forEach((fn) => fn());
}

/**
 * Persistent chronological sort hook per screen. Defaults to Descending ("desc" = Latest First)
 * and keeps the user's choice across screen transitions and Back navigation.
 */
export function useSortOrder(
  screenKey: string,
  defaultDir: SortDirection = DEFAULT_DIR
): [SortDirection, () => void] {
  const [direction, setDirection] = useState<SortDirection>(() =>
    getStoredSortDirection(screenKey, defaultDir)
  );

  useEffect(() => {
    const sync = () => setDirection(getStoredSortDirection(screenKey, defaultDir));
    listeners.add(sync);
    ensureHydrated();
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, [screenKey, defaultDir]);

  const toggle = useCallback(() => {
    const current = getStoredSortDirection(screenKey, defaultDir);
    const next: SortDirection = current === "desc" ? "asc" : "desc";
    setStoredSortDirection(screenKey, next);
  }, [screenKey, defaultDir]);

  return [direction, toggle];
}

export function useStockSort(): {
  sortBy: StockSortBy;
  sortDir: SortDirection;
  cycleSortBy: () => void;
  toggleSortDir: () => void;
} {
  const [sortBy, setSortBy] = useState<StockSortBy>(stockSortStore.by);
  const [sortDir, setSortDir] = useState<SortDirection>(stockSortStore.dir);

  useEffect(() => {
    const sync = () => {
      setSortBy(stockSortStore.by);
      setSortDir(stockSortStore.dir);
    };
    listeners.add(sync);
    ensureHydrated();
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const cycleSortBy = useCallback(() => {
    const order: StockSortBy[] = ["expiry", "product", "quantity"];
    const nextIdx = (order.indexOf(stockSortStore.by) + 1) % order.length;
    stockSortStore.by = order[nextIdx];
    persistAll();
    listeners.forEach((fn) => fn());
  }, []);

  const toggleSortDir = useCallback(() => {
    stockSortStore.dir = stockSortStore.dir === "desc" ? "asc" : "desc";
    persistAll();
    listeners.forEach((fn) => fn());
  }, []);

  return { sortBy, sortDir, cycleSortBy, toggleSortDir };
}

export function useTotalPurchasesSort(): {
  sortBy: TotalPurchasesSortBy;
  sortDir: SortDirection;
  cycleSortBy: () => void;
  toggleSortDir: () => void;
} {
  const [sortBy, setSortBy] = useState<TotalPurchasesSortBy>(
    totalPurchasesSortStore.by
  );
  const [sortDir, setSortDir] = useState<SortDirection>(
    totalPurchasesSortStore.dir
  );

  useEffect(() => {
    const sync = () => {
      setSortBy(totalPurchasesSortStore.by);
      setSortDir(totalPurchasesSortStore.dir);
    };
    listeners.add(sync);
    ensureHydrated();
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const cycleSortBy = useCallback(() => {
    const order: TotalPurchasesSortBy[] = ["amount", "qty", "product"];
    const nextIdx = (order.indexOf(totalPurchasesSortStore.by) + 1) % order.length;
    totalPurchasesSortStore.by = order[nextIdx];
    persistAll();
    listeners.forEach((fn) => fn());
  }, []);

  const toggleSortDir = useCallback(() => {
    totalPurchasesSortStore.dir =
      totalPurchasesSortStore.dir === "desc" ? "asc" : "desc";
    persistAll();
    listeners.forEach((fn) => fn());
  }, []);

  return { sortBy, sortDir, cycleSortBy, toggleSortDir };
}

function parseSortableTime(value: string): number {
  if (!value) return 0;
  const ymd = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymd) {
    return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3])).getTime();
  }
  const t = new Date(value).getTime();
  return isNaN(t) ? 0 : t;
}

/**
 * Pure immutable date sorter. Defaults to Descending (latest first).
 */
export function sortByDate<T>(
  items: readonly T[],
  getDate: (item: T) => string,
  direction: SortDirection = "desc"
): T[] {
  const sign = direction === "desc" ? -1 : 1;
  return [...items].sort((a, b) => {
    const da = getDate(a) ?? "";
    const db = getDate(b) ?? "";
    const ta = parseSortableTime(da);
    const tb = parseSortableTime(db);
    if (ta !== tb) return (ta - tb) * sign;
    return da.localeCompare(db) * sign;
  });
}

export interface SortableBatchLike {
  id: string;
  productCode: string;
  productName: string;
  quantityRemaining: number;
  expiryDate: string | null;
  batchNo: string;
  deliveryDate: string;
  createdAt: string;
}

export function sortStockBatches<T extends SortableBatchLike>(
  batches: readonly T[],
  productNameByCode: Map<string, string>,
  sortBy: StockSortBy,
  direction: SortDirection,
  getQty?: (batch: T) => number
): T[] {
  const sign = direction === "desc" ? -1 : 1;
  return [...batches].sort((a, b) => {
    const nameA = productNameByCode.get(a.productCode) ?? a.productName;
    const nameB = productNameByCode.get(b.productCode) ?? b.productName;

    if (sortBy === "quantity") {
      const qa = getQty ? getQty(a) : a.quantityRemaining;
      const qb = getQty ? getQty(b) : b.quantityRemaining;
      if (qa !== qb) {
        return (qa - qb) * sign;
      }
      const nameCmp = nameA.localeCompare(nameB);
      if (nameCmp !== 0) return nameCmp;
      return a.batchNo.localeCompare(b.batchNo);
    }

    if (sortBy === "product") {
      const nameCmp = nameA.localeCompare(nameB) * sign;
      if (nameCmp !== 0) return nameCmp;
      return a.batchNo.localeCompare(b.batchNo);
    }

    // sortBy === "expiry": entries with no expiry stay at bottom
    const hasA = Boolean(a.expiryDate);
    const hasB = Boolean(b.expiryDate);
    if (hasA !== hasB) return hasA ? -1 : 1;
    if (hasA && hasB && a.expiryDate !== b.expiryDate) {
      const ta = parseSortableTime(a.expiryDate!);
      const tb = parseSortableTime(b.expiryDate!);
      if (ta !== tb) return (ta - tb) * sign;
      return a.expiryDate!.localeCompare(b.expiryDate!) * sign;
    }
    const nameCmp = nameA.localeCompare(nameB);
    if (nameCmp !== 0) return nameCmp;
    return a.batchNo.localeCompare(b.batchNo);
  });
}

/**
 * Collects non-superseded orders matching year/month and predicate, sorted chronologically.
 */
export function getPeriodOrdersChronological(
  orders: ArchivedOrder[],
  year: number,
  month: number,
  predicate: (order: ArchivedOrder) => boolean,
  sortOrder: SortDirection = "desc"
): ArchivedOrder[] {
  const matching = orders.filter((order) => {
    if (order.isSuperseded || order.status === "Revised") return false;
    const d = new Date(order.date);
    if (isNaN(d.getTime())) return false;
    if (d.getFullYear() !== year || d.getMonth() !== month) return false;
    return predicate(order);
  });
  return sortByDate(matching, (o) => o.date, sortOrder);
}
