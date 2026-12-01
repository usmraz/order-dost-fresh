import { OFFLINE_BANNER_TEXT } from "@/utils/license";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ScaledText";

interface Props {
  type: "trial" | "offline";
  daysLeft?: number;
  graceDaysLeft?: number;
}

export function LicenseBanner({ type, daysLeft, graceDaysLeft }: Props) {
  if (type === "offline") {
    const message =
      graceDaysLeft !== undefined
        ? `Offline grace (${graceDaysLeft} day${graceDaysLeft === 1 ? "" : "s"} left) — Connect to verify license`
        : OFFLINE_BANNER_TEXT;
    return (
      <View style={[styles.banner, { backgroundColor: "#78350f" }]}>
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
    <View style={[styles.banner, { backgroundColor: isUrgent ? "#7f1d1d" : "#78350f" }]}>
      <Feather name="clock" size={13} color="#fef3c7" />
      <Text style={styles.text}>{trialText}</Text>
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
});
