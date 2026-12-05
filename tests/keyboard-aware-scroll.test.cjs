const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");

function loadTsxModule(relPath) {
  const filePath = path.join(ROOT, relPath);
  const source = fs.readFileSync(filePath, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText;

  const loaded = new Module(filePath, module);
  loaded.filename = filePath;
  loaded.paths = Module._nodeModulePaths(path.dirname(filePath));

  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === "react") {
      return {
        forwardRef: (fn) => fn,
      };
    }
    if (request === "react-native") {
      return {
        Platform: { OS: "android" },
        StyleSheet: { create: (s) => s },
        ScrollView: "ScrollView",
      };
    }
    if (request === "react-native-keyboard-controller") {
      return {
        KeyboardAwareScrollView: "KeyboardAwareScrollView",
      };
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

test("1. KeyboardAwareScrollViewCompat exports expected offsets and delegates to react-native-keyboard-controller", () => {
  const mod = loadTsxModule("components/KeyboardAwareScrollViewCompat.tsx");
  assert.equal(mod.DEFAULT_KEYBOARD_BOTTOM_OFFSET, 32);
  assert.equal(mod.DEFAULT_EXTRA_KEYBOARD_SPACE, 16);

  const compatSrc = fs.readFileSync(
    path.join(ROOT, "components/KeyboardAwareScrollViewCompat.tsx"),
    "utf8"
  );
  assert.ok(compatSrc.includes("react-native-keyboard-controller"));
  assert.ok(compatSrc.includes("<KeyboardAwareScrollView"));
  assert.ok(!compatSrc.includes("measureInWindow"), "obsolete JS measurement workaround must be removed");
  assert.ok(!compatSrc.includes("KeyboardAvoidingView"), "competing KeyboardAvoidingView must be removed");
});

test("2. Root layout mounts KeyboardProvider and all form screens use KeyboardAwareScrollViewCompat", () => {
  const layoutSrc = fs.readFileSync(path.join(ROOT, "app/_layout.tsx"), "utf8");
  assert.ok(
    layoutSrc.includes("<KeyboardProvider statusBarTranslucent navigationBarTranslucent>"),
    "app/_layout.tsx must wrap the app in KeyboardProvider with translucent bar flags"
  );

  const formScreens = [
    "app/delivery-check.tsx",
    "app/(tabs)/index.tsx",
    "app/stock-sales.tsx",
    "app/stock-manual.tsx",
    "app/sales-target.tsx",
    "app/settings/products.tsx",
    "app/settings/tax-rates.tsx",
    "app/settings/abs.tsx",
    "app/settings/categories.tsx",
  ];
  for (const rel of formScreens) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(
      src.includes("KeyboardAwareScrollViewCompat"),
      `${rel} must use KeyboardAwareScrollViewCompat`
    );
  }
});
