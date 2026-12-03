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
    loaded._compile(compiled, filePath);
    return loaded.exports;
  }
  return compileAndLoad(path.join(ROOT, relPath));
}

test("1. ActivityLog pure helpers preserve full history, append Reverted entry, and enforce 8s toast duration", () => {
  const mod = loadTsModule("utils/activityLog.ts");
  assert.equal(mod.UNDO_TOAST_DURATION_MS, 8000, "Undo toast must stay visible for 8 seconds (8000ms)");

  const initialEntry = mod.createActivityLogEntry({
    action: "Mark Paid",
    amountText: "Rs 30,000",
    targetLabel: "Credit Order · 01 Dec 2026",
    previousValue: "Unpaid",
    newValue: "Paid (Rs 30,000)",
    revertPayload: {
      kind: "credit_state",
      orderId: "ord-1",
      previousCredit: {
        creditTotal: 30000,
        creditStatus: "Unpaid",
        creditPaidAmount: 0,
        creditDueDate: "2027-03-01",
        creditPayments: [],
      },
    },
  });

  const logsAfterCreate = [initialEntry];
  const logsAfterRevert = mod.markEntryRevertedAndAppendLog(
    logsAfterCreate,
    initialEntry.id,
    "2026-12-03T12:00:00.000Z"
  );

  // Never hard-deletes original log
  assert.equal(logsAfterRevert.length, 2, "Revert must keep original entry and add a new 'Reverted' entry");
  assert.equal(logsAfterRevert[0].action, "Reverted");
  assert.equal(logsAfterRevert[0].targetLabel, initialEntry.targetLabel);
  assert.equal(logsAfterRevert[0].previousValue, initialEntry.newValue);
  assert.equal(logsAfterRevert[0].newValue, initialEntry.previousValue);
  assert.equal(logsAfterRevert[1].id, initialEntry.id);
  assert.equal(logsAfterRevert[1].revertedAt, "2026-12-03T12:00:00.000Z");
});

test("2. Undo Toast, Activity Log screen, and Settings navigation exist with Warm Harvest + Group 2 Back", () => {
  const toastSrc = readFile("components/UndoToast.tsx");
  assert.ok(toastSrc.includes("UNDO"), "UndoToast must render UNDO action");
  assert.ok(toastSrc.includes("Done"), "UndoToast must render Done label");
  assert.ok(toastSrc.includes("#FF7A00") || toastSrc.includes("#FFB800"), "UndoToast must use Warm Harvest accent");

  const logScreenSrc = readFile("app/activity-log.tsx");
  assert.ok(logScreenSrc.includes("Activity Log"), "Activity Log screen must have title");
  assert.ok(logScreenSrc.includes("showBack"), "Activity Log must use ScreenHeader showBack");
  assert.ok(logScreenSrc.includes("Revert"), "Activity Log must render Revert action");
  assert.ok(logScreenSrc.includes("Reverted"), "Activity Log must render Reverted badge/entry");

  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  assert.ok(
    settingsSrc.includes("Activity Log") && settingsSrc.includes('"/activity-log"'),
    "Settings must link to /activity-log"
  );

  const layoutSrc = readFile("app/_layout.tsx");
  assert.ok(layoutSrc.includes('name="activity-log"'), "app/_layout.tsx must register activity-log");
  assert.ok(layoutSrc.includes("ActivityLogProvider"), "app/_layout.tsx must mount ActivityLogProvider");
  assert.ok(layoutSrc.includes("UndoToast"), "app/_layout.tsx must render global UndoToast");
});

test("3. Credit Ledger supports Paid entry options (View Details, Mark as Unpaid Again) and Money Confirm dialogs", () => {
  const src = readFile("app/credit-ledger.tsx");
  assert.ok(src.includes("View Details"), "Credit Ledger must offer View Details");
  assert.ok(src.includes("Mark as Unpaid Again"), "Paid credit entry must offer Mark as Unpaid Again (Revert)");
  assert.ok(src.includes("as Unpaid again?"), "Must ask confirmation 'Mark Rs ... as Unpaid again?'");
  assert.ok(src.includes("recordActivity"), "Credit Ledger must record Activity Log & Undo toast");
  assert.ok(src.includes("confirmAction"), "Credit Ledger must confirm money actions");
});

test("4. Delivery Check, Archive, and Stock screens confirm money/stock actions, log activity, and support Revert", () => {
  const deliverySrc = readFile("app/delivery-check.tsx");
  assert.ok(deliverySrc.includes("Revert to Pending"), "Delivery Check must support Revert to Pending");
  assert.ok(deliverySrc.includes("confirmAction"), "Delivery Check must confirm before marking delivered");
  assert.ok(deliverySrc.includes("recordActivity"), "Delivery Check must record Undo & Activity Log");

  const archiveSrc = readFile("app/(tabs)/archive.tsx");
  assert.ok(archiveSrc.includes("recordActivity"), "Archive must record Undo & Activity Log for Delete and Duplicate");
  assert.ok(archiveSrc.includes("Duplicate Order"), "Archive must log Duplicate Order");

  for (const file of [
    "app/stock-sales.tsx",
    "app/stock-manual.tsx",
    "app/stock-photo.tsx",
    "app/(tabs)/stock.tsx",
  ]) {
    const stockSrc = readFile(file);
    assert.ok(stockSrc.includes("confirmAction"), `${file} must show confirm dialog before updating stock`);
    assert.ok(stockSrc.includes("recordActivity"), `${file} must record Undo & Activity Log`);
  }
});
