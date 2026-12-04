const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function getExpiringSection() {
  const src = readFile("app/(tabs)/welcome.tsx");
  const start = src.indexOf("// expiring_soon");
  const end = src.indexOf("const renderTileItem", start);
  assert.ok(start !== -1 && end !== -1, "Expiring Soon card section must exist in welcome.tsx");
  return src.slice(start, end);
}

test("1 & 2 & 3. Expiring Soon removes Open Stock button, Sorted by nearest text, and 3 expiry count pills", () => {
  const src = readFile("app/(tabs)/welcome.tsx");
  const cardBlock = getExpiringSection();

  assert.equal(src.includes("Open Stock"), false, "Must remove Open Stock button completely");
  assert.equal(
    src.includes("Sorted by nearest"),
    false,
    "Must delete 'Sorted by nearest expiry first' text completely"
  );
  assert.equal(cardBlock.includes("Exp/30d"), false, "Must remove Exp/30d pill");
  assert.equal(cardBlock.includes("31-90d"), false, "Must remove 31-90d pill");
  assert.equal(cardBlock.includes("90+d"), false, "Must remove 90+d pill");
});

test("4. Expiring Soon card header is tappable to Stock and shows single-line under-120-days summary", () => {
  const src = readFile("app/(tabs)/welcome.tsx");
  const cardBlock = getExpiringSection();

  assert.ok(
    src.includes('expiringUnder120Count <= 1 ? "batch" : "batches"'),
    "Summary line must render singular 'batch' for 0/1 and plural 'batches' for >1"
  );
  assert.ok(
    src.includes("expiring under 120 days"),
    "Summary line must include 'expiring under 120 days'"
  );
  assert.ok(
    cardBlock.includes("Expiring Soon") &&
      cardBlock.includes("expiringSummaryText") &&
      cardBlock.includes('color: isDark ? t.mutedText : "#5A6582"'),
    "Header must place 13px muted summary line right below Expiring Soon title"
  );
  assert.ok(
    cardBlock.includes('router.push({ pathname: "/stock", params: { batch: "" } }'),
    "Header press must navigate to Stock Report"
  );
});

test("5. Expiring Soon product rows use 2-line layout with no days-left pill bg, Red/Orange/Green colors, 12px gap, and batch deep-link", () => {
  const cardBlock = getExpiringSection();
  const stockSrc = readFile("app/(tabs)/stock.tsx");

  assert.ok(
    cardBlock.includes("fontSize: 16") &&
      cardBlock.includes('color: isDark ? t.primaryText : "#141B2D"'),
    "Product Name must use 16px Bold Navy in Light mode and readable primaryText in Dark mode"
  );
  assert.ok(
    cardBlock.includes('"#DC2626"') &&
      cardBlock.includes('"#C2410C"') &&
      cardBlock.includes('"#16A34A"'),
    "Days Left must use Red #DC2626 (<=30d), Orange #C2410C (31-90d), and Green (90+d)"
  );
  assert.equal(
    cardBlock.includes("status.bgColor"),
    false,
    "Days Left must be plain coloured text without a pill background"
  );
  assert.ok(
    cardBlock.includes("gap: 12") &&
      cardBlock.includes("packs · Exp:"),
    "Rows must use 12px gap and single-line 'B-XXX · N packs · Exp: <date>' subtitle"
  );
  assert.ok(
    cardBlock.includes("params: { batch: batch.batchNo }"),
    "Tapping a product row must pass batch.batchNo to Stock Report"
  );
  assert.ok(
    stockSrc.includes("useLocalSearchParams") && stockSrc.includes("params.batch"),
    "Stock screen must accept and apply optional batch filter param"
  );
});
