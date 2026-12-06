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

test("1. Single-SMS order returns null workflow state (preserves single-SMS behaviour)", () => {
  const mod = loadTsModule("utils/smsWorkflow.ts");
  const single = mod.resolveSmsWorkflowState(null, [
    { policyId: null, smsText: "1001 2" },
  ]);
  assert.equal(single, null);
});

test("2. 3-SMS sequential workflow progresses 1/3 -> 2/3 -> 3/3 and only completes on final SMS", () => {
  const mod = loadTsModule("utils/smsWorkflow.ts");
  const groups = [
    { policyId: null, smsText: "1001 2" },
    { policyId: "abs1", smsText: "ABS 1002 3 [Policy A]" },
    { policyId: "abs2", smsText: "ABS 1003 1 [Policy B]" },
  ];

  let progress = mod.resolveSmsWorkflowState(null, groups);
  assert.equal(progress.totalCount, 3);
  assert.equal(progress.openedCount, 0);
  assert.equal(mod.getNextSmsButtonLabel(progress), "Send SMS 1/3");
  assert.equal(mod.isFinalSmsOpened(progress), false);

  // Open SMS 1/3
  progress = mod.advanceSmsProgress(progress, "arch-1");
  assert.equal(progress.openedCount, 1);
  assert.equal(progress.archivedOrderId, "arch-1");
  assert.equal(mod.getNextSmsButtonLabel(progress), "Send SMS 2/3");
  assert.equal(mod.isFinalSmsOpened(progress), false);

  // Resume from saved draft -> preserves exact progress without duplicate generation
  const resumed = mod.resolveSmsWorkflowState(progress, groups);
  assert.deepEqual(resumed, progress);

  // Open SMS 2/3
  progress = mod.advanceSmsProgress(resumed);
  assert.equal(progress.openedCount, 2);
  assert.equal(mod.getNextSmsButtonLabel(progress), "Send SMS 3/3");
  assert.equal(mod.isFinalSmsOpened(progress), false);

  // Open SMS 3/3 (final)
  progress = mod.advanceSmsProgress(progress);
  assert.equal(progress.openedCount, 3);
  assert.equal(mod.isFinalSmsOpened(progress), true);
});

test("3. Changing the order invalidates previous signature and regenerates SMS messages", () => {
  const mod = loadTsModule("utils/smsWorkflow.ts");
  const initialGroups = [
    { policyId: null, smsText: "1001 2" },
    { policyId: "abs1", smsText: "ABS 1002 3 [Policy A]" },
  ];

  let progress = mod.resolveSmsWorkflowState(null, initialGroups);
  progress = mod.advanceSmsProgress(progress, "arch-1");
  assert.equal(progress.openedCount, 1);

  const updatedGroups = [
    { policyId: null, smsText: "1001 5" },
    { policyId: "abs1", smsText: "ABS 1002 3 [Policy A]" },
  ];
  const regenerated = mod.resolveSmsWorkflowState(progress, updatedGroups);
  assert.equal(regenerated.openedCount, 0);
  assert.equal(regenerated.archivedOrderId, null);
  assert.equal(regenerated.preparedTexts[0], "1001 5");
});
