import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Application from "expo-application";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

const SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbxV0qoF0_zIAoSBSP6UGpUv8IxEneBW38cbxElHHqNK3YXddNGiDXaTekeq1xZmuaqByw/exec";
const SECRET_TOKEN = "orderdost@TOK";

const CACHE_KEY = "orderdost_license_cache";
const DEVICE_ID_KEY = "orderdost_device_id";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REQUEST_TIMEOUT_MS = 3000; // 3 seconds

export const NO_INTERNET_REASON = "No internet - Please connect and tap Check Again";

export type LicenseType = "active" | "trial" | "denied" | "offline";

export interface LicenseStatus {
  status: "approved" | "denied";
  type: LicenseType;
  daysLeft?: number;
  franchiseeName?: string;
  reason?: string;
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

// ── API Check (with 3-second timeout) ─────────────────────────────────────────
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

async function checkWithServer(deviceId: string): Promise<LicenseStatus> {
  const response = await fetchWithTimeout(SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ deviceId, token: SECRET_TOKEN }),
  });

  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const data = await response.json();

  return {
    status: data.status,
    type: data.type ?? (data.status === "denied" ? "denied" : "active"),
    daysLeft: data.daysLeft,
    franchiseeName: data.franchiseeName,
    reason: data.reason,
    checkedAt: Date.now(),
  };
}

// ── Initial Check (first install when no cache exists) ────────────────────────
export async function checkInitialLicense(deviceId: string): Promise<LicenseStatus> {
  try {
    const result = await checkWithServer(deviceId);
    await setCache(result);
    return result;
  } catch {
    return {
      status: "denied",
      type: "denied",
      reason: NO_INTERNET_REASON,
      checkedAt: Date.now(),
    };
  }
}

// ── Background Refresh (only when cache >= 24h old) ───────────────────────────
export async function refreshLicenseInBackground(
  deviceId: string
): Promise<LicenseStatus | null> {
  try {
    const result = await checkWithServer(deviceId);
    await setCache(result);
    return result;
  } catch {
    // Keep existing cached license; will retry on next app open
    return null;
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
    const fresh = await refreshLicenseInBackground(deviceId);
    return fresh ?? { ...cached, type: cached.status === "denied" ? "denied" : "offline" };
  }

  return checkInitialLicense(deviceId);
}

// ── Force re-check (Check Again button on LicenseLock) ────────────────────────
export async function forceRecheck(): Promise<LicenseStatus> {
  const deviceId = await getDeviceId();
  try {
    const result = await checkWithServer(deviceId);
    await setCache(result);
    return result;
  } catch {
    return {
      status: "denied",
      type: "denied",
      reason: NO_INTERNET_REASON,
      checkedAt: Date.now(),
    };
  }
}