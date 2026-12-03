# Stock Table + Print Active Stock + Compact Reorder + Product Total Purchases Report

> **For agentic workers:** Follow Superpowers TDD: update/write RED tests first, implement each requirement cleanly, verify all suites, tsc, eslint, and backup integrity.

**Goal:**
1. Stock Management Active Stock table: rename column heading `Quantity` → `Qty`, show digit-only pack quantity (remove `"ctn"`/`"packs"`), keep `Product Name | Qty | Expiry | Batch`.
2. Add Primary `"Print Active Stock"` button on Active Stock screen exporting an A4 white-background black-text PDF via `expo-print` / `expo-sharing` (`exportAndShareA4Pdf`), showing Title `"Active Stock Report"`, today's date, `Product Name | Qty | Expiry | Batch` (digits only), and Footer `"Total items: N"`.
3. Shrink `SortToggleButton` everywhere to `height: 32, paddingHorizontal: 10, borderRadius: 16, fontSize: 12, Inter_500Medium` with `swap-vert` icon + short `"Latest"` / `"Oldest"` text and `flexShrink: 0` so no screen clips or overlaps filters.
4. Rebuild `Total Purchases Report` (`utils/totalPurchasesReport.ts` & `app/total-purchases-report.tsx`) by **Products** instead of Orders:
   - Remove Supplier filter completely.
   - Summary header shows `Total Products Purchased: [count]` plus `Grand Total Qty` and `Grand Total Amount`.
   - Keep Date Range, Category, Payment Mode, Product search filters, plus small Reorder controls sorting by Amount / Qty / Product Name.
   - Table columns: `Product Name | Qty | Amount`, bottom footer row showing `Grand Total Qty` + `Grand Total Amount`.

**Files:**
- Modify: `components/SortToggleButton.tsx`, `app/(tabs)/archive.tsx`, `app/credit-ledger.tsx`, `app/delivery-check.tsx`, `app/settings/abs.tsx`, `app/order-report.tsx`, `app/target-achievement-report.tsx`, `app/stock-sales.tsx`, `app/purchases-by-payment-mode.tsx`, `app/purchases-by-category.tsx`, `app/purchases-by-abs-policy.tsx`
- Create: `utils/activeStockPdf.ts`
- Modify: `app/(tabs)/stock.tsx`
- Modify: `utils/sortPreferences.ts`
- Modify: `utils/totalPurchasesReport.ts`, `app/total-purchases-report.tsx`
- Update tests: `tests/sorting-stock-reports.test.cjs`, `tests/group3-reports.test.cjs`, create `tests/stock-print-purchases-fix.test.cjs`
