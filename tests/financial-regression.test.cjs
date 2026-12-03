const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const sourcePath = path.resolve(__dirname, "../context/OrderContext.tsx");
function compileAndLoad(absPath, cache = new Map()) {
  if (cache.has(absPath)) return cache.get(absPath).exports;
  const source = fs.readFileSync(absPath, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;

  const loaded = new Module(absPath, module);
  loaded.filename = absPath;
  loaded.paths = Module._nodeModulePaths(path.dirname(absPath));
  cache.set(absPath, loaded);

  const originalRequire = loaded.require.bind(loaded);
  loaded.require = (id) => {
    if (id === "react") {
      return {
        createContext: () => ({ Provider: () => null }),
        useCallback: (fn) => fn,
        useContext: () => ({
          rates: { whtRate: 0.5, salesTaxRate: 18, furtherTaxRate: 4, lastChangedAt: null },
          loaded: true,
        }),
        useEffect: () => {},
        useReducer: () => [{}, () => {}],
        useState: (value) => [value, () => {}],
        default: {},
      };
    }
    if (id === "@react-native-async-storage/async-storage") {
      return { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } };
    }
    if (id.startsWith("../") || id.startsWith("./")) {
      const resolved = path.resolve(path.dirname(absPath), id);
      if (fs.existsSync(resolved + ".ts")) return compileAndLoad(resolved + ".ts", cache);
      if (fs.existsSync(resolved + ".tsx")) return compileAndLoad(resolved + ".tsx", cache);
    }
    return originalRequire(id);
  };
  loaded._compile(compiled, absPath);
  return loaded.exports;
}

const { calculateItemTotal, calculateOrderTotal } = compileAndLoad(sourcePath);
const categoryDiscounts = {
  Test: { Cash: 10, BG: 5, Credit: 0 },
};
const noAbs = () => null;
const product = (code, pricePerPack, packSize = 1, category = "Test") => ({
  code, name: code, pricePerPack, packSize, category,
});
const state = (items, paymentMode = "Cash", whtRate = 0.5) => ({
  items, paymentMode, cashType: "Regular", selectedAbsPolicyId: null,
  whtRate, revisedFrom: null, activeDraftId: null,
});

test("calculates gross amount using price, pack size and quantity", () => {
  const item = { product: product("A", 125.5, 2), quantity: 3, absPolicyId: null };
  const result = calculateItemTotal(item, state([item]), categoryDiscounts, [], noAbs);
  assert.equal(result.grossValue, 753);
});

test("retains fractional discount precision instead of rounding each item", () => {
  const item = { product: product("A", 99.99), quantity: 1, absPolicyId: null };
  const result = calculateItemTotal(item, state([item]), categoryDiscounts, [], noAbs);
  assert.equal(result.discount, 9.999);
  assert.equal(result.netValue, 89.991);
});

test("sums unrounded item values before calculating WHT and final payable", () => {
  const items = [
    { product: product("A", 99.99), quantity: 1, absPolicyId: null },
    { product: product("B", 99.99), quantity: 1, absPolicyId: null },
  ];
  const result = calculateOrderTotal(state(items, "Cash", 0.5), categoryDiscounts, [], noAbs);
  assert.equal(result.grossTotal, 199.98);
  assert.equal(result.totalDiscount, 19.998);
  assert.equal(result.netTotal, 179.982);
  assert.equal(result.salesTaxAmount, 0);
  assert.equal(result.furtherTaxAmount, 0);
  assert.equal(result.whtAmount, 0.9);
  assert.equal(result.finalAmount, 180.88);
});

test("uses each item's payment mode and additional discount", () => {
  const item = {
    product: product("A", 100),
    quantity: 1,
    absPolicyId: null,
    paymentMode: "BG",
    additionalDiscount: 2.5,
  };
  const result = calculateItemTotal(item, state([item], "Cash"), categoryDiscounts, [], noAbs);
  assert.equal(result.discountRate, 7.5);
  assert.equal(result.discount, 7.5);
  assert.equal(result.netValue, 92.5);
});

test("applies ABS rate in addition to base cash discount when policy resolves", () => {
  const item = { product: product("A", 100), quantity: 1, absPolicyId: null };
  const abs = () => ({ rate: 3.25, policyName: "Test ABS" });
  const result = calculateItemTotal(item, state([item]), categoryDiscounts, [], abs);
  assert.equal(result.discountRate, 13.25);
  assert.equal(result.netValue, 86.75);
});

test("does not apply ABS when item explicitly opts out", () => {
  const item = { product: product("A", 100), quantity: 1, absPolicyId: null, absOptOut: true };
  const abs = () => ({ rate: 3.25, policyName: "Test ABS" });
  const result = calculateItemTotal(item, state([item]), categoryDiscounts, [], abs);
  assert.equal(result.discountRate, 10);
  assert.equal(result.netValue, 90);
});
