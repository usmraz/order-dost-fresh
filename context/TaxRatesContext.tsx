import {
  DEFAULT_TAX_RATES,
  normalizeTaxRatesConfig,
  sanitizeTaxRate,
  TAX_RATES_STORAGE_KEY,
  TaxRatesConfig,
  TaxRatesInput,
} from "../utils/taxRates";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

interface TaxRatesContextValue {
  rates: TaxRatesConfig;
  loaded: boolean;
  updateRates: (next: TaxRatesInput, changedAt?: string) => Promise<TaxRatesConfig>;
}

const TaxRatesContext = createContext<TaxRatesContextValue>({
  rates: { ...DEFAULT_TAX_RATES },
  loaded: false,
  updateRates: async (next) => ({
    ...next,
    lastChangedAt: new Date().toISOString(),
  }),
});

export function TaxRatesProvider({ children }: { children: React.ReactNode }) {
  const [rates, setRates] = useState<TaxRatesConfig>({ ...DEFAULT_TAX_RATES });
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(TAX_RATES_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            setRates(normalizeTaxRatesConfig(JSON.parse(raw)));
          } catch {}
        }
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
      });
  }, []);

  const updateRates = useCallback(
    async (next: TaxRatesInput, changedAt?: string): Promise<TaxRatesConfig> => {
      const updated: TaxRatesConfig = {
        whtRate: sanitizeTaxRate(next.whtRate, DEFAULT_TAX_RATES.whtRate),
        salesTaxRate: sanitizeTaxRate(next.salesTaxRate, DEFAULT_TAX_RATES.salesTaxRate),
        furtherTaxRate: sanitizeTaxRate(
          next.furtherTaxRate,
          DEFAULT_TAX_RATES.furtherTaxRate
        ),
        lastChangedAt: changedAt ?? new Date().toISOString(),
      };
      setRates(updated);
      try {
        await AsyncStorage.setItem(TAX_RATES_STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    },
    []
  );

  return (
    <TaxRatesContext.Provider value={{ rates, loaded, updateRates }}>
      {children}
    </TaxRatesContext.Provider>
  );
}

export function useTaxRates() {
  return useContext(TaxRatesContext);
}
