import { AdminContactCard } from "@/components/AdminContactCard";
import { Text } from "@/components/ScaledText";
import type { LicenseCode } from "@/utils/license";
import { exportStoredDataBackup } from "@/utils/lockedBackup";
import { formatDateTime } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";

interface Props {
  deviceId: string;
  code?: LicenseCode;
  reason?: string;
  errorDetail?: string;
  verifiedAtMs?: number;
  graceDaysLeft?: number;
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

export function LicenseLock({
  deviceId,
  code,
  reason,
  errorDetail,
  verifiedAtMs,
  graceDaysLeft,
  onRetry,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");

  const display = getLockDisplay(code, reason);

  const handleCopy = async () => {
    Haptics.selectionAsync();
    await Clipboard.setStringAsync(deviceId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRetry = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };

  const handleBackupData = async () => {
    if (backingUp) return;
    Haptics.selectionAsync();
    setBackingUp(true);
    setBackupMessage("");
    try {
      const result = await exportStoredDataBackup();
      setBackupMessage(result.message);
    } catch {
      setBackupMessage("Could not create backup. Please try again.");
    } finally {
      setBackingUp(false);
    }
  };

  const lastVerifiedText =
    typeof verifiedAtMs === "number"
      ? formatDateTime(new Date(verifiedAtMs).toISOString())
      : "Not verified online yet";

  const graceLeftText =
    code === "grace_exhausted"
      ? "0 days remaining (Expired)"
      : typeof graceDaysLeft === "number"
        ? `${graceDaysLeft} day${graceDaysLeft === 1 ? "" : "s"} remaining`
        : null;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.iconCircle}>
        <Feather name="lock" size={38} color="#ef4444" />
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

      {/* License Verification Meta (Last Verified + Offline Grace Left) */}
      <View style={styles.metaCard}>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Last Verified Online</Text>
          <Text style={styles.metaValue}>{lastVerifiedText}</Text>
        </View>
        {graceLeftText !== null ? (
          <View style={[styles.metaRow, styles.metaRowBorder]}>
            <Text style={styles.metaLabel}>Offline Grace Left</Text>
            <Text style={[styles.metaValue, { color: "#FFB800" }]}>
              {graceLeftText}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Device ID + Copy */}
      <View style={styles.deviceBox}>
        <Text style={styles.deviceLabel}>YOUR DEVICE ID</Text>
        <Text style={styles.deviceId} selectable>
          {deviceId}
        </Text>
        <TouchableOpacity onPress={handleCopy} style={styles.copyBtn} activeOpacity={0.8}>
          <Feather
            name={copied ? "check" : "copy"}
            size={14}
            color={copied ? "#10B981" : "#94A3B8"}
          />
          <Text style={[styles.copyText, { color: copied ? "#10B981" : "#E2E8F0" }]}>
            {copied ? "Copied!" : "Copy ID"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Primary Check Again + Backup Actions */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={handleRetry}
          style={styles.retryBtn}
          activeOpacity={0.85}
          disabled={retrying}
        >
          {retrying ? (
            <ActivityIndicator size="small" color="#0B1120" />
          ) : (
            <>
              <Feather name="refresh-cw" size={15} color="#0B1120" />
              <Text style={styles.retryText}>Check Again</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleBackupData}
          style={styles.backupBtn}
          activeOpacity={0.85}
          disabled={backingUp}
        >
          {backingUp ? (
            <ActivityIndicator size="small" color="#E2E8F0" />
          ) : (
            <>
              <Feather name="download" size={15} color="#E2E8F0" />
              <Text style={styles.backupText}>Backup Data</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {backupMessage ? <Text style={styles.backupNote}>{backupMessage}</Text> : null}

      {/* Admin Contact Card */}
      <AdminContactCard deviceId={deviceId} isDark />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: "#101522",
  },
  container: {
    flexGrow: 1,
    backgroundColor: "#101522",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 28,
    gap: 14,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: "#212838",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 23,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#94A3B8",
    textAlign: "center",
    lineHeight: 20,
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
    width: "100%",
  },
  reason: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#F87171",
    textAlign: "center",
    flexShrink: 1,
  },
  errorDetail: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#cbd5e1",
    textAlign: "center",
    marginTop: -6,
  },
  metaCard: {
    width: "100%",
    backgroundColor: "#212838",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    gap: 8,
  },
  metaRowBorder: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  metaLabel: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "#94A3B8",
  },
  metaValue: {
    fontSize: 12.5,
    fontFamily: "Inter_700Bold",
    color: "#E2E8F0",
    fontVariant: ["tabular-nums"],
  },
  deviceBox: {
    backgroundColor: "#212838",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 14,
    padding: 14,
    width: "100%",
    gap: 6,
    alignItems: "center",
  },
  deviceLabel: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
    color: "#94A3B8",
    letterSpacing: 1,
  },
  deviceId: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 2,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  copyText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  retryBtn: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FF7A00",
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  retryText: {
    color: "#0B1120",
    fontSize: 14.5,
    fontFamily: "Inter_700Bold",
  },
  backupBtn: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#252D3F",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  backupText: {
    color: "#E2E8F0",
    fontSize: 14.5,
    fontFamily: "Inter_700Bold",
  },
  backupNote: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "#10B981",
    textAlign: "center",
  },
});
