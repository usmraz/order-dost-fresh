const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

const tsCache = new Map();
function loadTsModule(relPath) {
  const sourcePath = path.resolve(ROOT, relPath);
  if (tsCache.has(sourcePath)) return tsCache.get(sourcePath).exports;

  const source = fs.readFileSync(sourcePath, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const loaded = new Module(sourcePath, module);
  loaded.filename = sourcePath;
  loaded.paths = Module._nodeModulePaths(path.dirname(sourcePath));
  tsCache.set(sourcePath, loaded);

  const origRequire = loaded.require.bind(loaded);
  loaded.require = (request) => {
    if (request === "@/context/OrderContext") return { DEFAULT_WHT_RATE: 0.5 };
    if (request === "@/context/AppDataContext") return {};
    let candidate = null;
    if (request.startsWith("@/")) {
      candidate = path.join(ROOT, request.slice(2));
    } else if (request.startsWith(".")) {
      candidate = path.resolve(path.dirname(sourcePath), request);
    }
    if (candidate) {
      for (const ext of ["", ".ts", ".tsx"]) {
        const full = candidate + ext;
        if (
          fs.existsSync(full) &&
          fs.statSync(full).isFile() &&
          (full.endsWith(".ts") || full.endsWith(".tsx"))
        ) {
          return loadTsModule(path.relative(ROOT, full));
        }
      }
    }
    return origRequire(request);
  };

  loaded._compile(compiled, sourcePath);
  return loaded.exports;
}

test("1. Total Purchases Report enforces single-line header, horizontal ScrollView table, and min column widths", () => {
  const src = readFile("app/total-purchases-report.tsx");

  assert.equal(src.includes("ellipsizeMode"), false, "Must not use ellipsizeMode");
  assert.ok(src.includes("summaryCountBar"), "Summary card must use dedicated single-row Total Products Purchased bar");
  assert.ok(
    src.includes("Total Products Purchased:"),
    "Must preserve Total Products Purchased label"
  );
  assert.ok(
    /scrollView|ScrollView\s+horizontal/i.test(src),
    "Total Purchases table must wrap in a horizontal ScrollView"
  );
  assert.ok(
    src.includes("minWidth: 180") &&
      src.includes("minWidth: 90") &&
      src.includes("minWidth: 150"),
    "Columns must enforce minWidth Product 180, Qty 90, Amount 150"
  );
  assert.ok(
    src.includes("numberOfLines={1}"),
    "Amounts, dates, chips, and headers must enforce numberOfLines={1}"
  );
  assert.ok(
    src.includes("height: 32"),
    "Sort controls must stay compact (height 32)"
  );
});

test("2. Target vs Achievement Report allows full title, auto-fitting KPI boxes, and horizontal scrollable 5-col table", () => {
  const dsSrc = readFile("components/DesignSystem.tsx");
  const src = readFile("app/target-achievement-report.tsx");

  assert.equal(src.includes("ellipsizeMode"), false, "Must not use ellipsizeMode");
  assert.ok(
    dsSrc.includes("titleNumberOfLines") && dsSrc.includes("titleFontSize"),
    "ScreenHeader must support configurable title lines/fontSize"
  );
  assert.ok(
    src.includes('title="Target vs Achievement Report"') &&
      src.includes("titleNumberOfLines={2}") &&
      src.includes("titleFontSize={19}"),
    "Target vs Achievement title must fit cleanly without 'R..' truncation"
  );
  assert.ok(
    src.includes("adjustsFontSizeToFit") && src.includes("minimumFontScale={0.65}"),
    "Top 3 summary amounts must auto-shrink instead of wrapping Rs numbers"
  );
  assert.ok(
    src.includes("<ScrollView\n            horizontal") || src.includes("ScrollView\n            horizontal"),
    "Month-wise breakdown table must wrap in horizontal ScrollView"
  );
  assert.ok(
    src.includes("minWidth: 70") &&
      src.includes("minWidth: 140") &&
      src.includes("minWidth: 90"),
    "Month table columns must enforce Month 70, Money 140, % Achieved 90"
  );
  assert.ok(
    src.includes("<GradientProgressBar"),
    "Progress bars below months must remain intact"
  );
});

test("3. Credit Ledger uses horizontal ScrollView table, min widths, Warm Harvest colors (no Blue/Cyan), and single-line large amounts", () => {
  const src = readFile("app/credit-ledger.tsx");
  const { fmtRs, formatShortDate } = loadTsModule("utils/orderReport.ts");

  assert.equal(src.includes("ellipsizeMode"), false, "Must not use ellipsizeMode");
  assert.equal(src.includes("colors.primary"), false, "Credit Ledger must not use dark-mode blue colors.primary");
  assert.equal(src.includes("colors.pillText"), false, "Credit Ledger must not use dark-mode cyan colors.pillText");
  assert.equal(src.includes("#38BDF8"), false, "Credit Ledger must not contain Cyan #38BDF8");
  assert.equal(src.includes("#2554F5"), false, "Credit Ledger must not contain Blue #2554F5");
  assert.ok(
    src.includes("#FF7A00") && src.includes("#FFB800") && src.includes("#252D3F"),
    "Credit Ledger tabs must use #FF7A00 -> #FFB800 active gradient and #252D3F inactive tile"
  );
  assert.ok(
    src.includes("minWidth: 110") && src.includes("minWidth: 140"),
    "Credit Ledger columns must enforce Date 110, Order Amount/Paid/Remaining 140, Due Date 110"
  );
  assert.ok(
    src.includes("numberOfLines={1}") && src.includes("adjustsFontSizeToFit"),
    "Credit Ledger totals and table cells must stay single-line"
  );

  // Verify large screenshot values format as single clean non-breaking strings
  for (const val of [7000000, 7714049, 1592707, 3742309, 1264275]) {
    const formatted = fmtRs(val);
    assert.ok(formatted.startsWith("Rs "), `Expected 'Rs ' prefix, got ${formatted}`);
    assert.equal(formatted.includes("\n"), false, "Formatted Rs must never contain newlines");
  }
  const sampleDate = formatShortDate("2026-12-03");
  assert.equal(sampleDate.includes("\n"), false);
  assert.ok(sampleDate.length > 0);
});
