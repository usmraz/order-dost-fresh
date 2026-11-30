import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import * as Crypto from "expo-crypto";
import { AppState, Platform } from "react-native";

const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxV0qoF0_zIAoSBSP6UGpUv8IxEneBW38cbxElHHqNK3YXddNGiDXaTekeq1xZmuaqByw/exec";
const SECRET_TOKEN = "orderdost@TOK";

const CACHE_KEY = "orderdost_license_cache";
const DEVICE_ID_KEY = "orderdost_device_id";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REQUEST_TIMEOUT_MS = 15000; // 15 seconds
const REACHABILITY_URL = "https://clients3.google.com/generate_204";
const REACHABILITY_POLL_MS = 12000;

export const NO_INTERNET_REASON = "No Internet - Please connect";
export const SERVER_SLOW_REASON = "Server Slow - Will retry";
export const DISABLED_REASON = "Device Disabled";
export const OFFLINE_VERIFY_REASON = "Could not verify license - Will retry";
export const OFFLINE_BANNER_TEXT = "Could not verify license - Will retry. Check internet.";

export type LicenseType = "active" | "trial" | "denied" | "offline";

export interface LicenseStatus {
  status: "approved" | "denied";
  type: LicenseType;
  daysLeft?: number;
  franchiseeName?: string;
  reason?: string;
  errorDetail?: string;
  checkedAt: number; // timestamp
}

// ── Device ID ─────────────────────────────────────────────────────────────────
export async function getDeviceId(): Promise<string> {
  // Try to get a stable hardware-based ID first
  if (Platform.OS === "android") {
    const androidId = Application.getAndroidId();
    if (androidId) return androidId;
  }

  // Fallback: generate and persist a UUID
  const stored = await AsyncStorage.getItem(DEVICE_ID_KEY);
  if (stored) return stored;

  const uuid = Crypto.randomUUID();
  await AsyncStorage.setItem(DEVICE_ID_KEY, uuid);
  return uuid;
}

// ── Cache ─────────────────────────────────────────────────────────────────────
export function isCacheFresh(cached: LicenseStatus): boolean {
  // Offline entries must still retry on next app open
  if (cached.type === "offline") return false;
  const age = Date.now() - cached.checkedAt;
  return age >= 0 && age < CACHE_TTL_MS;
}

export async function getCachedLicense(): Promise<LicenseStatus | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached: LicenseStatus = JSON.parse(raw);
    if (!cached || (cached.status !== "approved" && cached.status !== "denied")) {
      return null;
    }
    if (cached.status === "approved") {
      if (cached.type !== "active" && cached.type !== "trial" && cached.type !== "offline") {
        return null;
      }
      if (cached.type === "offline") {
        const age = Date.now() - cached.checkedAt;
        if (age < 0 || age >= CACHE_TTL_MS) return null;
      }
    }
    return cached;
  } catch {
    return null;
  }
}

async function setCache(status: LicenseStatus) {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(status));
  } catch {}
}

export async function clearLicenseCache() {
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
  } catch {}
}

// ── Error Classification ──────────────────────────────────────────────────────
export function classifyLicenseError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (
      err.name === "AbortError" ||
      msg.includes("timed out") ||
      msg.includes("timeout") ||
      msg.startsWith("http ") ||
      msg.includes("json") ||
      msg.includes("invalid license")
    ) {
      return SERVER_SLOW_REASON;
    }
  }
  return NO_INTERNET_REASON;
}

// ── API Check (15-second timeout) ─────────────────────────────────────────────
async function fetchWithTimeout(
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
    const fetchPromise = fetch(url, {
      ...options,
      signal: controller?.signal,
    });
    return await Promise.race([fetchPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function resolveTrialDaysLeft(data: Record<string, any>): { valid: boolean; daysLeft?: number } {
  if (typeof data.daysLeft === "number") {
    return { valid: data.daysLeft > 0, daysLeft: data.daysLeft };
  }

  const rawExpiry = data.expiryDate ?? data.trialExpiry ?? data.expiry ?? data.expiresAt;
  if (typeof rawExpiry === "string" && rawExpiry.trim()) {
    const expiryDate = new Date(rawExpiry.trim());
    if (!isNaN(expiryDate.getTime())) {
      expiryDate.setHours(23, 59, 59, 999);
      const diffMs = expiryDate.getTime() - Date.now();
      if (diffMs <= 0) {
        return { valid: false, daysLeft: 0 };
      }
      return { valid: true, daysLeft: Math.max(1, Math.ceil(diffMs / 86400000)) };
    }
  }

  return { valid: true, daysLeft: undefined };
}

async function checkWithServer(deviceId: string): Promise<LicenseStatus> {
  const response = await fetchWithTimeout(
    SCRIPT_URL,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, token: SECRET_TOKEN }),
    },
    REQUEST_TIMEOUT_MS
  );

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid JSON response");
  }

  if (!data || typeof data !== "object") {
    throw new Error("Invalid license response");
  }

  const normalizedStatus = String(data.status ?? "").trim().toLowerCase();
  const normalizedType = String(data.type ?? "").trim().toLowerCase();
  const franchiseeName =
    typeof data.franchiseeName === "string" ? data.franchiseeName : undefined;

  if (
    normalizedStatus === "disabled" ||
    normalizedStatus === "denied" ||
    normalizedType === "disabled" ||
    normalizedType === "denied"
  ) {
    return {
      status: "denied",
      type: "denied",
      franchiseeName,
      reason:
        typeof data.reason === "string" && data.reason.trim()
          ? data.reason.trim()
          : DISABLED_REASON,
      checkedAt: Date.now(),
    };
  }

  if (
    normalizedStatus === "trial" ||
    (normalizedStatus === "approved" && normalizedType === "trial")
  ) {
    const trial = resolveTrialDaysLeft(data);
    if (!trial.valid) {
      return {
        status: "denied",
        type: "denied",
        franchiseeName,
        reason: "Trial expired",
        checkedAt: Date.now(),
      };
    }
    return {
      status: "approved",
      type: "trial",
      daysLeft: trial.daysLeft,
      franchiseeName,
      reason: typeof data.reason === "string" ? data.reason.trim() : undefined,
      checkedAt: Date.now(),
    };
  }

  if (normalizedStatus === "active" || normalizedStatus === "approved") {
    return {
      status: "approved",
      type: "active",
      daysLeft: typeof data.daysLeft === "number" ? data.daysLeft : undefined,
      franchiseeName,
      reason: typeof data.reason === "string" ? data.reason.trim() : undefined,
      checkedAt: Date.now(),
    };
  }

  throw new Error(`Invalid license status: ${String(data.status ?? "")}`);
}

async function persistOrClearResult(result: LicenseStatus): Promise<void> {
  if (result.status === "denied") {
    await clearLicenseCache();
  } else {
    await setCache(result);
  }
}

async function buildOfflineFallback(err: unknown): Promise<LicenseStatus> {
  const existing = await getCachedLicense();
  const offlineStatus: LicenseStatus = {
    status: "approved",
    type: "offline",
    reason: OFFLINE_VERIFY_REASON,
    errorDetail: classifyLicenseError(err),
    checkedAt: Date.now(),
  };

  // Preserve valid Active / Trial cache; only save offline grace if no valid cache exists
  if (!existing || existing.status !== "approved" || existing.type === "offline") {
    await setCache(offlineStatus);
  }

  return offlineStatus;
}

// ── Initial Check (first install when no cache exists — fail open) ────────────
export async function checkInitialLicense(deviceId: string): Promise<LicenseStatus> {
  try {
    const result = await checkWithServer(deviceId);
    await persistOrClearResult(result);
    return result;
  } catch (err) {
    return buildOfflineFallback(err);
  }
}

// ── Background Refresh (on stale cache, offline retry, or reconnect) ──────────
export async function refreshLicenseInBackground(
  deviceId: string
): Promise<LicenseStatus> {
  try {
    const result = await checkWithServer(deviceId);
    await persistOrClearResult(result);
    return result;
  } catch (err) {
    return buildOfflineFallback(err);
  }
}

// ── Main Entry Point (kept compatible) ────────────────────────────────────────
export async function checkLicense(): Promise<LicenseStatus> {
  const deviceId = await getDeviceId();
  const cached = await getCachedLicense();

  if (cached) {
    if (isCacheFresh(cached)) {
      return cached;
    }
    return refreshLicenseInBackground(deviceId);
  }

  return checkInitialLicense(deviceId);
}

// ── Force re-check (Check Again button on LicenseLock) ────────────────────────
export async function forceRecheck(): Promise<LicenseStatus> {
  const deviceId = await getDeviceId();
  try {
    const result = await checkWithServer(deviceId);
    await persistOrClearResult(result);
    return result;
  } catch (err) {
    return {
      status: "denied",
      type: "denied",
      reason: classifyLicenseError(err),
      checkedAt: Date.now(),
    };
  }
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
      const res = await fetchWithTimeout(REACHABILITY_URL, { method: "HEAD" }, 5000);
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
