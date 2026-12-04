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
  function compileAndLoad(absPath) {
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

    const origRequire = loaded.require.bind(loaded);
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
        return {
          default: {
            getItem: async () => null,
            setItem: async () => {},
            removeItem: async () => {},
          },
        };
      }
      if (id.startsWith("@/")) {
        const candidate = path.join(ROOT, id.slice(2));
        if (fs.existsSync(candidate + ".ts")) return compileAndLoad(candidate + ".ts");
        if (fs.existsSync(candidate + ".tsx")) return compileAndLoad(candidate + ".tsx");
      }
      if (id.startsWith("../") || id.startsWith("./")) {
        const resolved = path.resolve(path.dirname(absPath), id);
        if (fs.existsSync(resolved + ".ts")) return compileAndLoad(resolved + ".ts");
        if (fs.existsSync(resolved + ".tsx")) return compileAndLoad(resolved + ".tsx");
      }
      return origRequire(id);
    };

    loaded._compile(compiled, absPath);
    return loaded.exports;
  }

  return compileAndLoad(path.join(ROOT, relPath));
}

test("Test 1 (Invoice 1 Proof): NAYA ZINC PLUS Taxable 37,803.57 -> ST 6,804.64, FT 1,512.14, WHT 230.60, Final 46,350.95", () => {
  const taxMod = loadTsModule("utils/taxRates.ts");
  const orderMod = loadTsModule("context/OrderContext.tsx");

  const direct = taxMod.calculateTaxBreakdown(37803.57, "Taxable", {
    whtRate: 0.5,
    salesTaxRate: 18,
    furtherTaxRate: 4,
  });
  assert.equal(direct.salesTaxAmount, 6804.64);
  assert.equal(direct.furtherTaxAmount, 1512.14);
  assert.equal(direct.whtAmount, 230.6);
  assert.equal(direct.finalAmount, 46350.95);

  const categoryDiscounts = { Star: { Cash: 0, BG: 0, Credit: 0 } };
  const item = {
    product: {
      code: "NZP",
      name: "NAYA ZINC PLUS",
      category: "Star",
      packSize: "1",
      pricePerPack: 37803.57,
      taxType: "Taxable",
    },
    quantity: 1,
    absPolicyId: null,
  };
  const orderState = {
    items: [item],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: 0.5,
    salesTaxRate: 18,
    furtherTaxRate: 4,
    revisedFrom: null,
    activeDraftId: null,
  };
  const orderResult = orderMod.calculateOrderTotal(
    orderState,
    categoryDiscounts,
    [],
    () => null
  );
  assert.equal(orderResult.netTotal, 37803.57);
  assert.equal(orderResult.salesTaxAmount, 6804.64);
  assert.equal(orderResult.furtherTaxAmount, 1512.14);
  assert.equal(orderResult.whtAmount, 230.6);
  assert.equal(orderResult.finalAmount, 46350.95);
});

test("Test 2 (Invoice 2 Proof): VIRTAKO Exempt 32,299.50 -> ST 0, FT 0, WHT 161.50, Final 32,461.00", () => {
  const taxMod = loadTsModule("utils/taxRates.ts");
  const orderMod = loadTsModule("context/OrderContext.tsx");

  const direct = taxMod.calculateTaxBreakdown(32299.5, "Exempt", {
    whtRate: 0.5,
    salesTaxRate: 18,
    furtherTaxRate: 4,
  });
  assert.equal(direct.salesTaxAmount, 0);
  assert.equal(direct.furtherTaxAmount, 0);
  assert.equal(direct.whtAmount, 161.5);
  assert.equal(direct.finalAmount, 32461.0);

  // Also check default product without taxType property defaults to Exempt
  assert.equal(taxMod.getProductTaxType({ code: "VRT", name: "VIRTAKO" }), "Exempt");

  const categoryDiscounts = { Core: { Cash: 0, BG: 0, Credit: 0 } };
  const item = {
    product: {
      code: "VRT",
      name: "VIRTAKO",
      category: "Core",
      packSize: "1",
      pricePerPack: 32299.5,
    },
    quantity: 1,
    absPolicyId: null,
  };
  const orderState = {
    items: [item],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: 0.5,
    salesTaxRate: 18,
    furtherTaxRate: 4,
    revisedFrom: null,
    activeDraftId: null,
  };
  const orderResult = orderMod.calculateOrderTotal(
    orderState,
    categoryDiscounts,
    [],
    () => null
  );
  assert.equal(orderResult.netTotal, 32299.5);
  assert.equal(orderResult.salesTaxAmount, 0);
  assert.equal(orderResult.furtherTaxAmount, 0);
  assert.equal(orderResult.whtAmount, 161.5);
  assert.equal(orderResult.finalAmount, 32461.0);
});

test("Test 3: Changing tax rates applies to new orders only and leaves old archived orders untouched", () => {
  const orderMod = loadTsModule("context/OrderContext.tsx");
  const reportMod = loadTsModule("utils/orderReport.ts");
  const tpMod = loadTsModule("utils/totalPurchasesReport.ts");
  const stReportMod = loadTsModule("utils/salesTaxReport.ts");

  const categoryDiscounts = { Star: { Cash: 0, BG: 0, Credit: 0 } };
  const item = {
    product: {
      code: "NZP",
      name: "NAYA ZINC PLUS",
      category: "Star",
      packSize: "1",
      pricePerPack: 37803.57,
      taxType: "Taxable",
    },
    quantity: 1,
    absPolicyId: null,
  };

  // New order after rate change to WHT 1%, ST 18%, FT 4%
  const newOrderResult = orderMod.calculateOrderTotal(
    {
      items: [item],
      paymentMode: "Cash",
      cashType: "Regular",
      selectedAbsPolicyId: null,
      whtRate: 1,
      salesTaxRate: 18,
      furtherTaxRate: 4,
      revisedFrom: null,
      activeDraftId: null,
    },
    categoryDiscounts,
    [],
    () => null
  );
  assert.equal(newOrderResult.salesTaxAmount, 6804.64);
  assert.equal(newOrderResult.furtherTaxAmount, 1512.14);
  assert.equal(newOrderResult.whtAmount, 461.2); // round2((37803.57 + 6804.64 + 1512.14) * 1%)
  assert.equal(newOrderResult.finalAmount, 46581.55);

  // Old archived order stored before Sales Tax setup remains completely unchanged
  const oldOrder = {
    id: "old-1",
    date: "2026-12-01T10:00:00.000Z",
    paymentMode: "Cash",
    cashType: "Regular",
    grossTotal: 11000,
    totalDiscount: 1000,
    netTotal: 10000,
    whtRate: 0.5,
    whtAmount: 50,
    finalAmount: 10050,
    items: [
      {
        productCode: "P1",
        productName: "Legacy Product",
        quantity: 1,
        packSize: "10",
        pricePerPack: 1000,
        netValue: 10000,
        category: "Core",
      },
    ],
    smsText: "P1 1",
  };

  const oldFin = reportMod.getOrderFinancials(oldOrder);
  assert.equal(oldFin.salesTaxAmount, 0);
  assert.equal(oldFin.furtherTaxAmount, 0);
  assert.equal(oldFin.whtAmount, 50);
  assert.equal(oldFin.finalAmount, 10050);

  const tpOld = tpMod.buildTotalPurchasesReport({
    orders: [oldOrder],
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-31",
    paymentFilter: "All",
    categoryFilter: "All",
    searchQuery: "",
    referenceDate: new Date("2026-12-03T12:00:00.000Z"),
  });
  assert.equal(tpOld.grandTotalAmount, 10050);

  const stReport = stReportMod.buildSalesTaxReport({
    orders: [oldOrder],
    year: 2026,
    month: 11,
  });
  assert.equal(stReport.totalSalesTax, 0);
  assert.equal(stReport.totalFurtherTax, 0);
  assert.equal(stReport.totalWht, 50);
  assert.equal(stReport.totalFinal, 10050);
});

test("Test 4: SMS reverts to original product codes + qty format with zero tax lines and non-wrapping horizontal box", () => {
  const orderMod = loadTsModule("context/OrderContext.tsx");
  const smsSrc = readFile("app/(tabs)/sms.tsx");

  const cashState = {
    items: [
      {
        product: {
          code: "94954",
          name: "NAYA ZINC PLUS",
          category: "Star",
          packSize: "1",
          pricePerPack: 37803.57,
          taxType: "Taxable",
        },
        quantity: 25,
        absPolicyId: null,
      },
      {
        product: {
          code: "91067",
          name: "VIRTAKO",
          category: "Core",
          packSize: "1",
          pricePerPack: 32299.5,
          taxType: "Exempt",
        },
        quantity: 1,
        absPolicyId: null,
      },
    ],
    paymentMode: "Cash",
    cashType: "Regular",
    selectedAbsPolicyId: null,
    whtRate: 0.5,
    salesTaxRate: 18,
    furtherTaxRate: 4,
    revisedFrom: null,
    activeDraftId: null,
  };

  const cashGroups = orderMod.generateSMSGroups(
    cashState,
    [],
    () => [],
    () => null
  );
  assert.equal(cashGroups.length, 1);
  assert.equal(cashGroups[0].smsText, "94954 25,91067 1");
  assert.equal(/Sales Tax|Further Tax|WHT/i.test(cashGroups[0].smsText), false);

  const bgGroups = orderMod.generateSMSGroups(
    { ...cashState, paymentMode: "BG" },
    [],
    () => [],
    () => null
  );
  assert.equal(bgGroups[0].smsText, "BG 94954 25,91067 1");

  const crGroups = orderMod.generateSMSGroups(
    { ...cashState, paymentMode: "Credit" },
    [],
    () => [],
    () => null
  );
  assert.equal(crGroups[0].smsText, "CR 94954 25,91067 1");

  assert.ok(
    smsSrc.includes("smsTextScroll") &&
      smsSrc.includes("horizontal") &&
      smsSrc.includes("numberOfLines={1}"),
    "Yellow SMS box must use horizontal scroll with numberOfLines={1} so numbers never wrap"
  );
  assert.equal(
    smsSrc.includes("generateSMSGroups(state, data.absPolicies, getActivePolicies, getEffectiveABSDiscount)"),
    true,
    "sms.tsx must call generateSMSGroups without appending tax lines"
  );
});

test("Test 5: Sales Tax Report aggregates taxable & exempt products month-wise cleanly", () => {
  const stReportMod = loadTsModule("utils/salesTaxReport.ts");
  const tpMod = loadTsModule("utils/totalPurchasesReport.ts");

  const orders = [
    {
      id: "ord-1",
      date: "2026-12-03T10:00:00.000Z",
      paymentMode: "Cash",
      cashType: "Regular",
      grossTotal: 70103.07,
      totalDiscount: 0,
      netTotal: 70103.07,
      salesTaxRate: 18,
      furtherTaxRate: 4,
      whtRate: 0.5,
      salesTaxAmount: 6804.64,
      furtherTaxAmount: 1512.14,
      whtAmount: 392.1,
      finalAmount: 78811.95,
      items: [
        {
          productCode: "NZP",
          productName: "NAYA ZINC PLUS",
          quantity: 1,
          packSize: "1",
          pricePerPack: 37803.57,
          netValue: 37803.57,
          taxType: "Taxable",
          salesTaxAmount: 6804.64,
          furtherTaxAmount: 1512.14,
          whtAmount: 230.6,
          finalValue: 46350.95,
          category: "Star",
          paymentMode: "Cash",
          cashType: "Regular",
        },
        {
          productCode: "VRT",
          productName: "VIRTAKO",
          quantity: 1,
          packSize: "1",
          pricePerPack: 32299.5,
          netValue: 32299.5,
          taxType: "Exempt",
          salesTaxAmount: 0,
          furtherTaxAmount: 0,
          whtAmount: 161.5,
          finalValue: 32461.0,
          category: "Core",
          paymentMode: "Cash",
          cashType: "Regular",
        },
      ],
      smsText: "",
    },
  ];

  const report = stReportMod.buildSalesTaxReport({
    orders,
    year: 2026,
    month: 11,
  });
  assert.equal(report.orderCount, 1);
  assert.equal(report.productCount, 2);
  assert.equal(report.totalAfterDiscount, 70103.07);
  assert.equal(report.totalSalesTax, 6804.64);
  assert.equal(report.totalFurtherTax, 1512.14);
  assert.equal(report.totalWht, 392.1);
  assert.equal(report.totalFinal, 78811.95);

  const tp = tpMod.buildTotalPurchasesReport({
    orders,
    datePreset: "all",
    customStartDate: "2026-12-01",
    customEndDate: "2026-12-31",
    paymentFilter: "All",
    categoryFilter: "All",
    searchQuery: "",
    referenceDate: new Date("2026-12-03T12:00:00.000Z"),
  });
  assert.equal(tp.grandTotalAmount, 78811.95);
});

test("Test 6: UI screens, confirmation prompt, Bulk Tax List, Settings & Reports routes, and Group 2 Back exist", () => {
  const taxRatesSrc = readFile("app/settings/tax-rates.tsx");
  const bulkTaxSrc = readFile("app/settings/bulk-tax.tsx");
  const productsSrc = readFile("app/settings/products.tsx");
  const salesTaxReportSrc = readFile("app/sales-tax-report.tsx");
  const settingsSrc = readFile("app/(tabs)/settings.tsx");
  const reportsSrc = readFile("app/reports.tsx");
  const layoutSrc = readFile("app/_layout.tsx");

  assert.ok(
    taxRatesSrc.includes("Change Tax Rates? New orders will use new rates. Old orders will NOT change.") &&
      taxRatesSrc.includes("showBack") &&
      taxRatesSrc.includes("recordActivity") &&
      taxRatesSrc.includes("Last changed"),
    "Tax Rates Setup must include confirmation dialog, activity log, last changed date, and Group 2 Back"
  );
  assert.ok(
    bulkTaxSrc.includes("Bulk Tax List") &&
      bulkTaxSrc.includes("showBack") &&
      bulkTaxSrc.includes("Exempt") &&
      bulkTaxSrc.includes("Taxable"),
    "Bulk Tax List must include Exempt/Taxable toggles, batch selection, Save, and Group 2 Back"
  );
  assert.ok(
    productsSrc.includes("Bulk Tax List") &&
      productsSrc.includes("Tax Type") &&
      productsSrc.includes('"/settings/bulk-tax"'),
    "Product Manager must link Bulk Tax List, edit Tax Type, and show Exempt/Taxable tags"
  );
  assert.ok(
    salesTaxReportSrc.includes("Sales Tax Report") &&
      salesTaxReportSrc.includes("After Discount") &&
      salesTaxReportSrc.includes("Further Tax") &&
      salesTaxReportSrc.includes("showBack"),
    "Sales Tax Report must include month-wise columns and Group 2 Back"
  );
  assert.ok(
    settingsSrc.includes('"/settings/tax-rates"') &&
      settingsSrc.includes('"/sales-tax-report"') &&
      reportsSrc.includes('"/sales-tax-report"'),
    "Settings and All Reports must link Tax Rates Setup and Sales Tax Report"
  );
  assert.ok(
    layoutSrc.includes("TaxRatesProvider") &&
      layoutSrc.includes('name="settings/tax-rates"') &&
      layoutSrc.includes('name="settings/bulk-tax"') &&
      layoutSrc.includes('name="sales-tax-report"'),
    "_layout.tsx must provide TaxRatesProvider and register all new screens"
  );
});
