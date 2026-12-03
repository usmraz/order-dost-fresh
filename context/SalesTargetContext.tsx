import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  parseStoredSalesTargets,
  SalesTargetsByYear,
  upsertYearlyTarget,
  YearlySalesTarget,
} from "@/utils/salesTarget";

const SALES_TARGETS_STORAGE_KEY = "order_dost_sales_targets_v1";

interface SalesTargetContextValue {
  targetsByYear: SalesTargetsByYear;
  loaded: boolean;
  saveYearlyTarget: (target: YearlySalesTarget) => Promise<void>;
  getTargetForYear: (year: number) => YearlySalesTarget | undefined;
}

const SalesTargetContext = createContext<SalesTargetContextValue>({
  targetsByYear: {},
  loaded: false,
  saveYearlyTarget: async () => {},
  getTargetForYear: () => undefined,
});

export function SalesTargetProvider({ children }: { children: React.ReactNode }) {
  const [targetsByYear, setTargetsByYear] = useState<SalesTargetsByYear>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(SALES_TARGETS_STORAGE_KEY)
      .then((raw) => {
        if (!active) return;
        setTargetsByYear(parseStoredSalesTargets(raw));
        setLoaded(true);
      })
      .catch(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const saveYearlyTarget = useCallback(async (target: YearlySalesTarget) => {
    setTargetsByYear((prev) => {
      const next = upsertYearlyTarget(prev, target);
      AsyncStorage.setItem(SALES_TARGETS_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const getTargetForYear = useCallback(
    (year: number) => targetsByYear[String(year)],
    [targetsByYear]
  );

  return (
    <SalesTargetContext.Provider
      value={{ targetsByYear, loaded, saveYearlyTarget, getTargetForYear }}
    >
      {children}
    </SalesTargetContext.Provider>
  );
}

export function useSalesTargets() {
  return useContext(SalesTargetContext);
}
