import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { MonthYearFilterCard } from "@/components/MonthYearFilterCard";
import { PeriodOrdersListCard } from "@/components/PeriodOrdersListCard";
import { SortToggleButton } from "@/components/SortToggleButton";
import { getPeriodOrdersChronological, useSortOrder } from "@/utils/sortPreferences";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { CATEGORIES, Category } from "@/constants/defaultData";
import { isOrderSuperseded, useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs, REPORT_MONTH_NAMES } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const CATEGORY_COLORS: Record<Category, string> = {
  Star: "#3B5BFF",
  Core: "#10B981",
  "Strategic Growth Drivers": "#F59E0B",
  "Non-Strategic": "#94A3B8",
  Complementary: "#29B6F6",
  Commodity: "#EC4899",
};

export default function PurchasesByCategoryScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [sortOrder, toggleSortOrder] = useSortOrder("purchases_by_category", "desc");

  const reportSummary = useMemo(() => {
    const totals: Record<Category, number> = {
      Star: 0,
      Core: 0,
      "Strategic Growth Drivers": 0,
      "Non-Strategic": 0,
      Complementary: 0,
      Commodity: 0,
    };
    const itemCounts: Record<Category, number> = {
      Star: 0,
      Core: 0,
      "Strategic Growth Drivers": 0,
      "Non-Strategic": 0,
      Complementary: 0,
      Commodity: 0,
    };
    const includedOrderIds = new Set<string>();
    let totalItemCount = 0;

    for (const order of data.orders) {
      if (isOrderSuperseded(order, data.orders)) continue;
      const orderDate = new Date(order.date);
      if (isNaN(orderDate.getTime())) continue;
      if (
        orderDate.getFullYear() !== selectedYear ||
        orderDate.getMonth() !== selectedMonth
      ) {
        continue;
      }

      for (const item of order.items) {
        if (!item.category || !(item.category in totals)) continue;

        totals[item.category] += item.finalValue ?? item.netValue;
        itemCounts[item.category] += 1;
        totalItemCount += 1;
        includedOrderIds.add(order.id);
      }
    }

    const grandTotal = CATEGORIES.reduce((sum, cat) => sum + totals[cat], 0);

    return {
      totals,
      itemCounts,
      grandTotal,
      totalItemCount,
      orderCount: includedOrderIds.size,
    };
  }, [data.orders, selectedYear, selectedMonth]);

  const periodOrders = useMemo(
    () =>
      getPeriodOrdersChronological(
        data.orders,
        selectedYear,
        selectedMonth,
        (order) =>
          !isOrderSuperseded(order, data.orders) &&
          order.items.some((item) => Boolean(item.category)),
        sortOrder
      ),
    [data.orders, selectedYear, selectedMonth, sortOrder]
  );

  const periodLabel = `${REPORT_MONTH_NAMES[selectedMonth]} ${selectedYear}`;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Purchases by Category"
        subtitle={periodLabel}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <MonthYearFilterCard
          selectedMonth={selectedMonth}
          selectedYear={selectedYear}
          onSelectMonth={setSelectedMonth}
          onSelectYear={setSelectedYear}
        />

        {/* Grand Total Hero Card */}
        <View
          style={[
            getPrimaryCtaStyle(false),
            styles.heroCard,
            { height: undefined, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 18 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>GRAND TOTAL ({periodLabel.toUpperCase()})</Text>
            <Text style={styles.heroValue}>{fmtRs(reportSummary.grandTotal)}</Text>
            <Text style={styles.heroMeta}>
              {reportSummary.orderCount} {reportSummary.orderCount === 1 ? "order" : "orders"} ·{" "}
              {reportSummary.totalItemCount}{" "}
              {reportSummary.totalItemCount === 1 ? "item" : "items"}
            </Text>
          </View>
          <View style={styles.heroIconBox}>
            <Feather name="layers" size={22} color="#0B1120" />
          </View>
        </View>

        {/* Breakdown Card */}
        <View style={[getCardStyle(isDark, 18), styles.breakdownCard]}>
          <SectionHeader>
            CATEGORY BREAKDOWN
          </SectionHeader>

          {CATEGORIES.map((category) => {
            const amount = reportSummary.totals[category];
            const count = reportSummary.itemCounts[category];
            const sharePct =
              reportSummary.grandTotal > 0
                ? (amount / reportSummary.grandTotal) * 100
                : 0;
            const accentColor = CATEGORY_COLORS[category];

            return (
              <View
                key={category}
                style={[styles.rowItem, { borderBottomColor: colors.border }]}
              >
                <View style={styles.rowTop}>
                  <View style={styles.rowLabelGroup}>
                    <View style={[styles.dot, { backgroundColor: accentColor }]} />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[styles.categoryName, { color: colors.foreground }]}
                        numberOfLines={1}
                      >
                        {category}
                      </Text>
                      <Text style={[styles.rowMeta, { color: colors.mutedForeground }]}>
                        {count} {count === 1 ? "item" : "items"} · {sharePct.toFixed(1)}%
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.rowAmount, { color: colors.foreground }]}>
                    {fmtRs(amount)}
                  </Text>
                </View>

                <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: accentColor,
                        width: `${Math.min(100, Math.max(0, sharePct))}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}

          <View style={[styles.grandTotalRow, { borderTopColor: colors.divider }]}>
            <Text style={[styles.grandTotalLabel, { color: colors.titleText }]}>
              Grand Total
            </Text>
            <Text style={[styles.grandTotalVal, { color: colors.success }]}>
              {fmtRs(reportSummary.grandTotal)}
            </Text>
          </View>
        </View>

        {reportSummary.totalItemCount === 0 && (
          <View style={[getCardStyle(isDark, 16), styles.noteCard]}>
            <Feather name="info" size={16} color={colors.mutedForeground} />
            <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
              No purchases with stored item category recorded in {periodLabel}. Historical
              orders saved before per-item attribution are excluded.
            </Text>
          </View>
        )}

        <PeriodOrdersListCard
          title={`ORDERS IN ${periodLabel.toUpperCase()}`}
          orders={periodOrders}
          headerRight={
            <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
          }
        />
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 14, paddingBottom: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 19, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", color: "#FFFFFFBB", marginTop: 1 },
  scrollContent: { padding: 14, gap: 12 },
  heroCard: {
    borderRadius: 14,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroLabel: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    color: "rgba(11, 17, 32, 0.78)",
    letterSpacing: 0.8,
  },
  heroValue: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    color: "#0B1120",
    marginTop: 2,
  },
  heroMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "rgba(11, 17, 32, 0.78)",
    marginTop: 3,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(11, 17, 32, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  breakdownCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
  },
  rowItem: {
    gap: 7,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  rowLabelGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    flex: 1,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    flexShrink: 0,
  },
  categoryName: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  rowMeta: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    marginTop: 1,
  },
  rowAmount: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    flexShrink: 0,
  },
  progressTrack: {
    height: 6,
    borderRadius: 100,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 100,
  },
  grandTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 2,
  },
  grandTotalLabel: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  grandTotalVal: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
  },
  noteCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
});
