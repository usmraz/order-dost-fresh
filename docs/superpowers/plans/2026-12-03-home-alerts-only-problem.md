# Home Alerts Logic Fix — Show Only Problem

> **For agentic workers:** Follow Superpowers TDD: verify RED test, implement minimal clean change, verify GREEN + full suite + tsc + eslint + backup check.

**Goal:** Update Home (`app/(tabs)/welcome.tsx`) alert cards so ONLY active problem scenarios render, and remove the green `"All delivered OK"` combined card plus `"No unavailable products"`, `"No record"`, and `"All OK"` strings from Home.

**Architecture:**
- Add a small pure helper `getHomeAlertStates` in `utils/homeAlerts.ts` (outside existing calculation/storage code so `AppDataContext.tsx` calculations stay untouched).
- It classifies `lastNotDeliveredText` and `lastNotAvailableText` independently, treating `""`, `"All delivered OK"`, `"No unavailable products"`, `"No record"`, and `"All OK"` (case-insensitive, trimmed) as OK (`false`), and any actual problem text as `true`.
- In `app/(tabs)/welcome.tsx`, replace `isAllDeliveredOk`, `isNoUnavailable`, `showBothAlertsCombinedOk`, `combinedOkAnchorId`, and the green combined card with `const alertStates = getHomeAlertStates(welcomeSummary);`.
- Render `products_not_received` as `null` when `!alertStates.showNotReceived`, and `warehouse_unavailable` as `null` when `!alertStates.showWarehouseUnavailable` (existing Warm Harvest + Tactile Pop problem card styles remain intact).

**Files:**
- Create: `utils/homeAlerts.ts`
- Modify: `app/(tabs)/welcome.tsx`
- Create: `tests/home-alerts.test.cjs`
