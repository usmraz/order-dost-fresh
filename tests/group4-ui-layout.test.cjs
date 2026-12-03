const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Group 4 Task 1: Stock Display buttons allow full wrapping text without ellipsize or 1-line truncation", () => {
  const src = readFile("app/(tabs)/stock.tsx");

  assert.equal(
    src.includes("ellipsizeMode"),
    false,
    "app/(tabs)/stock.tsx buttons must not truncate text with ellipsizeMode"
  );

  // Action buttons and tab pills must not force numberOfLines={1}
  const actionSectionStart = src.indexOf("/* 3 Stock Out Actions */");
  const batchesStart = src.indexOf("/* Batches List");
  assert.ok(actionSectionStart !== -1 && batchesStart !== -1);
  const buttonsAndTabsSection = src.slice(actionSectionStart, batchesStart);

  // Only searchInput has numberOfLines={1}; action buttons and tab pills must allow 2 lines
  const withoutSearchInput =
    buttonsAndTabsSection.slice(0, buttonsAndTabsSection.indexOf("/* Search Input */")) +
    buttonsAndTabsSection.slice(buttonsAndTabsSection.indexOf("/* View Tabs */"));

  assert.equal(
    /numberOfLines=\{1\}/.test(withoutSearchInput),
    false,
    "Stock Display action buttons and tab pills must not restrict labels to 1 line"
  );
  assert.ok(
    /numberOfLines=\{2\}/.test(withoutSearchInput),
    "Stock Display action buttons and tab pills should allow up to 2 lines"
  );
  assert.ok(
    src.includes("minHeight: 56"),
    "Stock action buttons must use minHeight: 56 so wrapped labels fit comfortably"
  );
  assert.ok(
    src.includes("minHeight: 46"),
    "Stock tab pills must use minHeight: 46 instead of fixed height: 44"
  );
  // Keep Warm Harvest & Tactile Pop
  assert.ok(src.includes("getPrimaryCtaStyle(pressed, 56)"));
  assert.ok(src.includes("pressed ? 0.96 : 1"));
});

test("Group 4 Task 2: New Order bottom footer clears floating Bottom Navigation using SafeArea insets + tabBarHeight + paddingBottom", () => {
  const src = readFile("app/(tabs)/index.tsx");

  assert.ok(
    src.includes("useSafeAreaInsets"),
    "app/(tabs)/index.tsx must import and use useSafeAreaInsets"
  );
  assert.ok(
    src.includes("insets.bottom"),
    "app/(tabs)/index.tsx must account for insets.bottom"
  );
  assert.equal(
    /marginBottom\s*:\s*tabBarHeight\b/.test(src),
    false,
    "stickyFooter must not use bare marginBottom: tabBarHeight (omits bottomOffset)"
  );
  assert.ok(
    src.includes("paddingBottom:") && src.includes("stickyFooter"),
    "stickyFooter must use paddingBottom with tabBarHeight + bottom SafeArea offset"
  );
  // Keep Warm Harvest & Tactile Pop CTA
  assert.ok(src.includes("getPrimaryCtaStyle(pressed, 48)"));
});
