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

const tsModuleCache = new Map();

function loadTsModule(relPath) {
  const sourcePath = path.resolve(ROOT, relPath);
  if (tsModuleCache.has(sourcePath)) {
    return tsModuleCache.get(sourcePath).exports;
  }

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
  tsModuleCache.set(sourcePath, loaded);

  const origRequire = loaded.require.bind(loaded);
  loaded.require = (request) => {
    let candidate = null;
    if (request.startsWith("@/")) {
      candidate = path.join(ROOT, request.slice(2));
    } else if (request.startsWith(".")) {
      candidate = path.resolve(path.dirname(sourcePath), request);
    }
    if (candidate) {
      for (const ext of ["", ".ts", ".tsx"]) {
        const full = candidate + ext;
        if (fs.existsSync(full) && fs.statSync(full).isFile() && (full.endsWith(".ts") || full.endsWith(".tsx"))) {
          return loadTsModule(path.relative(ROOT, full));
        }
      }
    }
    return origRequire(request);
  };

  loaded._compile(compiled, sourcePath);
  return loaded.exports;
}

function collectTsxFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(full));
    } else if (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

test("Group 3 Task 1: Order Outcome Report screen and all links/routes are completely removed", () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, "app/order-outcome-report.tsx")),
    false,
    "app/order-outcome-report.tsx must be deleted"
  );

  const files = [
    ...collectTsxFiles(path.join(ROOT, "app")),
    ...collectTsxFiles(path.join(ROOT, "components")),
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);
    assert.equal(
      content.includes("order-outcome-report"),
      false,
      `${rel} must not reference order-outcome-report`
    );
    assert.equal(
      content.includes("Outcome Report"),
      false,
      `${rel} must not reference Outcome Report`
    );
  }
});

test("Group 3 Task 2: Credit Ledger displays top totals and 5-column table only with no truncation", () => {
  const src = readFile("app/credit-ledger.tsx");

  // Top totals
  assert.ok(src.includes("Total Order Amount"), "Credit Ledger must show Total Order Amount");
  assert.ok(src.includes("Total Paid"), "Credit Ledger must show Total Paid");
  assert.ok(src.includes("Total Remaining"), "Credit Ledger must show Total Remaining");

  // Exactly 5 table columns: Date | Order Amount | Paid | Remaining | Due Date
  assert.ok(/>\s*Date\s*</.test(src), "Credit Ledger must have Date column");
  assert.ok(/>\s*Order Amount\s*</.test(src), "Credit Ledger must have Order Amount column");
  assert.ok(/>\s*Paid\s*</.test(src), "Credit Ledger must have Paid column");
  assert.ok(/>\s*Remaining\s*</.test(src), "Credit Ledger must have Remaining column");
  assert.ok(/>\s*Due Date\s*</.test(src), "Credit Ledger must have Due Date column");

  // Removed extra card/column elements
  assert.equal(src.includes("PAYMENT HISTORY"), false, "Credit Ledger must not render extra Payment History section");
  assert.equal(src.includes("Credit Total"), false, "Credit Ledger must use 'Order Amount' instead of 'Credit Total'");
  assert.equal(src.includes("ID: "), false, "Credit Ledger must not render Order ID column/metadata");
  assert.equal(src.includes("TOTAL OVERDUE"), false, "Credit Ledger top summary must show Total Order Amount, Total Paid, Total Remaining");
  assert.equal(src.includes("ellipsizeMode"), false, "Credit Ledger must not truncate text with ellipsizeMode");
});

test("Group 3 Task 3: Total Purchases Report product aggregation, filters, totals, 3 columns, and Reports routing", () => {
  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  const rootLayoutSrc = readFile("app/_layout.tsx");
  const reportSrc = readFile("app/total-purchases-report.tsx");

  assert.ok(
    settingsSrc.includes("Total Purchases Report") &&
      settingsSrc.includes('"/total-purchases-report"'),
    "Settings REPORTS list must link to Total Purchases Report"
  );
  assert.ok(
    rootLayoutSrc.includes('name="total-purchases-report"'),
    "Root Stack in app/_layout.tsx must register total-purchases-report"
  );
  assert.ok(
    reportSrc.includes("showBack"),
    "Total Purchases Report must use ScreenHeader showBack (router.back() to Reports)"
  );
  assert.ok(reportSrc.includes("Total Products Purchased:"));
  assert.ok(reportSrc.includes("Grand Total Qty"));
  assert.ok(reportSrc.includes("Grand Total Amount"));
  assert.ok(/>\s*Product Name\s*</.test(reportSrc));
  assert.ok(/>\s*Qty \(Packs\)\s*</.test(reportSrc));
  assert.ok(/>\s*Amount\s*</.test(reportSrc));
  assert.equal(/Supplier/i.test(reportSrc), false, "Supplier filter must not exist");
  assert.equal(reportSrc.includes("ellipsizeMode"), false, "Total Purchases Report must not truncate table text");

  // Exercise pure product-based calculation & filters
  const mod = loadTsModule("utils/totalPurchasesReport.ts");
  const now = new Date("2026-12-03T10:00:00.000Z");
  const orders = [
    {
      id: "ord-cash",
      date: "2026-12-02T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      finalAmount: 10000,
      netTotal: 10000,
      grossTotal: 11000,
      totalDiscount: 1000,
      items: [
        {
          productCode: "101",
          productName: "Cash Herbicide",
          quantity: 10,
          pricePerPack: 1000,
          netValue: 10000,
          paymentMode: "Cash",
          cashType: "Regular",
          category: "Core",
        },
      ],
      smsText: "",
    },
    {
      id: "ord-abs",
      date: "2026-12-03T08:00:00.000Z",
      paymentMode: "Cash",
      cashType: "ABS",
      absPolicyName: "Winter Gold ABS",
      finalAmount: 20000,
      netTotal: 20000,
      grossTotal: 22000,
      totalDiscount: 2000,
      items: [
        {
          productCode: "102",
          productName: "ABS Insecticide",
          quantity: 20,
          pricePerPack: 1000,
          netValue: 20000,
          paymentMode: "Cash",
          cashType: "ABS",
          category: "Star",
        },
      ],
      smsText: "",
    },
    {
      id: "ord-credit-partial",
      date: "2026-12-01T08:00:00.000Z",
      paymentMode: "Credit",
      cashType: "Regular",
      creditTotal: 30000,
      creditPaidAmount: 12000,
      creditStatus: "Partial",
      creditDueDate: "2027-02-28",
      finalAmount: 30000,
      netTotal: 30000,
      grossTotal: 32000,
      totalDiscount: 2000,
      items: [
        {
          productCode: "101",
          productName: "Cash Herbicide",
          quantity: 30,
          pricePerPack: 1000,
          netValue: 30000,
          paymentMode: "Credit",
          cashType: "Regular",
          category: "Core",
        },
      ],
      smsText: "",
    },
    {
      id: "ord-revised",
      date: "2026-12-01T07:00:00.000Z",
      paymentMode: "Credit",
      cashType: "Regular",
      status: "Revised",
      isSuperseded: true,
      finalAmount: 99999,
      netTotal: 99999,
      grossTotal: 99999,
      totalDiscount: 0,
      items: [
        {
          productCode: "101",
          productName: "Cash Herbicide",
          quantity: 99,
          pricePerPack: 1000,
          netValue: 99999,
        },
      ],
      smsText: "",
    },
  ];

  const allReport = mod.buildTotalPurchasesReport({
    orders,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-03",
    paymentFilter: "All",
    categoryFilter: "All",
    searchQuery: "",
    referenceDate: now,
  });

  assert.equal(allReport.totalProductsCount, 2, "Superseded order excluded; 2 products aggregated");
  assert.equal(allReport.grandTotalQty, 60);
  assert.equal(allReport.grandTotalAmount, 60000);

  const herbRow = allReport.rows.find((r) => r.productCode === "101");
  assert.equal(herbRow.qty, 40);
  assert.equal(herbRow.amount, 40000);

  const creditOnly = mod.buildTotalPurchasesReport({
    orders,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-03",
    paymentFilter: "Credit",
    categoryFilter: "All",
    searchQuery: "",
    referenceDate: now,
  });
  assert.equal(creditOnly.totalProductsCount, 1);
  assert.equal(creditOnly.grandTotalQty, 30);
  assert.equal(creditOnly.grandTotalAmount, 30000);
});
