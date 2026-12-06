import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { MonthYearFilterCard } from "@/components/MonthYearFilterCard";
import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs, REPORT_MONTH_NAMES } from "@/utils/orderReport";
import { buildSalesTaxReport } from "@/utils/salesTaxReport";
import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function SalesTaxReportScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());

  const report = useMemo(
    () =>
      buildSalesTaxReport({
        orders: data.orders,
        products: data.products,
        year: selectedYear,
        month: selectedMonth,
      }),
    [data.orders, data.products, selectedYear, selectedMonth]
  );

  const periodLabel = `${REPORT_MONTH_NAMES[selectedMonth]} ${selectedYear}`;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Sales Tax Report"
        subtitle={`${periodLabel} · ${report.orderCount} ${
          report.orderCount === 1 ? "order" : "orders"
        }`}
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

        {/* Totals Summary Card */}
        <View style={[getCardStyle(isDark, 18), styles.summaryCard]}>
          <SectionHeader>MONTHLY TAX SUMMARY</SectionHeader>
          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                After Discount
              </Text>
              <Text
                style={[styles.kpiVal, { color: colors.foreground }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {fmtRs(report.totalAfterDiscount)}
              </Text>
            </View>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                Sales Tax
              </Text>
              <Text
                style={[styles.kpiVal, { color: colors.primaryText }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {fmtRs(report.totalSalesTax)}
              </Text>
            </View>
          </View>

          <View style={styles.kpiRow}>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                Further Tax
              </Text>
              <Text
                style={[styles.kpiVal, { color: colors.amberText }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {fmtRs(report.totalFurtherTax)}
              </Text>
            </View>
            <View
              style={[
                styles.kpiBox,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.kpiLabel, { color: colors.mutedForeground }]} numberOfLines={1}>
                WHT
              </Text>
              <Text
                style={[styles.kpiVal, { color: colors.foreground }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {fmtRs(report.totalWht)}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.finalTotalBox,
              {
                backgroundColor: isDark ? "rgba(255,184,0,0.14)" : colors.heroTintBg,
                borderColor: colors.primary,
              },
            ]}
          >
            <Text style={[styles.finalTotalLabel, { color: colors.foreground }]}>
              Total Final Payable
            </Text>
            <Text
              style={[styles.finalTotalVal, { color: colors.primaryText }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {fmtRs(report.totalFinal)}
            </Text>
          </View>
        </View>

        {/* Product Tax Breakdown Table */}
        <View style={[getCardStyle(isDark, 18), styles.tableCard]}>
          <SectionHeader>PRODUCT BREAKDOWN</SectionHeader>
          {report.rows.length === 0 ? (
            <View style={styles.emptyBox}>
              <Feather name="file-text" size={32} color={colors.mutedForeground} />
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                No orders in {periodLabel}.
              </Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={true}>
              <View style={styles.tableWrap}>
                {/* Header */}
                <View
                  style={[
                    styles.tableRow,
                    styles.tableHeaderRow,
                    {
                      backgroundColor: colors.secondary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[styles.thText, styles.colProduct, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    Product
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    After Discount
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    Sales Tax
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    Further Tax
                  </Text>
                  <Text
                    style={[styles.thText, styles.colSmallNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    WHT
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    Final
                  </Text>
                </View>

                {/* Rows */}
                {report.rows.map((row, idx) => (
                  <View
                    key={`${row.productCode}-${idx}`}
                    style={[
                      styles.tableRow,
                      {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.divider,
                      },
                    ]}
                  >
                    <View style={styles.colProduct}>
                      <Text
                        style={[styles.tdName, { color: colors.foreground }]}
                        numberOfLines={1}
                      >
                        {row.productName}
                      </Text>
                      <Text
                        style={[styles.tdCode, { color: colors.mutedForeground }]}
                        numberOfLines={1}
                      >
                        #{row.productCode}
                      </Text>
                    </View>
                    <Text
                      style={[styles.tdNum, styles.colNum, { color: colors.foreground }]}
                      numberOfLines={1}
                    >
                      {fmtRs(row.afterDiscount)}
                    </Text>
                    <Text
                      style={[
                        styles.tdNum,
                        styles.colNum,
                        { color: row.salesTax > 0 ? colors.primaryText : colors.mutedForeground },
                      ]}
                      numberOfLines={1}
                    >
                      {fmtRs(row.salesTax)}
                    </Text>
                    <Text
                      style={[
                        styles.tdNum,
                        styles.colNum,
                        { color: row.furtherTax > 0 ? colors.amberText : colors.mutedForeground },
                      ]}
                      numberOfLines={1}
                    >
                      {fmtRs(row.furtherTax)}
                    </Text>
                    <Text
                      style={[styles.tdNum, styles.colSmallNum, { color: colors.mutedForeground }]}
                      numberOfLines={1}
                    >
                      {fmtRs(row.wht)}
                    </Text>
                    <Text
                      style={[styles.tdFinal, styles.colNum, { color: colors.foreground }]}
                      numberOfLines={1}
                    >
                      {fmtRs(row.final)}
                    </Text>
                  </View>
                ))}

                {/* Totals Footer Row */}
                <View
                  style={[
                    styles.tableRow,
                    styles.tableFooterRow,
                    { backgroundColor: colors.secondary, borderColor: colors.border },
                  ]}
                >
                  <Text
                    style={[styles.thText, styles.colProduct, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    Total ({report.productCount})
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    {fmtRs(report.totalAfterDiscount)}
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.primaryText }]}
                    numberOfLines={1}
                  >
                    {fmtRs(report.totalSalesTax)}
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.amberText }]}
                    numberOfLines={1}
                  >
                    {fmtRs(report.totalFurtherTax)}
                  </Text>
                  <Text
                    style={[styles.thText, styles.colSmallNum, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    {fmtRs(report.totalWht)}
                  </Text>
                  <Text
                    style={[styles.thText, styles.colNum, { color: colors.primaryText }]}
                    numberOfLines={1}
                  >
                    {fmtRs(report.totalFinal)}
                  </Text>
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  summaryCard: {
    padding: 16,
    gap: 10,
  },
  kpiRow: {
    flexDirection: "row",
    gap: 10,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  kpiLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  kpiVal: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  finalTotalBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  finalTotalLabel: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  finalTotalVal: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  tableCard: {
    padding: 16,
    gap: 10,
  },
  tableWrap: {
    minWidth: 640,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 8,
  },
  tableHeaderRow: {
    borderRadius: 10,
    borderWidth: 1,
  },
  tableFooterRow: {
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 6,
  },
  colProduct: {
    width: 170,
    paddingRight: 6,
  },
  colNum: {
    width: 104,
    textAlign: "right",
  },
  colSmallNum: {
    width: 82,
    textAlign: "right",
  },
  thText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  tdName: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  tdCode: {
    fontSize: 10,
    fontFamily: "Inter_400Regular",
  },
  tdNum: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  tdFinal: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 28,
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
});
