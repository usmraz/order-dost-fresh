# Group 2: Navigation Back Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure pressing Back from any screen opened from Settings, Home, New Order, SMS, Archive, or Stock always returns to the exact screen it was opened from on branch `new-homescreen-test`.

**Architecture:** Root cause is `app/(tabs)/_layout.tsx` omitting `backBehavior` on `<Tabs>`, which causes React Navigation `TabRouter` to default to `"firstRoute"` (`welcome` / Home). Setting `backBehavior="history"` makes tab-to-tab transitions (`Settings -> Archive`, `Settings -> Stock`, `Home -> Archive`, `Home -> Stock`, `New Order -> SMS`) preserve visited history so `router.back()` and hardware Back return to the caller screen. Additionally, removing the `canGoBack` back-arrow check in `app/(tabs)/welcome.tsx` prevents a stray Back button from appearing in Home's header after switching tabs when `backBehavior="history"` is active.

**Tech Stack:** Expo Router (~6.0.23), `@react-navigation/bottom-tabs` (^7.4.0), `@react-navigation/routers` (`TabRouter`), TypeScript (~5.9.2), `node --test`.

## Global Constraints

- Stay on branch `new-homescreen-test`; do NOT work on `main`.
- Live Home screen is `app/(tabs)/welcome.tsx`; do NOT touch `app/welcome-OLD-BACKUP.tsx`.
- Do NOT change business logic, calculations, data, SMS, ABS, cart, stock, header design, bottom nav design, colors, or Tactile Pop button styles.

## Audit Summary (All 6 Flows)

1. `Settings -> Archives -> Back -> Settings`: `settings.tsx:178` calls `router.push("/(tabs)/archive")`; `archive.tsx:264` uses `ScreenHeader showBack` (`router.back()`). Currently fails (goes to Home) because `<Tabs>` defaults `backBehavior` to `"firstRoute"` (`welcome`). Fix: `backBehavior="history"` on `<Tabs>`.
2. `Settings -> Stock Management -> Back -> Settings`: `settings.tsx:170` calls `router.push("/stock")`. Currently fails on hardware Back (goes to Home) for the same reason (`backBehavior` defaulting to `"firstRoute"`). Fix: `backBehavior="history"` on `<Tabs>`.
3. `Settings -> All other pages` (`settings/home`, `order-report`, `order-outcome-report`, `purchases-by-payment-mode`, `purchases-by-category`, `purchases-by-abs-policy`, `credit-ledger`, `settings/products`, `settings/categories`, `settings/abs`, `settings/backup`): all are Root `<Stack>` screens using `<ScreenHeader showBack />` -> `router.back()` -> returns to `Settings`. Verified clean.
4. `Home -> All Quick Actions & Cards`: `delivery-check` (`router.back()`), `products`/`categories`/`abs`/`order-report`/`credit-ledger`/`purchases-by-*`/`settings/home` (Root `<Stack>` -> `router.back()`), `archive` & `stock` (`backBehavior="history"` -> returns to `Home`). Also remove `canGoBack` back arrow in `welcome.tsx` so switching tabs does not inject a back button into Home's header.
5. `New Order -> SMS -> Back -> New Order`: `index.tsx:1647` calls `router.push("/(tabs)/sms")`; with `backBehavior="history"`, Back returns to `New Order` (`index`).
6. `Order / SMS / Archive / Stock -> Inner Stack screens -> Back -> Same tab`: `archive -> order-outcome-report`, `order-report -> order-detail -> delivery-check`, `stock -> stock-sales / stock-manual / stock-photo` all push onto Root `<Stack>` and pop cleanly via `router.back()`.

---

### Task 1: Set `backBehavior="history"` on Tabs Navigator

**Files:**
- Modify: `app/(tabs)/_layout.tsx:41-47`
- Test: `tests/group2-navigation-back.test.cjs`

- [ ] **Step 1: Write failing test asserting `backBehavior="history"` in `app/(tabs)/_layout.tsx` and no hardcoded Home Back redirects in inner screens**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Add `backBehavior="history"` to `<Tabs>` in `app/(tabs)/_layout.tsx`**
- [ ] **Step 4: Run test + `tsc --noEmit` to verify GREEN**

---

### Task 2: Prevent Stray Header Back Button on Home (`welcome.tsx`) When Tab History Is Active

**Files:**
- Modify: `app/(tabs)/welcome.tsx:398,1791-1818`
- Test: `tests/group2-navigation-back.test.cjs`

- [ ] **Step 1: Write failing test asserting `welcome.tsx` does not render a conditional `canGoBack` back arrow on the root Home tab**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Remove `canGoBack` back-arrow block from `app/(tabs)/welcome.tsx`**
- [ ] **Step 4: Run all test suites + `tsc --noEmit` + `eslint` to verify GREEN**
