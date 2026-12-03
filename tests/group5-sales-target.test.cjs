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

function loadTsModule(relPath) {
  const sourcePath = path.join(ROOT, relPath);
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
  loaded._compile(compiled, sourcePath);
  return loaded.exports;
}

test("Group 5 Task 1: Sales Target math, annual split, per-year history, and Target vs Achievement calculations", () => {
  const mod = loadTsModule("utils/salesTarget.ts");

  // Option B: Annual total splits equally to 12 months
  const exactSplit = mod.splitAnnualTargetEqually(1200000);
  assert.equal(exactSplit.length, 12);
  assert.ok(exactSplit.every((v) => v === 100000));
  assert.equal(
    exactSplit.reduce((a, b) => a + b, 0),
    1200000
  );

  // Non-multiple of 12 keeps integer sum === annual total
  const oddSplit = mod.splitAnnualTargetEqually(100000);
  assert.equal(oddSplit.length, 12);
  assert.equal(
    oddSplit.reduce((a, b) => a + b, 0),
    100000
  );

  // Editing one month after split updates total target without affecting other years
  const editedMonths = [...exactSplit];
  editedMonths[11] = 150000; // Dec edited
  const target2026 = mod.createYearlyTarget({
    year: 2026,
    inputMode: "monthly",
    monthlyTargets: editedMonths,
    productTargets: { "23814": 25000 },
    categoryTargets: { Core: 500000 },
  });
  const target2025 = mod.createYearlyTarget({
    year: 2025,
    inputMode: "annual_split",
    annualInputTotal: 600000,
    monthlyTargets: mod.splitAnnualTargetEqually(600000),
  });

  const store = mod.upsertYearlyTarget({}, target2025);
  const store2 = mod.upsertYearlyTarget(store, target2026);
  assert.equal(mod.getYearlyTotalTarget(store2["2025"]), 600000);
  assert.equal(mod.getYearlyTotalTarget(store2["2026"]), 1250000);

  // Achieved uses actual finalAmount (with ST/FT/WHT added) on non-superseded orders
  const orders = [
    {
      id: "o1",
      date: "2026-12-01T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 60000,
      totalDiscount: 10000,
      netTotal: 50000,
      finalAmount: 50250,
      items: [],
      smsText: "",
    },
    {
      id: "o2",
      date: "2026-12-03T10:00:00.000Z",
      paymentMode: "Credit",
      cashType: "Regular",
      grossTotal: 30000,
      totalDiscount: 5000,
      netTotal: 25000,
      finalAmount: 25125,
      items: [],
      smsText: "",
    },
    {
      id: "o-superseded",
      date: "2026-12-02T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      status: "Revised",
      isSuperseded: true,
      grossTotal: 99999,
      totalDiscount: 0,
      netTotal: 99999,
      items: [],
      smsText: "",
    },
    {
      id: "o-2025",
      date: "2025-12-02T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 120000,
      totalDiscount: 0,
      netTotal: 120000,
      items: [],
      smsText: "",
    },
  ];

  const report2026 = mod.buildTargetAchievementReport(orders, store2["2026"], 2026);
  assert.equal(report2026.rows.length, 12);
  const decRow = report2026.rows[11];
  assert.equal(decRow.monthName, "Dec");
  assert.equal(decRow.target, 150000);
  assert.equal(decRow.achieved, 75375);
  assert.equal(decRow.remaining, 74625);
  assert.equal(decRow.percentAchieved, 50);

  assert.equal(report2026.totalYear.target, 1250000);
  assert.equal(report2026.totalYear.achieved, 75375);
  assert.equal(report2026.totalYear.remaining, 1174625);
  assert.equal(report2026.totalYear.percentAchieved, 6);

  // Home progress helper
  const refDate = new Date(2026, 11, 3); // Dec 3, 2026
  const homeProgress = mod.getHomeTargetProgress(orders, store2, refDate);
  assert.equal(homeProgress.hasYearTarget, true);
  assert.equal(homeProgress.hasMonthTarget, true);
  assert.equal(homeProgress.monthTarget, 150000);
  assert.equal(homeProgress.monthAchieved, 75375);
  assert.equal(homeProgress.monthRemaining, 74625);
  assert.equal(homeProgress.monthPercent, 50);
  assert.equal(homeProgress.yearTarget, 1250000);
  assert.equal(homeProgress.yearAchieved, 75375);
  assert.equal(homeProgress.yearRemaining, 1174625);
  assert.equal(homeProgress.yearPercent, 6);

  // No target set -> hasYearTarget / hasMonthTarget false (no 0% bar)
  const emptyProgress = mod.getHomeTargetProgress(orders, {}, refDate);
  assert.equal(emptyProgress.hasYearTarget, false);
  assert.equal(emptyProgress.hasMonthTarget, false);
});

test("Group 5 Task 2: Sales Target Sheet supports Month-wise, Year-split, optional Product/Category, per-year saving, and Settings link", () => {
  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  const rootLayoutSrc = readFile("app/_layout.tsx");
  const sheetSrc = readFile("app/sales-target.tsx");

  assert.ok(
    settingsSrc.includes("Sales Target") && settingsSrc.includes('"/sales-target"'),
    "Settings must link to /sales-target"
  );
  assert.ok(
    rootLayoutSrc.includes('name="sales-target"'),
    "Root Stack must register sales-target"
  );
  assert.ok(sheetSrc.includes("showBack"), "Sales Target Sheet must have showBack");
  assert.ok(sheetSrc.includes("Month-wise"), "Sales Target Sheet must offer Month-wise option");
  assert.ok(sheetSrc.includes("Total for Year"), "Sales Target Sheet must offer Total for Year option");
  assert.ok(sheetSrc.includes("splitAnnualTargetEqually"), "Option B must split annual total equally");
  assert.ok(sheetSrc.includes("productTargets"), "Sales Target Sheet must support optional productTargets");
  assert.ok(sheetSrc.includes("categoryTargets"), "Sales Target Sheet must support optional categoryTargets");
  assert.equal(sheetSrc.includes("ellipsizeMode"), false, "Sales Target Sheet must not truncate labels");
});

test("Group 5 Task 3: Target vs Achievement Report renders Year filter, Total Year summary, Month-wise rows + gradient Bar, and Reports link", () => {
  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  const rootLayoutSrc = readFile("app/_layout.tsx");
  const reportSrc = readFile("app/target-achievement-report.tsx");

  assert.ok(
    settingsSrc.includes("Target vs Achievement Report") &&
      settingsSrc.includes('"/target-achievement-report"'),
    "Settings REPORTS section must link to /target-achievement-report"
  );
  assert.ok(
    rootLayoutSrc.includes('name="target-achievement-report"'),
    "Root Stack must register target-achievement-report"
  );
  assert.ok(reportSrc.includes("showBack"), "Target vs Achievement Report must have showBack");
  assert.ok(reportSrc.includes("buildTargetAchievementReport"), "Report must reuse buildTargetAchievementReport");
  assert.ok(reportSrc.includes("Total Target"));
  assert.ok(reportSrc.includes("Total Achieved"));
  assert.ok(reportSrc.includes("Total Remaining"));
  assert.ok(/>\s*Month\s*</.test(reportSrc));
  assert.ok(/>\s*Target\s*</.test(reportSrc));
  assert.ok(/>\s*Achieved\s*</.test(reportSrc));
  assert.ok(/>\s*Remaining\s*</.test(reportSrc));
  assert.ok(/>\s*% Achieved\s*</.test(reportSrc));
  assert.ok(
    reportSrc.includes("#FF7A00") && reportSrc.includes("#FFB800"),
    "Progress bar must use #FF7A00 to #FFB800 gradient"
  );
  assert.equal(reportSrc.includes("ellipsizeMode"), false, "Report must not truncate text");
});

test("Group 5 Task 4: Home Total Purchased card shows Month & Year targets + gradient bars or Set Target CTA without removing existing totals", () => {
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");

  assert.ok(welcomeSrc.includes("useSalesTargets"), "welcome.tsx must read Sales Targets");
  assert.ok(welcomeSrc.includes("getHomeTargetProgress"), "welcome.tsx must use getHomeTargetProgress");
  assert.ok(
    welcomeSrc.includes("welcomeSummary.purchasedThisMonth") &&
      welcomeSrc.includes("welcomeSummary.purchasedThisYear"),
    "welcome.tsx must keep existing Total Purchased month/year amounts"
  );
  assert.ok(
    welcomeSrc.includes("No Target Set — Tap to Set Target") &&
      welcomeSrc.includes('"/sales-target"'),
    "welcome.tsx must show Set Target CTA linking to /sales-target when no target is set"
  );
  assert.ok(
    welcomeSrc.includes("This Month Target") &&
      welcomeSrc.includes("This Year Target") &&
      welcomeSrc.includes("Achieved") &&
      welcomeSrc.includes("Remaining"),
    "welcome.tsx must show Target, Achieved, and Remaining for both Month and Year"
  );
  assert.ok(
    welcomeSrc.includes("linear-gradient(to right, #FF7A00 0%, #FFB800 100%)"),
    "Home target progress bar must use #FF7A00 to #FFB800 gradient"
  );
});
