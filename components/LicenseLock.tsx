import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import type { LicenseCode } from "@/utils/license";

interface Props {
  deviceId: string;
  code?: LicenseCode;
  reason?: string;
  errorDetail?: string;
  onRetry: () => Promise<void>;
}

function getLockDisplay(
  code?: LicenseCode,
  reason?: string
): {
  title: string;
  message: string;
  icon: "lock" | "clock" | "slash" | "wifi-off" | "alert-triangle";
  badgeText: string;
} {
  switch (code) {
    case "trial_expired":
      return {
        title: "Trial Expired",
        message: "Your 5-day trial has ended. Contact Naya Sawera to activate this device.",
        icon: "clock",
        badgeText: reason || "Your 5-day trial has expired",
      };
    case "license_expired":
      return {
        title: "License Expired",
        message: "Your license has expired. Please contact Naya Sawera to renew.",
        icon: "clock",
        badgeText: reason || "Your license has expired",
      };
    case "device_disabled":
      return {
        title: "Device Disabled",
        message: "This device has been disabled. Please contact Naya Sawera for assistance.",
        icon: "slash",
        badgeText: reason || "Device Disabled",
      };
    case "grace_exhausted":
      return {
        title: "Verification Required",
        message:
          "Your license has not been verified online for 7 days. Connect to the internet and tap Check Again.",
        icon: "wifi-off",
        badgeText: reason || "Offline grace period ended",
      };
    case "clock_tampered":
      return {
        title: "Check Date & Time",
        message:
          "Device date/time appears incorrect. Restore automatic date & time or connect to verify.",
        icon: "alert-triangle",
        badgeText: reason || "Clock verification required",
      };
    case "verification_failed":
    case "invalid_record":
    default:
      return {
        title: "App Not Activated",
        message:
          "Connect to the internet and tap Check Again, or contact Naya Sawera to activate this device.",
        icon: "wifi-off",
        badgeText: reason || "Could not verify license",
      };
  }
}

export function LicenseLock({ deviceId, code, reason, errorDetail, onRetry }: Props) {
  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const display = getLockDisplay(code, reason);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(deviceId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Feather name="lock" size={40} color="#ef4444" />
      </View>

      <Text style={styles.title}>{display.title}</Text>
      <Text style={styles.message}>{display.message}</Text>

      <View style={styles.reasonBox}>
        <Feather name={display.icon} size={14} color="#ef4444" />
        <Text style={styles.reason}>{display.badgeText}</Text>
      </View>

      {errorDetail && errorDetail !== display.badgeText ? (
        <Text style={styles.errorDetail}>Last check: {errorDetail}</Text>
      ) : null}

      <View style={styles.deviceBox}>
        <Text style={styles.deviceLabel}>Your Device ID</Text>
        <Text style={styles.deviceId} selectable>
          {deviceId}
        </Text>
        <TouchableOpacity onPress={handleCopy} style={styles.copyBtn} activeOpacity={0.8}>
          <Feather
            name={copied ? "check" : "copy"}
            size={14}
            color={copied ? "#4f7942" : "#9ca3af"}
          />
          <Text style={[styles.copyText, { color: copied ? "#4f7942" : "#9ca3af" }]}>
            {copied ? "Copied!" : "Copy ID"}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        onPress={handleRetry}
        style={styles.retryBtn}
        activeOpacity={0.8}
        disabled={retrying}
      >
        {retrying ? (
          <ActivityIndicator size="small" color="#fff" />
        ) : (
          <>
            <Feather name="refresh-cw" size={15} color="#fff" />
            <Text style={styles.retryText}>Check Again</Text>
          </>
        )}
      </TouchableOpacity>

      <Text style={styles.contact}>
        WhatsApp / Call: Share your Device ID above with Naya Sawera
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 20,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  title: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    color: "#f1f5f9",
    textAlign: "center",
  },
  message: {
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    color: "#94a3b8",
    textAlign: "center",
    lineHeight: 22,
  },
  reasonBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#ef444418",
    borderWidth: 1,
    borderColor: "#ef444444",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  reason: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#ef4444",
    textAlign: "center",
    flexShrink: 1,
  },
  errorDetail: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#cbd5e1",
    textAlign: "center",
    marginTop: -10,
  },
  deviceBox: {
    backgroundColor: "#1e293b",
    borderRadius: 14,
    padding: 16,
    width: "100%",
    gap: 8,
    alignItems: "center",
    marginTop: 4,
  },
  deviceLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#64748b",
    letterSpacing: 1,
  },
  deviceId: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: "#e2e8f0",
    textAlign: "center",
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  copyText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#3b82f6",
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 4,
    minWidth: 160,
    justifyContent: "center",
  },
  retryText: {
    color: "#fff",
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  contact: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#475569",
    textAlign: "center",
    lineHeight: 18,
  },
});
