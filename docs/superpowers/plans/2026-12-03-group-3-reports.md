# Group 3 (Revised): Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove Order Outcome Report cleanly, reformat Credit Ledger to a 5-column table with real totals on top, and create a new Total Purchases Report reachable from Reports (`Settings -> REPORTS`) on branch `new-homescreen-test`.

**Architecture:** Three sequential tasks executed one by one with RED -> GREEN TDD (`tests/group3-reports.test.cjs`), keeping all financial calculation, SMS, ABS, cart, stock, Warm Harvest Light / Midnight Dark, and Tactile Pop styles intact.

**Tech Stack:** Expo (~54.0.33), Expo Router (~6.0.23), TypeScript (~5.9.2), `node --test`.

## Global Constraints

- Stay on branch `new-homescreen-test`; do NOT work on `main`.
- Live Home screen is `app/(tabs)/welcome.tsx`; do NOT touch `app/welcome-OLD-BACKUP.tsx`.
- Do NOT change calculation logic, SMS, ABS, cart, or stock logic.
- Keep Warm Harvest Light (`#FFF9EF`, `#FFFFFF`, `#FFF1E5`, `#C2410C`, `#141B2D`, `#5A6582`, `#FF7A00` -> `#FFB800`, `#16A34A` Paid/OK, `#DC2626` Due/Missing) and Midnight Dark (`#101522` -> `#161D2E`, `#212838`, `#FFB800`).

---

### Task 1: Remove Order Outcome Report Completely

**Files:**
- Delete: `app/order-outcome-report.tsx`
- Modify: `app/_layout.tsx:142`
- Modify: `app/(tabs)/settings.tsx:131-136`
- Modify: `app/(tabs)/archive.tsx:265-282`
- Modify: `tests/group2-navigation-back.test.cjs:117`
- Test: `tests/group3-reports.test.cjs`

- [ ] **Step 1: Write failing test asserting `app/order-outcome-report.tsx` does not exist and zero references to `order-outcome-report` or `Outcome Report` remain in `app/`**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Delete `app/order-outcome-report.tsx` and remove its Stack route, Settings menu item, and Archive header button**
- [ ] **Step 4: Run Group 3 + Group 2 tests + `tsc --noEmit` to verify GREEN**

---

### Task 2: Fix Credit Ledger Format to 5 Columns Only

**Files:**
- Modify: `app/credit-ledger.tsx`
- Test: `tests/group3-reports.test.cjs`

- [ ] **Step 1: Write failing test asserting `app/credit-ledger.tsx` renders top totals (`Total Order Amount`, `Total Paid`, `Total Remaining`), a 5-column table (`Date`, `Order Amount`, `Paid`, `Remaining`, `Due Date`), no extra columns, and no cell truncation (`numberOfLines={1}` / `ellipsizeMode` absent on table cells)**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Refactor `app/credit-ledger.tsx` display to:**
  - Top totals card showing `Total Order Amount`, `Total Paid`, `Total Remaining` matching real active Credit order totals (`creditTotal`, `creditPaidAmount`, `creditRemaining`).
  - Preserve filter pills (`All`, `Unpaid`, `Partial`, `Paid`, `Overdue`) and payment modals (`Partial Payment`, `Mark as Paid`) triggered cleanly when tapping an unpaid/partial row.
  - Replace multi-section cards with a crisp 5-column table (`Date | Order Amount | Paid | Remaining | Due Date`) with proper padding and wrapping (no truncated text).
- [ ] **Step 4: Run tests + `tsc --noEmit` to verify GREEN**

---

### Task 3: New Report — Total Purchases Report

**Files:**
- Create: `utils/totalPurchasesReport.ts`
- Create: `app/total-purchases-report.tsx`
- Modify: `app/_layout.tsx` (register `total-purchases-report` Stack screen)
- Modify: `app/(tabs)/settings.tsx` (add `Total Purchases Report` under `REPORTS`)
- Test: `tests/group3-reports.test.cjs`

- [ ] **Step 1: Write failing tests for `utils/totalPurchasesReport.ts` (filtering by Date Range + Supplier + Payment Mode, excluding superseded orders, computing `Total Order Amount`, `Total Paid`, `Total Remaining`, resolving `ABS Name`, and formatting `Due Status` ONLY when `Payment Mode = Credit` and `Paid / —` otherwise) plus route/UI checks on `app/total-purchases-report.tsx`, `app/(tabs)/settings.tsx`, `app/_layout.tsx`**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Implement `utils/totalPurchasesReport.ts`, `app/total-purchases-report.tsx` (reusing `ScreenBackground`, `ScreenHeader showBack`, `SectionHeader`, `CalendarPickerModal`, `getCardStyle`), register route in `app/_layout.tsx`, and add to `REPORTS` in `app/(tabs)/settings.tsx`**
- [ ] **Step 4: Run full test suites + `tsc --noEmit` + `eslint` to verify GREEN**
