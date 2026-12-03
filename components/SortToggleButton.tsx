import { Text } from "@/components/ScaledText";
import { useTheme } from "@/context/ThemeContext";
import { SortDirection } from "@/utils/sortPreferences";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, StyleSheet } from "react-native";

interface SortToggleButtonProps {
  sortOrder: SortDirection;
  onToggle: () => void;
  labelOverride?: string;
}

/**
 * Compact Warm Harvest pill button that toggles list sort order cleanly without clipping.
 */
export function SortToggleButton({
  sortOrder,
  onToggle,
  labelOverride,
}: SortToggleButtonProps) {
  const { isDark } = useTheme();
  const bg = isDark ? "#2B384E" : "#FFF1E5";
  const textColor = isDark ? "#FFB800" : "#C2410C";
  const borderColor = isDark ? "rgba(255, 184, 0, 0.28)" : "rgba(194, 65, 12, 0.18)";
  const label = labelOverride ?? (sortOrder === "desc" ? "Latest" : "Oldest");

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync();
        onToggle();
      }}
      accessibilityRole="button"
      accessibilityLabel={`Reorder list: ${label}`}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: bg,
          borderColor,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      <MaterialIcons name="swap-vert" size={14} color={textColor} />
      <Text style={[styles.label, { color: textColor }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 32,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  label: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
});
