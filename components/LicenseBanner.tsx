import { OFFLINE_BANNER_TEXT } from "@/utils/license";
import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ScaledText";

interface Props {
  type: "trial" | "offline";
  daysLeft?: number;
  graceDaysLeft?: number;
  onCheckAgain?: () => Promise<{ errorDetail?: string } | null | undefined>;
}

export function LicenseBanner({ type, daysLeft, graceDaysLeft, onCheckAgain }: Props) {
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");

  const handleCheckAgain = async () => {
    if (!onCheckAgain || checking) return;
    setChecking(true);
    setCheckMessage("");
    try {
      const result = await onCheckAgain();
      if (result?.errorDetail) {
        setCheckMessage("Could not verify. Check your internet and try again.");
      } else if (result) {
        setCheckMessage("Licence checked.");
      }
    } catch {
      setCheckMessage("Could not verify. Check your internet and try again.");
    } finally {
      setChecking(false);
    }
  };
  if (type === "offline") {
    const message =
      graceDaysLeft !== undefined
        ? `Offline grace (${graceDaysLeft} day${graceDaysLeft === 1 ? "" : "s"} left) — Connect to verify license`
        : OFFLINE_BANNER_TEXT;
    return (
      <View style={[styles.banner, { backgroundColor: "#78350f", paddingTop: 7 + insets.top }]}>
        <Feather name="wifi-off" size={13} color="#fef3c7" />
        <Text style={styles.text}>{message}</Text>
      </View>
    );
  }

  const safeDays = daysLeft ?? 0;
  const isUrgent = safeDays <= 2;

  let trialText: string;
  if (safeDays === 0) {
    trialText = "Trial expires today — Contact Naya Sawera to activate";
  } else if (isUrgent) {
    trialText = `Trial expires in ${safeDays} day${safeDays === 1 ? "" : "s"} — Contact Naya Sawera to activate`;
  } else {
    trialText = `Trial mode — ${safeDays} days remaining`;
  }

  return (
    <View style={[styles.banner, { backgroundColor: isUrgent ? "#7f1d1d" : "#78350f", paddingTop: 7 + insets.top }]}>
      <Feather name="clock" size={13} color="#fef3c7" />
      <Text style={styles.text}>{trialText}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Check licence again"
        disabled={!onCheckAgain || checking}
        onPress={handleCheckAgain}
        style={styles.checkButton}
      >
        {checking ? (
          <ActivityIndicator size="small" color="#fef3c7" />
        ) : (
          <Text style={styles.checkButtonText}>Check Again</Text>
        )}
      </Pressable>
      {checkMessage ? <Text style={styles.feedback}>{checkMessage}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  text: {
    color: "#fef3c7",
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    flexShrink: 1,
  },
  checkButton: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#fef3c7",
  },
  checkButtonText: {
    color: "#fef3c7",
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  feedback: {
    position: "absolute",
    right: 8,
    top: 30,
    color: "#fef3c7",
    fontSize: 10,
  },
});
