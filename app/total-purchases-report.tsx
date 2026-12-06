import { CalendarPickerModal } from "@/components/CalendarPickerModal";
import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { Text, TextInput } from "@/components/ScaledText";
import { SortToggleButton } from "@/components/SortToggleButton";
import { getCardStyle } from "@/constants/colors";
import { CATEGORIES } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs, formatShortDate, getTodayYMD } from "@/utils/orderReport";
import { TotalPurchasesSortBy, useTotalPurchasesSort } from "@/utils/sortPreferences";
import {
  buildTotalPurchasesReport,
  TotalPurchasesCategoryFilter,
  TotalPurchasesDatePreset,
  TotalPurchasesPaymentFilter,
} from "@/utils/totalPurchasesReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DATE_PRESETS: { key: TotalPurchasesDatePreset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "all", label: "All Time" },
  { key: "custom", label: "Custom" },
];

const PAYMENT_FILTERS: TotalPurchasesPaymentFilter[] = [
  "All",
  "Cash",
  "ABS",
  "Credit",
  "BG",
];

const CATEGORY_FILTERS: TotalPurchasesCategoryFilter[] = ["All", ...CATEGORIES];

export default function TotalPurchasesReportScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();

  const [datePreset, setDatePreset] = useState<TotalPurchasesDatePreset>("month");
  const [customStartDate, setCustomStartDate] = useState<string>(getTodayYMD());
  const [customEndDate, setCustomEndDate] = useState<string>(getTodayYMD());
  const [paymentFilter, setPaymentFilter] = useState<TotalPurchasesPaymentFilter>("All");
  const [categoryFilter, setCategoryFilter] =
    useState<TotalPurchasesCategoryFilter>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [datePickerTarget, setDatePickerTarget] = useState<"start" | "end" | null>(null);

  const { sortBy, sortDir, cycleSortBy, toggleSortDir } = useTotalPurchasesSort();

  const activeReport = useMemo(
    () =>
      buildTotalPurchasesReport({
        orders: data.orders,
        products: data.products,
        datePreset,
        customStartDate,
        customEndDate,
        paymentFilter,
        categoryFilter,
        searchQuery,
        sortBy,
        sortOrder: sortDir,
      }),
    [
      data.orders,
      data.products,
      datePreset,
      customStartDate,
      customEndDate,
      paymentFilter,
      categoryFilter,
      searchQuery,
      sortBy,
      sortDir,
    ]
  );

  const subtitle =
    datePreset === "all"
      ? "All dates"
      : activeReport.rangeLabel.start && activeReport.rangeLabel.end
        ? `${formatShortDate(activeReport.rangeLabel.start.toISOString())} – ${formatShortDate(
            activeReport.rangeLabel.end.toISOString()
          )}`
        : "This Month";

  const headerTint = colors.surfaceInner;
  const headerTextColor = isDark ? colors.titleText : colors.primaryText;
  const pillBg = colors.pillBg;
  const pillText = isDark ? colors.amberText : colors.pillText;
  const pillBorder = colors.border;
  const activeOrangeGradient = `linear-gradient(to right, ${colors.primaryCtaStart} 0%, ${colors.primaryCtaEnd} 100%)`;
  const inactiveFilterBg = isDark ? colors.tileBg : colors.pillBg;
  const inactiveFilterBorder = colors.border;
  const inactiveFilterText = colors.mutedForeground;

  const sortFieldLabels: Record<TotalPurchasesSortBy, string> = {
    amount: "By: Amount",
    qty: "By: Qty",
    product: "By: Product",
  };
  const sortDirLabel =
    sortBy === "product"
      ? sortDir === "desc"
        ? "Z–A"
        : "A–Z"
      : sortDir === "desc"
        ? "High–Low"
        : "Low–High";

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Total Purchases Report"
        subtitle={subtitle}
        showBack
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Summary Card: Total Products Purchased + Grand Total Qty & Amount */}
        <View style={[getCardStyle(isDark, 16), styles.totalsCard]}>
          <SectionHeader>PURCHASES SUMMARY</SectionHeader>
          <View
            style={[
              styles.summaryCountBar,
              { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.productsHeadline, { color: colors.titleText }]}
            >
              Total Products Purchased:
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.productsHeadlineCount,
                { color: isDark ? colors.amberText : colors.primaryText },
              ]}
            >
              {activeReport.totalProductsCount}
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
                minimumFontScale={0.8}
                style={[styles.totalLabel, { color: colors.mutedForeground }]}
              >
                Grand Total Qty
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[styles.totalVal, { color: colors.titleText }]}
              >
                {Math.round(activeReport.grandTotalQty)}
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
                minimumFontScale={0.8}
                style={[styles.totalLabel, { color: colors.mutedForeground }]}
              >
                Grand Total Amount
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[styles.totalVal, { color: colors.success }]}
              >
                {fmtRs(activeReport.grandTotalAmount)}
              </Text>
            </View>
          </View>
        </View>

        {/* Filters Card: Date Range + Category + Payment Mode + Search */}
        <View style={[getCardStyle(isDark, 16), styles.filterCard]}>
          <SectionHeader>FILTERS</SectionHeader>

          {/* Product Search */}
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.inputBg, borderColor: colors.input },
            ]}
          >
            <Feather name="search" size={15} color={colors.mutedForeground} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search product name or code..."
              placeholderTextColor={colors.mutedForeground}
              numberOfLines={1}
              multiline={false}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <Feather name="x-circle" size={15} color={colors.mutedForeground} />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.filterGroup}>
            <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>
              Date Range
            </Text>
            <View style={styles.pillWrap}>
              {DATE_PRESETS.map((opt) => {
                const active = datePreset === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setDatePreset(opt.key);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.primaryCtaStart : inactiveFilterBg,
                        borderColor: active ? colors.primaryCtaStart : inactiveFilterBorder,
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
                        styles.filterPillText,
                        { color: active ? colors.primaryCtaText : inactiveFilterText },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {datePreset === "custom" && (
            <View style={styles.customDateRow}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setDatePickerTarget("start");
                }}
                style={[
                  styles.dateInputBtn,
                  { backgroundColor: colors.inputBg, borderColor: colors.input },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.dateInputLabel, { color: colors.mutedForeground }]}>
                  Start Date
                </Text>
                <View style={styles.dateInputValRow}>
                  <Feather name="calendar" size={13} color={colors.primary} />
                  <Text
                    numberOfLines={1}
                    style={[styles.dateInputVal, { color: colors.foreground }]}
                  >
                    {formatShortDate(customStartDate)}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setDatePickerTarget("end");
                }}
                style={[
                  styles.dateInputBtn,
                  { backgroundColor: colors.inputBg, borderColor: colors.input },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.dateInputLabel, { color: colors.mutedForeground }]}>
                  End Date
                </Text>
                <View style={styles.dateInputValRow}>
                  <Feather name="calendar" size={13} color={colors.primary} />
                  <Text
                    numberOfLines={1}
                    style={[styles.dateInputVal, { color: colors.foreground }]}
                  >
                    {formatShortDate(customEndDate)}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.filterGroup}>
            <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>
              Category
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalPills}
            >
              {CATEGORY_FILTERS.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setCategoryFilter(cat);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.primaryCtaStart : inactiveFilterBg,
                        borderColor: active ? colors.primaryCtaStart : inactiveFilterBorder,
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
                        styles.filterPillText,
                        { color: active ? colors.primaryCtaText : inactiveFilterText },
                      ]}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.filterGroup}>
            <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>
              Payment Mode
            </Text>
            <View style={styles.pillWrap}>
              {PAYMENT_FILTERS.map((mode) => {
                const active = paymentFilter === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setPaymentFilter(mode);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? colors.primaryCtaStart : inactiveFilterBg,
                        borderColor: active ? colors.primaryCtaStart : inactiveFilterBorder,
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
                        styles.filterPillText,
                        { color: active ? colors.primaryCtaText : inactiveFilterText },
                      ]}
                    >
                      {mode}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        {/* 3-Column Products Table: Product Name | Qty | Amount */}
        <View style={[getCardStyle(isDark, 0), styles.tableCard]}>
          <View style={styles.tableTopRow}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.tableTitle, { color: colors.titleText }]}
            >
              Total Products Purchased: {activeReport.totalProductsCount}
            </Text>

            <View style={styles.sortControlsWrap}>
              <Pressable
                onPress={() => {
                  Haptics.selectionAsync();
                  cycleSortBy();
                }}
                style={({ pressed }) => [
                  styles.sortFieldPill,
                  {
                    backgroundColor: pillBg,
                    borderColor: pillBorder,
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.sortFieldPillText, { color: pillText }]}
                >
                  {sortFieldLabels[sortBy]}
                </Text>
              </Pressable>
              <SortToggleButton
                sortOrder={sortDir}
                onToggle={toggleSortDir}
                labelOverride={sortDirLabel}
              />
            </View>
          </View>

          {activeReport.rows.length === 0 ? (
            <View style={styles.emptyCard}>
              <Feather name="inbox" size={34} color={colors.mutedForeground} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                No products found
              </Text>
              <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                Try changing the date range, category, payment mode, or search query.
              </Text>
            </View>
          ) : (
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
                    style={[styles.thText, styles.colProduct, { color: headerTextColor }]}
                  >
                    Product Name
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.thText,
                      styles.colQty,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    Qty (Packs)
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.thText,
                      styles.colAmount,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    Amount
                  </Text>
                </View>

                {activeReport.rows.map((row, idx) => (
                  <View
                    key={`${row.productCode}-${row.productName}`}
                    style={[
                      styles.tableDataRow,
                      {
                        borderBottomWidth: 1,
                        borderBottomColor: colors.divider,
                        backgroundColor:
                          idx % 2 === 1 ? colors.surfaceInner : colors.card,
                      },
                    ]}
                  >
                    <View style={styles.colProduct}>
                      <Text
                        numberOfLines={1}
                        style={[styles.tdProductName, { color: colors.foreground }]}
                      >
                        {row.productName}
                      </Text>
                    </View>
                    <Text
                      selectable
                      numberOfLines={1}
                      style={[
                        styles.tdBold,
                        styles.colQty,
                        styles.rightAlign,
                        { color: colors.titleText },
                      ]}
                    >
                      {Math.round(row.qty)}
                    </Text>
                    <Text
                      selectable
                      numberOfLines={1}
                      style={[
                        styles.tdBold,
                        styles.colAmount,
                        styles.rightAlign,
                        { color: colors.titleText },
                      ]}
                    >
                      {fmtRs(row.amount)}
                    </Text>
                  </View>
                ))}

                {/* Footer: Grand Total Qty + Grand Total Amount */}
                <View
                  style={[
                    styles.tableFooterRow,
                    { backgroundColor: headerTint, borderTopColor: colors.divider },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.footerLabel, styles.colProduct, { color: headerTextColor }]}
                  >
                    Grand Total
                  </Text>
                  <Text
                    selectable
                    numberOfLines={1}
                    style={[
                      styles.footerVal,
                      styles.colQty,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    {Math.round(activeReport.grandTotalQty)}
                  </Text>
                  <Text
                    selectable
                    numberOfLines={1}
                    style={[
                      styles.footerVal,
                      styles.colAmount,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    {fmtRs(activeReport.grandTotalAmount)}
                  </Text>
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </ScrollView>

      <CalendarPickerModal
        visible={datePickerTarget !== null}
        title={datePickerTarget === "start" ? "Select Start Date" : "Select End Date"}
        value={datePickerTarget === "start" ? customStartDate : customEndDate}
        onSelect={(ymd) => {
          if (!ymd) return;
          if (datePickerTarget === "start") setCustomStartDate(ymd);
          else if (datePickerTarget === "end") setCustomEndDate(ymd);
          setDatePickerTarget(null);
        }}
        onClose={() => setDatePickerTarget(null)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },

  totalsCard: { gap: 10 },
  summaryCountBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 10,
  },
  productsHeadline: {
    fontSize: 13.5,
    fontFamily: "Inter_700Bold",
    flexShrink: 1,
  },
  productsHeadlineCount: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  totalsGrid: { flexDirection: "row", gap: 8 },
  totalBox: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 4,
  },
  totalLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    lineHeight: 14,
  },
  totalVal: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },

  filterCard: { gap: 12 },
  searchBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: "Inter_500Medium",
    paddingVertical: 0,
    includeFontPadding: false,
  },
  filterGroup: { gap: 6 },
  filterLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  pillWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  horizontalPills: { flexDirection: "row", gap: 6, paddingRight: 8 },
  filterPill: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },

  customDateRow: { flexDirection: "row", gap: 8 },
  dateInputBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  dateInputLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  dateInputValRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateInputVal: { fontSize: 12, fontFamily: "Inter_700Bold" },

  emptyCard: { padding: 24, alignItems: "center", gap: 8 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },

  tableCard: { overflow: "hidden" },
  tableScrollContent: { minWidth: "100%" },
  tableInnerWrap: { minWidth: "100%" },
  tableTopRow: {
    flexDirection: "column",
    alignItems: "stretch",
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
  },
  tableTitle: { fontSize: 14.5, fontFamily: "Inter_700Bold" },
  sortControlsWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    flexShrink: 0,
    gap: 6,
  },
  sortFieldPill: {
    height: 32,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  sortFieldPillText: { fontSize: 12, fontFamily: "Inter_500Medium" },

  tableHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  tableDataRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  tableFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  thText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    lineHeight: 16,
  },
  tdProductName: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    lineHeight: 18,
  },
  tdBold: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    lineHeight: 18,
    fontVariant: ["tabular-nums"],
  },
  footerLabel: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  footerVal: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
  rightAlign: { textAlign: "right" },
  colProduct: { flexGrow: 1, flexShrink: 0, minWidth: 180 },
  colQty: { width: 90, minWidth: 90, flexShrink: 0 },
  colAmount: { width: 150, minWidth: 150, flexShrink: 0 },
});
