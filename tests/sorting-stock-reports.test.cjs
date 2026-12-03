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
      if (request === "@/context/AppDataContext") return appDataStub;
      if (request.startsWith("@/")) {
        const resolvedTs = path.join(ROOT, `${request.slice(2)}.ts`);
        if (fs.existsSync(resolvedTs)) return compileAndLoad(resolvedTs);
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

test("SortToggleButton uses compact Warm Harvest pill styling and Latest / Oldest labels", () => {
  const src = readFile("components/SortToggleButton.tsx");
  assert.ok(src.includes('"Latest"'), "Must show 'Latest' label for desc");
  assert.ok(src.includes('"Oldest"'), "Must show 'Oldest' label for asc");
  assert.ok(src.includes("#FFF1E5") && src.includes("#C2410C"), "Light pill must use #FFF1E5 and #C2410C");
  assert.ok(src.includes("#2B384E") && src.includes("#FFB800"), "Dark pill must use #2B384E and #FFB800");
  assert.ok(src.includes("height: 32"), "Pill must use height 32");
  assert.ok(src.includes("borderRadius: 16"), "Pill must use radius 16");
  assert.ok(src.includes("0.98"), "Pill must use press scale 0.98");
});

test("sortByDate defaults to Descending, toggles Ascending, and deliveryQueue defaults Latest First", () => {
  const sortMod = loadTsModule("utils/sortPreferences.ts");
  const items = [
    { id: "old", date: "2026-11-01T10:00:00.000Z" },
    { id: "new", date: "2026-12-03T10:00:00.000Z" },
    { id: "mid", date: "2026-11-15T10:00:00.000Z" },
  ];

  const desc = sortMod.sortByDate(items, (x) => x.date, "desc");
  assert.deepEqual(
    desc.map((x) => x.id),
    ["new", "mid", "old"],
    "Descending sort puts latest date first"
  );

  const asc = sortMod.sortByDate(items, (x) => x.date, "asc");
  assert.deepEqual(
    asc.map((x) => x.id),
    ["old", "mid", "new"],
    "Ascending sort puts oldest date first"
  );

  // Persist preference across lookups (survives Back navigation)
  sortMod.setStoredSortDirection("credit_ledger", "asc");
  assert.equal(sortMod.getStoredSortDirection("credit_ledger"), "asc");
  assert.equal(sortMod.getStoredSortDirection("abs_manager"), "desc");

  const queueMod = loadTsModule("utils/deliveryQueue.ts");
  const orders = [
    { id: "o1", date: "2026-11-01T08:00:00.000Z" },
    { id: "o2", date: "2026-12-03T08:00:00.000Z" },
  ];
  assert.deepEqual(
    queueMod.getPendingDeliveryOrders(orders).map((o) => o.id),
    ["o2", "o1"],
    "Pending delivery orders must default to latest order 1st (Descending)"
  );
  assert.deepEqual(
    queueMod.getPendingDeliveryOrders(orders, "asc").map((o) => o.id),
    ["o1", "o2"],
    "Pending delivery orders must support Ascending toggle"
  );
});

test("All chronological screens use persistent SortToggleButton and default Latest First", () => {
  const screens = [
    "app/delivery-check.tsx",
    "app/credit-ledger.tsx",
    "app/settings/abs.tsx",
    "app/total-purchases-report.tsx",
    "app/target-achievement-report.tsx",
    "app/purchases-by-payment-mode.tsx",
    "app/purchases-by-category.tsx",
    "app/purchases-by-abs-policy.tsx",
    "app/order-report.tsx",
    "app/(tabs)/archive.tsx",
    "app/stock-sales.tsx",
  ];

  for (const file of screens) {
    const src = readFile(file);
    assert.ok(
      src.includes("SortToggleButton"),
      `${file} must render SortToggleButton`
    );
    assert.ok(
      src.includes("useSortOrder") || src.includes("useTotalPurchasesSort"),
      `${file} must persist sort choice via useSortOrder`
    );
  }
});

test("Stock Management uses 4-column Report Table (Product Name, Qty, Expiry, Batch) and Reorder control", () => {
  const src = readFile("app/(tabs)/stock.tsx");

  assert.ok(/>\s*Product Name\s*</.test(src), "Stock table must have Product Name column");
  assert.ok(/>\s*Qty\s*</.test(src), "Stock table must have Qty column");
  assert.ok(/>\s*Expiry\s*</.test(src), "Stock table must have Expiry column");
  assert.ok(/>\s*Batch\s*</.test(src), "Stock table must have Batch column");

  assert.equal(src.includes("Next FIFO"), false, "Stock table must not render per-card Next FIFO pills");
  assert.equal(src.includes("productGroup"), false, "Stock table must not use card-per-product groups");
  assert.equal(src.includes("ellipsizeMode"), false, "Stock table must not truncate text");

  assert.ok(src.includes("handleOpenEditExpiry"), "Tapping a stock table row must still open batch edit modal");
  assert.ok(src.includes("useStockSort"), "Stock Management must persist Reorder choice (Expiry/Product/Quantity)");

  const sortMod = loadTsModule("utils/sortPreferences.ts");
  const batches = [
    { id: "b1", productCode: "2", productName: "Zebra", quantityRemaining: 5, expiryDate: "2027-06-01", batchNo: "B-02", deliveryDate: "2026-01-01", createdAt: "2026-01-01" },
    { id: "b2", productCode: "1", productName: "Alpha", quantityRemaining: 20, expiryDate: "2027-01-01", batchNo: "B-01", deliveryDate: "2026-01-02", createdAt: "2026-01-02" },
  ];
  const byQtyDesc = sortMod.sortStockBatches(batches, new Map(), "quantity", "desc");
  assert.deepEqual(byQtyDesc.map((b) => b.id), ["b2", "b1"]);
  const byProdAsc = sortMod.sortStockBatches(batches, new Map(), "product", "asc");
  assert.deepEqual(byProdAsc.map((b) => b.id), ["b2", "b1"]);
  const byExpDesc = sortMod.sortStockBatches(batches, new Map(), "expiry", "desc");
  assert.deepEqual(byExpDesc.map((b) => b.id), ["b1", "b2"]);
});

test("Home Reports button opens All Reports screen (/reports) with all Settings reports and router.back()", () => {
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");
  const reportsSrc = readFile("app/reports.tsx");
  const layoutSrc = readFile("app/_layout.tsx");

  // Home -> Reports button points to /reports (not /order-report directly)
  const reportsTileIdx = welcomeSrc.indexOf('key: "reports"');
  assert.ok(reportsTileIdx !== -1, "welcome.tsx must have reports quick action tile");
  const reportsTileBlock = welcomeSrc.slice(reportsTileIdx, reportsTileIdx + 260);
  assert.ok(
    reportsTileBlock.includes('"/reports"'),
    "Home Reports button must navigate to /reports"
  );
  assert.equal(
    reportsTileBlock.includes('"/order-report"'),
    false,
    "Home Reports button must not open /order-report directly"
  );

  // Stack route & Back behavior
  assert.ok(layoutSrc.includes('name="reports"'), "app/_layout.tsx must register reports screen");
  assert.ok(reportsSrc.includes("showBack"), "app/reports.tsx must use ScreenHeader showBack (router.back() to Home)");

  // All reports from Settings REPORTS section
  for (const route of [
    "/order-report",
    "/total-purchases-report",
    "/target-achievement-report",
    "/purchases-by-payment-mode",
    "/purchases-by-category",
    "/purchases-by-abs-policy",
    "/credit-ledger",
  ]) {
    assert.ok(
      reportsSrc.includes(route),
      `app/reports.tsx must list ${route}`
    );
  }
});
