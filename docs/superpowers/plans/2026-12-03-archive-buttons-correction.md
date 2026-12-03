# Archive Card Buttons Correction Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Rearrange Archived Order card actions in `app/(tabs)/archive.tsx` so `Check Delivery` (primary action), `Revise Order` + `Duplicate this Order` (50/50 secondary tiles), and `View Delivery` (small centred `#FF7A00` text link opening read-only delivery details) are cleanly separated with Warm Harvest + Tactile Pop styling and zero Blue/Cyan/Green buttons.

**Files:**
- Modify: `app/(tabs)/archive.tsx`
- Modify: `app/delivery-check.tsx` (honor `viewOnly="1"` read-only mode so `View Delivery` never edits or saves)
- Test: `tests/archive-buttons.test.cjs`

**Steps:**
1. Write failing tests in `tests/archive-buttons.test.cjs` asserting the 3-row card layout, exact labels (`Check Delivery`, `Revise Order`, `Duplicate this Order`, `View Delivery`), absence of `"Revise & Resend"` / `"Regenerate Order"` / `regenerateBtn`, colors/sizes (`height: 52`, `0.98`, `#252D3F` / `#FFFFFF` 50/50 tiles, `#FF7A00` 14px Medium text link), and `viewOnly` support in `app/delivery-check.tsx`.
2. Run test (RED).
3. Update `app/delivery-check.tsx` and `app/(tabs)/archive.tsx`.
4. Run all tests, `tsc --noEmit`, and `eslint` (GREEN).
