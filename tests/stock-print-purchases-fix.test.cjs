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
  const cache = new Map();
  const rnStub = { Platform: { OS: "web" } };
  const expoStub = {
    printAsync: async () => {},
    printToFileAsync: async () => ({ uri: "file:///mock.pdf" }),
    isAvailableAsync: async () => false,
    shareAsync: async () => {},
  };

  function compileAndLoad(filePath) {
    if (cache.has(filePath)) return cache.get(filePath).exports;
    const source = fs.readFileSync(filePath, "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;

    const loaded = new Module(filePath, module);
    loaded.filename = filePath;
    loaded.paths = Module._nodeModulePaths(path.dirname(filePath));
    cache.set(filePath, loaded);

    const origLoad = Module._load;
    Module._load = function (request, parent, isMain) {
      if (request === "react-native") return rnStub;
      if (request === "expo-print" || request === "expo-sharing" || request === "expo-file-system/legacy") {
        return expoStub;
      }
      if (request === "./orderReportPdf") {
        return { exportAndShareA4Pdf: async () => {} };
      }
      if (request.startsWith("@/")) {
        const resolvedTs = path.join(ROOT, `${request.slice(2)}.ts`);
        if (fs.existsSync(resolvedTs)) return compileAndLoad(resolvedTs);
      }
      if (request.startsWith("./") && parent?.filename) {
        const resolvedRelTs = path.join(path.dirname(parent.filename), `${request.slice(2)}.ts`);
        if (fs.existsSync(resolvedRelTs)) return compileAndLoad(resolvedRelTs);
      }
      return origLoad.call(this, request, parent, isMain);
    };
    try {
      loaded._compile(compiled, filePath);
    } finally {
      Module._load = origLoad;
    }
    return loaded.exports;
  }

  return compileAndLoad(path.join(ROOT, relPath));
}

test("1. Stock Management Active Stock table uses Qty (Packs) header and digits-only values (no ctn)", () => {
  const stockSrc = readFile("app/(tabs)/stock.tsx");

  assert.ok(/>\s*Product Name\s*</.test(stockSrc), "Stock table must show Product Name");
  assert.ok(/>\s*Qty \(Packs\)\s*</.test(stockSrc), "Stock table header must be Qty (Packs) (not Quantity)");
  assert.equal(/>\s*Quantity\s*</.test(stockSrc), false, "Stock table header must not say Quantity");
  assert.ok(/>\s*Expiry\s*</.test(stockSrc), "Stock table must show Expiry");
  assert.ok(/>\s*Batches?\s*</.test(stockSrc), "Grouped stock table must show Batches");

  const tableStart = stockSrc.indexOf("/* Batches List (4-Column Report Table) */");
  const auditStart = stockSrc.indexOf("/* Audit Log Tab */");
  assert.ok(tableStart !== -1 && auditStart !== -1);
  const tableBlock = stockSrc.slice(tableStart, auditStart);

  assert.equal(/\bctns?\b/i.test(tableBlock), false, "Active Stock table must not contain 'ctn'/'ctns'");
  assert.ok(tableBlock.includes("horizontal"), "Active Stock table must wrap columns in horizontal ScrollView");
  assert.ok(stockSrc.includes("minWidth: 180") && stockSrc.includes("minWidth: 70"), "Stock table must keep minimum Product Name & Qty widths");
  assert.ok(stockSrc.includes("minWidth: 130") && stockSrc.includes("minWidth: 110"), "Stock table must keep minimum Expiry & Batch widths");
  assert.ok(stockSrc.includes("paddingHorizontal: 16"), "Stock table cells must use 16px horizontal padding");
});

test("2. Print Active Stock A4 HTML report renders white A4 layout, Qty (Packs) header, and Total items footer", () => {
  const stockSrc = readFile("app/(tabs)/stock.tsx");
  assert.ok(stockSrc.includes("Print Active Stock"), "Active Stock screen must show Print Active Stock button");
  assert.ok(
    stockSrc.includes("exportCompactStockA4Pdf") || stockSrc.includes("exportActiveStockA4Pdf"),
    "Active Stock screen must trigger A4 export helper"
  );

  const pdfMod = loadTsModule("utils/activeStockPdf.ts");
  const html = pdfMod.buildActiveStockReportHtml(
    [
      {
        productName: "Fipronil 5% SC",
        qty: 120,
        expiryLabel: "15 Dec 2027",
        batchNo: "B-001",
      },
      {
        productName: "Glyphosate 48% SL",
        qty: 45,
        expiryLabel: "Not Entered",
        batchNo: "B-002",
      },
    ],
    new Date("2026-12-03T10:00:00.000Z")
  );

  assert.ok(html.includes("@page"), "HTML must include A4 @page sizing");
  assert.ok(html.includes("size: A4"), "HTML must configure A4 page size");
  assert.ok(html.includes("Active Stock Report"), "HTML must include report title");
  assert.ok(html.includes("<th>Product Name</th>"));
  assert.ok(html.includes('<th class="num">Qty (Packs)</th>'));
  assert.ok(html.includes("<th>Expiry</th>"));
  assert.ok(html.includes("<th>Batch</th>"));
  assert.ok(html.includes(">120<"), "Qty must be digit only");
  assert.equal(/\bctns?\b/i.test(html), false, "A4 print must not contain 'ctn'/'ctns'");
  assert.ok(html.includes("Total items: 2"), "Footer must include Total items count");
  assert.ok(html.includes("#ffffff") && html.includes("#111111"), "Print styles must be black text on white");
});

test("3. Compact Reorder button uses height 32, paddingH 10, radius 16, 12px Medium, and Latest / Oldest", () => {
  const src = readFile("components/SortToggleButton.tsx");
  assert.ok(src.includes("height: 32"), "SortToggleButton must use height: 32");
  assert.ok(src.includes("paddingHorizontal: 10"), "SortToggleButton must use paddingHorizontal: 10");
  assert.ok(src.includes("borderRadius: 16"), "SortToggleButton must use borderRadius: 16");
  assert.ok(src.includes("fontSize: 12") && src.includes("Inter_500Medium"), "SortToggleButton must use 12px Medium font");
  assert.ok(src.includes('"Latest"') && src.includes('"Oldest"'), "SortToggleButton must use short 'Latest' / 'Oldest'");
  assert.equal(src.includes("Latest First"), false, "Must replace long 'Latest First' text");
  assert.equal(src.includes("Oldest First"), false, "Must replace long 'Oldest First' text");
  assert.ok(src.includes("flexShrink: 0"), "SortToggleButton must prevent clipping with flexShrink: 0");
});

test("4. Total Purchases Report aggregates by Product, removes Supplier filter, and supports Product/Qty/Amount sorting", () => {
  const screenSrc = readFile("app/total-purchases-report.tsx");
  assert.equal(/Supplier/i.test(screenSrc), false, "Total Purchases Report must completely remove Supplier filter");
  assert.ok(screenSrc.includes("Total Products Purchased:"), "Must display Total Products Purchased header");
  assert.ok(/>\s*Product Name\s*</.test(screenSrc), "Table must have Product Name column");
  assert.ok(/>\s*Qty \(Packs\)\s*</.test(screenSrc), "Table must have Qty (Packs) column");
  assert.ok(/>\s*Amount\s*</.test(screenSrc), "Table must have Amount column");
  assert.ok(screenSrc.includes("Grand Total"), "Table footer must display Grand Total Qty + Amount");
  assert.ok(screenSrc.includes("SortToggleButton"), "Report must use small Reorder button");

  const mod = loadTsModule("utils/totalPurchasesReport.ts");
  const orders = [
    {
      id: "o1",
      date: "2026-12-01T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 12000,
      totalDiscount: 2000,
      netTotal: 10000,
      items: [
        { productCode: "P1", productName: "Prod A", quantity: 10, pricePerPack: 500, netValue: 4000, category: "Star", paymentMode: "Cash", cashType: "Regular" },
        { productCode: "P2", productName: "Prod B", quantity: 20, pricePerPack: 300, netValue: 6000, category: "Core", paymentMode: "Cash", cashType: "Regular" },
      ],
      smsText: "",
    },
    {
      id: "o2",
      date: "2026-12-02T10:00:00.000Z",
      paymentMode: "Credit",
      cashType: "Regular",
      grossTotal: 8000,
      totalDiscount: 1000,
      netTotal: 7000,
      items: [
        { productCode: "P1", productName: "Prod A", quantity: 15, pricePerPack: 500, netValue: 7000, category: "Star", paymentMode: "Credit", cashType: "Regular" },
      ],
      smsText: "",
    },
    {
      id: "o-sup",
      date: "2026-12-02T11:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      status: "Revised",
      isSuperseded: true,
      grossTotal: 99999,
      totalDiscount: 0,
      netTotal: 99999,
      items: [
        { productCode: "P1", productName: "Prod A", quantity: 99, pricePerPack: 500, netValue: 99999, category: "Star" },
      ],
      smsText: "",
    },
  ];

  const report = mod.buildTotalPurchasesReport({
    orders,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-03",
    paymentFilter: "All",
    categoryFilter: "All",
    searchQuery: "",
    sortBy: "amount",
    sortOrder: "desc",
    referenceDate: new Date("2026-12-03T10:00:00.000Z"),
  });

  assert.equal(report.totalProductsCount, 2, "Must count 2 distinct purchased products");
  assert.equal(report.grandTotalQty, 45, "Grand Total Qty = 10 + 20 + 15");
  assert.equal(report.grandTotalAmount, 17000, "Grand Total Amount = 4000 + 6000 + 7000");
  assert.equal(report.rows[0].productCode, "P1");
  assert.equal(report.rows[0].qty, 25);
  assert.equal(report.rows[0].amount, 11000);

  const starOnly = mod.buildTotalPurchasesReport({
    orders,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-03",
    paymentFilter: "All",
    categoryFilter: "Star",
    searchQuery: "",
    sortBy: "qty",
    sortOrder: "desc",
    referenceDate: new Date("2026-12-03T10:00:00.000Z"),
  });
  assert.equal(starOnly.totalProductsCount, 1);
  assert.equal(starOnly.grandTotalQty, 25);
  assert.equal(starOnly.grandTotalAmount, 11000);
});


test("5. Active stock is grouped by product with expandable batch details and excludes depleted batches", () => {
  const stockSrc = readFile("app/(tabs)/stock.tsx");
  assert.ok(stockSrc.includes("groupedStockRows"), "Stock screen must group rows by product");
  assert.ok(stockSrc.includes("expandedProducts"), "Product groups must support expand/collapse");
  assert.ok(stockSrc.includes("Tap to view batches"), "Multi-batch groups must expose an expansion hint");
  assert.ok(stockSrc.includes("group.latestExpiry"), "Product summary must show latest chronological expiry");
  assert.ok(stockSrc.includes("group.totalQtyPacks"), "Product summary must show total active quantity");
});

test("6. Compact and detailed stock PDFs include the approved layouts and batch details", () => {
  const pdfMod = loadTsModule("utils/activeStockPdf.ts");
  const compact = pdfMod.buildCompactStockReportHtml([
    { productName: "Product A", qty: 25, expiryLabel: "15 Dec 2027" },
    { productName: "Product B", qty: 10, expiryLabel: "Not Entered" },
  ], new Date("2026-12-04T10:00:00"));
  assert.ok(compact.includes("Active Stock Report"));
  assert.ok(compact.includes("Product name") && compact.includes("Qty") && compact.includes("Expiry"));
  assert.ok(compact.includes("grid-template-columns:1fr 1fr"), "Compact report must use two side-by-side sections");

  const detailed = pdfMod.buildDetailedStockReportHtml([{
    productName: "Product A",
    totalQty: 25,
    batches: [
      { batchNo: "B-001", qty: 10, expiryLabel: "15 Dec 2027" },
      { batchNo: "B-002", qty: 15, expiryLabel: "20 Jan 2028" },
    ],
  }], new Date("2026-12-04T10:00:00"));
  assert.ok(detailed.includes("Stock with Batch Report"));
  assert.ok(detailed.includes("B-001") && detailed.includes("B-002"));
  assert.ok(detailed.includes("15 Dec 2027") && detailed.includes("20 Jan 2028"));
  assert.ok(detailed.includes("25"), "Detailed report must show product total quantity");
});
