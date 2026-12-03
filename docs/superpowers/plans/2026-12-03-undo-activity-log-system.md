# Undo System, Activity Log & Confirm Dialogs Plan

> **For agentic workers:** Follow Superpowers TDD: verify RED test, build clean scoped revert primitives, integrate Undo Toast + Activity Log + Confirm dialogs across all money/order/stock actions, verify all tests + tsc + eslint + backup.

## Architecture

1. **Pure Log & Revert Helpers (`utils/activityLog.ts`):**
   - `ActivityLogEntry` stores: `id`, `timestamp`, `action`, `amountText`, `targetLabel`, `previousValue`, `newValue`, `revertedAt?: string`, and typed `revertPayload`:
     - `credit_state`: `{ kind: "credit_state"; orderId: string; previousCredit: CreditSnapshotState }`
     - `delivery_state`: `{ kind: "delivery_state"; orderId: string; previousDeliveryCheck?: DeliveryCheckData; checkedAtCreatedBatches?: string }`
     - `deleted_order`: `{ kind: "deleted_order"; order: ArchivedOrder; previousIndex: number }`
     - `duplicate_order`: `{ kind: "duplicate_order"; previousDraftState: OrderState }`
     - `stock_update`: `{ kind: "stock_update"; productCodes: string[]; previousBatches: StockBatch[]; prevAdjustmentIds: string[]; prevNextBatchSequence: number }`
     - `none`: non-revertable audit entry (for `"Reverted"` log records themselves).
   - Pure helper `applyRevertedLogUpdate(logs, revertedEntryId, revertedAtIso, summaryText)` marks `revertedAt` on original entry and prepends a new `"Reverted"` log entry — NEVER deleting any history.
   - `UNDO_TOAST_DURATION_MS = 8000` (8 seconds).

2. **Context Mutation Hooks for Scoped Revert (`context/AppDataContext.tsx`, `context/StockContext.tsx`):**
   - `AppDataContext`: `restoreCreditOrderState`, `revertCreditToUnpaid`, `restoreDeletedOrder`, `revertDeliveryCheck`.
   - `StockContext`: `restoreScopedStock`, `removeDeliveryBatchesByDeliveryDate`.
   - Every scoped revert recalculates `welcomeSummary` cleanly without altering any financial formulas.

3. **Global Undo Toast + Persistent Log (`context/ActivityLogContext.tsx` + `components/UndoToast.tsx`):**
   - Wraps app shell inside `ThemeProvider` / `AppDataProvider` / `StockProvider` / `OrderProvider`.
   - `recordActivity(input)` saves permanent log in AsyncStorage (`order_dost_activity_log_v1`) and displays bottom `"Done — UNDO"` toast for 8 seconds when `showToast: true`.
   - Tapping `UNDO` (on toast) or `Revert` (on Settings → Activity Log) restores previous state and records a `"Reverted"` entry.

4. **Activity Log Screen (`app/activity-log.tsx`):**
   - Accessible from `Settings → Activity Log` (`app/(tabs)/settings.tsx`).
   - Uses `ScreenBackground`, `ScreenHeader showBack`, compact `<SortToggleButton />` (Descending by default), Warm Harvest Light & Midnight Dark cards showing Date/Time, Action, Amount, Product/Order, `Previous Value → New Value`, and `Revert` pill button (or `"Reverted"` badge once reverted).

5. **Screen Integrations + Money Confirm Dialogs:**
   - `app/credit-ledger.tsx`: Paid rows open options `View Details` / `Mark as Unpaid Again (Revert)` with Confirm `"Mark Rs ... as Unpaid again?"`; Mark Paid & Partial Payment always confirm with Amount + Order date and record Undo toast.
   - `app/delivery-check.tsx`: Confirm dialog with Order Amount + products count before `saveDeliveryCheck` + `addDeliveryBatches`; records Undo toast; checked orders offer `"Revert to Pending"` button with Confirm dialog.
   - `app/(tabs)/archive.tsx`: `Delete Order` confirms with Amount + Order info and records Undo toast; `Duplicate this Order` records Undo toast restoring previous cart state.
   - `app/stock-sales.tsx`, `app/stock-manual.tsx`, `app/stock-photo.tsx`, `app/(tabs)/stock.tsx`: Confirm dialog with product name(s) + quantity/qty change before mutating stock, plus Undo toast + Activity Log entry.
