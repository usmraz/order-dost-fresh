const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function loadHomeAlertsModule() {
  const ts = require("typescript");
  const srcPath = path.join(ROOT, "utils", "homeAlerts.ts");
  const src = fs.readFileSync(srcPath, "utf8");
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  });
  const mod = { exports: {} };
  const fn = new Function("module", "exports", transpiled.outputText);
  fn(mod, mod.exports);
  return mod.exports;
}

test("Home alert cards show ONLY problem scenarios and remove green OK / No record / All OK cards", () => {
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");

  // Forbidden OK strings and green combined card removed from welcome.tsx
  for (const forbidden of [
    "All delivered OK",
    "No unavailable products",
    "All delivered OK · No unavailable warehouse items",
    "No record",
    "All OK",
    "showBothAlertsCombinedOk",
    "combinedOkAnchorId",
  ]) {
    assert.equal(
      welcomeSrc.includes(forbidden),
      false,
      `welcome.tsx must not contain '${forbidden}'`
    );
  }

  assert.ok(
    welcomeSrc.includes("getHomeAlertStates"),
    "welcome.tsx must use getHomeAlertStates helper"
  );
  assert.ok(
    welcomeSrc.includes("!alertStates.showNotReceived ? null"),
    "products_not_received must return null when scenario 1 is OK"
  );
  assert.ok(
    welcomeSrc.includes("!alertStates.showWarehouseUnavailable ? null"),
    "warehouse_unavailable must return null when scenario 2 is OK"
  );
});

test("getHomeAlertStates handles all 4 Home alert scenarios accurately", () => {
  const { getHomeAlertStates } = loadHomeAlertsModule();

  // 1. Both OK -> Both hidden
  assert.deepEqual(
    getHomeAlertStates({
      lastNotDeliveredText: "All delivered OK",
      lastNotAvailableText: "No unavailable products",
    }),
    {
      showNotReceived: false,
      showWarehouseUnavailable: false,
      notReceivedText: "",
      warehouseUnavailableText: "",
    }
  );

  // Additional OK / empty markers
  assert.deepEqual(
    getHomeAlertStates({
      lastNotDeliveredText: "All OK",
      lastNotAvailableText: "No record",
    }),
    {
      showNotReceived: false,
      showWarehouseUnavailable: false,
      notReceivedText: "",
      warehouseUnavailableText: "",
    }
  );

  // 2. Scenario 1 PROBLEM + Scenario 2 OK -> ONLY Scenario 1
  assert.deepEqual(
    getHomeAlertStates({
      lastNotDeliveredText: "Product A - 2 ctn Short",
      lastNotAvailableText: "No unavailable products",
    }),
    {
      showNotReceived: true,
      showWarehouseUnavailable: false,
      notReceivedText: "Product A - 2 ctn Short",
      warehouseUnavailableText: "",
    }
  );

  // 3. Scenario 1 OK + Scenario 2 PROBLEM -> ONLY Scenario 2
  assert.deepEqual(
    getHomeAlertStates({
      lastNotDeliveredText: "All delivered OK",
      lastNotAvailableText: "Product B - On 03-Dec-2026",
    }),
    {
      showNotReceived: false,
      showWarehouseUnavailable: true,
      notReceivedText: "",
      warehouseUnavailableText: "Product B - On 03-Dec-2026",
    }
  );

  // 4. BOTH PROBLEM -> BOTH visible with own details only
  assert.deepEqual(
    getHomeAlertStates({
      lastNotDeliveredText: "Product A - 2 ctn Short",
      lastNotAvailableText: "Product B - On 03-Dec-2026",
    }),
    {
      showNotReceived: true,
      showWarehouseUnavailable: true,
      notReceivedText: "Product A - 2 ctn Short",
      warehouseUnavailableText: "Product B - On 03-Dec-2026",
    }
  );
});
