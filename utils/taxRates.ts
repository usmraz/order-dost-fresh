export type TaxType = "Exempt" | "Taxable";

export const TAX_RATES_STORAGE_KEY = "order_dost_tax_rates_v1";

export const DEFAULT_WHT_RATE = 0.5;
export const DEFAULT_SALES_TAX_RATE = 18;
export const DEFAULT_FURTHER_TAX_RATE = 4;

export interface TaxRatesInput {
  whtRate: number;
  salesTaxRate: number;
  furtherTaxRate: number;
}

export interface TaxRatesConfig extends TaxRatesInput {
  lastChangedAt: string | null;
}

export const DEFAULT_TAX_RATES: TaxRatesConfig = {
  whtRate: DEFAULT_WHT_RATE,
  salesTaxRate: DEFAULT_SALES_TAX_RATE,
  furtherTaxRate: DEFAULT_FURTHER_TAX_RATE,
  lastChangedAt: null,
};

export interface TaxBreakdownResult {
  afterDiscount: number;
  salesTaxAmount: number;
  furtherTaxAmount: number;
  whtAmount: number;
  finalAmount: number;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + (value >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
}

export function sanitizeTaxRate(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return round2(Math.min(100, Math.max(0, value)));
}

export function normalizeTaxRatesConfig(raw: unknown): TaxRatesConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_TAX_RATES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    whtRate: sanitizeTaxRate(obj.whtRate, DEFAULT_WHT_RATE),
    salesTaxRate: sanitizeTaxRate(obj.salesTaxRate, DEFAULT_SALES_TAX_RATE),
    furtherTaxRate: sanitizeTaxRate(obj.furtherTaxRate, DEFAULT_FURTHER_TAX_RATE),
    lastChangedAt:
      typeof obj.lastChangedAt === "string" && obj.lastChangedAt.trim() !== ""
        ? obj.lastChangedAt
        : null,
  };
}

export function formatTaxRateValue(rate: number): string {
  const clean = sanitizeTaxRate(rate, 0);
  if (Number.isInteger(clean)) return String(clean);
  return clean.toFixed(2);
}

export function formatTaxRatesSummary(rates: TaxRatesInput): string {
  return `WHT ${formatTaxRateValue(rates.whtRate)}%, ST ${formatTaxRateValue(
    rates.salesTaxRate
  )}%, FT ${formatTaxRateValue(rates.furtherTaxRate)}%`;
}

/**
 * Validates numeric percentage input: 0..100, up to 2 decimal places.
 */
export function parseTaxRateInput(
  rawText: string,
  label: string
): { valid: boolean; value: number | null; error?: string } {
  const trimmed = rawText.trim();
  if (trimmed === "") {
    return { valid: false, value: null, error: `${label} is required.` };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return {
      valid: false,
      value: null,
      error: `${label} must be a number (0–100, up to 2 decimals).`,
    };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return {
      valid: false,
      value: null,
      error: `${label} must be between 0 and 100.`,
    };
  }
  return { valid: true, value: round2(parsed) };
}

export function getProductTaxType(
  product?: { taxType?: TaxType | null } | null
): TaxType {
  return product?.taxType === "Taxable" ? "Taxable" : "Exempt";
}

/**
 * Computes Sales Tax, Further Tax, added WHT, and Final Payable for a single amount.
 * Taxable: ST = round2(A * ST%), FT = round2(A * FT%), WHT = round2((A + ST + FT) * WHT%)
 * Exempt:  ST = 0, FT = 0, WHT = round2(A * WHT%)
 * Final = round2(A + ST + FT + WHT)
 */
export function calculateTaxBreakdown(
  afterDiscount: number,
  taxType: TaxType,
  rates: TaxRatesInput
): TaxBreakdownResult {
  const taxable = taxType === "Taxable";
  const salesTaxAmount = taxable
    ? round2((afterDiscount * rates.salesTaxRate) / 100)
    : 0;
  const furtherTaxAmount = taxable
    ? round2((afterDiscount * rates.furtherTaxRate) / 100)
    : 0;
  const whtBase = taxable
    ? afterDiscount + salesTaxAmount + furtherTaxAmount
    : afterDiscount;
  const whtAmount = round2((whtBase * rates.whtRate) / 100);
  const finalAmount = round2(
    afterDiscount + salesTaxAmount + furtherTaxAmount + whtAmount
  );

  return {
    afterDiscount,
    salesTaxAmount,
    furtherTaxAmount,
    whtAmount,
    finalAmount,
  };
}

/**
 * Computes combined order-level taxes across Taxable and Exempt item buckets.
 */
export function calculateCombinedOrderTaxes(
  taxableAfterDiscount: number,
  exemptAfterDiscount: number,
  rates: TaxRatesInput
): TaxBreakdownResult {
  const afterDiscount = taxableAfterDiscount + exemptAfterDiscount;
  const salesTaxAmount =
    taxableAfterDiscount > 0
      ? round2((taxableAfterDiscount * rates.salesTaxRate) / 100)
      : 0;
  const furtherTaxAmount =
    taxableAfterDiscount > 0
      ? round2((taxableAfterDiscount * rates.furtherTaxRate) / 100)
      : 0;
  const whtBase =
    taxableAfterDiscount +
    salesTaxAmount +
    furtherTaxAmount +
    exemptAfterDiscount;
  const whtAmount = round2((whtBase * rates.whtRate) / 100);
  const finalAmount = round2(
    afterDiscount + salesTaxAmount + furtherTaxAmount + whtAmount
  );

  return {
    afterDiscount,
    salesTaxAmount,
    furtherTaxAmount,
    whtAmount,
    finalAmount,
  };
}

export function formatSmsTaxAmount(amount: number): string {
  const clean = round2(amount);
  const isWhole = Math.abs(clean - Math.round(clean)) < 0.005;
  return clean.toLocaleString("en-PK", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}
