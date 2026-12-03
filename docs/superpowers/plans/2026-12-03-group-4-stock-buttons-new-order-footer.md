# Group 4: Stock Buttons + New Order Bottom Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure all Stock Display buttons display complete, non-truncated text across small/large text and Light/Dark themes, and ensure New Order bottom footer buttons sit cleanly above the floating Bottom Navigation Bar across small/large phones on branch `new-homescreen-test`.

**Architecture:** Two isolated UI layout fixes in `app/(tabs)/stock.tsx` and `app/(tabs)/index.tsx`, verified sequentially via RED -> GREEN TDD (`tests/group4-ui-layout.test.cjs`), TypeScript (`npx tsc --noEmit`), and ESLint without altering any calculation, data, SMS, ABS, cart, stock, Warm Harvest color, or Tactile Pop style.

**Tech Stack:** Expo (~54.0.33), React Native (0.81.5), `react-native-safe-area-context`, `@react-navigation/bottom-tabs`, TypeScript (~5.9.2), `node --test`.

## Global Constraints

- Stay on branch `new-homescreen-test`; do NOT work on `main`.
- Live Home screen is `app/(tabs)/welcome.tsx`; do NOT touch `app/welcome-OLD-BACKUP.tsx`.
- Do NOT change calculations, data, SMS, ABS, cart, or stock logic.
- Keep Warm Harvest colors and Tactile Pop styles intact.

---

### Task 1: Stock Display — Full Button Text Without Truncation

**Files:**
- Modify: `app/(tabs)/stock.tsx:159-298,700-742`
- Test: `tests/group4-ui-layout.test.cjs`

- [ ] **Step 1: Write failing test asserting Stock Display action buttons (`Sales Entry`, `Manual Update`, `Photo Sheet`) and view tab pills (`Active Stock`, `All Batches`, `Audit Log`) do not use `ellipsizeMode="tail"` or `numberOfLines={1}`, allow 2-line centered wrapping with `minHeight`, and preserve Warm Harvest / Tactile Pop styles**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Update `app/(tabs)/stock.tsx` action buttons (`minHeight: 56`, `paddingHorizontal: 6`, `paddingVertical: 8`, `fontSize: 11.5`, `numberOfLines={2}`, centered text, no `ellipsizeMode`) and tab pills (`minHeight: 46`, `paddingVertical: 8`, `fontSize: 12`, `numberOfLines={2}`, centered text, no `ellipsizeMode`)**
- [ ] **Step 4: Run tests + `tsc --noEmit` + `eslint` to verify GREEN**

---

### Task 2: New Order Screen — Keep Bottom Buttons Above Bottom Navigation

**Files:**
- Modify: `app/(tabs)/index.tsx:1-35,1120-1135,1405-1415,1604-1665,1785-1815`
- Test: `tests/group4-ui-layout.test.cjs`

**Root Cause:** In `app/(tabs)/_layout.tsx`, `tabBarStyle` is `position: "absolute"` with `height: 66` and `bottom: Math.max(insets.bottom, 16)`. `@react-navigation/bottom-tabs`'s `useBottomTabBarHeight()` returns only `66` (omitting the `bottom` offset), so `marginBottom: tabBarHeight` on `stickyFooter` in `app/(tabs)/index.tsx` placed the footer `16-48dp` underneath the floating Bottom Navigation Bar.

- [ ] **Step 1: Write failing test asserting `app/(tabs)/index.tsx` imports `useSafeAreaInsets`, adds `SafeArea` bottom inset + tab bar height (`paddingBottom` on `stickyFooter` and `ScrollView` clearance), and does not rely solely on `marginBottom: tabBarHeight`**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Update `app/(tabs)/index.tsx` to compute `bottomTabOffset = Math.max(Platform.OS === "web" ? 16 : insets.bottom, 16)` and `footerBottomPad = Math.max(tabBarHeight, 66) + bottomTabOffset + 10`, applying `paddingBottom: 10 + footerBottomPad` to `stickyFooter` (and `paddingBottom: 24` on `ScrollView`) so `Save Draft` and `Preview SMS & Send` sit cleanly above the bottom nav on small and large phones in Light + Dark**
- [ ] **Step 4: Run full test suites + `tsc --noEmit` + `eslint` to verify GREEN**
