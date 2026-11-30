import { OFFLINE_BANNER_TEXT } from "@/utils/license";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

interface Props {
  type: "trial" | "offline";
  daysLeft?: number;
}

export function LicenseBanner({ type, daysLeft }: Props) {
  if (type === "offline") {
    return (
      <View style={[styles.banner, { backgroundColor: "#78350f" }]}>
        <Feather name="wifi-off" size={13} color="#fef3c7" />
        <Text style={styles.text}>{OFFLINE_BANNER_TEXT}</Text>
      </View>
    );
  }

  const safeDays = daysLeft ?? 0;
  const isUrgent = safeDays <= 3;

  return (
    <View style={[styles.banner, { backgroundColor: isUrgent ? "#7f1d1d" : "#78350f" }]}>
      <Feather name="clock" size={13} color="#fef3c7" />
      <Text style={styles.text}>
        {isUrgent
          ? `Trial expires in ${safeDays} day${safeDays === 1 ? "" : "s"} — Contact Naya Sawera to activate`
          : `Trial mode — ${safeDays} days remaining`}
      </Text>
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
