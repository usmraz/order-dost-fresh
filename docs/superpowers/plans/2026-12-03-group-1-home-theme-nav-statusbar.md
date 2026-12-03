# Group 1: Home Header, Light 4-Color Theme, Bottom Nav & Status Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the live Home screen (`app/(tabs)/welcome.tsx`), Light theme tokens (`constants/colors.ts`, `components/DesignSystem.tsx`, `app/(tabs)/welcome.tsx`), Bottom Navigation (`app/(tabs)/_layout.tsx`), and Status Bar (`app/_layout.tsx`) on branch `new-homescreen-test` without altering any app logic, calculations, data, SMS, ABS, cart, stock, navigation logic, or `app/welcome-OLD-BACKUP.tsx`.

**Architecture:** Four incremental, independent UI-token and layout changes executed one at a time in strict TDD (RED -> GREEN) order, verifying TypeScript (`npx tsc --noEmit`) and financial regression tests (`npm run test:financials`) after each change.

**Tech Stack:** Expo (~54.0.33), Expo Router (~6.0.23), React Native (0.81.5), TypeScript (~5.9.2), `expo-status-bar`, `expo-system-ui`, `node --test`.

**Spec:** User Group 1 specification on branch `new-homescreen-test`.

## Global Constraints

- Stay on branch `new-homescreen-test`; do NOT work on `main`.
- Live Home screen is `app/(tabs)/welcome.tsx` (Expo Router route `/welcome`); do NOT touch `app/welcome-OLD-BACKUP.tsx`.
- Do NOT change business logic, calculations, data, SMS, ABS, cart, stock, or navigation logic.
- KEEP Light Warm Harvest palette: Background `#FFF9EF`, Surface/Cards `#FFFFFF`, Primary Gradient `#FF7A00` to `#FFB800`, Headers `#C2410C`, Text `#141B2D`, Muted `#5A6582`.
- KEEP Dark palette: Background Gradient `#101522` to `#161D2E`, Cards `#212838`.
- KEEP Tactile Pop Button styles:
  - Primary Button: height `56`, radius `16`, gradient `#FF7A00 -> #FFB800`, glow shadow `#FF7A00` offset `{0, 6}` opacity `0.30` radius `12` elevation `6`, press scale `0.98`, Haptics Medium.
  - Quick Action Tiles: `58x58`, radius `16`, press scale `0.96`, Haptics selection, soft shadow + 1px glass border.
- KEEP Green `#16A34A` ONLY for Paid/OK/Verified status; KEEP Red `#DC2626` / `#EF5350` ONLY for Due/Missing/Delete (and `"73"` Check Delivery badge `#EF5350`).

## Review Focus

- **Header overflow on narrow screens:** `"Welcome"` and the Date Pill (`DD MMM YYYY`) share one row; `"Welcome"` must use `numberOfLines={1}` and Date Pill must use `flexShrink: 0` and `numberOfLines={1}` so neither wraps onto 2 lines or clips.
- **No accidental Dark-mode regression in `welcome.tsx`:** Removing `#F8FAFF`, `#E3E8F7`, `#E4E9F8`, `#3B49DF`, `#42A5F5`, `#00B8FF`, `#29C5FF` from Light mode must leave Dark mode (`isDark === true`) colors (`#101522`, `#161D2E`, `#212838`, `#2B384E`, `#38BDF8`, `#FFB800`, `#94A3B8`) intact unless specified (Bottom Nav & Status Bar Dark updates).
- **No residual `#FACC15` / `#0F172A` / blue pill in Bottom Navigation:** Active tab in Light uses `#FF7A00` bold on both icon and label on `#FFF9EF` background; Dark uses `#FFB800` on `#101522` background.
- **Android / iOS Status Bar parity on theme switch:** `ThemedAppShell` in `app/_layout.tsx` must update `<StatusBar style={...} backgroundColor={...} />`, `SafeAreaView` background, and `SystemUI.setBackgroundColorAsync(...)` reactively when `isDark` changes.
- **Tactile Pop preservation:** Primary CTA and 58x58 tiles must retain exact dimensions, radii, shadows, gradients, scale transforms, and haptic calls.

---

### Task 1: Header — Smaller + Continuity

**Files:**
- Modify: `app/(tabs)/welcome.tsx:1772-1922`
- Test: `tests/group1-home-theme.test.cjs`

**Interfaces:**
- Consumes: `formatTodayDate()`, `canGoBack`, `showRefreshInHeader`, `isDark`, `t` in `app/(tabs)/welcome.tsx`
- Produces: Single-row compact `"Welcome"` + Date Pill sub-row without bottom border divider under header.

- [ ] **Step 1: Write failing test for Task 1 (Header continuity & single-row Date Pill)**

Add test cases to `tests/group1-home-theme.test.cjs` asserting that in `app/(tabs)/welcome.tsx`:
- The header `<View>` has no `borderBottomWidth: 1` and no `borderBottomColor`.
- Header vertical padding is reduced (`paddingBottom <= 8`).
- `"Welcome"` and `{formatTodayDate()}` sit inside the same `flexDirection: "row"` container with `numberOfLines={1}` and no wrapping.

- [ ] **Step 2: Run test to verify it fails (RED)**

Run: `node --test tests/group1-home-theme.test.cjs`
Expected: FAIL because header still has `borderBottomWidth: 1` and separate stacked `"Welcome"` and Date Pill rows.

- [ ] **Step 3: Implement Task 1 in `app/(tabs)/welcome.tsx:1772-1922`**

- Remove `borderBottomWidth: 1` and `borderBottomColor: t.divider` from the header container.
- Reduce header vertical padding (`paddingTop: process.env.EXPO_OS === "web" ? 10 : 6`, `paddingBottom: 6`) and ScrollView `paddingTop: 10`.
- Place `"Welcome"` and the Date Pill (`{formatTodayDate()}`) inside a single `flexDirection: "row"`, `alignItems: "center"`, `gap: 8` row with `flexWrap: "nowrap"`, `numberOfLines={1}` on `"Welcome"`, and compact pill styling (`paddingHorizontal: 10`, `paddingVertical: 3`, `flexShrink: 0`, `numberOfLines={1}` on date text).

- [ ] **Step 4: Run tests and typecheck to verify Task 1 (GREEN)**

Run: `node --test tests/group1-home-theme.test.cjs && npm run test:financials && npx tsc --noEmit`
Expected: PASS (all tests green, exit 0).

---

### Task 2: Light Theme — Cut to 4 Colours Only

**Files:**
- Modify: `app/(tabs)/welcome.tsx:100-126,476-487,1330-1425,1800-1904`
- Modify: `constants/colors.ts:2-83`
- Modify: `components/DesignSystem.tsx:115-126`
- Test: `tests/group1-home-theme.test.cjs`

**Interfaces:**
- Consumes: `LIGHT_TOKENS` in `app/(tabs)/welcome.tsx`, `colors.light` in `constants/colors.ts`
- Produces: Light mode tokens and inline styles free of Blue/Cyan/Light-Blue hex values (`#3B82F6`, `#3B49DF`, `#42A5F5`, `#00B8FF`, `#29C5FF`, `#E3E8F7`, `#E4E9F8`, `#4F6294`, `#3B5BFF`, `#2554F5`, `#5D44F8`, `#F8FAFF`).

- [ ] **Step 1: Write failing test for Task 2 (Light theme palette rules)**

Add test cases to `tests/group1-home-theme.test.cjs` asserting:
- `LIGHT_TOKENS` in `app/(tabs)/welcome.tsx` and `colors.light` in `constants/colors.ts` contain zero occurrences of `#3B82F6`, `#3B49DF`, `#42A5F5`, `#00B8FF`, `#29C5FF`, `#E3E8F7`, `#E4E9F8`, `#4F6294`, `#3B5BFF`, `#2554F5`, `#5D44F8`, `#F8FAFF`.
- `LIGHT_TOKENS.background === "#FFF9EF"`, `LIGHT_TOKENS.surface === "#FFFFFF"`, `LIGHT_TOKENS.sectionHeading === "#C2410C"`, `LIGHT_TOKENS.primaryText === "#141B2D"`, `LIGHT_TOKENS.mutedText === "#5A6582"`.
- Light pills/tints use `#FFF1E5` + `#C2410C`.
- In `app/(tabs)/welcome.tsx`, `check_delivery` badge uses `#EF5350` in Light and `abs_policies` badge uses `#FF7A00` in Light.
- Expiring Soon Light clock badge uses `#FF7A00` (with `#FFFFFF` icon) and `"Open Stock"` pill uses `#FFF1E5` + `#C2410C`.
- Tactile Pop Primary CTA (`height: 56`, `borderRadius: 16`, `#FF7A00`, `#FFB800`, `0.98`) and Quick Action Tiles (`58`, `borderRadius: 16`, `0.96`) remain intact.

- [ ] **Step 2: Run test to verify it fails (RED)**

Run: `node --test tests/group1-home-theme.test.cjs`
Expected: FAIL on existing Blue/Cyan/Light-Blue tokens in `welcome.tsx` and `colors.ts`.

- [ ] **Step 3: Implement Task 2 across `welcome.tsx`, `constants/colors.ts`, `components/DesignSystem.tsx`**

- Update `LIGHT_TOKENS` in `app/(tabs)/welcome.tsx`: `surface: "#FFFFFF"`, `divider: "#FFF1E5"`, `secondaryAccent: "#C2410C"`, `secondaryPillBg: "#FFF1E5"`, `secondaryText: "#C2410C"`, `heroAccent: "#C2410C"`, `heroTintBg: "#FFF1E5"`, `warning: "#C2410C"`, `warningTintBg: "#FFF1E5"`.
- Update Light inline styles in `app/(tabs)/welcome.tsx`:
  - `abs_policies` `badgeBg: isDark ? "#29B6F6" : "#FF7A00"`.
  - `expiring_soon` card Light background `#FFFFFF`, clock badge Light `#FF7A00` (`#FFFFFF` icon), `"Open Stock"` pill Light `#FFF1E5` + `#C2410C`.
  - Header back/refresh buttons Light `#FFF1E5` + `#141B2D`; Date Pill Light `#FFF1E5` + `#C2410C`.
- Update `colors.light` in `constants/colors.ts` (keeping `success: "#16A34A"`, `destructive: "#EF5350"`/`#DC2626` untouched, replacing blue/cyan/light-blue with `#FFF9EF`, `#FFFFFF`, `#FFF1E5`, `#FF7A00`, `#FFB800`, `#C2410C`, `#141B2D`, `#5A6582`).
- Update `components/DesignSystem.tsx:119` Light back-button bg from `#E4E9F8` to `#FFF1E5`.

- [ ] **Step 4: Run tests and typecheck to verify Task 2 (GREEN)**

Run: `node --test tests/group1-home-theme.test.cjs && npm run test:financials && npx tsc --noEmit`
Expected: PASS (all tests green, exit 0).

---

### Task 3: Bottom Navigation — Light + Dark

**Files:**
- Modify: `app/(tabs)/_layout.tsx:9-172`
- Modify: `constants/colors.ts:50-55,133-138`
- Test: `tests/group1-home-theme.test.cjs`

**Interfaces:**
- Consumes: `useTheme()` (`isDark`), `useSafeAreaInsets()`
- Produces: Bottom tab bar styled `#FFF9EF` background + `#FF7A00` bold active icon/label + `#5A6582` inactive in Light; `#101522` background + `#FFB800` bold active icon/label + `#94A3B8` inactive in Dark; zero blue/yellow `#FACC15` highlight/glow/line.

- [ ] **Step 1: Write failing test for Task 3 (Bottom Navigation Light + Dark)**

Add test cases to `tests/group1-home-theme.test.cjs` asserting `app/(tabs)/_layout.tsx`:
- Light `backgroundColor` is `"#FFF9EF"`, active color is `"#FF7A00"` (bold label + active icon), inactive color is `"#5A6582"`.
- Dark `backgroundColor` is `"#101522"`, active color is `"#FFB800"` (bold label + active icon), inactive color is `"#94A3B8"`.
- Contains no `#FACC15`, `#0F172A`, `#1E293B`, `#64748B`, or blue highlight/glow/line.

- [ ] **Step 2: Run test to verify it fails (RED)**

Run: `node --test tests/group1-home-theme.test.cjs`
Expected: FAIL because `app/(tabs)/_layout.tsx` uses `#FACC15`, `#0F172A`, `#FFFFFF`, `#D97706`, `#64748B`.

- [ ] **Step 3: Implement Task 3 in `app/(tabs)/_layout.tsx` and `constants/colors.ts`**

- In `app/(tabs)/_layout.tsx`:
  - Set `activeColor = isDark ? "#FFB800" : "#FF7A00"`, `inactiveColor = isDark ? "#94A3B8" : "#5A6582"`.
  - Render `<Feather name={name} size={22} color={color} />` inside `M3TabIcon` (with subtle `#FFF1E5` / `rgba(255,184,0,0.14)` or transparent pill, zero blue highlight/glow/line).
  - Update `tabBarLabel` to accept `focused` and apply `fontFamily: focused ? "Inter_700Bold" : "Inter_500Medium"`.
  - Update `tabBarStyle`: `backgroundColor: isDark ? "#101522" : "#FFF9EF"`, `borderTopWidth: 0`, `borderColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(20,27,45,0.08)"`.
- Sync `colors.light` & `colors.dark` `tabBarBg`, `tabActive`, `tabInactive`, `tabActivePill` in `constants/colors.ts`.

- [ ] **Step 4: Run tests and typecheck to verify Task 3 (GREEN)**

Run: `node --test tests/group1-home-theme.test.cjs && npm run test:financials && npx tsc --noEmit`
Expected: PASS (all tests green, exit 0).

---

### Task 4: Status Bar / Notification Bar — Light + Dark

**Files:**
- Modify: `app/_layout.tsx:11-17,159-171,458-474`
- Test: `tests/group1-home-theme.test.cjs`

**Interfaces:**
- Consumes: `isDark`, `colors.background` (`#101522` Dark, `#FFF9EF` Light)
- Produces: Root `StatusBar`, `SafeAreaView`, and `SystemUI.setBackgroundColorAsync` synced to `#101522` (light text) in Dark and `#FFF9EF` (dark text) in Light.

- [ ] **Step 1: Write failing test for Task 4 (Status Bar matching screen background)**

Add test cases to `tests/group1-home-theme.test.cjs` asserting `app/_layout.tsx`:
- Imports `expo-system-ui` (`SystemUI`) and syncs `SystemUI.setBackgroundColorAsync(statusBg)` with `isDark ? "#101522" : "#FFF9EF"`.
- Renders `<StatusBar style={isDark ? "light" : "dark"} backgroundColor={statusBg} translucent={false} />` (or platform-consistent background match) and `<SafeAreaView style={{ flex: 1, backgroundColor: statusBg }} ...>`.
- Does not use `#0f172a` mismatching grey on the shell/denied status bar.

- [ ] **Step 2: Run test to verify it fails (RED)**

Run: `node --test tests/group1-home-theme.test.cjs`
Expected: FAIL because `app/_layout.tsx` does not sync `SystemUI.setBackgroundColorAsync` and uses `#0f172a`.

- [ ] **Step 3: Implement Task 4 in `app/_layout.tsx`**

- Import `* as SystemUI from "expo-system-ui"` in `app/_layout.tsx`.
- In `ThemedAppShell`, compute `const statusBg = isDark ? "#101522" : "#FFF9EF";`, sync `SystemUI.setBackgroundColorAsync(statusBg).catch(() => {})` in `useEffect` (when `Platform.OS !== "web"`), and pass `style={isDark ? "light" : "dark"}` + `backgroundColor={statusBg}` to `<StatusBar />` and `backgroundColor: statusBg` to `<SafeAreaView>` and `<GestureHandlerRootView>`.
- Align denied screen (`line 462-463`) `#0f172a` -> `#101522` for consistency.

- [ ] **Step 4: Run full verification suite (GREEN)**

Run: `node --test tests/group1-home-theme.test.cjs && npm run test:financials && npx tsc --noEmit && npm run lint`
Expected: All Group 1 tests pass, all 6 financial regression tests pass, TypeScript check exits 0, lint passes (or any pre-existing lint warnings documented verbatim).

---

## Final Verification Gate (Before Stopping)

- Confirm `git status` shows `app/welcome-OLD-BACKUP.tsx` untouched and branch is `new-homescreen-test`.
- Confirm zero logic/calculations/data/SMS/ABS/cart/stock/navigation changes.
- Verify Home + Bottom Nav + Status Bar in both Light (`#FFF9EF`) and Dark (`#101522`) via tests and static checks.
- Report plan, exact file changes, and command outputs, then STOP without starting Group 2.

---

### Task 5: Status Bar Gradient Bleed Fix

**Files:**
- Modify: `app/_layout.tsx:160-185,450-480`
- Modify: `app/(tabs)/welcome.tsx:1770-1790`
- Modify: `components/DesignSystem.tsx:1-68`
- Modify: `components/LicenseBanner.tsx` (top safe-area inset when banner renders above Stack)
- Test: `tests/group1-home-theme.test.cjs`

**Interfaces:**
- Consumes: `useSafeAreaInsets()` in `welcome.tsx` and `DesignSystem.tsx`, `isDark` in `ThemedAppShell`
- Produces: Translucent transparent `StatusBar` (`translucent={true}`, `backgroundColor="transparent"`, `style={isDark ? "light" : "dark"}`), transparent `SafeAreaView`/`GestureHandlerRootView` without `"top"` edge clipping, and `insets.top` content padding so Dark `#101522 -> #161D2E` gradient + radial glow and Light `#FFF9EF` background extend seamlessly under the Status Bar.

- [ ] **Step 1: Write failing test for Task 5 in `tests/group1-home-theme.test.cjs`**
- [ ] **Step 2: Run test to verify RED**
- [ ] **Step 3: Implement Task 5 across `app/_layout.tsx`, `app/(tabs)/welcome.tsx`, `components/DesignSystem.tsx`, `components/LicenseBanner.tsx`**
- [ ] **Step 4: Run all tests, `tsc --noEmit`, and `eslint` to verify GREEN**

