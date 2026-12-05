const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

test("Product Return create/edit and detail operations use the existing activity logger", () => {
  const form = read("app/product-return-form.tsx");
  const detail = read("app/product-return-detail.tsx");

  assert.match(form, /action: editingRecord \? "Edit Product Return" : "Create Product Return"/);
  assert.match(form, /previousValue: editingRecord \? describeReturn\(editingRecord\.items\)/);
  assert.match(form, /revertPayload: \{ kind: "none" \}/);
  assert.match(detail, /action: "Delete Product Return Draft"/);
  assert.match(detail, /action: "Dispatch Product Return"/);
  assert.match(detail, /action: "Process Product Return"/);
  assert.match(detail, /result\.ok\) \{[\s\S]*?recordActivity\(/);
});

test("Active Stock retains its original single-batch edit workflow", () => {
  const stockScreen = read("app/(tabs)/stock.tsx");

  assert.match(stockScreen, /Edit Batch &amp; Expiry/);
  assert.match(stockScreen, /onPress=\{handleSaveBatchEdits\}/);
  assert.match(stockScreen, /updateBatchDetails\(targetBatch\.id, editBatchNo, editExpiryDate\)/);
  assert.doesNotMatch(stockScreen, /Add Stock Batches|additionalBatchRows|additionalBatchCalendarRowId|Add another batch entry/);
});
