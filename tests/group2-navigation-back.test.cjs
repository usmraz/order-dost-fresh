const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { TabRouter } = require("@react-navigation/routers");

const ROOT = path.resolve(__dirname, "..");

function readFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Group 2 Task 1: Tabs navigator sets backBehavior='history' so Back returns to caller tab", () => {
  const tabLayoutSrc = readFile("app/(tabs)/_layout.tsx");
  assert.ok(
    /backBehavior=["']history["']/.test(tabLayoutSrc),
    "app/(tabs)/_layout.tsx <Tabs> must set backBehavior='history'"
  );

  // Exercise real @react-navigation/routers TabRouter with the exact tab order and backBehavior="history"
  const router = TabRouter({ backBehavior: "history" });
  const options = {
    routeNames: ["welcome", "index", "sms", "stock", "archive", "settings"],
    routeParamList: {},
    routeGetIdList: {},
  };

  let state = router.getInitialState(options);
  assert.equal(state.routes[state.index].name, "welcome");

  // 1. Settings -> Archive -> Back -> Settings
  state = router.getStateForAction(
    state,
    { type: "JUMP_TO", payload: { name: "settings" } },
    options
  );
  state = router.getStateForAction(
    state,
    { type: "NAVIGATE", payload: { name: "archive" } },
    options
  );
  assert.equal(state.routes[state.index].name, "archive");
  state = router.getStateForAction(state, { type: "GO_BACK" }, options);
  assert.equal(
    state.routes[state.index].name,
    "settings",
    "Back from Archive opened from Settings must return to settings"
  );

  // 2. Settings -> Stock Management -> Back -> Settings
  state = router.getStateForAction(
    state,
    { type: "NAVIGATE", payload: { name: "stock" } },
    options
  );
  assert.equal(state.routes[state.index].name, "stock");
  state = router.getStateForAction(state, { type: "GO_BACK" }, options);
  assert.equal(
    state.routes[state.index].name,
    "settings",
    "Back from Stock opened from Settings must return to settings"
  );

  // 3. Home -> Archive -> Back -> Home
  state = router.getStateForAction(
    state,
    { type: "JUMP_TO", payload: { name: "welcome" } },
    options
  );
  state = router.getStateForAction(
    state,
    { type: "NAVIGATE", payload: { name: "archive" } },
    options
  );
  state = router.getStateForAction(state, { type: "GO_BACK" }, options);
  assert.equal(
    state.routes[state.index].name,
    "welcome",
    "Back from Archive opened from Home must return to welcome"
  );

  // 4. New Order (index) -> SMS -> Back -> New Order (index)
  state = router.getStateForAction(
    state,
    { type: "JUMP_TO", payload: { name: "index" } },
    options
  );
  state = router.getStateForAction(
    state,
    { type: "NAVIGATE", payload: { name: "sms" } },
    options
  );
  state = router.getStateForAction(state, { type: "GO_BACK" }, options);
  assert.equal(
    state.routes[state.index].name,
    "index",
    "Back from SMS opened from New Order must return to index"
  );
});

test("Group 2 Audit: All inner screens use ScreenHeader showBack / router.back() and never hardcode Back to Home", () => {
  const dsSrc = readFile("components/DesignSystem.tsx");
  assert.ok(
    dsSrc.includes("if (onBack) onBack();") && dsSrc.includes("else router.back();"),
    "ScreenHeader Back button must default to router.back()"
  );

  const innerScreensWithShowBack = [
    "app/(tabs)/archive.tsx",
    "app/settings/home.tsx",
    "app/settings/products.tsx",
    "app/settings/categories.tsx",
    "app/settings/abs.tsx",
    "app/settings/backup.tsx",
    "app/sales-target.tsx",
    "app/target-achievement-report.tsx",
    "app/order-report.tsx",
    "app/order-detail.tsx",
    "app/total-purchases-report.tsx",
    "app/purchases-by-payment-mode.tsx",
    "app/purchases-by-category.tsx",
    "app/purchases-by-abs-policy.tsx",
    "app/credit-ledger.tsx",
    "app/stock-sales.tsx",
    "app/stock-manual.tsx",
    "app/stock-photo.tsx",
    "app/delivery-check.tsx",
  ];

  for (const file of innerScreensWithShowBack) {
    const src = readFile(file);
    assert.ok(src.includes("showBack"), `${file} must enable showBack on ScreenHeader`);
    assert.equal(
      /router\.(push|replace)\(["']\/(home|\(tabs\)\/welcome)["']\)/.test(src) &&
        file !== "app/delivery-check.tsx",
      false,
      `${file} must not hardcode navigation back to Home`
    );
  }

  // delivery-check.tsx exit handler must prefer router.back() when canGoBack() is true
  const deliverySrc = readFile("app/delivery-check.tsx");
  assert.ok(
    deliverySrc.includes("if (router.canGoBack()) {\r\n      router.back();") ||
      deliverySrc.includes("if (router.canGoBack()) {\n      router.back();"),
    "delivery-check.tsx handleExitScreen must call router.back() when router.canGoBack() is true"
  );
});

test("Group 2 Task 2: Home (welcome.tsx) does not render a stray canGoBack button in its header when tab history is enabled", () => {
  const welcomeSrc = readFile("app/(tabs)/welcome.tsx");
  assert.equal(
    welcomeSrc.includes("router.canGoBack"),
    false,
    "welcome.tsx must not use router.canGoBack() to inject a Back arrow into the Home header"
  );
});
