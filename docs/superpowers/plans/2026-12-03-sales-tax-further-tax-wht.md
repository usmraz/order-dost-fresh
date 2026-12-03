# Sales Tax + Further Tax + Tax Rates Setup + Fix WHT to Add — Implementation Plan

1. **`utils/taxRates.ts` + `context/TaxRatesContext.tsx`**
   - Store global Tax Rates (`whtRate: 0.5`, `salesTaxRate: 18`, `furtherTaxRate: 4`, `lastChangedAt: null`) under `order_dost_tax_rates_v1`.
   - Implement exact invoice formula helpers (`round2`, `calculateTaxBreakdown`, `calculateCombinedOrderTaxes`, `getProductTaxType`).
   - Provide `TaxRatesProvider` & `useTaxRates()` hook inside `app/_layout.tsx`.

2. **Product Tax Type & Bulk Tax List**
   - Add `taxType?: TaxType` (`"Exempt" | "Taxable"`, default `"Exempt"`) to `Product` in `constants/defaultData.ts`.
   - Add `Tax Type: Exempt / Taxable` toggle to Product Add/Edit modal and `Exempt` (grey) / `Taxable` (orange) badge to Product list in `app/settings/products.tsx`.
   - Add `"Bulk Tax List"` button in `app/settings/products.tsx` opening `app/settings/bulk-tax.tsx` (multi-select ticks + per-row `[Exempt | Taxable]` toggles + bulk actions + single Save button, Group 2 Back rule).
   - Register `settings/bulk-tax` in `app/_layout.tsx` and preserve `taxType` + tax fields cleanly in `app/settings/backup.tsx`.

3. **Settings -> Tax Rates Setup Screen (`app/settings/tax-rates.tsx`)**
   - Numeric fields (`0-100`, up to 2 decimals) for `Withholding Tax (WHT) %` (default `0.50`), `Sales Tax (ST) %` (default `18`), `Further Tax (FT) %` (default `4`).
   - Save confirmation dialog: `"Change Tax Rates? New orders will use new rates. Old orders will NOT change."` (`Yes` / `No`).
   - Display `"Last changed"` date after save and record changes in `ActivityLogContext`.
   - Link from `app/(tabs)/settings.tsx` and register `settings/tax-rates` in `app/_layout.tsx`.

4. **Order Context, New Order Breakdown, SMS, Archive, Order Detail & Reports**
   - Add `salesTaxRate` & `furtherTaxRate` to `OrderState` / `DraftOrder` (`context/OrderContext.tsx`), updating empty/new orders cleanly from `TaxRatesContext` without altering existing items or old archived orders.
   - Update `calculateOrderTotal` (plus `calculateItemTaxes` helper) using exact formula with 2-decimal rounding.
   - Update `generateSMSGroups` to append `"Sales Tax: Rs X"`, `"Further Tax: Rs X"`, `"WHT: Rs X"` lines cleanly.
   - Update `app/(tabs)/index.tsx` (`AddProductCard`, `OrderItemCard`, Order Summary card, Sticky Footer) to display `Subtotal`, `Discount`, `ABS`, `After Discount`, `Sales Tax`, `Further Tax`, `WHT`, `Final`.
   - Update `context/AppDataContext.tsx` (`ArchivedOrder` optional tax fields, `computeWelcomeSummaryFromOrders` using `finalAmount`), `app/(tabs)/sms.tsx`, `app/(tabs)/archive.tsx`, `app/order-detail.tsx`, `utils/orderReport.ts`, `utils/orderReportPdf.ts`, `utils/totalPurchasesReport.ts`, and `utils/salesTarget.ts` while leaving historical archived orders untouched.

5. **Sales Tax Report Screen (`app/sales-tax-report.tsx` + `utils/salesTaxReport.ts`)**
   - Month/Year filter (`MonthYearFilterCard`), columns `Product | After Discount | Sales Tax | Further Tax | WHT | Final` in horizontal `ScrollView` with single-line headers, Warm Harvest + Tactile Pop styling, Group 2 Back rule.
   - Linked in `app/(tabs)/settings.tsx` and `app/reports.tsx`, registered in `app/_layout.tsx`.

6. **Verification & Commit**
   - Add `tests/sales-tax-further-tax-wht.test.cjs` covering Invoice 1 (`46,350.95`), Invoice 2 (`32,461.00`), rate changes preserving old orders, Bulk Tax List, SMS tax lines, and Sales Tax Report.
   - Run all `tests/*.test.cjs`, `npx tsc --noEmit`, `npx eslint` on changed files, and commit on `main`.
