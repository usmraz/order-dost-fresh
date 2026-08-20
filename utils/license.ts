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
async function getCached(): Promise<LicenseStatus | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached: LicenseStatus = JSON.parse(raw);
    const age = Date.now() - cached.checkedAt;
    if (age < CACHE_TTL_MS) return cached;
    return null; // expired cache
  } catch {
    return null;
  }
}

async function setCache(status: LicenseStatus) {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(status));
  } catch {}
}

// ── API Check ─────────────────────────────────────────────────────────────────
async function checkWithServer(deviceId: string): Promise<LicenseStatus> {
  const response = await fetch(SCRIPT_URL, {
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

// ── Main Entry Point ──────────────────────────────────────────────────────────
export async function checkLicense(): Promise<LicenseStatus> {
  const deviceId = await getDeviceId();

  // Always try the server first
  try {
    const result = await checkWithServer(deviceId);
    await setCache(result);
    return result;
  } catch {
    // Server unreachable — fall back to cache
    const cached = await getCached();
    if (cached) {
      return { ...cached, type: cached.type === "denied" ? "denied" : "offline" };
    }

    // No cache at all — first launch with no internet
    return {
      status: "approved",
      type: "offline",
      checkedAt: Date.now(),
    };
  }
}

// ── Force re-check (clears cache) ────────────────────────────────────────────
export async function forceRecheck(): Promise<LicenseStatus> {
  await AsyncStorage.removeItem(CACHE_KEY);
  return checkLicense();
}