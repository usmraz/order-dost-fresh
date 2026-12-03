import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { MonthYearFilterCard } from "@/components/MonthYearFilterCard";
import { PeriodOrdersListCard } from "@/components/PeriodOrdersListCard";
import { SortToggleButton } from "@/components/SortToggleButton";
import { getPeriodOrdersChronological, useSortOrder } from "@/utils/sortPreferences";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { isOrderSuperseded, useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs, REPORT_MONTH_NAMES } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const UNSPECIFIED_ABS_LABEL = "Unspecified ABS Policy";

interface AbsPolicyRow {
  policyKey: string;
  displayLabel: string;
  totalNetValue: number;
  itemCount: number;
}

export default function PurchasesByAbsPolicyScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [sortOrder, toggleSortOrder] = useSortOrder("purchases_by_abs_policy", "desc");

  const reportSummary = useMemo(() => {
    const policyMap = new Map<string, AbsPolicyRow>();
    const includedOrderIds = new Set<string>();
    let totalAbs = 0;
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
        // Exclude historical orders saved prior to per-item attribution
        if (!item.paymentMode || !item.cashType) continue;
        if (item.paymentMode !== "ABS" && item.cashType !== "ABS") continue;

        const rawName =
          typeof item.absPolicyName === "string" ? item.absPolicyName.trim() : "";
        const policyKey = rawName !== "" ? rawName : UNSPECIFIED_ABS_LABEL;
        const displayLabel =
          rawName !== "" ? `ABS - ${rawName}` : UNSPECIFIED_ABS_LABEL;

        const itemAmount = item.finalValue ?? item.netValue;
        const existing = policyMap.get(policyKey);
        if (existing) {
          existing.totalNetValue += itemAmount;
          existing.itemCount += 1;
        } else {
          policyMap.set(policyKey, {
            policyKey,
            displayLabel,
            totalNetValue: itemAmount,
            itemCount: 1,
          });
        }

        totalAbs += itemAmount;
        totalItemCount += 1;
        includedOrderIds.add(order.id);
      }
    }

    const rows = Array.from(policyMap.values()).sort((a, b) => {
      if (a.policyKey === UNSPECIFIED_ABS_LABEL && b.policyKey !== UNSPECIFIED_ABS_LABEL) {
        return 1;
      }
      if (b.policyKey === UNSPECIFIED_ABS_LABEL && a.policyKey !== UNSPECIFIED_ABS_LABEL) {
        return -1;
      }
      if (Math.abs(b.totalNetValue - a.totalNetValue) > 0.01) {
        return b.totalNetValue - a.totalNetValue;
      }
      return a.displayLabel.localeCompare(b.displayLabel);
    });

    return {
      rows,
      totalAbs,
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
          order.items.some(
            (item) =>
              Boolean(item.paymentMode && item.cashType) &&
              (item.paymentMode === "ABS" || item.cashType === "ABS")
          ),
        sortOrder
      ),
    [data.orders, selectedYear, selectedMonth, sortOrder]
  );

  const periodLabel = `${REPORT_MONTH_NAMES[selectedMonth]} ${selectedYear}`;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Purchases by ABS Policy"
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

        {/* Total ABS Hero Card */}
        <View
          style={[
            getPrimaryCtaStyle(false),
            styles.heroCard,
            { height: undefined, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 18 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.heroLabel}>TOTAL ABS ({periodLabel.toUpperCase()})</Text>
            <Text style={styles.heroValue}>{fmtRs(reportSummary.totalAbs)}</Text>
            <Text style={styles.heroMeta}>
              {reportSummary.orderCount} {reportSummary.orderCount === 1 ? "order" : "orders"} ·{" "}
              {reportSummary.totalItemCount}{" "}
              {reportSummary.totalItemCount === 1 ? "item" : "items"}
            </Text>
          </View>
          <View style={styles.heroIconBox}>
            <Feather name="star" size={22} color="#0B1120" />
          </View>
        </View>

        {/* Breakdown Card */}
        <View style={[getCardStyle(isDark, 18), styles.breakdownCard]}>
          <SectionHeader>
            ABS POLICY BREAKDOWN
          </SectionHeader>

          {reportSummary.rows.length === 0 ? (
            <View style={styles.emptyRows}>
              <Text style={[styles.emptyRowsText, { color: colors.mutedForeground }]}>
                No ABS policy purchases recorded for {periodLabel}.
              </Text>
            </View>
          ) : (
            reportSummary.rows.map((row) => {
              const sharePct =
                reportSummary.totalAbs > 0
                  ? (row.totalNetValue / reportSummary.totalAbs) * 100
                  : 0;
              const isUnspecified = row.policyKey === UNSPECIFIED_ABS_LABEL;
              const barColor = isUnspecified ? colors.mutedForeground : colors.primary;

              return (
                <View
                  key={row.policyKey}
                  style={[styles.rowItem, { borderBottomColor: colors.divider }]}
                >
                  <View style={styles.rowTop}>
                    <View style={styles.rowLabelGroup}>
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: isUnspecified ? colors.mutedForeground : colors.accent },
                        ]}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.policyName, { color: colors.foreground }]}
                          numberOfLines={2}
                        >
                          {row.displayLabel}
                        </Text>
                        <Text style={[styles.rowMeta, { color: colors.mutedForeground }]}>
                          {row.itemCount} {row.itemCount === 1 ? "item" : "items"} ·{" "}
                          {sharePct.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.rowAmount, { color: colors.foreground }]}>
                      {fmtRs(row.totalNetValue)}
                    </Text>
                  </View>

                  <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: barColor,
                          width: `${Math.min(100, Math.max(0, sharePct))}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}

          <View style={[styles.totalFooterRow, { borderTopColor: colors.divider }]}>
            <Text style={[styles.totalFooterLabel, { color: colors.titleText }]}>
              Total ABS
            </Text>
            <Text style={[styles.totalFooterVal, { color: colors.success }]}>
              {fmtRs(reportSummary.totalAbs)}
            </Text>
          </View>
        </View>

        {reportSummary.totalItemCount === 0 && (
          <View style={[getCardStyle(isDark, 16), styles.noteCard]}>
            <Feather name="info" size={16} color={colors.mutedForeground} />
            <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
              Only ABS items from orders saved with per-item attribution are included.
              Historical orders saved prior to per-item ABS attribution are excluded.
            </Text>
          </View>
        )}

        <PeriodOrdersListCard
          title={`ABS ORDERS IN ${periodLabel.toUpperCase()}`}
          orders={periodOrders}
          headerRight={
            <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
          }
          emptyText={`No ABS orders recorded in ${periodLabel}.`}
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
  emptyRows: {
    paddingVertical: 12,
    alignItems: "center",
  },
  emptyRowsText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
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
  policyName: {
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
  totalFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 2,
  },
  totalFooterLabel: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  totalFooterVal: {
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
