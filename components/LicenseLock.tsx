import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { useState } from "react";
import {
    ActivityIndicator,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";

interface Props {
  deviceId: string;
  reason?: string;
  onRetry: () => Promise<void>;
}

export function LicenseLock({ deviceId, reason, onRetry }: Props) {
  const [copied, setCopied] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(deviceId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRetry = async () => {
    setRetrying(true);
    await onRetry();
    setRetrying(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Feather name="lock" size={40} color="#ef4444" />
      </View>

      <Text style={styles.title}>App Not Activated</Text>
      <Text style={styles.message}>
        Please contact Naya Sawera to activate this device.
      </Text>

      {reason ? (
        <View style={styles.reasonBox}>
          <Feather
            name={
              reason === "Device Disabled" || reason === "Trial expired"
                ? "slash"
                : "wifi-off"
            }
            size={14}
            color="#ef4444"
          />
          <Text style={styles.reason}>
            {reason === "Trial expired" ? "Your 10-day trial has expired." : reason}
          </Text>
        </View>
      ) : null}

      <View style={styles.deviceBox}>
        <Text style={styles.deviceLabel}>Your Device ID</Text>
        <Text style={styles.deviceId} selectable>{deviceId}</Text>
        <TouchableOpacity onPress={handleCopy} style={styles.copyBtn} activeOpacity={0.8}>
          <Feather name={copied ? "check" : "copy"} size={14} color={copied ? "#4f7942" : "#9ca3af"} />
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