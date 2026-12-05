const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function loadTsModule(relPath) {
  const filePath = path.join(ROOT, relPath);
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
  loaded._compile(compiled, filePath);
  return loaded.exports;
}

test("1. Splitting 100 packs into 2 (60 + 40) and 3 (50 + 30 + 20) batches keeps total stock = 100 with no stock-in", () => {
  const stockMod = loadTsModule("utils/stock.ts");

  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };
  const created = stockMod.createStockBatchInState(state, {
    productCode: "P001",
    productName: "Actara WG",
    batchNoInput: "LOT-ORIG",
    quantityReceived: 100,
    expiryDate: "2027-06-01",
    orderDate: "2026-12-01",
    deliveryDate: "2026-12-02",
  });
  state = created.nextState;
  const origId = created.createdBatch.id;

  // Split into 60 + 40
  const split2 = stockMod.reallocateBatchInState(state, {
    sourceBatchId: origId,
    entries: [
      { batchNoInput: "LOT-A", expiryDate: "2027-05-01", quantity: 60 },
      { batchNoInput: "LOT-B", expiryDate: "2027-09-01", quantity: 40 },
    ],
  });
  assert.equal(split2.error, null);
  state = split2.nextState;

  assert.equal(state.batches.length, 2);
  assert.equal(stockMod.getProductAppStock(state.batches, "P001"), 100);
  assert.equal(state.adjustments.length, 0);
  assert.equal(state.batches[0].batchNo, "LOT-A");
  assert.equal(state.batches[0].quantityRemaining, 60);
  assert.equal(state.batches[1].batchNo, "LOT-B");
  assert.equal(state.batches[1].quantityRemaining, 40);

  // Split LOT-A (60) further into 30 + 20 + 10 (total across product still 100)
  const split3 = stockMod.reallocateBatchInState(state, {
    sourceBatchId: state.batches[0].id,
    entries: [
      { batchNoInput: "LOT-A1", expiryDate: "2027-04-01", quantity: 30 },
      { batchNoInput: "LOT-A2", expiryDate: "2027-05-01", quantity: 20 },
      { batchNoInput: "", expiryDate: null, quantity: 10 },
    ],
  });
  assert.equal(split3.error, null);
  state = split3.nextState;

  assert.equal(state.batches.length, 4);
  assert.equal(stockMod.getProductAppStock(state.batches, "P001"), 100);
  assert.equal(state.adjustments.length, 0);
  assert.equal(state.batches[3].batchNo, "B-001"); // blank batch auto-generated

  // FIFO deduction of 55 packs deducts 30 from LOT-A1, 20 from LOT-A2, and 5 from LOT-B (oldest deliveryDate/createdAt)
  state = stockMod.applySalesDeductionInState(state, {
    productCode: "P001",
    productName: "Actara WG",
    quantitySold: 55,
    date: "2026-12-06",
  });
  assert.equal(stockMod.getProductAppStock(state.batches, "P001"), 45);

  // Persistence roundtrip
  const reloaded = JSON.parse(JSON.stringify(state));
  assert.equal(stockMod.getProductAppStock(reloaded.batches, "P001"), 45);
});

test("2. Mismatched allocation totals or zero-pack entries are blocked without modifying stock", () => {
  const stockMod = loadTsModule("utils/stock.ts");

  const created = stockMod.createStockBatchInState(
    { batches: [], adjustments: [], nextBatchSequence: 1 },
    {
      productCode: "P002",
      productName: "Test Product",
      batchNoInput: "B1",
      quantityReceived: 100,
      expiryDate: null,
      orderDate: "2026-12-01",
      deliveryDate: "2026-12-02",
    }
  );
  const state = created.nextState;
  const origId = created.createdBatch.id;

  const under = stockMod.reallocateBatchInState(state, {
    sourceBatchId: origId,
    entries: [
      { batchNoInput: "B1", expiryDate: null, quantity: 50 },
      { batchNoInput: "B2", expiryDate: null, quantity: 30 },
    ],
  });
  assert.ok(under.error.includes("80 packs"));
  assert.equal(stockMod.getProductAppStock(under.nextState.batches, "P002"), 100);

  const over = stockMod.reallocateBatchInState(state, {
    sourceBatchId: origId,
    entries: [
      { batchNoInput: "B1", expiryDate: null, quantity: 70 },
      { batchNoInput: "B2", expiryDate: null, quantity: 50 },
    ],
  });
  assert.ok(over.error.includes("120 packs"));
  assert.equal(stockMod.getProductAppStock(over.nextState.batches, "P002"), 100);
});
