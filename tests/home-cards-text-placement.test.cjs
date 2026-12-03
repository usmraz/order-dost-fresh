const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Total Purchased card uses 2 stacked full-width rows with single-line auto-fitting amounts", () => {
  const src = readFile("app/(tabs)/welcome.tsx");
  const start = src.indexOf('if (sectionId === "total_purchased")');
  const end = src.indexOf('if (sectionId === "abs_snapshot")', start);
  assert.ok(start !== -1 && end !== -1, "total_purchased section should exist");
  const block = src.slice(start, end);

  const monthIdx = block.indexOf("welcomeSummary.purchasedThisMonth");
  const yearIdx = block.indexOf("welcomeSummary.purchasedThisYear");
  assert.ok(monthIdx !== -1 && yearIdx !== -1);

  const amountRowsSection = block.slice(
    block.indexOf("This Month") - 150,
    yearIdx + 80
  );

  // Stacked 2 rows rather than side-by-side vertical divider column split
  assert.equal(
    amountRowsSection.includes("width: 1,\n                  height: 38"),
    false,
    "This Month and This Year must be stacked in 2 rows rather than split side by side"
  );
  assert.ok(
    amountRowsSection.includes('justifyContent: "space-between"'),
    "Each stacked row must place label on left and amount on right"
  );
  assert.ok(
    amountRowsSection.includes("minimumFontScale={0.7}"),
    "Amounts must auto-shrink via minimumFontScale={0.7} to fit large figures like Rs 75,876,774"
  );
  assert.ok(
    amountRowsSection.includes("adjustsFontSizeToFit") &&
      amountRowsSection.includes("numberOfLines={1}"),
    "Amounts must fit on one line without wrapping"
  );
  assert.equal(
    amountRowsSection.includes('ellipsizeMode="clip"'),
    false,
    "Amounts must not use ellipsizeMode='clip'"
  );
});

test("Credit Snapshot bottom line removes duplicate Overdue label and wraps cleanly", () => {
  const src = readFile("app/(tabs)/welcome.tsx");
  const start = src.indexOf('if (sectionId === "credit_snapshot")');
  const end = src.indexOf("// expiring_soon", start);
  assert.ok(start !== -1 && end !== -1, "credit_snapshot section should exist");
  const block = src.slice(start, end);

  assert.equal(
    block.includes("Overdue Next Due:"),
    false,
    "Must remove duplicate 'Overdue Next Due:' text"
  );
  assert.ok(
    block.includes("Overdue: {creditSnapshot.overdueCount}"),
    "Bottom line must display Overdue count"
  );
  assert.ok(
    block.includes("Next Due:") && block.includes("•"),
    "Bottom line must format as Overdue: X • Next Due: <date>"
  );

  const overdueFooterStart = block.indexOf("Overdue: {creditSnapshot.overdueCount}") - 600;
  const footerBlock = block.slice(Math.max(0, overdueFooterStart));
  assert.ok(
    footerBlock.includes('flexWrap: "wrap"'),
    "Credit Snapshot bottom footer must allow flexWrap: 'wrap'"
  );
  assert.ok(
    footerBlock.includes("paddingRight: 16"),
    "Credit Snapshot bottom footer must include paddingRight: 16"
  );
});
