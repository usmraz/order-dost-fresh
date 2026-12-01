const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const Module = require("node:module");
const ts = require("typescript");

const DAY_MS = 24 * 60 * 60 * 1000;
const ROOT = path.resolve(__dirname, "..");

// ── Load real utils/license.ts with lightweight RN module stubs ──────────────
function loadLicenseModule() {
  const filePath = path.join(ROOT, "utils", "license.ts");
  const source = fs.readFileSync(filePath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const stubs = {
    "@react-native-async-storage/async-storage": {
      default: {
        getItem: async () => null,
        setItem: async () => {},
        removeItem: async () => {},
      },
    },
    "expo-application": { getAndroidId: () => null },
    "expo-crypto": {
      CryptoDigestAlgorithm: { SHA256: "SHA256" },
      digestStringAsync: async (_alg, input) =>
        crypto.createHash("sha256").update(input).digest("hex"),
      getRandomBytesAsync: async (n) => crypto.randomBytes(n),
      randomUUID: () => crypto.randomUUID(),
    },
    "expo-secure-store": {
      getItemAsync: async () => null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    },
    "react-native": {
      AppState: { addEventListener: () => ({ remove: () => {} }) },
      Platform: { OS: "android" },
    },
  };

  const mod = { exports: {} };
  const customRequire = (id) => {
    if (stubs[id]) return stubs[id];
    return Module.createRequire(filePath)(id);
  };

  const fn = new Function("exports", "require", "module", "__filename", "__dirname", transpiled);
  fn(mod.exports, customRequire, mod, filePath, path.dirname(filePath));
  return mod.exports;
}

const CLEAN_HEADERS = [
  "deviceId",
  "franchiseeName",
  "status",
  "activatedDate",
  "expiryDate",
  "notes",
  "trialExtensionDays",
  "trialExtensionReason",
  "trialExpiresAtMs",
];

// ── Faithful Google Apps Script Sandbox + In-Memory Google Sheet ─────────────
function createAppsScriptHarness({
  initialRows = [CLEAN_HEADERS],
  initialTimeMs = Date.UTC(2026, 11, 1, 7, 0, 0), // 2026-12-01 12:00 Asia/Karachi
  timeZone = "Asia/Karachi",
  sheetName = "Licenses",
} = {}) {
  const rows = initialRows.map((r) => [...r]);
  let nowMs = initialTimeMs;
  let locked = false;

  const tzOffsetHours = timeZone === "Asia/Karachi" ? 5 : 0;
  const tzOffsetMs = tzOffsetHours * 3600 * 1000;

  function formatInTz(date, fmt) {
    const shifted = new Date(date.getTime() + tzOffsetMs);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const d = String(shifted.getUTCDate()).padStart(2, "0");
    if (fmt === "yyyy-MM-dd") return `${y}-${m}-${d}`;
    throw new Error(`Unsupported format: ${fmt}`);
  }

  function parseInTz(str, fmt) {
    if (fmt === "yyyy-MM-dd HH:mm:ss") {
      const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(str);
      if (!m) throw new Error(`Bad date string: ${str}`);
      const utcMs =
        Date.UTC(
          Number(m[1]),
          Number(m[2]) - 1,
          Number(m[3]),
          Number(m[4]),
          Number(m[5]),
          Number(m[6])
        ) - tzOffsetMs;
      return new Date(utcMs);
    }
    throw new Error(`Unsupported parse format: ${fmt}`);
  }

  class MockDate extends Date {
    constructor(...args) {
      if (args.length === 0) {
        super(nowMs);
      } else {
        super(...args);
      }
    }
    static now() {
      return nowMs;
    }
  }

  const sheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((max, r) => Math.max(max, r.length), 0),
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let r = 0; r < numRows; r++) {
          const src = rows[row - 1 + r] || [];
          const line = [];
          for (let c = 0; c < numCols; c++) {
            line.push(src[col - 1 + c] === undefined ? "" : src[col - 1 + c]);
          }
          out.push(line);
        }
        return out;
      },
      setValues: (vals) => {
        for (let r = 0; r < numRows; r++) {
          const idx = row - 1 + r;
          while (rows.length <= idx) rows.push([]);
          for (let c = 0; c < numCols; c++) {
            rows[idx][col - 1 + c] = vals[r][c];
          }
        }
      },
    }),
    appendRow: (arr) => {
      rows.push([...arr]);
    },
  };

  const scriptCacheMap = new Map();
  const scriptPropsMap = new Map();

  const sandbox = {
    Date: MockDate,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Logger: { log: () => {} },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => {
          const entry = scriptCacheMap.get(k);
          if (!entry) return null;
          if (nowMs > entry.expiresAt) {
            scriptCacheMap.delete(k);
            return null;
          }
          return entry.val;
        },
        put: (k, v, ttlSec) => {
          scriptCacheMap.set(k, { val: String(v), expiresAt: nowMs + (ttlSec || 600) * 1000 });
        },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (scriptPropsMap.has(k) ? scriptPropsMap.get(k) : null),
        setProperty: (k, v) => {
          scriptPropsMap.set(k, String(v));
        },
        deleteProperty: (k) => {
          scriptPropsMap.delete(k);
        },
      }),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name) => (name === sheetName ? sheet : null),
        getSheets: () => [sheet],
        getSpreadsheetTimeZone: () => timeZone,
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          if (locked) throw new Error("Lock timeout");
          locked = true;
        },
        releaseLock: () => {
          locked = false;
        },
      }),
    },
    Utilities: {
      formatDate: (d, _tz, fmt) => formatInTz(d, fmt),
      parseDate: (str, _tz, fmt) => parseInTz(str, fmt),
    },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (txt) => ({
        setMimeType: () => ({ text: txt }),
      }),
    },
  };

  const code = fs.readFileSync(path.join(ROOT, "google-apps-script", "Code.gs"), "utf8");
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);

  return {
    rows,
    setNowMs: (ms) => {
      nowMs = ms;
    },
    advanceDays: (days) => {
      nowMs += days * DAY_MS;
    },
    getNowMs: () => nowMs,
    doGet: () => JSON.parse(sandbox.doGet().text),
    doPostRaw: (contents) =>
      JSON.parse(sandbox.doPost({ postData: { contents } }).text),
    fetchMock: async (_url, options) => {
      const res = sandbox.doPost({ postData: { contents: options.body } });
      return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(res.text),
      };
    },
  };
}

function createClientDeps({
  script,
  androidId = "android-dev-1001",
  platformOS = "android",
  initialClockMs = Date.UTC(2026, 11, 1, 7, 0, 0),
  fetchOverride = null,
} = {}) {
  const store = new Map();
  const secureStore = new Map();
  let secureStoreUnavailable = false;
  let clockMs = initialClockMs;
  let currentAndroidId = androidId;

  return {
    store,
    secureStore,
    setSecureStoreUnavailable: (v) => {
      secureStoreUnavailable = v;
    },
    setClockMs: (ms) => {
      clockMs = ms;
    },
    advanceDays: (days) => {
      clockMs += days * DAY_MS;
    },
    setAndroidId: (id) => {
      currentAndroidId = id;
    },
    clearStorage: () => {
      store.clear();
      secureStore.clear();
    },
    deps: {
      storage: {
        getItem: async (k) => (store.has(k) ? store.get(k) : null),
        setItem: async (k, v) => {
          store.set(k, String(v));
        },
        removeItem: async (k) => {
          store.delete(k);
        },
      },
      secureStorage: {
        getItem: async (k) => {
          if (secureStoreUnavailable) throw new Error("Keystore unavailable");
          return secureStore.has(k) ? secureStore.get(k) : null;
        },
        setItem: async (k, v) => {
          if (secureStoreUnavailable) throw new Error("Keystore unavailable");
          secureStore.set(k, String(v));
        },
        deleteItem: async (k) => {
          if (secureStoreUnavailable) throw new Error("Keystore unavailable");
          secureStore.delete(k);
        },
      },
      sha256: async (input) => crypto.createHash("sha256").update(input).digest("hex"),
      randomHex: async (n) => crypto.randomBytes(n).toString("hex"),
      fetchImpl: (...args) =>
        fetchOverride ? fetchOverride(...args) : script.fetchMock(...args),
      now: () => clockMs,
      platformOS,
      getAndroidId: () => currentAndroidId,
      scriptUrl: "https://example.test/exec",
    },
  };
}

const license = loadLicenseModule();

// ── Tests covering all 14 scenarios + security invariants ────────────────────

test("1. New online installation creates exact 120-hour 5-day trial and approves", async () => {
  const script = createAppsScriptHarness();
  const client = createClientDeps({ script });

  const id = await license.getDeviceId(client.deps);
  const res = await license.checkInitialLicense(id, client.deps);
  const expectedExpiryMs = script.getNowMs() + 5 * DAY_MS;

  assert.equal(res.status, "approved");
  assert.equal(res.type, "trial");
  assert.equal(res.daysLeft, 5);
  assert.equal(res.expiresAtMs, expectedExpiryMs);
  assert.equal(script.rows.length, 2);
  assert.equal(script.rows[1][0], "android-dev-1001");
  assert.equal(script.rows[1][2], "trial");
  assert.equal(script.rows[1][3], "2026-12-01");
  assert.equal(script.rows[1][4], "2026-12-06");
  assert.equal(script.rows[1][8], expectedExpiryMs);
});

test("2. New offline first launch starts exact 120-hour trial and auto-registers matching timestamp on reconnect", async () => {
  const script = createAppsScriptHarness();
  let online = false;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Network request failed");
      return script.fetchMock(...args);
    },
  });

  const firstLaunchMs = client.deps.now();
  const id = await license.getDeviceId(client.deps);
  const first = await license.checkInitialLicense(id, client.deps);
  assert.equal(first.status, "approved");
  assert.equal(first.type, "trial");
  assert.equal(first.daysLeft, 5);
  assert.equal(first.expiresAtMs, firstLaunchMs + 5 * DAY_MS);
  assert.equal(first.needsServerRegistration, true);
  assert.equal(script.rows.length, 1); // not on server yet

  // 2 days pass offline, then reconnect
  client.advanceDays(2);
  script.advanceDays(2);
  online = true;

  const synced = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(synced.status, "approved");
  assert.equal(synced.type, "trial");
  assert.equal(synced.daysLeft, 3); // 2 offline days were counted!
  assert.equal(synced.expiresAtMs, firstLaunchMs + 5 * DAY_MS);
  assert.equal(synced.needsServerRegistration, false);
  assert.equal(script.rows.length, 2);
  assert.equal(script.rows[1][3], "2026-12-01");
  assert.equal(script.rows[1][4], "2026-12-06");
  assert.equal(script.rows[1][8], firstLaunchMs + 5 * DAY_MS);
});

test("3. Reopening during trial stays approved offline and online", async () => {
  const script = createAppsScriptHarness();
  let online = true;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  client.advanceDays(3);
  script.advanceDays(3);
  online = false;

  const cached = await license.getCachedLicense(client.deps);
  assert.equal(cached.status, "approved");
  assert.equal(cached.type, "trial");
  assert.equal(cached.daysLeft, 2);

  const bg = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(bg.status, "approved");
  assert.equal(bg.type, "trial");
  assert.equal(bg.daysLeft, 2);
});

test("4. Reinstallation on the same Android device preserves original trial and expiry", async () => {
  const script = createAppsScriptHarness();
  const client = createClientDeps({ script });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  // 6 days pass -> trial expired; user wipes app data & reinstalls
  client.advanceDays(6);
  script.advanceDays(6);
  client.clearStorage();

  const idAfterReinstall = await license.getDeviceId(client.deps);
  assert.equal(idAfterReinstall, "android-dev-1001");

  const check = await license.checkInitialLicense(idAfterReinstall, client.deps);
  assert.equal(check.status, "denied");
  assert.equal(check.code, "trial_expired");
  assert.equal(script.rows.length, 2); // no duplicate row created
});

test("5. Trial expiry locks app strictly at exact 120 hours even when offline", async () => {
  const script = createAppsScriptHarness();
  let online = true;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const startMs = client.deps.now();
  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  // At 119h 59m 59s -> still approved offline & online
  online = false;
  client.setClockMs(startMs + 5 * DAY_MS - 1000);
  script.setNowMs(startMs + 5 * DAY_MS - 1000);
  const justBefore = await license.getCachedLicense(client.deps);
  assert.equal(justBefore.status, "approved");
  assert.equal(justBefore.daysLeft, 1);

  // At exact 120h 00m 00s -> immediately expired offline and on recheck
  client.setClockMs(startMs + 5 * DAY_MS);
  script.setNowMs(startMs + 5 * DAY_MS);

  const cached = await license.getCachedLicense(client.deps);
  assert.equal(cached.status, "denied");
  assert.equal(cached.code, "trial_expired");

  online = true;
  const recheck = await license.forceRecheck(client.deps);
  assert.equal(recheck.status, "denied");
  assert.equal(recheck.code, "trial_expired");
});

test("6. Trial extension in Google Sheets adds 24h per day and accumulates without resetting activatedDate", async () => {
  const script = createAppsScriptHarness();
  const client = createClientDeps({ script });

  const startMs = client.deps.now();
  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  client.advanceDays(5); // exact 120h -> expired
  script.advanceDays(5);

  const expired = await license.forceRecheck(client.deps);
  assert.equal(expired.status, "denied");
  assert.equal(expired.code, "trial_expired");

  // First extension: +2 days (+48h)
  script.rows[1][6] = 2; // trialExtensionDays
  script.rows[1][7] = "Initial 2-day extension"; // trialExtensionReason

  const extendedOnce = await license.forceRecheck(client.deps);
  assert.equal(extendedOnce.status, "approved");
  assert.equal(extendedOnce.type, "trial");
  assert.equal(extendedOnce.expiresAtMs, startMs + 7 * DAY_MS);
  assert.equal(extendedOnce.daysLeft, 2);

  // Advance another 2 days -> 7*24h elapsed -> expired again
  client.advanceDays(2);
  script.advanceDays(2);
  const expiredAgain = await license.forceRecheck(client.deps);
  assert.equal(expiredAgain.status, "denied");
  assert.equal(expiredAgain.code, "trial_expired");

  // Second accumulated extension: admin updates trialExtensionDays to 10 (+240h from base 120h)
  script.rows[1][6] = 10;
  script.rows[1][7] = "Franchisee requested extra testing";

  const extendedTwice = await license.forceRecheck(client.deps);
  assert.equal(extendedTwice.status, "approved");
  assert.equal(extendedTwice.type, "trial");
  assert.equal(extendedTwice.expiresAtMs, startMs + 15 * DAY_MS);
  assert.equal(extendedTwice.expiryDate, "2026-12-16");
  assert.equal(extendedTwice.daysLeft, 8);
  assert.equal(script.rows[1][3], "2026-12-01"); // activatedDate preserved
  assert.equal(script.rows[1][8], startMs + 5 * DAY_MS); // original base trialExpiresAtMs preserved
});

test("7. Manual paid activation in Google Sheets grants active license", async () => {
  const script = createAppsScriptHarness();
  const client = createClientDeps({ script });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  // Admin activates paid license
  script.rows[1][1] = "Lahore Mart";
  script.rows[1][2] = "active";
  script.rows[1][4] = "2026-12-20";

  const active = await license.forceRecheck(client.deps);
  assert.equal(active.status, "approved");
  assert.equal(active.type, "active");
  assert.equal(active.code, "license_active");
  assert.equal(active.franchiseeName, "Lahore Mart");
  assert.equal(active.expiryDate, "2026-12-20");
});

test("8. Paid expiry while online immediately locks app", async () => {
  const script = createAppsScriptHarness();
  const client = createClientDeps({ script });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  script.rows[1][2] = "active";
  script.rows[1][4] = "2026-12-03";
  const ok = await license.forceRecheck(client.deps);
  assert.equal(ok.status, "approved");

  // Advance to Dec 4 -> expired
  client.advanceDays(3);
  script.advanceDays(3);

  const expired = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(expired.status, "denied");
  assert.equal(expired.code, "license_expired");
});

test("9. Paid license works during 7-day offline grace and syncs on reconnect", async () => {
  const script = createAppsScriptHarness();
  let online = true;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  script.rows[1][2] = "active";
  script.rows[1][4] = "2026-12-30";
  const active = await license.forceRecheck(client.deps);
  assert.equal(active.status, "approved");

  // Go offline for 5 days (within 7-day grace)
  online = false;
  client.advanceDays(5);
  script.advanceDays(5);

  const grace = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(grace.status, "approved");
  assert.equal(grace.type, "active");
  assert.equal(grace.inOfflineGrace, true);
  assert.equal(grace.graceDaysLeft, 2);

  // Reconnect -> immediately clears offline grace
  online = true;
  const synced = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(synced.status, "approved");
  assert.equal(synced.inOfflineGrace, false);
});

test("10. Offline grace exhaustion (>7 days offline) locks paid license", async () => {
  const script = createAppsScriptHarness();
  let online = true;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  script.rows[1][2] = "active";
  script.rows[1][4] = "2026-12-30";
  await license.forceRecheck(client.deps);

  online = false;
  client.advanceDays(8);
  script.advanceDays(8);

  const denied = await license.getCachedLicense(client.deps);
  assert.equal(denied.status, "denied");
  assert.equal(denied.code, "grace_exhausted");
});

test("11. Server-confirmed revocation immediately locks and stays locked offline", async () => {
  const script = createAppsScriptHarness();
  let online = true;
  const client = createClientDeps({
    script,
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  script.rows[1][2] = "active";
  script.rows[1][4] = "2026-12-30";
  await license.forceRecheck(client.deps);

  // Admin revokes device
  script.rows[1][2] = "disabled";
  const revoked = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(revoked.status, "denied");
  assert.equal(revoked.code, "device_disabled");

  // Going offline must NEVER allow cached denial or offline grace to approve
  online = false;
  const offlineCached = await license.getCachedLicense(client.deps);
  assert.equal(offlineCached.status, "denied");
  assert.equal(offlineCached.code, "device_disabled");

  const offlineRefresh = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(offlineRefresh.status, "denied");
  assert.equal(offlineRefresh.code, "device_disabled");
});

test("12. Malformed or unexpected server responses never grant approval", async () => {
  const script = createAppsScriptHarness();
  let mode = "html";
  const client = createClientDeps({
    script,
    fetchOverride: async () => {
      if (mode === "html") {
        return { ok: true, status: 200, json: async () => { throw new Error("bad json"); } };
      }
      if (mode === "missing_expiry") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            status: "approved",
            type: "active",
            serverTimeMs: Date.UTC(2026, 11, 1, 7, 0, 0),
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          status: "vip",
          type: "lifetime",
          serverTimeMs: Date.UTC(2026, 11, 1, 7, 0, 0),
        }),
      };
    },
  });

  for (const nextMode of ["html", "missing_expiry", "unknown_status"]) {
    mode = nextMode;
    const res = await license.forceRecheck(client.deps);
    assert.equal(res.status, "denied");
  }
});

test("13. Server timeout is bounded and never hangs indefinitely", async () => {
  const script = createAppsScriptHarness();
  let aborted = false;
  const client = createClientDeps({
    script,
    fetchOverride: async (_url, options) => {
      return new Promise((_resolve, reject) => {
        if (options && options.signal) {
          options.signal.addEventListener("abort", () => {
            aborted = true;
            const err = new Error("Aborted");
            err.name = "AbortError";
            reject(err);
          });
        }
      });
    },
  });
  client.deps.requestTimeoutMs = 40;

  // On forceRecheck with no existing cache, timeout fails closed with SERVER_SLOW_REASON
  const recheckRes = await license.forceRecheck(client.deps);
  assert.equal(aborted, true);
  assert.equal(recheckRes.status, "denied");
  assert.equal(recheckRes.reason, license.SERVER_SLOW_REASON);

  // On first launch with timeout, falls back to bounded 5-day offline trial (needsServerRegistration)
  aborted = false;
  const initialRes = await license.checkInitialLicense("timeout-dev-1", client.deps);
  assert.equal(aborted, true);
  assert.equal(initialRes.status, "approved");
  assert.equal(initialRes.type, "trial");
  assert.equal(initialRes.needsServerRegistration, true);
  assert.equal(initialRes.daysLeft, 5);
});

test("14. Clean empty sheet auto-initializes 9-column schema and incomplete rows fail closed", async () => {
  const script = createAppsScriptHarness({
    initialRows: [[]],
  });

  // First check on completely empty sheet creates all 9 headers and registers 120h trial
  const c1 = createClientDeps({ script, androidId: "fresh-dev-1" });
  const r1 = await license.checkInitialLicense("fresh-dev-1", c1.deps);
  assert.equal(r1.status, "approved");
  assert.equal(r1.type, "trial");
  assert.equal(r1.daysLeft, 5);
  assert.deepEqual(script.rows[0], CLEAN_HEADERS);

  // Incomplete trial (missing trialExpiresAtMs) or active (missing expiryDate) fail closed
  script.rows.push(["incomplete-trial", "Test", "trial", "2026-12-01", "2026-12-06", "Missing ms", 0, "", ""]);
  script.rows.push(["incomplete-active", "Test2", "active", "2026-12-01", "", "Missing expiry", 0, "", ""]);

  const c2 = createClientDeps({ script, androidId: "incomplete-trial" });
  const r2 = await license.checkInitialLicense("incomplete-trial", c2.deps);
  assert.equal(r2.status, "denied");
  assert.equal(r2.code, "invalid_record");

  const c3 = createClientDeps({ script, androidId: "incomplete-active" });
  const r3 = await license.checkInitialLicense("incomplete-active", c3.deps);
  assert.equal(r3.status, "denied");
  assert.equal(r3.code, "invalid_record");
});

test("Security: legacy exposed token rejected, admin mutations rejected, doGet blocked, cache tampering & clock rollback blocked", async () => {
  const script = createAppsScriptHarness();

  // doGet exposes nothing
  const getRes = script.doGet();
  assert.equal(getRes.ok, false);

  // Legacy exposed token rejected
  const tokRes = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "dev-9999",
      token: "orderdost@TOK",
    })
  );
  assert.equal(tokRes.ok, false);
  assert.equal(tokRes.code, "token_revoked");

  // App cannot activate or extend via endpoint
  const actRes = script.doPostRaw(
    JSON.stringify({
      action: "activate",
      packageName: "com.nayasawera.orderdost",
      deviceId: "dev-9999",
    })
  );
  assert.equal(actRes.ok, false);
  assert.equal(actRes.code, "unsupported_action");

  // Client cache tampering & clock rollback
  const client = createClientDeps({ script, androidId: "tamper-dev-1" });
  const id = await license.getDeviceId(client.deps);
  await license.checkInitialLicense(id, client.deps);

  // Clock rollback by 2 hours (>15m tolerance) while offline -> denied
  client.setClockMs(client.deps.now() - 2 * 60 * 60 * 1000);
  const rolledBack = await license.getCachedLicense(client.deps);
  assert.equal(rolledBack.status, "denied");
  assert.equal(rolledBack.code, "clock_tampered");

  // Tamper stored JSON -> denied
  const raw = client.store.get("orderdost_license_record_v2");
  const parsed = JSON.parse(raw);
  parsed.type = "active";
  parsed.expiresAtMs = Date.UTC(2099, 0, 1);
  client.store.set("orderdost_license_record_v2", JSON.stringify(parsed));

  const tampered = await license.getCachedLicense(client.deps);
  assert.equal(tampered.status, "denied");
  assert.equal(tampered.code, "verification_failed");

  // Android ID temporarily missing on subsequent launch preserves prior Android ID
  client.setAndroidId(null);
  const preservedId = await license.getDeviceId(client.deps);
  assert.equal(preservedId, "tamper-dev-1");
});

test("Security: duplicate deviceId rows enforce disabled-wins and prevent trial reset", async () => {
  const expiredMs = Date.UTC(2026, 10, 25, 7, 0, 0);
  const freshMs = Date.UTC(2026, 11, 6, 7, 0, 0);
  const script = createAppsScriptHarness({
    initialRows: [
      CLEAN_HEADERS,
      ["dup-dev-1", "User", "trial", "2026-11-20", "2026-11-25", "Original expired", 0, "", expiredMs],
      ["dup-dev-1", "User", "trial", "2026-12-01", "2026-12-06", "Accidental duplicate", 0, "", freshMs],
      ["dup-dev-2", "User2", "active", "2026-11-01", "2027-01-01", "Active row", 0, "", ""],
      ["dup-dev-2", "User2", "disabled", "2026-11-10", "2026-11-15", "Revoked row", 0, "", ""],
    ],
  });

  const c1 = createClientDeps({ script, androidId: "dup-dev-1" });
  const r1 = await license.checkInitialLicense("dup-dev-1", c1.deps);
  assert.equal(r1.status, "denied");
  assert.equal(r1.code, "trial_expired");

  const c2 = createClientDeps({ script, androidId: "dup-dev-2" });
  const r2 = await license.checkInitialLicense("dup-dev-2", c2.deps);
  assert.equal(r2.status, "denied");
  assert.equal(r2.code, "device_disabled");
});

test("Correction 1: Paid offline grace lasts 7 days from verifiedAtMs even when expiryDate passes offline, then denies on reconnect", async () => {
  const script = createAppsScriptHarness({
    initialRows: [
      CLEAN_HEADERS,
      ["paid-cross-1", "Karachi Store", "active", "2026-11-01", "2026-12-03", "Expires Dec 3", 0, ""],
    ],
  });
  let online = true;
  const client = createClientDeps({
    script,
    androidId: "paid-cross-1",
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  // Verified on 2026-12-01 (expiresAtMs is 2026-12-03 23:59:59)
  const id = await license.getDeviceId(client.deps);
  const initial = await license.checkInitialLicense(id, client.deps);
  assert.equal(initial.status, "approved");
  assert.equal(initial.type, "active");

  // Go offline; advance 4 days to 2026-12-05 (expiryDate passed, within 7 days of verifiedAtMs)
  online = false;
  client.advanceDays(4);
  script.advanceDays(4);

  const offlineCrossed = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(offlineCrossed.status, "approved");
  assert.equal(offlineCrossed.type, "active");
  assert.equal(offlineCrossed.inOfflineGrace, true);
  assert.equal(offlineCrossed.graceDaysLeft, 3);

  // Reconnect on 2026-12-05 -> server confirms expiry and denies immediately
  online = true;
  const reconnected = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(reconnected.status, "denied");
  assert.equal(reconnected.code, "license_expired");

  // Verify 7-day cap still enforces denial if still offline past Day 7
  const client2 = createClientDeps({
    script,
    androidId: "paid-cross-2",
    initialClockMs: script.getNowMs(),
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });
  script.rows.push(["paid-cross-2", "Lahore Store", "active", "2026-11-01", "2026-12-07", ""]);
  online = true;
  const ok2 = await license.checkInitialLicense("paid-cross-2", client2.deps);
  assert.equal(ok2.status, "approved");
  online = false;
  client2.advanceDays(8);
  const exhausted = await license.getCachedLicense(client2.deps);
  assert.equal(exhausted.status, "denied");
  assert.equal(exhausted.code, "grace_exhausted");
});

test("Correction 2: Integrity key lives in SecureStore; altering key, deleting key, or inaccessible keystore fails closed without resetting trial", async () => {
  const script = createAppsScriptHarness();
  let online = false;
  const client = createClientDeps({
    script,
    androidId: "sec-key-dev-1",
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  const first = await license.checkInitialLicense(id, client.deps);
  assert.equal(first.status, "approved");
  assert.equal(first.type, "trial");

  // Integrity key must NOT be in AsyncStorage; must be in SecureStore
  assert.equal(client.store.has("orderdost_license_ik_v2"), false);
  assert.equal(client.secureStore.has("orderdost_license_ik_v2"), true);
  const originalKey = client.secureStore.get("orderdost_license_ik_v2");

  // 1) Alter the stored integrity key -> fails closed
  client.secureStore.set("orderdost_license_ik_v2", "f".repeat(64));
  const alteredKeyCheck = await license.getCachedLicense(client.deps);
  assert.equal(alteredKeyCheck.status, "denied");
  assert.equal(alteredKeyCheck.code, "verification_failed");

  // 2) Delete the integrity key while record remains -> fails closed, does not create replacement key
  client.secureStore.delete("orderdost_license_ik_v2");
  const missingKeyOffline = await license.checkInitialLicense(id, client.deps);
  assert.equal(missingKeyOffline.status, "denied");
  assert.equal(missingKeyOffline.code, "verification_failed");
  assert.equal(client.secureStore.has("orderdost_license_ik_v2"), false);

  // Restore key, then simulate inaccessible keystore -> fails closed
  client.secureStore.set("orderdost_license_ik_v2", originalKey);
  assert.equal((await license.getCachedLicense(client.deps)).status, "approved");
  client.setSecureStoreUnavailable(true);
  const lockedKeystore = await license.getCachedLicense(client.deps);
  assert.equal(lockedKeystore.status, "denied");
  assert.equal(lockedKeystore.code, "verification_failed");

  // Restore keystore accessibility, delete AsyncStorage cache while SecureStore key remains -> fails closed
  client.setSecureStoreUnavailable(false);
  client.store.delete("orderdost_license_record_v2");
  client.store.delete("orderdost_trial_anchor_v2");
  const wipedCacheOffline = await license.checkInitialLicense(id, client.deps);
  assert.equal(wipedCacheOffline.status, "denied");
  assert.equal(wipedCacheOffline.code, "verification_failed");

  // Reconnecting verifies with server and re-establishes valid state
  online = true;
  const recovered = await license.forceRecheck(client.deps);
  assert.equal(recovered.status, "approved");
  assert.equal(recovered.type, "trial");
});

test("Correction 3: Offline reinstall before first server registration preserves Android ID and documents offline-only limitation", async () => {
  const script = createAppsScriptHarness();
  let online = false;
  const client = createClientDeps({
    script,
    androidId: "android-reinstall-99",
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Offline");
      return script.fetchMock(...args);
    },
  });

  // Day 0 offline launch
  const id1 = await license.getDeviceId(client.deps);
  const firstOffline = await license.checkInitialLicense(id1, client.deps);
  assert.equal(firstOffline.status, "approved");
  assert.equal(firstOffline.needsServerRegistration, true);
  assert.equal(script.rows.length, 1);

  // Day 3 offline uninstall (all app storage & secure storage wiped before ever reaching server)
  client.advanceDays(3);
  script.advanceDays(3);
  client.clearStorage();

  // Reinstall still offline: Android ID is preserved, but because server was never contacted
  // before uninstall, local offline-only state cannot know about the wiped Day 0 launch.
  const id2 = await license.getDeviceId(client.deps);
  assert.equal(id2, "android-reinstall-99");
  const offlineReinstall = await license.checkInitialLicense(id2, client.deps);
  assert.equal(offlineReinstall.status, "approved");
  assert.equal(offlineReinstall.needsServerRegistration, true);

  // When connectivity returns, it registers the preserved Android ID and its recorded launch timestamp
  online = true;
  const synced = await license.refreshLicenseInBackground(id2, client.deps);
  assert.equal(synced.status, "approved");
  assert.equal(synced.needsServerRegistration, false);
  assert.equal(script.rows.length, 2);
  assert.equal(script.rows[1][0], "android-reinstall-99");
  assert.equal(script.rows[1][3], "2026-12-04");

  // Contrast: if the user reinstalls offline AFTER at least one server registration,
  // reconnecting immediately enforces the original server-recorded trial start & expiry.
  client.advanceDays(2);
  script.advanceDays(2);
  client.clearStorage();
  online = false;
  await license.checkInitialLicense(id2, client.deps); // temporary offline state
  online = true;
  const snappedBack = await license.refreshLicenseInBackground(id2, client.deps);
  assert.equal(snappedBack.activatedDate, "2026-12-04");
  assert.equal(snappedBack.expiryDate, "2026-12-09");
  assert.equal(script.rows.length, 2);
});

test("Correction 4: Endpoint abuse protection throttles spam new registrations without blocking existing devices", async () => {
  const script = createAppsScriptHarness({
    initialRows: [
      CLEAN_HEADERS,
      ["existing-paid-1", "Existing Shop", "active", "2026-11-01", "2027-01-01", "Legit", 0, ""],
    ],
  });

  // Oversized payload rejected
  const oversized = script.doPostRaw("x".repeat(5000));
  assert.equal(oversized.ok, false);
  assert.equal(oversized.code, "payload_too_large");

  // Repeated dummy character deviceId rejected
  const dummyId = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "1111111111111111",
    })
  );
  assert.equal(dummyId.ok, false);
  assert.equal(dummyId.code, "invalid_device_id");

  // Register 15 new devices in 1 minute (allowed), 16th is throttled
  for (let i = 1; i <= 15; i++) {
    const res = script.doPostRaw(
      JSON.stringify({
        action: "check",
        packageName: "com.nayasawera.orderdost",
        deviceId: `spam-burst-${i}`,
      })
    );
    assert.equal(res.ok, true);
    assert.equal(res.status, "approved");
  }

  const throttled = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "spam-burst-16",
    })
  );
  assert.equal(throttled.ok, false);
  assert.equal(throttled.code, "registration_throttled");
  assert.equal(script.rows.length, 17); // header + 1 existing + 15 new (16th not added)

  // Existing legitimate device MUST still succeed while new registrations are throttled
  const existingCheck = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "existing-paid-1",
    })
  );
  assert.equal(existingCheck.ok, true);
  assert.equal(existingCheck.status, "approved");
  assert.equal(existingCheck.type, "active");
});

test("Part B: Periodic 24h verification syncs approved active licenses when inOfflineGrace is false and never resets verifiedAtMs on failure", async () => {
  const script = createAppsScriptHarness({
    initialRows: [
      CLEAN_HEADERS,
      ["paid-24h-1", "Islamabad Mart", "active", "2026-12-01", "2027-01-15", "Long-lived", 0, "", ""],
    ],
  });
  let online = true;
  const client = createClientDeps({
    script,
    androidId: "paid-24h-1",
    fetchOverride: async (...args) => {
      if (!online) throw new Error("Temporary network error");
      return script.fetchMock(...args);
    },
  });

  const id = await license.getDeviceId(client.deps);
  let current = await license.checkInitialLicense(id, client.deps);
  assert.equal(current.status, "approved");
  assert.equal(current.type, "active");
  assert.equal(current.inOfflineGrace, false);
  const initialVerifiedAt = current.verifiedAtMs;

  // Before 24h: shouldRunPeriodicSync does NOT trigger unnecessary network calls
  let decision = license.shouldRunPeriodicSync(current, client.deps.now() + 12 * 60 * 60 * 1000, 0, current.checkedAt);
  assert.equal(decision.shouldSync, false);

  // Simulate app kept open for 9 consecutive days with daily 24h periodic sync
  for (let day = 1; day <= 9; day++) {
    client.advanceDays(1);
    script.advanceDays(1);
    decision = license.shouldRunPeriodicSync(current, client.deps.now(), 0, current.checkedAt);
    assert.equal(decision.shouldSync, true);
    assert.equal(decision.countAgainstRetryCap, false);

    current = await license.refreshLicenseInBackground(id, client.deps);
    assert.equal(current.status, "approved");
    assert.equal(current.inOfflineGrace, false);
    assert.equal(current.verifiedAtMs, script.getNowMs());
  }
  assert.ok(current.verifiedAtMs > initialVerifiedAt);

  // Failed request must NOT reset verifiedAtMs or extend 7-day offline grace
  const lastGoodVerifiedAt = current.verifiedAtMs;
  online = false;
  client.advanceDays(2);
  script.advanceDays(2);
  const failedSync = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(failedSync.status, "approved");
  assert.equal(failedSync.inOfflineGrace, true);
  assert.equal(failedSync.verifiedAtMs, lastGoodVerifiedAt);

  // Offline retry logic still runs when inOfflineGrace is true
  const graceRetry = license.shouldRunPeriodicSync(failedSync, client.deps.now(), 0, failedSync.checkedAt);
  assert.equal(graceRetry.shouldSync, true);
  assert.equal(graceRetry.countAgainstRetryCap, true);

  // Reconnect after server revocation -> immediately locks
  online = true;
  script.rows[1][2] = "disabled";
  const revoked = await license.refreshLicenseInBackground(id, client.deps);
  assert.equal(revoked.status, "denied");
  assert.equal(revoked.code, "device_disabled");
});

test("Safety: missing Licenses tab fails closed with server_error and never falls back to Licenses_Legacy_Archive", () => {
  const script = createAppsScriptHarness({
    sheetName: "Licenses_Legacy_Archive",
    initialRows: [
      CLEAN_HEADERS,
      ["legacy-dev-1", "Legacy Shop", "active", "2026-11-01", "2027-12-31", "Archive", 0, "", ""],
    ],
  });

  // Checking existing legacy device must fail closed (never read Licenses_Legacy_Archive)
  const legacyRes = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "legacy-dev-1",
    })
  );
  assert.equal(legacyRes.ok, false);
  assert.equal(legacyRes.status, "denied");
  assert.equal(legacyRes.type, "denied");
  assert.equal(legacyRes.code, "server_error");

  // Checking a brand-new device must also fail closed and never append to Licenses_Legacy_Archive
  const newRes = script.doPostRaw(
    JSON.stringify({
      action: "check",
      packageName: "com.nayasawera.orderdost",
      deviceId: "brand-new-dev-99",
    })
  );
  assert.equal(newRes.ok, false);
  assert.equal(newRes.status, "denied");
  assert.equal(newRes.code, "server_error");
  assert.equal(script.rows.length, 2); // Archive tab untouched
});
