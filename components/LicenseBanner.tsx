import { Text } from "@/components/ScaledText";
import { OFFLINE_BANNER_TEXT } from "@/utils/license";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, usePathname } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Props {
  type: "trial" | "offline";
  daysLeft?: number;
  graceDaysLeft?: number;
  onCheckAgain?: () => Promise<{ errorDetail?: string } | null | undefined>;
}

export function LicenseBanner({ type, daysLeft, graceDaysLeft, onCheckAgain }: Props) {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const [checking, setChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");

  const handleOpenActivationStatus = () => {
    Haptics.selectionAsync();
    if (pathname !== "/activation-status") {
      router.push("/activation-status");
    }
  };

  const handleCheckAgain = async (e?: { stopPropagation?: () => void }) => {
    e?.stopPropagation?.();
    if (!onCheckAgain || checking) return;
    Haptics.selectionAsync();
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
      <Pressable
        onPress={handleOpenActivationStatus}
        accessibilityRole="button"
        accessibilityLabel={`${message} Tap to view activation status`}
        style={({ pressed }) => [
          styles.banner,
          {
            backgroundColor: "#78350f",
            paddingTop: 7 + insets.top,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          },
        ]}
      >
        <Feather name="wifi-off" size={13} color="#fef3c7" />
        <Text style={styles.text} numberOfLines={2}>
          {message}
        </Text>
        <View style={styles.hintWrap}>
          <Text style={styles.hintText} numberOfLines={1}>
            Tap to view
          </Text>
          <Feather name="chevron-right" size={14} color="#fef3c7" />
        </View>
      </Pressable>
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
    <Pressable
      onPress={handleOpenActivationStatus}
      accessibilityRole="button"
      accessibilityLabel={`${trialText} Tap to view activation status`}
      style={({ pressed }) => [
        styles.banner,
        {
          backgroundColor: isUrgent ? "#7f1d1d" : "#78350f",
          paddingTop: 7 + insets.top,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <Feather name="clock" size={13} color="#fef3c7" />
      <Text style={styles.text} numberOfLines={2}>
        {trialText}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Check licence again"
        disabled={!onCheckAgain || checking}
        onPress={handleCheckAgain}
        style={({ pressed }) => [
          styles.checkButton,
          { opacity: pressed ? 0.75 : 1 },
        ]}
      >
        {checking ? (
          <ActivityIndicator size="small" color="#fef3c7" />
        ) : (
          <Text style={styles.checkButtonText} numberOfLines={1}>
            Check Again
          </Text>
        )}
      </Pressable>
      <View style={styles.hintWrap}>
        <Text style={styles.hintText} numberOfLines={1}>
          Tap to view
        </Text>
        <Feather name="chevron-right" size={14} color="#fef3c7" />
      </View>
      {checkMessage ? <Text style={styles.feedback}>{checkMessage}</Text> : null}
    </Pressable>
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
    flex: 1,
    minWidth: 0,
  },
  checkButton: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#fef3c7",
    flexShrink: 0,
  },
  checkButtonText: {
    color: "#fef3c7",
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  hintWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    flexShrink: 0,
  },
  hintText: {
    color: "#fde68a",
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
