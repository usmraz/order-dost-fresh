import { Text } from "@/components/ScaledText";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Floating Warm Harvest bottom toast showing "Done — UNDO" for 8 seconds.
 */
export function UndoToast() {
  const { isDark } = useTheme();
  const { toastEntry, undoToast, dismissToast } = useActivityLog();
  const insets = useSafeAreaInsets();

  if (!toastEntry) return null;

  const bottomOffset =
    Math.max(Platform.OS === "web" ? 16 : insets.bottom, 16) + 74;
  const containerBg = isDark ? "#212838" : "#2D163E";
  const borderColor = isDark
    ? "rgba(255, 184, 0, 0.35)"
    : "rgba(245, 201, 40, 0.45)";
  const accentBg = isDark ? "#FFB800" : "#F5C928";
  const accentTextColor = isDark ? "#141B2D" : "#281A30";

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlayWrap, { bottom: bottomOffset }]}
    >
      <View
        style={[
          styles.toastCard,
          {
            backgroundColor: containerBg,
            borderColor,
          },
        ]}
      >
        <View style={styles.leftCol}>
          <Text style={styles.doneLine} numberOfLines={1}>
            Done — {toastEntry.action}
          </Text>
          <Text style={styles.detailLine} numberOfLines={1}>
            {toastEntry.targetLabel}
          </Text>
        </View>

        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            undoToast();
          }}
          style={({ pressed }) => [
            styles.undoBtn,
            {
              backgroundColor: accentBg,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            },
          ]}
        >
          <Feather name="rotate-ccw" size={13} color={accentTextColor} />
          <Text style={[styles.undoBtnText, { color: accentTextColor }]}>
            UNDO
          </Text>
        </Pressable>

        <Pressable
          onPress={dismissToast}
          hitSlop={8}
          style={({ pressed }) => [
            styles.closeBtn,
            { opacity: pressed ? 0.6 : 0.85 },
          ]}
        >
          <Feather name="x" size={16} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: "center",
  },
  toastCard: {
    width: "100%",
    maxWidth: 460,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 10,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  doneLine: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
  },
  detailLine: {
    fontSize: 11.5,
    fontFamily: "Inter_500Medium",
    color: "#CBD5E1",
  },
  undoBtn: {
    height: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 12,
    borderCurve: "continuous",
    paddingHorizontal: 12,
    flexShrink: 0,
  },
  undoBtnText: {
    fontSize: 12.5,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.4,
  },
  closeBtn: {
    padding: 4,
    flexShrink: 0,
  },
});
