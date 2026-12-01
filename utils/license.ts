import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { AppState, Platform } from "react-native";

export const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbwt44RMzKEYIMaFAtLq0XzDEzTfJHEP_VQYgzNxN2U5_reCuOba6jR0C47fd3AaNUG5_Q/exec";
export const APP_PACKAGE_NAME = "com.nayasawera.orderdost";

export const TRIAL_DAYS = 5;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const OFFLINE_TRIAL_MS = TRIAL_DAYS * DAY_MS;
export const PAID_OFFLINE_GRACE_DAYS = 7;
export const PAID_OFFLINE_GRACE_MS = PAID_OFFLINE_GRACE_DAYS * DAY_MS;
export const REQUEST_TIMEOUT_MS = 10000; // 10 seconds
export const CLOCK_ROLLBACK_TOLERANCE_MS = 15 * 60 * 1000; // 15 minutes
export const BACKGROUND_SYNC_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const ACTIVE_SYNC_INTERVAL_MS = DAY_MS; // 24 hours
export const MAX_OFFLINE_RETRY_ATTEMPTS = 5;
const REACHABILITY_URL = "https://clients3.google.com/generate_204";
const REACHABILITY_POLL_MS = 12000;
const MIN_VALID_TIMESTAMP_MS = Date.UTC(2026, 0, 1);

const DEVICE_ID_KEY = "orderdost_device_id";
const KNOWN_ANDROID_ID_KEY = "orderdost_known_android_id";
const INTEGRITY_KEY_STORAGE = "orderdost_license_ik_v2";
const LICENSE_RECORD_STORAGE = "orderdost_license_record_v2";
const TRIAL_ANCHOR_STORAGE = "orderdost_trial_anchor_v2";

export const NO_INTERNET_REASON = "No Internet - Please connect";
export const SERVER_SLOW_REASON = "Server unreachable or timed out - Will retry";
export const INVALID_RESPONSE_REASON = "Invalid response from license server";
export const DISABLED_REASON = "Device Disabled";
export const TRIAL_EXPIRED_REASON = "Your 5-day trial has expired";
export const LICENSE_EXPIRED_REASON = "Your license has expired";
export const GRACE_EXHAUSTED_REASON =
  "Offline grace period (7 days) ended. Connect to the internet to verify your license.";
export const CLOCK_TAMPERED_REASON =
  "Device date/time appears incorrect. Restore automatic date & time or connect to verify.";
export const VERIFICATION_REQUIRED_REASON =
  "Unable to verify license status. Connect to the internet and tap Check Again.";
export const OFFLINE_VERIFY_REASON = "Could not verify license - Will retry";
export const OFFLINE_BANNER_TEXT = "Offline mode — Will verify license when online.";

export type LicenseType = "active" | "trial" | "denied";

export type LicenseCode =
  | "license_active"
  | "trial_active"
  | "trial_offline_local"
  | "paid_offline_grace"
  | "trial_expired"
  | "license_expired"
  | "device_disabled"
  | "grace_exhausted"
  | "clock_tampered"
  | "verification_failed"
  | "invalid_record";

export interface LicenseStatus {
  status: "approved" | "denied";
  type: LicenseType;
  code: LicenseCode;
  daysLeft?: number;
  graceDaysLeft?: number;
  inOfflineGrace?: boolean;
  needsServerRegistration?: boolean;
  activatedDate?: string;
  expiryDate?: string;
  expiresAtMs?: number;
  verifiedAtMs?: number;
  franchiseeName?: string;
  reason?: string;
  errorDetail?: string;
  checkedAt: number;
}

interface StoredLicenseRecord {
  version: 2;
  deviceId: string;
  status: "approved" | "denied";
  type: LicenseType;
  code: LicenseCode;
  reason?: string;
  franchiseeName?: string;
  activatedDate?: string;
  expiryDate?: string;
  expiresAtMs?: number;
  verifiedAtMs?: number;
  needsServerRegistration?: boolean;
  localFirstLaunchAtMs?: number;
  checkedAt: number;
  maxSeenTimeMs: number;
  sig: string;
}

interface StoredTrialAnchor {
  version: 2;
  deviceId: string;
  firstLaunchAtMs: number;
  sig: string;
}

export interface LicenseDeps {
  storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  };
  secureStorage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    deleteItem(key: string): Promise<void>;
  };
  sha256(input: string): Promise<string>;
  randomHex(byteLength: number): Promise<string>;
  fetchImpl: typeof fetch;
  now(): number;
  platformOS: string;
  getAndroidId(): string | null;
  scriptUrl: string;
  requestTimeoutMs?: number;
}

const defaultDeps: LicenseDeps = {
  storage: AsyncStorage,
  secureStorage: {
    async getItem(key: string) {
      if (Platform.OS === "web") {
        return AsyncStorage.getItem(key);
      }
      return SecureStore.getItemAsync(key);
    },
    async setItem(key: string, value: string) {
      if (Platform.OS === "web") {
        await AsyncStorage.setItem(key, value);
        return;
      }
      await SecureStore.setItemAsync(key, value);
    },
    async deleteItem(key: string) {
      if (Platform.OS === "web") {
        await AsyncStorage.removeItem(key);
        return;
      }
      await SecureStore.deleteItemAsync(key);
    },
  },
  async sha256(input: string) {
    return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
  },
  async randomHex(byteLength: number) {
    try {
      const bytes = await Crypto.getRandomBytesAsync(byteLength);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    } catch {
      return `${Crypto.randomUUID()}-${Crypto.randomUUID()}`.replace(/-/g, "");
    }
  },
  fetchImpl: (...args) => fetch(...args),
  now: () => Date.now(),
  platformOS: Platform.OS,
  getAndroidId: () => {
    try {
      return Application.getAndroidId();
    } catch {
      return null;
    }
  },
  scriptUrl: SCRIPT_URL,
};

// ── Device ID ─────────────────────────────────────────────────────────────────

export function isValidDeviceIdString(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (trimmed.length < 4 || trimmed.length > 128) return false;
  if (!/^[A-Za-z0-9._:-]+$/.test(trimmed)) return false;
  const lower = trimmed.toLowerCase();
  return (
    lower !== "null" &&
    lower !== "undefined" &&
    lower !== "unknown" &&
    lower !== "none" &&
    lower !== "n/a" &&
    lower !== "0000000000000000"
  );
}

export async function getDeviceId(deps: LicenseDeps = defaultDeps): Promise<string> {
  if (deps.platformOS === "android") {
    const rawAndroidId = deps.getAndroidId();
    if (isValidDeviceIdString(rawAndroidId)) {
      const normalized = rawAndroidId.trim();
      try {
        await deps.storage.setItem(KNOWN_ANDROID_ID_KEY, normalized);
      } catch {}
      return normalized;
    }

    // Android ID was absent: preserve previously seen ID so trial is not silently reset
    try {
      const knownAndroidId = await deps.storage.getItem(KNOWN_ANDROID_ID_KEY);
      if (isValidDeviceIdString(knownAndroidId)) {
        return knownAndroidId.trim();
      }
    } catch {}
  }

  try {
    const stored = await deps.storage.getItem(DEVICE_ID_KEY);
    if (isValidDeviceIdString(stored)) {
      return stored.trim();
    }
  } catch {}

  const prefix = deps.platformOS === "android" ? "fb-" : "";
  const fallbackId = `${prefix}${await deps.randomHex(16)}`;
  await deps.storage.setItem(DEVICE_ID_KEY, fallbackId);
  return fallbackId;
}

// ── Local Integrity Protection ────────────────────────────────────────────────

async function getExistingIntegrityKey(deps: LicenseDeps): Promise<string | null> {
  const existing = await deps.secureStorage.getItem(INTEGRITY_KEY_STORAGE);
  if (existing && existing.length >= 32) {
    return existing;
  }
  return null;
}

async function getOrCreateIntegrityKey(
  deps: LicenseDeps,
  allowCreateKey: boolean
): Promise<string> {
  const existing = await getExistingIntegrityKey(deps);
  if (existing) {
    return existing;
  }
  if (!allowCreateKey) {
    throw new Error("Integrity key missing");
  }
  const created = await deps.randomHex(32);
  await deps.secureStorage.setItem(INTEGRITY_KEY_STORAGE, created);
  return created;
}

function canonicalizeRecord(rec: Omit<StoredLicenseRecord, "sig">): string {
  return JSON.stringify([
    rec.version,
    rec.deviceId,
    rec.status,
    rec.type,
    rec.code,
    rec.reason ?? "",
    rec.franchiseeName ?? "",
    rec.activatedDate ?? "",
    rec.expiryDate ?? "",
    rec.expiresAtMs ?? null,
    rec.verifiedAtMs ?? null,
    Boolean(rec.needsServerRegistration),
    rec.localFirstLaunchAtMs ?? null,
    rec.checkedAt,
    rec.maxSeenTimeMs,
  ]);
}

function canonicalizeAnchor(anchor: Omit<StoredTrialAnchor, "sig">): string {
  return JSON.stringify([anchor.version, anchor.deviceId, anchor.firstLaunchAtMs]);
}

async function signRecord(
  rec: Omit<StoredLicenseRecord, "sig">,
  key: string,
  deps: LicenseDeps
): Promise<StoredLicenseRecord> {
  const sig = await deps.sha256(`${key}|orderdost-rec-v2|${canonicalizeRecord(rec)}`);
  return { ...rec, sig };
}

async function signAnchor(
  anchor: Omit<StoredTrialAnchor, "sig">,
  key: string,
  deps: LicenseDeps
): Promise<StoredTrialAnchor> {
  const sig = await deps.sha256(`${key}|orderdost-anchor-v2|${canonicalizeAnchor(anchor)}`);
  return { ...anchor, sig };
}

async function verifyRecord(
  raw: string,
  expectedDeviceId: string,
  key: string,
  deps: LicenseDeps
): Promise<StoredLicenseRecord | null> {
  try {
    const parsed = JSON.parse(raw) as StoredLicenseRecord;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 2) return null;
    if (parsed.deviceId !== expectedDeviceId) return null;
    if (typeof parsed.sig !== "string" || parsed.sig.length < 32) return null;
    if (parsed.status !== "approved" && parsed.status !== "denied") return null;
    if (parsed.type !== "active" && parsed.type !== "trial" && parsed.type !== "denied") {
      return null;
    }

    const { sig, ...unsigned } = parsed;
    const expectedSig = await deps.sha256(
      `${key}|orderdost-rec-v2|${canonicalizeRecord(unsigned)}`
    );
    if (sig !== expectedSig) return null;

    return parsed;
  } catch {
    return null;
  }
}

async function verifyAnchor(
  raw: string,
  expectedDeviceId: string,
  key: string,
  deps: LicenseDeps
): Promise<StoredTrialAnchor | null> {
  try {
    const parsed = JSON.parse(raw) as StoredTrialAnchor;
    if (!parsed || typeof parsed !== "object" || parsed.version !== 2) return null;
    if (parsed.deviceId !== expectedDeviceId) return null;
    if (typeof parsed.firstLaunchAtMs !== "number" || !Number.isFinite(parsed.firstLaunchAtMs)) {
      return null;
    }
    const { sig, ...unsigned } = parsed;
    const expectedSig = await deps.sha256(
      `${key}|orderdost-anchor-v2|${canonicalizeAnchor(unsigned)}`
    );
    if (sig !== expectedSig) return null;
    return parsed;
  } catch {
    return null;
  }
}

type ReadStoredStateResult =
  | { kind: "none" }
  | { kind: "tampered" }
  | { kind: "valid"; record: StoredLicenseRecord; anchor: StoredTrialAnchor | null };

async function readStoredLicenseState(
  deviceId: string,
  deps: LicenseDeps
): Promise<ReadStoredStateResult> {
  let key: string | null = null;
  try {
    key = await getExistingIntegrityKey(deps);
  } catch {
    // Inaccessible secure keystore must fail closed and require server verification
    return { kind: "tampered" };
  }

  const [rawRecord, rawAnchor] = await Promise.all([
    deps.storage.getItem(LICENSE_RECORD_STORAGE),
    deps.storage.getItem(TRIAL_ANCHOR_STORAGE),
  ]);

  if (rawRecord === null && rawAnchor === null) {
    if (key !== null) {
      // Secure key already exists while AsyncStorage record/anchor were wiped -> fail closed
      return { kind: "tampered" };
    }
    return { kind: "none" };
  }

  // Record or anchor exists, so missing secure key must fail closed (never recreate silently)
  if (!key) {
    return { kind: "tampered" };
  }

  let anchor: StoredTrialAnchor | null = null;
  if (rawAnchor !== null) {
    anchor = await verifyAnchor(rawAnchor, deviceId, key, deps);
    if (!anchor) {
      return { kind: "tampered" };
    }
  }

  if (rawRecord === null) {
    // Cache record was cleared while anchor remains -> treat as tampered, do not reset trial
    return { kind: "tampered" };
  }

  const record = await verifyRecord(rawRecord, deviceId, key, deps);
  if (!record) {
    return { kind: "tampered" };
  }

  return { kind: "valid", record, anchor };
}

async function persistStoredRecord(
  recordWithoutSig: Omit<StoredLicenseRecord, "sig">,
  deps: LicenseDeps,
  options: { allowCreateKey?: boolean } = {}
): Promise<StoredLicenseRecord> {
  const key = await getOrCreateIntegrityKey(deps, Boolean(options.allowCreateKey));
  const signed = await signRecord(recordWithoutSig, key, deps);
  await deps.storage.setItem(LICENSE_RECORD_STORAGE, JSON.stringify(signed));

  // Ensure trial anchor exists once initialized
  const existingAnchorRaw = await deps.storage.getItem(TRIAL_ANCHOR_STORAGE);
  if (!existingAnchorRaw) {
    const firstLaunchAtMs =
      recordWithoutSig.localFirstLaunchAtMs ??
      recordWithoutSig.verifiedAtMs ??
      recordWithoutSig.checkedAt;
    const signedAnchor = await signAnchor(
      {
        version: 2,
        deviceId: recordWithoutSig.deviceId,
        firstLaunchAtMs,
      },
      key,
      deps
    );
    await deps.storage.setItem(TRIAL_ANCHOR_STORAGE, JSON.stringify(signedAnchor));
  }

  return signed;
}

export async function clearLicenseCache(deps: LicenseDeps = defaultDeps): Promise<void> {
  try {
    await Promise.all([
      deps.storage.removeItem(LICENSE_RECORD_STORAGE),
      deps.storage.removeItem(TRIAL_ANCHOR_STORAGE),
      deps.secureStorage.deleteItem(INTEGRITY_KEY_STORAGE),
    ]);
  } catch {}
}

// ── Error Classification ──────────────────────────────────────────────────────

export function classifyLicenseError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes("invalid") || msg.includes("json")) {
      return INVALID_RESPONSE_REASON;
    }
    if (
      err.name === "AbortError" ||
      msg.includes("timed out") ||
      msg.includes("timeout") ||
      msg.startsWith("http ")
    ) {
      return SERVER_SLOW_REASON;
    }
  }
  return NO_INTERNET_REASON;
}

// ── Networking with Timeout ───────────────────────────────────────────────────

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  options: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller?.abort();
      reject(new Error("License request timed out"));
    }, timeoutMs);
  });

  try {
    const fetchPromise = fetchImpl(url, {
      ...options,
      signal: controller?.signal,
    });
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isValidYmd(raw: unknown): raw is string {
  return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
}

function normalizeServerCode(raw: unknown, fallback: LicenseCode): LicenseCode {
  if (typeof raw !== "string") return fallback;
  const c = raw.trim().toLowerCase();
  const allowed: Record<string, LicenseCode> = {
    license_active: "license_active",
    trial_active: "trial_active",
    trial_expired: "trial_expired",
    license_expired: "license_expired",
    device_disabled: "device_disabled",
    invalid_record: "invalid_record",
    unknown_status: "invalid_record",
  };
  return allowed[c] ?? fallback;
}

export function parseServerLicenseResponse(data: unknown, localNowMs: number): LicenseStatus {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Invalid license response");
  }

  const record = data as Record<string, unknown>;
  if (record.ok !== true) {
    throw new Error("Invalid license response");
  }

  const serverTimeMs = record.serverTimeMs;
  if (
    typeof serverTimeMs !== "number" ||
    !Number.isFinite(serverTimeMs) ||
    serverTimeMs < MIN_VALID_TIMESTAMP_MS
  ) {
    throw new Error("Invalid license response: missing serverTimeMs");
  }

  const status = typeof record.status === "string" ? record.status.trim().toLowerCase() : "";
  const type = typeof record.type === "string" ? record.type.trim().toLowerCase() : "";
  const franchiseeName =
    typeof record.franchiseeName === "string" && record.franchiseeName.trim()
      ? record.franchiseeName.trim()
      : undefined;
  const activatedDate = isValidYmd(record.activatedDate)
    ? record.activatedDate.trim()
    : undefined;
  const expiryDate = isValidYmd(record.expiryDate) ? record.expiryDate.trim() : undefined;
  const expiresAtMs =
    typeof record.expiresAtMs === "number" && Number.isFinite(record.expiresAtMs)
      ? record.expiresAtMs
      : undefined;

  if (status === "denied" && type === "denied") {
    const code = normalizeServerCode(record.code, "device_disabled");
    let defaultReason = DISABLED_REASON;
    if (code === "trial_expired") defaultReason = TRIAL_EXPIRED_REASON;
    else if (code === "license_expired") defaultReason = LICENSE_EXPIRED_REASON;
    else if (code === "invalid_record") defaultReason = VERIFICATION_REQUIRED_REASON;

    return {
      status: "denied",
      type: "denied",
      code,
      reason:
        typeof record.reason === "string" && record.reason.trim()
          ? record.reason.trim()
          : defaultReason,
      activatedDate,
      expiryDate,
      expiresAtMs,
      verifiedAtMs: serverTimeMs,
      franchiseeName,
      checkedAt: localNowMs,
    };
  }

  if (status === "approved" && type === "trial") {
    if (!expiryDate || expiresAtMs === undefined) {
      throw new Error("Invalid license response: missing trial expiry");
    }

    if (serverTimeMs >= expiresAtMs) {
      return {
        status: "denied",
        type: "denied",
        code: "trial_expired",
        reason: TRIAL_EXPIRED_REASON,
        activatedDate,
        expiryDate,
        expiresAtMs,
        verifiedAtMs: serverTimeMs,
        franchiseeName,
        checkedAt: localNowMs,
      };
    }

    const daysLeft =
      typeof record.daysLeft === "number" &&
      Number.isFinite(record.daysLeft) &&
      record.daysLeft >= 1
        ? Math.floor(record.daysLeft)
        : Math.max(1, Math.ceil((expiresAtMs - serverTimeMs) / DAY_MS));

    return {
      status: "approved",
      type: "trial",
      code: "trial_active",
      daysLeft,
      needsServerRegistration: false,
      activatedDate,
      expiryDate,
      expiresAtMs,
      verifiedAtMs: serverTimeMs,
      franchiseeName,
      checkedAt: localNowMs,
    };
  }

  if (status === "approved" && type === "active") {
    if (!expiryDate || expiresAtMs === undefined) {
      throw new Error("Invalid license response: missing paid expiry");
    }

    if (serverTimeMs > expiresAtMs) {
      return {
        status: "denied",
        type: "denied",
        code: "license_expired",
        reason: LICENSE_EXPIRED_REASON,
        activatedDate,
        expiryDate,
        expiresAtMs,
        verifiedAtMs: serverTimeMs,
        franchiseeName,
        checkedAt: localNowMs,
      };
    }

    const daysLeft =
      typeof record.daysLeft === "number" &&
      Number.isFinite(record.daysLeft) &&
      record.daysLeft >= 0
        ? Math.floor(record.daysLeft)
        : Math.max(0, Math.floor((expiresAtMs - serverTimeMs) / DAY_MS));

    return {
      status: "approved",
      type: "active",
      code: "license_active",
      daysLeft,
      graceDaysLeft: PAID_OFFLINE_GRACE_DAYS,
      inOfflineGrace: false,
      activatedDate,
      expiryDate,
      expiresAtMs,
      verifiedAtMs: serverTimeMs,
      franchiseeName,
      checkedAt: localNowMs,
    };
  }

  throw new Error(`Invalid license response: status=${status} type=${type}`);
}

async function checkWithServer(
  deviceId: string,
  clientFirstLaunchAtMs: number | undefined,
  deps: LicenseDeps
): Promise<LicenseStatus> {
  const response = await fetchWithTimeout(
    deps.fetchImpl,
    deps.scriptUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "check",
        protocolVersion: 2,
        packageName: APP_PACKAGE_NAME,
        deviceId,
        platform: deps.platformOS,
        ...(clientFirstLaunchAtMs !== undefined
          ? { clientFirstLaunchAt: clientFirstLaunchAtMs }
          : {}),
      }),
    },
    deps.requestTimeoutMs ?? REQUEST_TIMEOUT_MS
  );

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid JSON response");
  }

  return parseServerLicenseResponse(data, deps.now());
}

// ── Local Record Evaluation (Expiry, 7-Day Grace, Clock Rollback) ─────────────

function formatLocalYmd(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function computeLocalDaysLeft(expiryDate: string | undefined, expiresAtMs: number, nowMs: number): number {
  if (expiryDate && /^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
    const todayYmd = formatLocalYmd(nowMs);
    const [sy, sm, sd] = todayYmd.split("-").map(Number);
    const [ey, em, ed] = expiryDate.split("-").map(Number);
    const diff = Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / DAY_MS
    );
    return Math.max(0, diff);
  }
  return Math.max(0, Math.floor((expiresAtMs - nowMs) / DAY_MS));
}

export function evaluateLocalRecord(
  record: StoredLicenseRecord,
  nowMs: number,
  offlineErrorDetail?: string
): { status: LicenseStatus; nextMaxSeenTimeMs: number } {
  const highWater = Math.max(record.maxSeenTimeMs, record.verifiedAtMs ?? 0, record.checkedAt);

  // Detect significant backward clock manipulation
  if (nowMs < highWater - CLOCK_ROLLBACK_TOLERANCE_MS) {
    return {
      nextMaxSeenTimeMs: highWater,
      status: {
        status: "denied",
        type: "denied",
        code: "clock_tampered",
        reason: CLOCK_TAMPERED_REASON,
        franchiseeName: record.franchiseeName,
        expiryDate: record.expiryDate,
        expiresAtMs: record.expiresAtMs,
        verifiedAtMs: record.verifiedAtMs,
        checkedAt: nowMs,
      },
    };
  }

  const effectiveNow = Math.max(nowMs, highWater);

  // Cached server denial NEVER becomes approval
  if (record.status === "denied") {
    return {
      nextMaxSeenTimeMs: effectiveNow,
      status: {
        status: "denied",
        type: "denied",
        code: record.code,
        reason: record.reason || DISABLED_REASON,
        activatedDate: record.activatedDate,
        expiryDate: record.expiryDate,
        expiresAtMs: record.expiresAtMs,
        verifiedAtMs: record.verifiedAtMs,
        franchiseeName: record.franchiseeName,
        checkedAt: nowMs,
      },
    };
  }

  if (record.type === "trial") {
    if (typeof record.expiresAtMs !== "number" || !Number.isFinite(record.expiresAtMs)) {
      return {
        nextMaxSeenTimeMs: effectiveNow,
        status: {
          status: "denied",
          type: "denied",
          code: "invalid_record",
          reason: VERIFICATION_REQUIRED_REASON,
          checkedAt: nowMs,
        },
      };
    }

    if (effectiveNow >= record.expiresAtMs) {
      return {
        nextMaxSeenTimeMs: effectiveNow,
        status: {
          status: "denied",
          type: "denied",
          code: "trial_expired",
          reason: TRIAL_EXPIRED_REASON,
          activatedDate: record.activatedDate,
          expiryDate: record.expiryDate,
          expiresAtMs: record.expiresAtMs,
          verifiedAtMs: record.verifiedAtMs,
          franchiseeName: record.franchiseeName,
          checkedAt: nowMs,
        },
      };
    }

    const trialDaysLeft = Math.max(
      1,
      Math.ceil((record.expiresAtMs - effectiveNow) / DAY_MS)
    );

    return {
      nextMaxSeenTimeMs: effectiveNow,
      status: {
        status: "approved",
        type: "trial",
        code: record.needsServerRegistration ? "trial_offline_local" : "trial_active",
        daysLeft: trialDaysLeft,
        needsServerRegistration: Boolean(record.needsServerRegistration),
        activatedDate: record.activatedDate,
        expiryDate: record.expiryDate,
        expiresAtMs: record.expiresAtMs,
        verifiedAtMs: record.verifiedAtMs,
        franchiseeName: record.franchiseeName,
        errorDetail: offlineErrorDetail,
        checkedAt: nowMs,
      },
    };
  }

  if (record.type === "active") {
    if (
      typeof record.expiresAtMs !== "number" ||
      !Number.isFinite(record.expiresAtMs) ||
      typeof record.verifiedAtMs !== "number" ||
      !Number.isFinite(record.verifiedAtMs)
    ) {
      return {
        nextMaxSeenTimeMs: effectiveNow,
        status: {
          status: "denied",
          type: "denied",
          code: "invalid_record",
          reason: VERIFICATION_REQUIRED_REASON,
          checkedAt: nowMs,
        },
      };
    }

    const graceDeadlineMs = record.verifiedAtMs + PAID_OFFLINE_GRACE_MS;

    if (effectiveNow > graceDeadlineMs) {
      return {
        nextMaxSeenTimeMs: effectiveNow,
        status: {
          status: "denied",
          type: "denied",
          code: "grace_exhausted",
          reason: GRACE_EXHAUSTED_REASON,
          activatedDate: record.activatedDate,
          expiryDate: record.expiryDate,
          expiresAtMs: record.expiresAtMs,
          verifiedAtMs: record.verifiedAtMs,
          franchiseeName: record.franchiseeName,
          errorDetail: offlineErrorDetail,
          checkedAt: nowMs,
        },
      };
    }

    const msSinceVerified = Math.max(0, effectiveNow - record.verifiedAtMs);
    const graceRemainingMs = Math.max(0, graceDeadlineMs - effectiveNow);
    const graceDaysLeft = Math.max(1, Math.ceil(graceRemainingMs / DAY_MS));
    const showOfflineGrace =
      Boolean(offlineErrorDetail) ||
      msSinceVerified >= DAY_MS ||
      effectiveNow > record.expiresAtMs;

    return {
      nextMaxSeenTimeMs: effectiveNow,
      status: {
        status: "approved",
        type: "active",
        code: showOfflineGrace ? "paid_offline_grace" : "license_active",
        daysLeft: computeLocalDaysLeft(record.expiryDate, record.expiresAtMs, effectiveNow),
        graceDaysLeft,
        inOfflineGrace: showOfflineGrace,
        activatedDate: record.activatedDate,
        expiryDate: record.expiryDate,
        expiresAtMs: record.expiresAtMs,
        verifiedAtMs: record.verifiedAtMs,
        franchiseeName: record.franchiseeName,
        errorDetail: offlineErrorDetail,
        checkedAt: nowMs,
      },
    };
  }

  return {
    nextMaxSeenTimeMs: effectiveNow,
    status: {
      status: "denied",
      type: "denied",
      code: "invalid_record",
      reason: VERIFICATION_REQUIRED_REASON,
      checkedAt: nowMs,
    },
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

async function advanceHighWaterMark(
  record: StoredLicenseRecord,
  nowMs: number,
  deps: LicenseDeps,
  offlineErrorDetail?: string
): Promise<LicenseStatus> {
  const evaluated = evaluateLocalRecord(record, nowMs, offlineErrorDetail);
  if (evaluated.nextMaxSeenTimeMs > record.maxSeenTimeMs) {
    try {
      await persistStoredRecord(
        {
          ...record,
          maxSeenTimeMs: evaluated.nextMaxSeenTimeMs,
        },
        deps
      );
    } catch {
      return {
        status: "denied",
        type: "denied",
        code: "verification_failed",
        reason: VERIFICATION_REQUIRED_REASON,
        errorDetail: offlineErrorDetail,
        checkedAt: nowMs,
      };
    }
  }
  return evaluated.status;
}

export async function getCachedLicense(
  deps: LicenseDeps = defaultDeps
): Promise<LicenseStatus | null> {
  const deviceId = await getDeviceId(deps);
  const stored = await readStoredLicenseState(deviceId, deps);
  if (stored.kind === "none") return null;

  const nowMs = deps.now();
  if (stored.kind === "tampered") {
    return {
      status: "denied",
      type: "denied",
      code: "verification_failed",
      reason: VERIFICATION_REQUIRED_REASON,
      checkedAt: nowMs,
    };
  }

  return advanceHighWaterMark(stored.record, nowMs, deps);
}

export function isCacheFresh(cached: LicenseStatus, nowMs = Date.now()): boolean {
  if (cached.status === "denied") return false;
  if (cached.needsServerRegistration || cached.inOfflineGrace) return false;
  const age = nowMs - cached.checkedAt;
  return age >= 0 && age < DAY_MS;
}

async function saveServerResult(
  deviceId: string,
  serverResult: LicenseStatus,
  previousRecord: StoredLicenseRecord | null,
  deps: LicenseDeps
): Promise<LicenseStatus> {
  const nowMs = deps.now();
  const maxSeenTimeMs = Math.max(
    nowMs,
    serverResult.verifiedAtMs ?? 0,
    previousRecord?.maxSeenTimeMs ?? 0
  );

  try {
    await persistStoredRecord(
      {
        version: 2,
        deviceId,
        status: serverResult.status,
        type: serverResult.type,
        code: serverResult.code,
        reason: serverResult.reason,
        franchiseeName: serverResult.franchiseeName,
        activatedDate: serverResult.activatedDate,
        expiryDate: serverResult.expiryDate,
        expiresAtMs: serverResult.expiresAtMs,
        verifiedAtMs: serverResult.verifiedAtMs,
        needsServerRegistration: false,
        localFirstLaunchAtMs: previousRecord?.localFirstLaunchAtMs,
        checkedAt: nowMs,
        maxSeenTimeMs,
      },
      deps,
      { allowCreateKey: true }
    );
  } catch {
    // If secure storage is temporarily inaccessible during an online check,
    // still return the authoritative server decision for the active session.
  }

  return serverResult;
}

export async function checkInitialLicense(
  deviceId: string,
  deps: LicenseDeps = defaultDeps
): Promise<LicenseStatus> {
  const firstLaunchAtMs = deps.now();
  const stored = await readStoredLicenseState(deviceId, deps);
  const existingRecord = stored.kind === "valid" ? stored.record : null;

  try {
    const serverResult = await checkWithServer(
      deviceId,
      existingRecord?.localFirstLaunchAtMs ?? firstLaunchAtMs,
      deps
    );
    return await saveServerResult(deviceId, serverResult, existingRecord, deps);
  } catch (err) {
    const nowMs = deps.now();
    const errDetail = classifyLicenseError(err);

    // If local integrity failed / cache was tampered, NEVER grant a fresh offline trial
    if (stored.kind === "tampered") {
      return {
        status: "denied",
        type: "denied",
        code: "verification_failed",
        reason: VERIFICATION_REQUIRED_REASON,
        errorDetail: errDetail,
        checkedAt: nowMs,
      };
    }

    if (existingRecord) {
      return evaluateLocalRecord(existingRecord, nowMs, errDetail).status;
    }

    // Clean first-ever offline launch: bounded 5-day trial starting from first launch
    const expiresAtMs = firstLaunchAtMs + OFFLINE_TRIAL_MS;
    const expiryDate = formatLocalYmd(expiresAtMs);
    try {
      const localTrialRecord = await persistStoredRecord(
        {
          version: 2,
          deviceId,
          status: "approved",
          type: "trial",
          code: "trial_offline_local",
          activatedDate: formatLocalYmd(firstLaunchAtMs),
          expiryDate,
          expiresAtMs,
          needsServerRegistration: true,
          localFirstLaunchAtMs: firstLaunchAtMs,
          checkedAt: nowMs,
          maxSeenTimeMs: Math.max(nowMs, firstLaunchAtMs),
        },
        deps,
        { allowCreateKey: true }
      );

      return evaluateLocalRecord(localTrialRecord, nowMs, errDetail).status;
    } catch {
      return {
        status: "denied",
        type: "denied",
        code: "verification_failed",
        reason: VERIFICATION_REQUIRED_REASON,
        errorDetail: errDetail,
        checkedAt: nowMs,
      };
    }
  }
}

export async function refreshLicenseInBackground(
  deviceId: string,
  deps: LicenseDeps = defaultDeps
): Promise<LicenseStatus> {
  const stored = await readStoredLicenseState(deviceId, deps);
  const existingRecord = stored.kind === "valid" ? stored.record : null;

  try {
    const clientFirstLaunch =
      existingRecord?.needsServerRegistration ? existingRecord.localFirstLaunchAtMs : undefined;
    const serverResult = await checkWithServer(deviceId, clientFirstLaunch, deps);
    return await saveServerResult(deviceId, serverResult, existingRecord, deps);
  } catch (err) {
    const nowMs = deps.now();
    const errDetail = classifyLicenseError(err);

    if (stored.kind === "tampered" || !existingRecord) {
      return {
        status: "denied",
        type: "denied",
        code: "verification_failed",
        reason: VERIFICATION_REQUIRED_REASON,
        errorDetail: errDetail,
        checkedAt: nowMs,
      };
    }

    return advanceHighWaterMark(existingRecord, nowMs, deps, errDetail);
  }
}

export async function evaluateCurrentLicenseState(
  deviceId: string,
  deps: LicenseDeps = defaultDeps
): Promise<LicenseStatus> {
  const stored = await readStoredLicenseState(deviceId, deps);
  const nowMs = deps.now();
  if (stored.kind !== "valid") {
    return {
      status: "denied",
      type: "denied",
      code: "verification_failed",
      reason: VERIFICATION_REQUIRED_REASON,
      checkedAt: nowMs,
    };
  }
  return advanceHighWaterMark(stored.record, nowMs, deps);
}

export async function forceRecheck(deps: LicenseDeps = defaultDeps): Promise<LicenseStatus> {
  const deviceId = await getDeviceId(deps);
  const stored = await readStoredLicenseState(deviceId, deps);
  const existingRecord = stored.kind === "valid" ? stored.record : null;

  try {
    const clientFirstLaunch =
      existingRecord?.needsServerRegistration ? existingRecord.localFirstLaunchAtMs : undefined;
    const serverResult = await checkWithServer(deviceId, clientFirstLaunch, deps);
    return await saveServerResult(deviceId, serverResult, existingRecord, deps);
  } catch (err) {
    const nowMs = deps.now();
    const errDetail = classifyLicenseError(err);

    if (existingRecord) {
      const evaluated = evaluateLocalRecord(existingRecord, nowMs, errDetail);
      // Keep explicit denied reasons (trial_expired, license_expired, device_disabled, grace_exhausted)
      // while attaching the latest connectivity error detail.
      if (evaluated.status.status === "denied") {
        return {
          ...evaluated.status,
          errorDetail: errDetail,
        };
      }
      return evaluated.status;
    }

    return {
      status: "denied",
      type: "denied",
      code: "verification_failed",
      reason: errDetail,
      errorDetail: errDetail,
      checkedAt: nowMs,
    };
  }
}

export async function checkLicense(deps: LicenseDeps = defaultDeps): Promise<LicenseStatus> {
  const deviceId = await getDeviceId(deps);
  const cached = await getCachedLicense(deps);
  if (cached) {
    if (isCacheFresh(cached, deps.now())) {
      return cached;
    }
    return refreshLicenseInBackground(deviceId, deps);
  }
  return checkInitialLicense(deviceId, deps);
}

export function shouldRunPeriodicSync(
  status: LicenseStatus,
  nowMs: number,
  retryCount: number,
  lastAttemptMs = 0
): { shouldSync: boolean; countAgainstRetryCap: boolean } {
  if (status.status !== "approved") {
    return { shouldSync: false, countAgainstRetryCap: false };
  }

  if (status.needsServerRegistration || status.inOfflineGrace) {
    if (retryCount < MAX_OFFLINE_RETRY_ATTEMPTS) {
      return { shouldSync: true, countAgainstRetryCap: true };
    }
    if (nowMs - lastAttemptMs >= ACTIVE_SYNC_INTERVAL_MS) {
      return { shouldSync: true, countAgainstRetryCap: false };
    }
    return { shouldSync: false, countAgainstRetryCap: false };
  }

  if (status.type === "active") {
    const lastVerified = status.verifiedAtMs ?? status.checkedAt;
    if (
      nowMs - lastVerified >= ACTIVE_SYNC_INTERVAL_MS &&
      nowMs - lastAttemptMs >= BACKGROUND_SYNC_COOLDOWN_MS
    ) {
      return { shouldSync: true, countAgainstRetryCap: false };
    }
  }

  return { shouldSync: false, countAgainstRetryCap: false };
}

// ── Network Reconnect Listener (Web online event + Native AppState/probe) ─────

export function subscribeToNetworkReconnect(onReconnect: () => void): () => void {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const handleOnline = () => onReconnect();
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }

  let active = true;
  let wasReachable = false;

  const probeConnectivity = async () => {
    if (!active) return;
    try {
      const res = await fetchWithTimeout(fetch, REACHABILITY_URL, { method: "HEAD" }, 5000);
      const reachable = res.ok || res.status === 204;
      if (reachable && !wasReachable) {
        wasReachable = true;
        onReconnect();
      } else {
        wasReachable = reachable;
      }
    } catch {
      wasReachable = false;
    }
  };

  const appStateSub = AppState.addEventListener("change", (nextState) => {
    if (nextState === "active") {
      onReconnect();
    }
  });

  const intervalId = setInterval(probeConnectivity, REACHABILITY_POLL_MS);

  return () => {
    active = false;
    appStateSub.remove();
    clearInterval(intervalId);
  };
}
