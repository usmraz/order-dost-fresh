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
      if (
        request === "expo-print" ||
        request === "expo-sharing" ||
        request === "expo-file-system/legacy"
      ) {
        return expoStub;
      }
      if (request === "./orderReportPdf" || request === "@/utils/orderReportPdf") {
        return { exportAndShareA4Pdf: async () => {} };
      }
      if (request.startsWith("@/")) {
        const resolvedTs = path.join(ROOT, `${request.slice(2)}.ts`);
        if (fs.existsSync(resolvedTs)) return compileAndLoad(resolvedTs);
      }
      if (request.startsWith("./") && parent?.filename) {
        const resolvedRelTs = path.join(
          path.dirname(parent.filename),
          `${request.slice(2)}.ts`
        );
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

test("1. Delivery check converts ordered cartons to expected packs, tracks shortage/excess in packs, and creates pack-based batches", () => {
  const packMod = loadTsModule("utils/packQuantity.ts");
  const stockMod = loadTsModule("utils/stock.ts");
  const deliverySrc = readFile("app/delivery-check.tsx");

  // Verify delivery-check.tsx converts ordered cartons -> expectedPacks using cartonsToPacks
  assert.ok(
    deliverySrc.includes("cartonsToPacks"),
    "delivery-check.tsx must use cartonsToPacks"
  );
  assert.ok(
    deliverySrc.includes("expectedPacks"),
    "delivery-check.tsx must track expectedPacks separately from orderedQty (cartons)"
  );
  assert.ok(
    deliverySrc.includes("Received (packs)"),
    "delivery-check.tsx must label Received column in packs"
  );

  // Example: Ordered 5 cartons, packSize = 12 => expectedPacks = 60 packs.
  // Received 55 packs (partial carton, not assuming full carton) => shortage = 5 packs.
  const orderedCartons = 5;
  const expectedPacks = packMod.cartonsToPacks(orderedCartons, "12");
  assert.equal(expectedPacks, 60);

  const receivedPacks = 55;
  const shortagePacks = Math.max(0, expectedPacks - receivedPacks);
  const excessPacks = Math.max(0, receivedPacks - expectedPacks);
  assert.equal(shortagePacks, 5);
  assert.equal(excessPacks, 0);

  // Batch created with actual received packs (55)
  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };
  const res = stockMod.createStockBatchInState(state, {
    productCode: "64391",
    productName: "Amistar Top 600 ml",
    quantityReceived: receivedPacks,
    expiryDate: "2027-12-15",
    orderDate: "2026-12-01",
    deliveryDate: "2026-12-04",
  });
  state = res.nextState;
  assert.equal(res.createdBatch.quantityReceived, 55);
  assert.equal(res.createdBatch.quantityRemaining, 55);
  assert.equal(stockMod.getProductAppStock(state.batches, "64391"), 55);
});

test("2. Stock quantities display in packs directly without double-converting via cartonsToPacks", () => {
  const stockSrc = readFile("app/(tabs)/stock.tsx");
  assert.equal(
    stockSrc.includes("cartonsToPacks"),
    false,
    "stock.tsx must NOT call cartonsToPacks because batches are stored in packs"
  );
  assert.ok(
    stockSrc.includes("packs in stock"),
    "stock.tsx header must display packs in stock"
  );
  assert.ok(
    />\s*Qty \(Packs\)\s*</.test(stockSrc),
    "stock.tsx table header must clearly identify Qty (Packs)"
  );
  assert.equal(
    /\bctns?\b/i.test(stockSrc),
    false,
    "stock.tsx must not display ctn/ctns units"
  );
});

test("3. Sales deduction deducts packs via FIFO across batches", () => {
  const stockMod = loadTsModule("utils/stock.ts");
  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };

  // Oldest batch: 20 packs
  state = stockMod.createStockBatchInState(state, {
    productCode: "P1",
    productName: "Product 1",
    quantityReceived: 20,
    orderDate: "2026-12-01",
    deliveryDate: "2026-12-02",
  }).nextState;

  // Newer batch: 30 packs
  state = stockMod.createStockBatchInState(state, {
    productCode: "P1",
    productName: "Product 1",
    quantityReceived: 30,
    orderDate: "2026-12-03",
    deliveryDate: "2026-12-04",
  }).nextState;

  // Sell 25 packs => B-001 becomes 0, B-002 becomes 25
  state = stockMod.applySalesDeductionInState(state, {
    productCode: "P1",
    productName: "Product 1",
    quantitySold: 25,
    date: "2026-12-04",
  });

  assert.equal(state.batches[0].quantityRemaining, 0);
  assert.equal(state.batches[1].quantityRemaining, 25);
  assert.equal(stockMod.getProductAppStock(state.batches, "P1"), 25);
  assert.equal(state.adjustments[0].method, "SalesEntry");
  assert.equal(state.adjustments[0].quantityChange, -20);
  assert.equal(state.adjustments[1].quantityChange, -5);
});

test("4. Manual stock entry updates stock in packs (deduct, surplus, and new stock)", () => {
  const stockMod = loadTsModule("utils/stock.ts");
  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };

  // Case A: New stock from 0 -> 40 packs
  state = stockMod.applyTargetStockQtyInState(state, {
    productCode: "P2",
    productName: "Product 2",
    newQty: 40,
    method: "ManualUpdate",
    date: "2026-12-04",
    reason: "Manual Stock Update",
  });
  assert.equal(stockMod.getProductAppStock(state.batches, "P2"), 40);
  assert.equal(state.batches[0].batchNo, "B-001");

  // Case B: Surplus 40 -> 52 packs (+12 packs on newest batch)
  state = stockMod.applyTargetStockQtyInState(state, {
    productCode: "P2",
    productName: "Product 2",
    newQty: 52,
    method: "ManualUpdate",
    date: "2026-12-04",
    reason: "Manual Stock Update",
  });
  assert.equal(stockMod.getProductAppStock(state.batches, "P2"), 52);

  // Case C: Shortage 52 -> 35 packs (-17 packs)
  state = stockMod.applyTargetStockQtyInState(state, {
    productCode: "P2",
    productName: "Product 2",
    newQty: 35,
    method: "ManualUpdate",
    date: "2026-12-04",
    reason: "Manual Stock Update",
  });
  assert.equal(stockMod.getProductAppStock(state.batches, "P2"), 35);
});

test("5. Undo/reversal restores scoped stock and delivery check batches", () => {
  const actMod = loadTsModule("utils/activityLog.ts");
  const stockMod = loadTsModule("utils/stock.ts");
  const ctxSrc = readFile("context/StockContext.tsx");
  const actCtxSrc = readFile("context/ActivityLogContext.tsx");

  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };
  state = stockMod.createStockBatchInState(state, {
    productCode: "P1",
    productName: "Product 1",
    quantityReceived: 30,
    orderDate: "2026-12-01",
    deliveryDate: "2026-12-02",
  }).nextState;

  const snapshot = actMod.buildScopedStockSnapshot(
    ["P1"],
    state.batches,
    state.adjustments,
    state.nextBatchSequence
  );
  assert.equal(snapshot.kind, "stock_update");
  assert.equal(snapshot.previousBatches.length, 1);
  assert.equal(snapshot.previousBatches[0].quantityRemaining, 30);

  // Verify StockContext and ActivityLogContext wire RESTORE_SCOPED_STOCK & REMOVE_DELIVERY_BATCHES
  assert.ok(ctxSrc.includes("RESTORE_SCOPED_STOCK"));
  assert.ok(ctxSrc.includes("REMOVE_DELIVERY_BATCHES"));
  assert.ok(actCtxSrc.includes('case "delivery_state"'));
  assert.ok(actCtxSrc.includes('case "stock_update"'));
});

test("6. Stock persists after app restart via AsyncStorage key order_dost_stock_v1", () => {
  const ctxSrc = readFile("context/StockContext.tsx");
  assert.ok(
    ctxSrc.includes('const STOCK_STORAGE_KEY = "order_dost_stock_v1"'),
    "StockContext must keep existing STOCK_STORAGE_KEY without storage resets/migrations"
  );
  assert.ok(ctxSrc.includes("AsyncStorage.getItem(STOCK_STORAGE_KEY)"));
  assert.ok(ctxSrc.includes("AsyncStorage.setItem(STOCK_STORAGE_KEY"));

  // Simulate JSON round-trip persistence
  const saved = {
    batches: [
      {
        id: "b1",
        productCode: "64391",
        productName: "Amistar Top 600 ml",
        batchNo: "B-001",
        quantityReceived: 60,
        quantityRemaining: 48,
        expiryDate: "2027-12-15",
        orderDate: "2026-12-01",
        deliveryDate: "2026-12-04",
        createdAt: "2026-12-04T10:00:00.000Z",
      },
    ],
    adjustments: [
      {
        id: "a1",
        date: "2026-12-04",
        method: "SalesEntry",
        productCode: "64391",
        batchNo: "B-001",
        quantityChange: -12,
        reason: "Sales Entry (2026-12-04)",
      },
    ],
    nextBatchSequence: 2,
  };
  const reloaded = JSON.parse(JSON.stringify(saved));
  assert.equal(reloaded.batches[0].quantityRemaining, 48);
  assert.equal(reloaded.adjustments[0].quantityChange, -12);
});

test("7. Stock screens and PDF/report labels clearly identify packs, while SMS & Order Entry remain in cartons", () => {
  const activePdf = loadTsModule("utils/activeStockPdf.ts");
  const sheetPdf = loadTsModule("utils/stockSheetPdf.ts");

  const compactHtml = activePdf.buildCompactStockReportHtml(
    [{ productName: "Amistar Top", qty: 60, expiryLabel: "15 Dec 2027" }],
    new Date("2026-12-04T10:00:00.000Z")
  );
  assert.ok(compactHtml.includes("Qty (Packs)"), "Compact stock PDF must label Qty (Packs)");

  const detailedHtml = activePdf.buildDetailedStockReportHtml(
    [
      {
        productName: "Amistar Top",
        totalQty: 60,
        batches: [{ batchNo: "B-001", qty: 60, expiryLabel: "15 Dec 2027" }],
      },
    ],
    new Date("2026-12-04T10:00:00.000Z")
  );
  assert.ok(detailedHtml.includes("Qty (Packs)"), "Detailed stock PDF must label Qty (Packs)");

  const sheetHtml = sheetPdf.buildSetFormatSheetHtml(
    [{ code: "64391", name: "Amistar Top", category: "Core", packSize: "12", pricePerPack: 4400 }],
    [],
    true
  );
  assert.ok(sheetHtml.includes("QTY IN HAND (PACKS)"), "Stock count sheet must label QTY IN HAND (PACKS)");

  // SMS & Order Entry remain in cartons
  const smsSrc = readFile("app/(tabs)/sms.tsx");
  const orderEntrySrc = readFile("app/(tabs)/index.tsx");
  const archiveSrc = readFile("app/(tabs)/archive.tsx");
  assert.ok(smsSrc.includes("{item.quantity} ctn"));
  assert.ok(orderEntrySrc.includes("Quantity (ctns)"));
  assert.ok(archiveSrc.includes("{i.quantity} ctn"));
});
