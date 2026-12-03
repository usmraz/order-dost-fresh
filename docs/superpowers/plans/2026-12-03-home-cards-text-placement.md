# Home Cards Text Placement Fix — Total Purchased & Credit Snapshot

> **For agentic workers:** Follow Superpowers TDD: write RED test first, edit `app/(tabs)/welcome.tsx` cleanly, verify all tests + `tsc --noEmit` + `eslint` + backup integrity.

**Goal:**
1. Fix Total Purchased card top amounts (`This Month` & `This Year`) from crowded 2 side-by-side columns into 2 clean full-width stacked rows (`This Month` left / amount right; `This Year` left / amount right) with `numberOfLines={1}`, `adjustsFontSizeToFit`, `minimumFontScale={0.7}`, and no clipping (`ellipsizeMode` off) so large numbers like `Rs 75,876,774` and `Rs 11,936,012` fit cleanly on one line.
2. Fix Credit Snapshot card bottom line: remove `"Overdue Next Due: "` duplicate wording, render `"Overdue: {count}"` + `"•  Next Due: {formattedNextDueDate}"` inside a `flexWrap: "wrap"` row with `paddingRight: 16` so it never clips on the right edge, keeping `#DC2626` (`t.danger` in Light) when overdue.

**File:**
- Modify: `app/(tabs)/welcome.tsx`
- Create: `tests/home-cards-text-placement.test.cjs`
