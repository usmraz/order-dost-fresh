# Reports Qty in Packs Display Conversion Plan

> **For agentic workers:** Follow Superpowers TDD: write RED test first, create shared `utils/packQuantity.ts` conversion helper, update Reports + Stock tables display ONLY without touching SMS, New Order, Sales Entry, Manual Update, Photo Sheet, or stored data.

**Scope:**
1. **`utils/packQuantity.ts`:**
   - Pure display helpers `resolvePacksPerCarton(packSize)` and `cartonsToPacks(cartons, packSize)` (defaults safely to `1` when missing).
2. **Total Purchases Report (`utils/totalPurchasesReport.ts`, `app/total-purchases-report.tsx`):**
   - Header: `"Qty (Packs)"`.
   - Convert each item's `quantity` (Cartons) using `catalogMatch?.packSize ?? item.packSize`: `qty += cartonsToPacks(item.quantity, packSize)`. Do not double-convert when summing `grandTotalQty`.
   - Display digits only (`{Math.round(row.qty)}` and `{Math.round(activeReport.grandTotalQty)}`).
3. **Stock Management Report (`app/(tabs)/stock.tsx`, `utils/activeStockPdf.ts`, `utils/sortPreferences.ts`):**
   - Look up `packSizeByCode` from `data.products` (`normalizeStockCode`).
   - Display `cartonsToPacks(batch.quantityRemaining, packSize)` in both Active Stock table and All Batches table under heading `"Qty"`, digit only (no `"packs"`, no `"cartons"`).
   - Pass converted `displayQtyPacks` to `exportActiveStockA4Pdf` (computed once) and use Packs quantity when sorting by `Qty`.
4. **Other Reports in Reports Section (`utils/orderReport.ts`, `app/order-report.tsx`, `utils/orderReportPdf.ts`, `app/order-detail.tsx`):**
   - Add `totalPacks` (`cartonsToPacks(row.quantity, row.packSize)`) in `computeProductSalesGroups`.
   - Display Packs in `Order Report` screen (`Product Summary`), `Order Report PDF` (`Qty (Packs)` column + Product Summary), and `Order Detail` (`Qty (Packs)` column), digit only, zero `"ctn"` / `"ctns"`.
5. **Untouched:** SMS (`app/(tabs)/sms.tsx`, SMS builders), New Order (`app/(tabs)/index.tsx`), `stock-sales.tsx`, `stock-manual.tsx`, `stock-photo.tsx`, `Context` stored state.
