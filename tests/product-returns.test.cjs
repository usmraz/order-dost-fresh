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

function seedStock(stockMod) {
  let state = { batches: [], adjustments: [], nextBatchSequence: 1 };
  state = stockMod.createStockBatchInState(state, {
    productCode: "P001",
    productName: "Product One",
    batchNoInput: "LOT-A1",
    quantityReceived: 50,
    expiryDate: "2027-01-15",
    orderDate: "2026-11-01",
    deliveryDate: "2026-11-02",
  }).nextState;
  state = stockMod.createStockBatchInState(state, {
    productCode: "P001",
    productName: "Product One",
    batchNoInput: "LOT-A2",
    quantityReceived: 40,
    expiryDate: "2027-06-15",
    orderDate: "2026-11-01",
    deliveryDate: "2026-11-05",
  }).nextState;
  state = stockMod.createStockBatchInState(state, {
    productCode: "P002",
    productName: "Product Two",
    batchNoInput: "LOT-B1",
    quantityReceived: 30,
    expiryDate: "2027-03-10",
    orderDate: "2026-11-01",
    deliveryDate: "2026-11-03",
  }).nextState;
  return state;
}

test("1. Draft creation, editing (reducing qty), and deletion never deduct stock", () => {
  const stockMod = loadTsModule("utils/stock.ts");
  const returnsMod = loadTsModule("utils/productReturns.ts");

  const stockState = seedStock(stockMod);
  let returnsState = { records: [], nextReturnSequence: 1 };

  const b1 = stockState.batches[0];
  const created = returnsMod.saveProductReturnDraftInState(returnsState, {
    returnDate: "2026-12-05",
    reason: "Expired",
    referenceAmount: "5000",
    notes: "Draft note",
    items: [
      {
        id: "item1",
        productCode: "P001",
        productName: "Product One",
        batches: [
          {
            id: "line1",
            batchId: b1.id,
            batchNo: b1.batchNo,
            expiryDate: b1.expiryDate,
            availableQtyAtEdit: b1.quantityRemaining,
            returnQty: 20,
          },
        ],
      },
    ],
  });
  returnsState = created.nextState;
  assert.equal(created.savedRecord.referenceNo, "PR-001");
  assert.equal(created.savedRecord.status, "Draft");
  assert.equal(stockMod.getProductAppStock(stockState.batches, "P001"), 90);

  // Edit draft to reduce quantity from 20 -> 12
  const edited = returnsMod.saveProductReturnDraftInState(returnsState, {
    id: created.savedRecord.id,
    returnDate: "2026-12-05",
    reason: "Near Expiry",
    items: [
      {
        id: "item1",
        productCode: "P001",
        productName: "Product One",
        batches: [
          {
            id: "line1",
            batchId: b1.id,
            batchNo: b1.batchNo,
            expiryDate: b1.expiryDate,
            availableQtyAtEdit: b1.quantityRemaining,
            returnQty: 12,
          },
        ],
      },
    ],
  });
  returnsState = edited.nextState;
  assert.equal(returnsState.records.length, 1);
  assert.equal(returnsMod.getReturnTotalPacks(returnsState.records[0]), 12);
  assert.equal(stockMod.getProductAppStock(stockState.batches, "P001"), 90);

  // Delete draft
  returnsState = returnsMod.deleteProductReturnDraftInState(
    returnsState,
    created.savedRecord.id
  );
  assert.equal(returnsState.records.length, 0);
  assert.equal(stockMod.getProductAppStock(stockState.batches, "P001"), 90);
});

test("2. Multi-product & multi-batch dispatch deducts exact batches, prevents duplicates, and completes", () => {
  const stockMod = loadTsModule("utils/stock.ts");
  const returnsMod = loadTsModule("utils/productReturns.ts");

  let stockState = seedStock(stockMod);
  let returnsState = { records: [], nextReturnSequence: 1 };
  const [bA1, bA2, bB1] = stockState.batches;

  const { nextState, savedRecord } = returnsMod.saveProductReturnDraftInState(
    returnsState,
    {
      returnDate: "2026-12-05",
      reason: "Damaged",
      items: [
        {
          id: "i1",
          productCode: "P001",
          productName: "Product One",
          batches: [
            {
              id: "l1",
              batchId: bA1.id,
              batchNo: bA1.batchNo,
              expiryDate: bA1.expiryDate,
              availableQtyAtEdit: bA1.quantityRemaining,
              returnQty: 10,
            },
            {
              id: "l2",
              batchId: bA2.id,
              batchNo: bA2.batchNo,
              expiryDate: bA2.expiryDate,
              availableQtyAtEdit: bA2.quantityRemaining,
              returnQty: 15,
            },
          ],
        },
        {
          id: "i2",
          productCode: "P002",
          productName: "Product Two",
          batches: [
            {
              id: "l3",
              batchId: bB1.id,
              batchNo: bB1.batchNo,
              expiryDate: bB1.expiryDate,
              availableQtyAtEdit: bB1.quantityRemaining,
              returnQty: 5,
            },
          ],
        },
      ],
    }
  );
  returnsState = nextState;

  // Dispatch
  const dispatchRes = returnsMod.dispatchProductReturnInState(
    returnsState,
    stockState,
    { returnId: savedRecord.id, dispatchDate: "2026-12-05" }
  );
  assert.equal(dispatchRes.ok, true);
  returnsState = dispatchRes.nextReturnsState;
  stockState = dispatchRes.nextStockState;

  assert.equal(dispatchRes.dispatchedRecord.status, "Dispatched – Awaiting Credit");
  assert.equal(dispatchRes.dispatchedRecord.stockDeducted, true);
  assert.equal(stockState.batches[0].quantityRemaining, 40); // 50 - 10
  assert.equal(stockState.batches[1].quantityRemaining, 25); // 40 - 15
  assert.equal(stockState.batches[2].quantityRemaining, 25); // 30 - 5
  assert.equal(stockState.adjustments.length, 3);
  assert.equal(stockState.adjustments[0].method, "ProductReturn");

  // Duplicate deduction prevention
  const dupRes = returnsMod.dispatchProductReturnInState(returnsState, stockState, {
    returnId: savedRecord.id,
    dispatchDate: "2026-12-05",
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.reason, "already_dispatched");
  assert.equal(dupRes.nextStockState.batches[0].quantityRemaining, 40);

  // Vendor processing -> Completed
  const compRes = returnsMod.completeProductReturnInState(returnsState, {
    returnId: savedRecord.id,
    processedDate: "2026-12-08",
    vendorReference: "CN-901",
    vendorRemarks: "Settled in full",
  });
  assert.equal(compRes.ok, true);
  returnsState = compRes.nextState;
  assert.equal(compRes.completedRecord.status, "Completed");
  assert.equal(compRes.completedRecord.dispatchDate, "2026-12-05");
  assert.equal(compRes.completedRecord.processedDate, "2026-12-08");
  assert.equal(compRes.completedRecord.vendorReference, "CN-901");

  // Persistence roundtrip
  const reloaded = JSON.parse(JSON.stringify(returnsState));
  assert.equal(reloaded.records[0].status, "Completed");
  assert.equal(reloaded.records[0].items.length, 2);
  assert.equal(returnsMod.getReturnTotalPacks(reloaded.records[0]), 30);

  // Existing FIFO sales deduction still works on remaining batches
  stockState = stockMod.applySalesDeductionInState(stockState, {
    productCode: "P001",
    productName: "Product One",
    quantitySold: 45,
    date: "2026-12-09",
  });
  assert.equal(stockState.batches[0].quantityRemaining, 0); // 40 deducted from LOT-A1
  assert.equal(stockState.batches[1].quantityRemaining, 20); // 5 deducted from LOT-A2
});

test("3. Insufficient stock blocks dispatch and identifies affected product and batch", () => {
  const stockMod = loadTsModule("utils/stock.ts");
  const returnsMod = loadTsModule("utils/productReturns.ts");

  let stockState = seedStock(stockMod);
  const bA1 = stockState.batches[0]; // 50 packs

  const { nextState: returnsState, savedRecord } =
    returnsMod.saveProductReturnDraftInState(
      { records: [], nextReturnSequence: 1 },
      {
        returnDate: "2026-12-05",
        reason: "Expired",
        items: [
          {
            id: "i1",
            productCode: "P001",
            productName: "Product One",
            batches: [
              {
                id: "l1",
                batchId: bA1.id,
                batchNo: bA1.batchNo,
                expiryDate: bA1.expiryDate,
                availableQtyAtEdit: 50,
                returnQty: 30,
              },
            ],
          },
        ],
      }
    );

  // Simulate sales reducing LOT-A1 to 20 packs before dispatch
  stockState = stockMod.applySalesDeductionInState(stockState, {
    productCode: "P001",
    productName: "Product One",
    quantitySold: 30,
    date: "2026-12-05",
  });
  assert.equal(stockState.batches[0].quantityRemaining, 20);

  const blocked = returnsMod.dispatchProductReturnInState(returnsState, stockState, {
    returnId: savedRecord.id,
    dispatchDate: "2026-12-05",
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "insufficient_stock");
  assert.equal(blocked.stockError.productName, "Product One");
  assert.equal(blocked.stockError.batchNo, "LOT-A1");
  assert.equal(blocked.stockError.availableQty, 20);
  assert.equal(blocked.stockError.requestedQty, 30);
  // Stock and status remain unchanged
  assert.equal(blocked.nextStockState.batches[0].quantityRemaining, 20);
  assert.equal(blocked.nextReturnsState.records[0].status, "Draft");
});
