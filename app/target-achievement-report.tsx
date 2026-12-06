import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { SortToggleButton } from "@/components/SortToggleButton";
import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useAppData } from "@/context/AppDataContext";
import { useSalesTargets } from "@/context/SalesTargetContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs } from "@/utils/orderReport";
import { buildTargetAchievementReport } from "@/utils/salesTarget";
import { useSortOrder } from "@/utils/sortPreferences";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function GradientProgressBar({ percent }: { percent: number }) {
  const { isDark, colors } = useTheme();
  const clamped = Math.min(100, Math.max(0, percent));
  const barGradient = isDark
    ? "linear-gradient(to right, #FF7A00 0%, #FFB800 100%)"
    : "linear-gradient(to right, #4A1D6E 0%, #F5C928 100%)";

  return (
    <View style={[styles.barTrack, { backgroundColor: colors.divider }]}>
      {clamped > 0 && (
        <View
          style={[
            styles.barFill,
            {
              width: `${clamped}%`,
              backgroundColor: colors.primaryCtaStart,
              ...(process.env.EXPO_OS === "web"
                ? ({ backgroundImage: barGradient } as object)
                : ({ experimental_backgroundImage: barGradient } as object)),
            },
          ]}
        />
      )}
    </View>
  );
}

export default function TargetAchievementReportScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const { targetsByYear } = useSalesTargets();
  const insets = useSafeAreaInsets();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [sortOrder, toggleSortOrder] = useSortOrder("target_achievement_report", "desc");

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1, selectedYear]);
    for (const k of Object.keys(targetsByYear)) {
      const y = Number(k);
      if (Number.isInteger(y)) set.add(y);
    }
    for (const o of data.orders) {
      const d = new Date(o.date);
      if (!isNaN(d.getTime())) set.add(d.getFullYear());
    }
    return Array.from(set).sort((a, b) => (sortOrder === "desc" ? b - a : a - b));
  }, [currentYear, selectedYear, targetsByYear, data.orders, sortOrder]);

  const report = useMemo(
    () =>
      buildTargetAchievementReport(
        data.orders,
        targetsByYear[String(selectedYear)],
        selectedYear
      ),
    [data.orders, targetsByYear, selectedYear]
  );

  const displayedRows = useMemo(
    () => (sortOrder === "desc" ? [...report.rows].reverse() : report.rows),
    [report.rows, sortOrder]
  );

  const headerTint = colors.surfaceInner;
  const headerTextColor = isDark ? colors.titleText : colors.primaryText;
  const activeOrangeGradient = `linear-gradient(to right, ${colors.primaryCtaStart} 0%, ${colors.primaryCtaEnd} 100%)`;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Target vs Achievement Report"
        subtitle={`Year ${selectedYear}`}
        titleFontSize={19}
        titleNumberOfLines={2}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Year Filter */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <View style={styles.filterHeaderRow}>
            <SectionHeader>YEAR FILTER</SectionHeader>
            <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
          </View>
          <View style={styles.yearRow}>
            {availableYears.map((yr) => {
              const active = yr === selectedYear;
              return (
                <TouchableOpacity
                  key={yr}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedYear(yr);
                  }}
                  style={[
                    styles.yearPill,
                    {
                      backgroundColor: active
                        ? colors.primaryCtaStart
                        : isDark
                          ? colors.tileBg
                          : colors.pillBg,
                      borderColor: active
                        ? colors.primaryCtaStart
                        : colors.border,
                      ...(active
                        ? process.env.EXPO_OS === "web"
                          ? ({ backgroundImage: activeOrangeGradient } as object)
                          : ({ experimental_backgroundImage: activeOrangeGradient } as object)
                        : {}),
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.yearPillText,
                      {
                        color: active
                          ? colors.primaryCtaText
                          : colors.mutedForeground,
                      },
                    ]}
                  >
                    {yr}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* No Target Set Notice */}
        {!report.hasTarget && (
          <View style={[getCardStyle(isDark, 16), styles.card]}>
            <View style={styles.noTargetHeader}>
              <Feather name="target" size={20} color={colors.primary} />
              <Text style={[styles.noTargetTitle, { color: colors.titleText }]}>
                No Sales Target Set for {selectedYear}
              </Text>
            </View>
            <Text style={[styles.noTargetSub, { color: colors.mutedForeground }]}>
              Set monthly or annual targets for {selectedYear} to track achievement percentages and remaining balances.
            </Text>
            <PrimaryCtaButton
              label={`Set ${selectedYear} Target`}
              iconName="edit"
              height={48}
              onPress={() => router.push("/sales-target")}
            />
          </View>
        )}

        {/* Top Summary: Total Year */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <View style={styles.summaryTopRow}>
            <SectionHeader>TOTAL YEAR ({selectedYear})</SectionHeader>
            <Text
              numberOfLines={1}
              style={[
                styles.pctHeadline,
                { color: isDark ? colors.amberText : colors.primaryText },
              ]}
            >
              {report.totalYear.percentAchieved !== null
                ? `${report.totalYear.percentAchieved}% Achieved`
                : "No Target"}
            </Text>
          </View>

          <View style={styles.totalsGrid}>
            <View
              style={[
                styles.totalBox,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.totalLabel, { color: colors.mutedForeground }]}
              >
                Total Target
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[styles.totalVal, { color: colors.titleText }]}
              >
                {fmtRs(report.totalYear.target)}
              </Text>
            </View>

            <View
              style={[
                styles.totalBox,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.totalLabel, { color: colors.mutedForeground }]}
              >
                Total Achieved
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[styles.totalVal, { color: colors.success }]}
              >
                {fmtRs(report.totalYear.achieved)}
              </Text>
            </View>

            <View
              style={[
                styles.totalBox,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.totalLabel, { color: colors.mutedForeground }]}
              >
                Total Remaining
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[
                  styles.totalVal,
                  {
                    color:
                      report.totalYear.remaining > 0
                        ? colors.destructive
                        : colors.success,
                  },
                ]}
              >
                {fmtRs(report.totalYear.remaining)}
              </Text>
            </View>
          </View>

          {report.hasTarget && (
            <GradientProgressBar percent={report.totalYear.barPercent} />
          )}
        </View>

        {/* Month-wise Table */}
        <View style={[getCardStyle(isDark, 0), styles.tableCard]}>
          <View style={styles.tableTopRow}>
            <Text
              numberOfLines={1}
              style={[styles.tableTitle, { color: colors.titleText }]}
            >
              Month-wise Breakdown
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.tableHint, { color: colors.mutedForeground }]}
            >
              Achieved = Actual Purchases
            </Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={true}
            nestedScrollEnabled={true}
            contentContainerStyle={styles.tableScrollContent}
          >
            <View style={styles.tableInnerWrap}>
              <View
                style={[
                  styles.tableHeaderRow,
                  { backgroundColor: headerTint, borderBottomColor: colors.divider },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.thText, styles.colMonth, { color: headerTextColor }]}
                >
                  Month
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.thText,
                    styles.colMoney,
                    styles.rightAlign,
                    { color: headerTextColor },
                  ]}
                >
                  Target
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.thText,
                    styles.colMoney,
                    styles.rightAlign,
                    { color: headerTextColor },
                  ]}
                >
                  Achieved
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.thText,
                    styles.colMoney,
                    styles.rightAlign,
                    { color: headerTextColor },
                  ]}
                >
                  Remaining
                </Text>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.thText,
                    styles.colPct,
                    styles.rightAlign,
                    { color: headerTextColor },
                  ]}
                >
                  % Achieved
                </Text>
              </View>

              {displayedRows.map((row, idx) => (
                <View
                  key={row.monthName}
                  style={[
                    styles.tableRowWrap,
                    {
                      borderBottomColor: colors.divider,
                      backgroundColor:
                        idx % 2 === 1 ? colors.surfaceInner : colors.card,
                    },
                  ]}
                >
                  <View style={styles.tableDataLine}>
                    <Text
                      numberOfLines={1}
                      style={[styles.tdBold, styles.colMonth, { color: colors.titleText }]}
                    >
                      {row.monthName}
                    </Text>
                    <Text
                      selectable
                      numberOfLines={1}
                      style={[
                        styles.tdNum,
                        styles.colMoney,
                        styles.rightAlign,
                        { color: colors.foreground },
                      ]}
                    >
                      {row.target > 0 ? fmtRs(row.target) : "—"}
                    </Text>
                    <Text
                      selectable
                      numberOfLines={1}
                      style={[
                        styles.tdNum,
                        styles.colMoney,
                        styles.rightAlign,
                        { color: row.achieved > 0 ? colors.success : colors.mutedForeground },
                      ]}
                    >
                      {fmtRs(row.achieved)}
                    </Text>
                    <Text
                      selectable
                      numberOfLines={1}
                      style={[
                        styles.tdNum,
                        styles.colMoney,
                        styles.rightAlign,
                        {
                          color:
                            row.target <= 0
                              ? colors.mutedForeground
                              : row.remaining > 0
                                ? colors.destructive
                                : colors.success,
                        },
                      ]}
                    >
                      {row.target > 0 ? fmtRs(row.remaining) : "—"}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.tdBold,
                        styles.colPct,
                        styles.rightAlign,
                        {
                          color:
                            row.percentAchieved === null
                              ? colors.mutedForeground
                              : row.percentAchieved >= 100
                                ? colors.success
                                : isDark
                                  ? "#FFB800"
                                  : "#C2410C",
                        },
                      ]}
                    >
                      {row.percentAchieved !== null ? `${row.percentAchieved}%` : "—"}
                    </Text>
                  </View>

                  {row.target > 0 && <GradientProgressBar percent={row.barPercent} />}
                </View>
              ))}

              {/* Bottom Total Year Row */}
              <View
                style={[
                  styles.totalFooterRow,
                  { backgroundColor: headerTint, borderTopColor: colors.divider },
                ]}
              >
                <View style={styles.tableDataLine}>
                  <Text
                    numberOfLines={1}
                    style={[styles.tdBold, styles.colMonth, { color: headerTextColor }]}
                  >
                    Total
                  </Text>
                  <Text
                    selectable
                    numberOfLines={1}
                    style={[
                      styles.tdBold,
                      styles.colMoney,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    {fmtRs(report.totalYear.target)}
                  </Text>
                  <Text
                    selectable
                    numberOfLines={1}
                    style={[
                      styles.tdBold,
                      styles.colMoney,
                      styles.rightAlign,
                      { color: colors.success },
                    ]}
                  >
                    {fmtRs(report.totalYear.achieved)}
                  </Text>
                  <Text
                    selectable
                    numberOfLines={1}
                    style={[
                      styles.tdBold,
                      styles.colMoney,
                      styles.rightAlign,
                      {
                        color:
                          report.totalYear.remaining > 0
                            ? colors.destructive
                            : colors.success,
                      },
                    ]}
                  >
                    {fmtRs(report.totalYear.remaining)}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.tdBold,
                      styles.colPct,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    {report.totalYear.percentAchieved !== null
                      ? `${report.totalYear.percentAchieved}%`
                      : "—"}
                  </Text>
                </View>
                {report.hasTarget && (
                  <GradientProgressBar percent={report.totalYear.barPercent} />
                )}
              </View>
            </View>
          </ScrollView>
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  card: { gap: 10 },
  filterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  yearRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  yearPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  yearPillText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },

  noTargetHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  noTargetTitle: { fontSize: 15, fontFamily: "Inter_700Bold", flex: 1 },
  noTargetSub: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },

  summaryTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  pctHeadline: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  totalsGrid: { flexDirection: "row", gap: 6 },
  totalBox: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 10,
    gap: 4,
  },
  totalLabel: {
    fontSize: 10.5,
    fontFamily: "Inter_600SemiBold",
    lineHeight: 14,
  },
  totalVal: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },

  barTrack: {
    height: 7,
    borderRadius: 999,
    overflow: "hidden",
    width: "100%",
  },
  barFill: {
    height: "100%",
    borderRadius: 999,
  },

  tableCard: { overflow: "hidden" },
  tableScrollContent: { minWidth: "100%" },
  tableInnerWrap: { minWidth: "100%" },
  tableTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
  },
  tableTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  tableHint: { fontSize: 11, fontFamily: "Inter_500Medium" },

  tableHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  tableRowWrap: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 6,
  },
  totalFooterRow: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 6,
  },
  tableDataLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  thText: {
    fontSize: 11.5,
    fontFamily: "Inter_700Bold",
    lineHeight: 15,
  },
  tdBold: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  tdNum: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  rightAlign: { textAlign: "right" },
  colMonth: { width: 70, minWidth: 70, flexShrink: 0 },
  colMoney: { width: 140, minWidth: 140, flexShrink: 0 },
  colPct: { width: 90, minWidth: 90, flexShrink: 0 },
});
