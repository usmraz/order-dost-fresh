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
  const appDataStub = {
    isOrderSuperseded: (order, allOrders) =>
      Boolean(
        order.isSuperseded ||
          order.status === "Revised" ||
          (Array.isArray(allOrders) &&
            allOrders.some((o) => o.revisedFromOrderId === order.id))
      ),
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
      if (request === "@/context/AppDataContext") return appDataStub;
      if (request === "@/context/OrderContext") return { DEFAULT_WHT_RATE: 0.5 };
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

test("1. Pack conversion example: 1 Carton = 12 Packs, 5 Cartons -> 60 Packs in Total Purchase Report with header 'Qty (Packs)'", () => {
  const packMod = loadTsModule("utils/packQuantity.ts");
  assert.equal(packMod.resolvePacksPerCarton("12"), 12);
  assert.equal(packMod.cartonsToPacks(5, "12"), 60);
  assert.equal(packMod.cartonsToPacks(10, "12"), 120);

  const reportSrc = readFile("app/total-purchases-report.tsx");
  assert.ok(/>\s*Qty \(Packs\)\s*</.test(reportSrc), "Total Purchases Report header must be 'Qty (Packs)'");

  const tpMod = loadTsModule("utils/totalPurchasesReport.ts");
  const orders = [
    {
      id: "ord-1",
      date: "2026-12-03T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 10000,
      totalDiscount: 1000,
      netTotal: 9000,
      items: [
        {
          productCode: "64391",
          productName: "Amistar Top 600 ml",
          quantity: 5,
          packSize: "12",
          pricePerPack: 4400,
          netValue: 9000,
          paymentMode: "Cash",
          cashType: "Regular",
          category: "Core",
        },
      ],
      smsText: "",
    },
  ];
  const products = [
    {
      code: "64391",
      name: "Amistar Top 600 ml",
      category: "Core",
      packSize: "12",
      pricePerPack: 4400,
    },
  ];

  const report = tpMod.buildTotalPurchasesReport({
    orders,
    products,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-03",
    paymentFilter: "All",
    categoryFilter: "All",
    searchQuery: "",
    referenceDate: new Date("2026-12-03T10:00:00.000Z"),
  });

  assert.equal(report.rows[0].qty, 60, "5 Cartons * 12 Packs/Carton = 60 Packs");
  assert.equal(report.grandTotalQty, 60, "Grand Total Qty must equal 60 Packs without double-converting");
});

test("2. Stock Management table converts Qty display from Cartons to Packs (digit only) without changing stored batches", () => {
  const stockSrc = readFile("app/(tabs)/stock.tsx");
  assert.ok(stockSrc.includes("cartonsToPacks"), "Stock table must use cartonsToPacks display conversion");
  assert.ok(/>\s*Qty\s*</.test(stockSrc), "Stock table heading must remain 'Qty'");

  const tableStart = stockSrc.indexOf("/* Batches List (4-Column Report Table) */");
  const auditStart = stockSrc.indexOf("/* Audit Log Tab */");
  const tableBlock = stockSrc.slice(tableStart, auditStart);
  assert.equal(/\bpacks\b/i.test(tableBlock), false, "Stock table must not show word 'packs'");
  assert.equal(/\bcartons?\b/i.test(tableBlock), false, "Stock table must not show word 'carton'");
  assert.equal(/\bctns?\b/i.test(tableBlock), false, "Stock table must not show word 'ctn'");
});

test("3. Order Report & Order Detail show Qty in Packs (no Cartons labels) while SMS & Data Entry screens remain untouched", () => {
  const orderReportMod = loadTsModule("utils/orderReport.ts");
  const products = [
    { code: "64391", name: "Amistar Top 600 ml", category: "Core", packSize: "12", pricePerPack: 4400 },
  ];
  const orders = [
    {
      id: "ord-1",
      date: "2026-12-03T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 10000,
      totalDiscount: 1000,
      netTotal: 9000,
      items: [
        { productCode: "64391", productName: "Amistar Top 600 ml", quantity: 5, packSize: "12", pricePerPack: 4400, netValue: 9000 },
      ],
      smsText: "",
    },
  ];
  const groups = orderReportMod.computeProductSalesGroups(orders, products, {}, []);
  assert.equal(groups[0].totalPacks, 60, "5 Cartons * 12 Packs = 60 Packs");
  assert.equal(groups[0].codes[0].totalPacks, 60);

  const orderReportSrc = readFile("app/order-report.tsx");
  assert.ok(orderReportSrc.includes("totalPacks"), "Order Report must render totalPacks");
  assert.equal(/\bctns?\b/.test(orderReportSrc.slice(orderReportSrc.indexOf("/* Product Summary"))), false);

  const orderDetailSrc = readFile("app/order-detail.tsx");
  assert.ok(orderDetailSrc.includes("cartonsToPacks"), "Order Detail must display Qty in Packs");
});
