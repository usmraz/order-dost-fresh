# Group 5: Sales Target Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add per-year Sales Targets (Month-wise and Year-total split + optional Product/Category targets), a Target vs Achievement Report reusing existing Total Purchase calculation (`o.netTotal` on non-superseded orders), and live This Month / This Year target progress bars (or `"No Target Set — Tap to Set Target"` CTA) on the Home `Total Purchased` card on branch `new-homescreen-test`.

**Architecture:** Pure TypeScript target math & report builder in `utils/salesTarget.ts`, persistent per-year storage in `context/SalesTargetContext.tsx` (`AsyncStorage`), two dedicated screens (`app/sales-target.tsx` and `app/target-achievement-report.tsx`) registered in `app/_layout.tsx` and linked from `app/(tabs)/settings.tsx`, plus Home `Total Purchased` card updates in `app/(tabs)/welcome.tsx`.

**Tech Stack:** Expo (~54.0.33), Expo Router (~6.0.23), `@react-native-async-storage/async-storage`, TypeScript (~5.9.2), `node --test`.

## Global Constraints

- Stay on branch `new-homescreen-test`; do NOT work on `main`.
- Live Home screen is `app/(tabs)/welcome.tsx`; do NOT touch `app/welcome-OLD-BACKUP.tsx`.
- Do NOT change existing order/SMS/ABS/cart/stock calculation logic; Achieved purchases reuse existing `isOrderSuperseded` + `netTotal` logic.
- Keep Warm Harvest Light / Midnight Dark + Tactile Pop styles and Group 2 `router.back()` behavior.

---

### Task 1: Sales Target Pure Helpers & Per-Year Context

**Files:**
- Create: `utils/salesTarget.ts`
- Create: `context/SalesTargetContext.tsx`
- Modify: `app/_layout.tsx` (wrap app in `SalesTargetProvider` and register `sales-target` + `target-achievement-report` Stack screens)
- Test: `tests/group5-sales-target.test.cjs`

- [ ] **Step 1: Write failing tests in `tests/group5-sales-target.test.cjs` for:**
  - `splitAnnualTargetEqually(total)` dividing evenly across 12 months so `sum === total` and round multiples of 12 produce equal monthly amounts.
  - Editing individual months after split updates total target without losing other years.
  - Optional product-wise / category-wise targets (`sum === 0` falls back to total target only).
  - `buildTargetAchievementReport(orders, target, year)` excluding superseded orders, summing `netTotal` per month (`0..11`), computing `remaining = Math.max(0, target - achieved)`, `percentAchieved`, and `totalYear`.
  - `getHomeTargetProgress(orders, targetsByYear, referenceDate)` returning `hasTarget: false` when unset and exact `monthTarget / monthAchieved / monthRemaining / monthPercent` + `yearTarget / yearAchieved / yearRemaining / yearPercent` when set.
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Implement `utils/salesTarget.ts`, `context/SalesTargetContext.tsx`, and wire `SalesTargetProvider` + routes in `app/_layout.tsx`**
- [ ] **Step 4: Run tests + `tsc --noEmit` to verify GREEN**

---

### Task 2: Sales Target Sheet Screen (`app/sales-target.tsx`) + Settings Link

**Files:**
- Create: `app/sales-target.tsx`
- Modify: `app/(tabs)/settings.tsx` (add `"Sales Target"` link)
- Modify: `tests/group2-navigation-back.test.cjs` (include `app/sales-target.tsx` in Back audit)
- Test: `tests/group5-sales-target.test.cjs`

- [ ] **Step 1: Add failing tests checking `app/sales-target.tsx` supports Option A (Month-wise `Jan..Dec` numeric inputs), Option B (Total for Year auto-split to 12 editable months), optional Product/Category target inputs, per-year selector preserving past years, `showBack`, and Settings link**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Build `app/sales-target.tsx` with Warm Harvest Light / Midnight Dark + Tactile Pop primary Save CTA and link it in `app/(tabs)/settings.tsx`**
- [ ] **Step 4: Run tests + `tsc --noEmit` + `eslint` to verify GREEN**

---

### Task 3: Target vs Achievement Report (`app/target-achievement-report.tsx`) + Reports Link

**Files:**
- Create: `app/target-achievement-report.tsx`
- Modify: `app/(tabs)/settings.tsx` (add `"Target vs Achievement Report"` under `REPORTS`)
- Modify: `tests/group2-navigation-back.test.cjs` (include `app/target-achievement-report.tsx` in Back audit)
- Test: `tests/group5-sales-target.test.cjs`

- [ ] **Step 1: Add failing tests checking `app/target-achievement-report.tsx` renders Year filter (defaulting to current year), Total Year summary (`Total Target`, `Total Achieved`, `Total Remaining`, `% Achieved`, gradient bar), and Month-wise rows (`Month`, `Target`, `Achieved`, `Remaining`, `% Achieved`, `#FF7A00 -> #FFB800` bar), `showBack`, and Reports link in `settings.tsx`**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Build `app/target-achievement-report.tsx` and add it under `REPORTS` in `app/(tabs)/settings.tsx`**
- [ ] **Step 4: Run tests + `tsc --noEmit` + `eslint` to verify GREEN**

---

### Task 4: Home Total Purchased Card (`app/(tabs)/welcome.tsx`)

**Files:**
- Modify: `app/(tabs)/welcome.tsx:1-30,245-265,400-410,520-716`
- Test: `tests/group5-sales-target.test.cjs`

- [ ] **Step 1: Add failing tests checking `app/(tabs)/welcome.tsx` keeps `welcomeSummary.purchasedThisMonth` and `welcomeSummary.purchasedThisYear`, renders `This Month` and `This Year` Target/Achieved/Remaining + `#FF7A00`->`#FFB800` gradient bars when target is set, and renders `"No Target Set — Tap to Set Target"` navigating to `/sales-target` (without a `0%` bar) when no target is set**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Update `app/(tabs)/welcome.tsx` `Total Purchased` card cleanly for Light + Dark**
- [ ] **Step 4: Run full test suites (Groups 1–5 + financial + license) + `tsc --noEmit` + `eslint` to verify GREEN**
