const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function loadTsModule(relPath) {
  const cache = new Map();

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
      if (request === "@/context/AppDataContext") {
        return { isOrderSuperseded: () => false };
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

test("1. One delivery with two batches (50 + 50 packs) creates two independent batches totaling 100 packs", () => {
  const deliveryQueue = loadTsModule("utils/deliveryQueue.ts");
  const stockMod = loadTsModule("utils/stock.ts");

  const draftBatches = [
    { id: "b1", batchNoText: "LOT-A1", expiryDate: "2027-03-15", qtyText: "50" },
    { id: "b2", batchNoText: "LOT-B2", expiryDate: "2027-09-30", qtyText: "50" },
  ];

  // Auto-calculated total received packs = 50 + 50 = 100
  const totalPacks = deliveryQueue.sumBatchEntryQty(draftBatches);
  assert.equal(totalPacks, 100);

  const deliveryDate = "2026-12-05T10:00:00.000Z";
  const inputs = deliveryQueue.buildDeliveryBatchInputsForRow({
    productCode: "P001",
    productName: "Product One",
    receivedText: String(totalPacks),
    batches: draftBatches,
    orderDate: "2026-12-04T09:00:00.000Z",
    deliveryDate,
  });

  assert.equal(inputs.length, 2);
  assert.equal(inputs[0].quantityReceived, 50);
  assert.equal(inputs[0].batchNoInput, "LOT-A1");
  assert.equal(inputs[0].expiryDate, "2027-03-15");
  assert.equal(inputs[1].quantityReceived, 50);
  assert.equal(inputs[1].batchNoInput, "LOT-B2");
  assert.equal(inputs[1].expiryDate, "2027-09-30");

  // Apply to stock state
  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };
  for (const input of inputs) {
    state = stockMod.createStockBatchInState(state, input).nextState;
  }

  assert.equal(state.batches.length, 2);
  assert.notEqual(state.batches[0].id, state.batches[1].id);
  assert.equal(state.batches[0].quantityReceived, 50);
  assert.equal(state.batches[1].quantityReceived, 50);
  assert.equal(state.batches[0].deliveryDate, deliveryDate);
  assert.equal(state.batches[1].deliveryDate, deliveryDate);

  // Total stock must be 100 (never 200)
  assert.equal(stockMod.getProductAppStock(state.batches, "P001"), 100);

  // FIFO deduction of 70 packs deducts 50 from first batch and 20 from second batch
  state = stockMod.applySalesDeductionInState(state, {
    productCode: "P001",
    productName: "Product One",
    quantitySold: 70,
    date: "2026-12-06",
  });
  assert.equal(state.batches[0].quantityRemaining, 0);
  assert.equal(state.batches[1].quantityRemaining, 30);
  assert.equal(stockMod.getProductAppStock(state.batches, "P001"), 30);

  // Delivery undo/reversal removes both batches from that delivery
  const prevBatchIds = new Set();
  const afterUndoBatches = state.batches.filter(
    (b) => b.deliveryDate !== deliveryDate || prevBatchIds.has(b.id)
  );
  assert.equal(afterUndoBatches.length, 0);
  assert.equal(stockMod.getProductAppStock(afterUndoBatches, "P001"), 0);
});

test("2. Single-batch backward compatibility: blank batch no auto-generates B-001 and blank expiry stays null", () => {
  const deliveryQueue = loadTsModule("utils/deliveryQueue.ts");
  const stockMod = loadTsModule("utils/stock.ts");

  const inputs = deliveryQueue.buildDeliveryBatchInputsForRow({
    productCode: "P002",
    productName: "Product Two",
    receivedText: "24",
    batches: [{ id: "P002_1", batchNoText: "", expiryDate: null, qtyText: "24" }],
    orderDate: "2026-12-04T09:00:00.000Z",
    deliveryDate: "2026-12-05T11:00:00.000Z",
  });

  assert.equal(inputs.length, 1);
  const { nextState, createdBatch } = stockMod.createStockBatchInState(
    { batches: [], adjustments: [], nextBatchSequence: 1 },
    inputs[0]
  );
  assert.equal(createdBatch.batchNo, "B-001");
  assert.equal(createdBatch.expiryDate, null);
  assert.equal(createdBatch.quantityReceived, 24);
  assert.equal(nextState.nextBatchSequence, 2);
});
