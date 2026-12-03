# Sorting (Latest First + Reorder), Stock Report Table & Home Reports Fix

> **For agentic workers:** Follow Superpowers TDD: verify RED test, implement clean shared helpers and screen updates one by one, verify all tests, TypeScript, ESLint, and backup integrity.

**Goal:**
1. Default all date-ordered screens/reports to Descending (`"desc"` — Latest First).
2. Add a persistent `"↓ Latest First"` / `"↑ Oldest First"` Warm Harvest pill (`SortToggleButton`) at top-right next to Filters on every chronological screen/report.
3. Convert Stock Management (`app/(tabs)/stock.tsx`) from per-stock cards into a 4-column Report Table (`Product Name | Quantity | Expiry | Batch`) with no truncation, row tap -> edit batch/expiry modal, and persistent sort by Expiry / Product / Quantity.
4. Add `app/reports.tsx` ("All Reports") with the exact same reports list as Settings → Reports, register it in `app/_layout.tsx`, and point Home → Reports (`app/(tabs)/welcome.tsx`) to `"/reports"`.

**Architecture & Shared Primitives:**
- `utils/sortPreferences.ts`: `SortDirection = "desc" | "asc"`, `StockSortBy = "expiry" | "product" | "quantity"`, `sortByDate`, `sortStockBatches`, `getPeriodOrdersChronological`, persistent in-memory + AsyncStorage store (`useSortOrder`, `useStockSort`), so sort preferences persist across Back/navigation.
- `components/SortToggleButton.tsx`: Warm Harvest pill (`#FFF1E5`/`#C2410C` Light, `#2B384E`/`#FFB800` Dark, radius `16`, press scale `0.98`), icon `swap-vert`, text toggling `"↓ Latest First"` ↔ `"↑ Oldest First"`.
- `app/reports.tsx` + `app/_layout.tsx` + `app/(tabs)/welcome.tsx`: All Reports list matching Settings Reports section, using `ScreenHeader showBack` (`router.back()`).
- `app/(tabs)/stock.tsx`: Unified 4-column Report Table (`Product Name | Quantity | Expiry | Batch`), full wrapping without `ellipsizeMode`, persistent Expiry/Product/Quantity + direction sort controls, Audit Log sorted descending with `SortToggleButton`.
- Screens updated for default Descending + persistent `SortToggleButton`:
  `utils/deliveryQueue.ts`, `app/delivery-check.tsx`, `app/credit-ledger.tsx`, `app/settings/abs.tsx`, `utils/totalPurchasesReport.ts`, `app/total-purchases-report.tsx`, `app/target-achievement-report.tsx`, `app/purchases-by-payment-mode.tsx`, `app/purchases-by-category.tsx`, `app/purchases-by-abs-policy.tsx`, `app/order-report.tsx`, `app/(tabs)/archive.tsx`, `app/stock-sales.tsx`, and `app/(tabs)/welcome.tsx` unchecked orders sort.
