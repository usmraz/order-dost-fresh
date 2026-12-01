import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ScaledText";
import { Category, CATEGORY_COLORS, CATEGORY_COLORS_DARK } from "@/constants/defaultData";
import { useTheme } from "@/context/ThemeContext";

interface Props {
  category: Category;
  size?: "sm" | "md";
}

export function CategoryBadge({ category, size = "sm" }: Props) {
  const { isDark } = useTheme();
  const palette = isDark ? CATEGORY_COLORS_DARK : CATEGORY_COLORS;
  const c = palette[category] ?? { bg: "#eee", text: "#333", dot: "#888" };

  return (
    <View style={[styles.badge, { backgroundColor: c.bg }, size === "md" && styles.badgeMd]}>
      <View style={[styles.dot, { backgroundColor: c.dot }]} />
      <Text style={[styles.label, { color: c.text }, size === "md" && styles.labelMd]} numberOfLines={1}>
        {category}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 100,
    paddingHorizontal: 8,
    paddingVertical: 3,
    gap: 4,
    alignSelf: "flex-start",
  },
  badgeMd: { paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 11, fontFamily: "Inter_500Medium", letterSpacing: 0.2 },
  labelMd: { fontSize: 13 },
});
