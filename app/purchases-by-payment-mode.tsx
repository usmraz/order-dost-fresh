import {
 MonthYearFilterCard } from "@/components/MonthYearFilterCard";
import { isOrderSuperseded,
 useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs,
 REPORT_MONTH_NAMES } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type PaymentModeBucket = "Cash" | "ABS" | "Credit" | "BG";

const PAYMENT_MODE_BUCKETS: {
  key: PaymentModeBucket;
  label: string;
  accentColor: string;
}[] = [
  { key: "Cash", label: "Cash", accentColor: "#7A2B83" },
  { key: "ABS", label: "ABS", accentColor: "#b8860b" },
  { key: "Credit", label: "Credit", accentColor: "#C2185B" },
  { key: "BG", label: "BG", accentColor: "#1976D2" },
];

export default function PurchasesByPaymentModeScreen() {
  const { colors } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());

  const reportSummary = useMemo(() => {
    const totals: Record<PaymentModeBucket, number> = {
      Cash: 0,
      ABS: 0,
      Credit: 0,
      BG: 0,
    };
    const itemCounts: Record<PaymentModeBucket, number> = {
      Cash: 0,
      ABS: 0,
      Credit: 0,
      BG: 0,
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
        if (!item.paymentMode || !item.cashType) continue;

        const bucketKey: PaymentModeBucket =
          item.paymentMode === "Cash" && item.cashType === "ABS"
            ? "ABS"
            : item.paymentMode;

        totals[bucketKey] += item.netValue;
        itemCounts[bucketKey] += 1;
        totalItemCount += 1;
        includedOrderIds.add(order.id);
      }
    }

    const grandTotal =
      totals.Cash + totals.ABS + totals.Credit + totals.BG;

    return {
      totals,
      itemCounts,
      grandTotal,
      totalItemCount,
      orderCount: includedOrderIds.size,
    };
  }, [data.orders, selectedYear, selectedMonth]);

  const periodLabel = `${REPORT_MONTH_NAMES[selectedMonth]} ${selectedYear}`;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Purchases by Payment Mode</Text>
            <Text style={styles.headerSub}>{periodLabel}</Text>
          </View>
        </View>
      </View>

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
        <View style={[styles.heroCard, { backgroundColor: "#7A2B83" }]}>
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
            <Feather name="credit-card" size={22} color="#F9E219" />
          </View>
        </View>

        {/* Breakdown Card */}
        <View
          style={[
            styles.breakdownCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            PAYMENT MODE BREAKDOWN
          </Text>

          {PAYMENT_MODE_BUCKETS.map((bucket) => {
            const amount = reportSummary.totals[bucket.key];
            const count = reportSummary.itemCounts[bucket.key];
            const sharePct =
              reportSummary.grandTotal > 0
                ? (amount / reportSummary.grandTotal) * 100
                : 0;

            return (
              <View
                key={bucket.key}
                style={[styles.rowItem, { borderBottomColor: colors.border }]}
              >
                <View style={styles.rowTop}>
                  <View style={styles.rowLabelGroup}>
                    <View
                      style={[
                        styles.rowBadge,
                        { backgroundColor: bucket.accentColor },
                      ]}
                    >
                      <Text style={styles.rowBadgeText}>{bucket.label}</Text>
                    </View>
                    <Text style={[styles.rowMeta, { color: colors.mutedForeground }]}>
                      {count} {count === 1 ? "item" : "items"} ({sharePct.toFixed(1)}%)
                    </Text>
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
                        backgroundColor: bucket.accentColor,
                        width: `${Math.min(100, Math.max(0, sharePct))}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}

          <View style={[styles.grandTotalRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.grandTotalLabel, { color: colors.foreground }]}>
              Grand Total
            </Text>
            <Text style={[styles.grandTotalVal, { color: "#4f7942" }]}>
              {fmtRs(reportSummary.grandTotal)}
            </Text>
          </View>
        </View>

        {reportSummary.totalItemCount === 0 && (
          <View
            style={[
              styles.noteCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Feather name="info" size={16} color={colors.mutedForeground} />
            <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
              No purchases with per-item attribution recorded in {periodLabel}. Historical
              orders saved before per-item tracking are excluded.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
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
    color: "#FFFFFFCC",
    letterSpacing: 0.8,
  },
  heroValue: {
    fontSize: 24,
    fontFamily: "Inter_700Bold",
    color: "#F9E219",
    marginTop: 2,
  },
  heroMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFFCC",
    marginTop: 3,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#FFFFFF1E",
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
    gap: 8,
    flex: 1,
  },
  rowBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 6,
  },
  rowBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  rowMeta: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  rowAmount: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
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
