import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Href, router } from "expo-router";
import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface ReportMenuEntry {
  icon: React.ComponentProps<typeof Feather>["name"];
  label: string;
  subtitle: string;
  route: string;
}

const ALL_REPORTS_ITEMS: ReportMenuEntry[] = [
  {
    icon: "clock",
    label: "Credit Ledger",
    subtitle: "90-day credit payables, due dates & mark paid",
    route: "/credit-ledger",
  },
  {
    icon: "trending-up",
    label: "Total Purchases Report",
    subtitle: "Date, mode, ABS & credit due status",
    route: "/total-purchases-report",
  },
  {
    icon: "award",
    label: "Target vs Achievement Report",
    subtitle: "Month-wise target vs actual purchases",
    route: "/target-achievement-report",
  },
  {
    icon: "credit-card",
    label: "Purchases by Payment Mode",
    subtitle: "Monthly net totals by Cash, ABS, Credit & BG",
    route: "/purchases-by-payment-mode",
  },
  {
    icon: "layers",
    label: "Purchases by Category",
    subtitle: "Monthly net totals by product category",
    route: "/purchases-by-category",
  },
  {
    icon: "star",
    label: "Purchases by ABS Policy",
    subtitle: "Monthly net totals grouped by ABS policy",
    route: "/purchases-by-abs-policy",
  },
  {
    icon: "file-text",
    label: "Order Report",
    subtitle: "Orders table, details & A4 PDF export",
    route: "/order-report",
  },
  {
    icon: "percent",
    label: "Sales Tax Report",
    subtitle: "Month-wise Sales Tax, Further Tax & WHT breakdown",
    route: "/sales-tax-report",
  },
];

export default function AllReportsScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const iconBg = isDark ? colors.surfaceInner : colors.pillBg;
  const iconColor = isDark ? "#FFB800" : colors.primary;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="All Reports"
        subtitle="Purchase, target & credit analytics"
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[getCardStyle(isDark, 18), styles.sectionCard]}>
          <SectionHeader>REPORTS</SectionHeader>
          {ALL_REPORTS_ITEMS.map((item, idx) => {
            const isLast = idx === ALL_REPORTS_ITEMS.length - 1;
            return (
              <Pressable
                key={item.route}
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push(item.route as Href);
                }}
                style={({ pressed }) => [
                  styles.menuRow,
                  !isLast && { borderBottomWidth: 1, borderBottomColor: colors.divider },
                  {
                    opacity: pressed ? 0.88 : 1,
                    transform: [{ scale: pressed ? 0.99 : 1 }],
                  },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
                  <Feather name={item.icon} size={18} color={iconColor} />
                </View>
                <View style={styles.textCol}>
                  <Text style={[styles.menuLabel, { color: colors.titleText }]}>
                    {item.label}
                  </Text>
                  <Text style={[styles.menuSub, { color: colors.mutedForeground }]}>
                    {item.subtitle}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  sectionCard: {
    padding: 16,
    gap: 4,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  menuLabel: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  menuSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 16,
  },
});
