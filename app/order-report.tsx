import {
 useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  buildOrderNumberMap,
  computeProductSalesGroups,
  fmtRs,
  formatDateTime,
  formatShortDate,
  getOrderFinancials,
  getOrderRevisionSummary,
  getOrderTypeBadge,
  getOrderTypeColor,
  getReportDateRange,
  getTodayYMD,
  isOrderInRange,
  parseYMD,
  REPORT_MONTH_NAMES,
  REPORT_WEEKDAYS,
  ReportDatePreset,
  ReportTypeFilter,
  toYMD,
} from "@/utils/orderReport";
import { buildOrderReportPdfHtml,
 exportAndShareA4Pdf } from "@/utils/orderReportPdf";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DATE_PRESETS: { key: ReportDatePreset; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "week", label: "This Week" },
  { key: "month", label: "This Month" },
  { key: "custom", label: "Custom Date" },
];

const TYPE_FILTERS: ReportTypeFilter[] = ["All", "Cash", "ABS", "Credit", "BG"];

export default function OrderReportScreen() {
  const { colors } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const [datePreset, setDatePreset] = useState<ReportDatePreset>("month");
  const [customStartDate, setCustomStartDate] = useState<string>(getTodayYMD());
  const [customEndDate, setCustomEndDate] = useState<string>(getTodayYMD());
  const [typeFilter, setTypeFilter] = useState<ReportTypeFilter>("All");

  const [datePickerTarget, setDatePickerTarget] = useState<"start" | "end" | null>(null);
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth());
  const [exportingPdf, setExportingPdf] = useState(false);

  const orderNumberMap = useMemo(() => buildOrderNumberMap(data.orders), [data.orders]);

  const { start: rangeStart, end: rangeEnd } = useMemo(
    () => getReportDateRange(datePreset, customStartDate, customEndDate),
    [datePreset, customStartDate, customEndDate]
  );

  const filteredOrders = useMemo(() => {
    return data.orders.filter((order) => {
      if (!isOrderInRange(order.date, rangeStart, rangeEnd)) return false;
      if (typeFilter !== "All" && order.paymentMode !== typeFilter) return false;
      return true;
    });
  }, [data.orders, rangeStart, rangeEnd, typeFilter]);

  const summary = useMemo(() => {
    let totalFinal = 0;
    for (const order of filteredOrders) {
      totalFinal += getOrderFinancials(order).finalAmount;
    }
    return {
      count: filteredOrders.length,
      totalFinal,
    };
  }, [filteredOrders]);

  const productGroups = useMemo(
    () =>
      computeProductSalesGroups(
        filteredOrders,
        data.products,
        data.categoryDiscounts,
        data.absPolicies
      ),
    [filteredOrders, data.products, data.categoryDiscounts, data.absPolicies]
  );

  const dateRangeLabel = `${formatShortDate(rangeStart.toISOString())} – ${formatShortDate(
    rangeEnd.toISOString()
  )}`;

  const openDatePicker = (target: "start" | "end") => {
    Haptics.selectionAsync();
    const currentVal = target === "start" ? customStartDate : customEndDate;
    const parsed = parseYMD(currentVal);
    if (parsed) {
      setCalendarYear(parsed.year);
      setCalendarMonth(parsed.month);
    } else {
      const now = new Date();
      setCalendarYear(now.getFullYear());
      setCalendarMonth(now.getMonth());
    }
    setDatePickerTarget(target);
  };

  const changeCalendarMonth = (delta: number) => {
    Haptics.selectionAsync();
    let nextMonth = calendarMonth + delta;
    let nextYear = calendarYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setCalendarMonth(nextMonth);
    setCalendarYear(nextYear);
  };

  const selectCalendarDay = (day: number) => {
    if (!datePickerTarget) return;
    Haptics.selectionAsync();
    const ymd = toYMD(calendarYear, calendarMonth, day);
    if (datePickerTarget === "start") {
      setCustomStartDate(ymd);
    } else {
      setCustomEndDate(ymd);
    }
    setDatePickerTarget(null);
  };

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(calendarYear, calendarMonth, 1).getDay();
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendarYear, calendarMonth]);

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setExportingPdf(true);
    try {
      const reportTitle =
        typeFilter === "All" ? "All Orders" : `All Orders (${typeFilter})`;
      const html = buildOrderReportPdfHtml({
        reportTitle,
        dateRangeLabel,
        orders: filteredOrders,
        allOrders: data.orders,
        orderNumberMap,
        products: data.products,
        categoryDiscounts: data.categoryDiscounts,
        absPolicies: data.absPolicies,
      });
      await exportAndShareA4Pdf(html, `OrderDost-Report-${getTodayYMD()}.pdf`);
    } catch (err: any) {
      confirmAction(
        "PDF Export Failed",
        err?.message || "Could not generate or share PDF.",
        () => {},
        "OK"
      );
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Order Report</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>{dateRangeLabel}</Text>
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
        {/* Filters Card */}
        <View
          style={[
            styles.filterCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>DATE FILTER</Text>
          <View style={styles.presetRow}>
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
                    styles.presetPill,
                    {
                      backgroundColor: active ? colors.primary : colors.secondary,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.presetPillText,
                      { color: active ? "#fff" : colors.foreground },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {datePreset === "custom" && (
            <View style={styles.customDateRow}>
              <TouchableOpacity
                onPress={() => openDatePicker("start")}
                style={[
                  styles.dateInputBtn,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.dateInputLabel, { color: colors.mutedForeground }]}>
                  Start Date
                </Text>
                <View style={styles.dateInputValRow}>
                  <Feather name="calendar" size={13} color={colors.primary} />
                  <Text style={[styles.dateInputVal, { color: colors.foreground }]}>
                    {formatShortDate(customStartDate)}
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => openDatePicker("end")}
                style={[
                  styles.dateInputBtn,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.dateInputLabel, { color: colors.mutedForeground }]}>
                  End Date
                </Text>
                <View style={styles.dateInputValRow}>
                  <Feather name="calendar" size={13} color={colors.primary} />
                  <Text style={[styles.dateInputVal, { color: colors.foreground }]}>
                    {formatShortDate(customEndDate)}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          <Text style={[styles.filterLabel, { color: colors.mutedForeground, marginTop: 2 }]}>
            ORDER TYPE FILTER
          </Text>
          <View style={styles.typeFilterRow}>
            {TYPE_FILTERS.map((filter) => {
              const active = typeFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setTypeFilter(filter);
                  }}
                  style={[
                    styles.typePill,
                    {
                      backgroundColor: active ? colors.primary : colors.secondary,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.typePillText,
                      { color: active ? "#fff" : colors.foreground },
                    ]}
                    numberOfLines={1}
                  >
                    {filter}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Summary & Export PDF */}
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.summaryStatsRow}>
            <View style={styles.summaryStatBox}>
              <Text style={[styles.summaryStatLabel, { color: colors.mutedForeground }]}>
                Total Orders
              </Text>
              <Text style={[styles.summaryStatVal, { color: colors.foreground }]}>
                {summary.count}
              </Text>
            </View>
            <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
            <View style={styles.summaryStatBox}>
              <Text style={[styles.summaryStatLabel, { color: colors.mutedForeground }]}>
                Total Final Amount
              </Text>
              <Text style={[styles.summaryStatVal, { color: colors.primary }]}>
                {fmtRs(summary.totalFinal)}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleExportPdf}
            disabled={exportingPdf}
            style={[
              styles.exportBtn,
              { backgroundColor: colors.primary, opacity: exportingPdf ? 0.7 : 1 },
            ]}
            activeOpacity={0.85}
          >
            {exportingPdf ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Feather name="file-text" size={16} color="#fff" />
            )}
            <Text style={styles.exportBtnText}>
              {exportingPdf ? "Generating A4 PDF..." : "Export A4 PDF - All Orders"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Orders Table */}
        <View
          style={[
            styles.tableCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.tableTopHeader}>
            <Text style={[styles.tableTitle, { color: colors.foreground }]}>
              Orders ({filteredOrders.length})
            </Text>
            <Text style={[styles.tableHint, { color: colors.mutedForeground }]}>
              Tap row for details
            </Text>
          </View>

          {filteredOrders.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Feather name="inbox" size={36} color={colors.mutedForeground} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No orders found</Text>
              <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                Try changing the date range or order type filter
              </Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={true}>
              <View>
                <View
                  style={[
                    styles.tableRow,
                    styles.tableHeaderRow,
                    { backgroundColor: colors.secondary, borderBottomColor: colors.border },
                  ]}
                >
                  <Text style={[styles.thText, styles.colOrderNo, { color: colors.foreground }]}>
                    Order #
                  </Text>
                  <Text style={[styles.thText, styles.colDate, { color: colors.foreground }]}>
                    Date
                  </Text>
                  <Text style={[styles.thText, styles.colType, { color: colors.foreground }]}>
                    Order Type
                  </Text>
                  <Text style={[styles.thText, styles.colRevised, { color: colors.foreground }]}>
                    Status
                  </Text>
                  <Text style={[styles.thText, styles.colDelivery, { color: colors.foreground }]}>
                    Delivery
                  </Text>
                  <Text
                    style={[
                      styles.thText,
                      styles.colAmount,
                      styles.rightAlign,
                      { color: colors.foreground },
                    ]}
                  >
                    Final Amount
                  </Text>
                </View>

                {filteredOrders.map((order, index) => {
                  const orderNo = orderNumberMap.get(order.id) ?? "#---";
                  const orderType = getOrderTypeBadge(order);
                  const typeColor = getOrderTypeColor(orderType, colors.primary);
                  const rev = getOrderRevisionSummary(order, data.orders);
                  const deliveryChecked = Boolean(order.deliveryCheck);
                  const fin = getOrderFinancials(order);

                  return (
                    <TouchableOpacity
                      key={order.id}
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push({ pathname: "/order-detail", params: { orderId: order.id } });
                      }}
                      style={[
                        styles.tableRow,
                        {
                          borderBottomColor: colors.border,
                          backgroundColor:
                            index % 2 === 1 ? colors.surfaceElevated : colors.card,
                        },
                      ]}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.tdTextBold,
                          styles.colOrderNo,
                          { color: colors.primary },
                        ]}
                      >
                        {orderNo}
                      </Text>
                      <Text style={[styles.tdText, styles.colDate, { color: colors.foreground }]}>
                        {formatDateTime(order.date)}
                      </Text>
                      <View style={styles.colType}>
                        <View style={[styles.typeBadge, { backgroundColor: `${typeColor}1E` }]}>
                          <Text style={[styles.typeBadgeText, { color: typeColor }]}>
                            {orderType}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.colRevised}>
                        <View
                          style={[
                            styles.statusChip,
                            {
                              backgroundColor: rev.isRevised
                                ? "#EA580C20"
                                : `${colors.success}20`,
                              borderColor: rev.isRevised ? "#EA580C" : colors.success,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusChipText,
                              {
                                color: rev.isRevised ? "#EA580C" : colors.success,
                              },
                            ]}
                          >
                            {rev.statusLabel}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.colDelivery}>
                        <View
                          style={[
                            styles.statusChip,
                            {
                              backgroundColor: deliveryChecked
                                ? `${colors.success}20`
                                : colors.secondary,
                              borderColor: deliveryChecked ? colors.success : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusChipText,
                              {
                                color: deliveryChecked
                                  ? colors.success
                                  : colors.mutedForeground,
                              },
                            ]}
                          >
                            {deliveryChecked ? "Delivery Checked" : "Not Checked"}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.tdTextBold,
                          styles.colAmount,
                          styles.rightAlign,
                          { color: colors.foreground },
                        ]}
                      >
                        {fmtRs(fin.finalAmount)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>

        {/* Product Summary Grouped by BaseName + Packsize */}
        <View
          style={[
            styles.tableCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.tableTopHeader}>
            <Text style={[styles.tableTitle, { color: colors.foreground }]}>
              Product Summary ({productGroups.length})
            </Text>
            <Text style={[styles.tableHint, { color: colors.mutedForeground }]}>
              Grouped by product &amp; size
            </Text>
          </View>

          {productGroups.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Feather name="package" size={30} color={colors.mutedForeground} />
              <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                No products in selected orders
              </Text>
            </View>
          ) : (
            <View style={styles.groupListWrap}>
              {productGroups.map((group) => (
                <View
                  key={group.groupKey}
                  style={[
                    styles.groupCard,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.groupHeaderRow}>
                    <Text style={[styles.groupTitle, { color: colors.foreground }]}>
                      {group.displayTitle}
                    </Text>
                    <Text style={[styles.groupTotalVal, { color: colors.primary }]}>
                      {fmtRs(group.totalNetValue)}
                    </Text>
                  </View>
                  <Text style={[styles.groupSubTotal, { color: colors.mutedForeground }]}>
                    Total: {group.totalCtns} {group.totalCtns === 1 ? "ctn" : "ctns"} across{" "}
                    {group.orderCount} {group.orderCount === 1 ? "order" : "orders"}
                  </Text>
                  <View style={[styles.codeBreakdownList, { borderTopColor: colors.border }]}>
                    {group.codes.map((c) => (
                      <View key={c.productCode} style={styles.codeBreakdownRow}>
                        <Text style={[styles.codeBreakdownCode, { color: colors.foreground }]}>
                          #{c.productCode}
                        </Text>
                        <View
                          style={[
                            styles.codeStatusTag,
                            {
                              backgroundColor: c.isInactive
                                ? colors.muted
                                : `${colors.success}18`,
                              borderColor: c.isInactive ? colors.border : colors.success,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.codeStatusText,
                              {
                                color: c.isInactive ? colors.mutedForeground : colors.success,
                              },
                            ]}
                          >
                            {c.isInactive ? "Inactive" : "Active"}
                          </Text>
                        </View>
                        <Text
                          style={[styles.codeBreakdownStats, { color: colors.mutedForeground }]}
                        >
                          {c.totalCtns} {c.totalCtns === 1 ? "ctn" : "ctns"} ·{" "}
                          {fmtRs(c.totalNetValue)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Custom Date Calendar Modal */}
      <Modal
        visible={datePickerTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setDatePickerTarget(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setDatePickerTarget(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.calendarCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.calendarNav}>
              <TouchableOpacity
                onPress={() => changeCalendarMonth(-1)}
                style={styles.calendarNavBtn}
              >
                <Feather name="chevron-left" size={20} color={colors.foreground} />
              </TouchableOpacity>
              <Text style={[styles.calendarTitle, { color: colors.foreground }]}>
                {REPORT_MONTH_NAMES[calendarMonth]} {calendarYear}
              </Text>
              <TouchableOpacity
                onPress={() => changeCalendarMonth(1)}
                style={styles.calendarNavBtn}
              >
                <Feather name="chevron-right" size={20} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekdayRow}>
              {REPORT_WEEKDAYS.map((d) => (
                <Text
                  key={d}
                  style={[styles.weekdayText, { color: colors.mutedForeground }]}
                >
                  {d}
                </Text>
              ))}
            </View>

            <View style={styles.daysGrid}>
              {calendarCells.map((day, idx) => {
                if (day === null) {
                  return <View key={`empty-${idx}`} style={styles.dayCell} />;
                }
                const ymd = toYMD(calendarYear, calendarMonth, day);
                const activeVal =
                  datePickerTarget === "start" ? customStartDate : customEndDate;
                const isSelected = ymd === activeVal;
                return (
                  <TouchableOpacity
                    key={ymd}
                    onPress={() => selectCalendarDay(day)}
                    style={[
                      styles.dayCell,
                      isSelected && { backgroundColor: colors.primary, borderRadius: 8 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        { color: isSelected ? "#fff" : colors.foreground },
                      ]}
                    >
                      {day}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  scrollContent: { padding: 14, gap: 12 },

  filterCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  filterLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetPill: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  presetPillText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  customDateRow: { flexDirection: "row", gap: 8 },
  dateInputBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  dateInputLabel: { fontSize: 10, fontFamily: "Inter_500Medium" },
  dateInputValRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateInputVal: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  typeFilterRow: { flexDirection: "row", gap: 6 },
  typePill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  typePillText: { fontSize: 12, fontFamily: "Inter_700Bold" },

  summaryCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 12 },
  summaryStatsRow: { flexDirection: "row", alignItems: "center" },
  summaryStatBox: { flex: 1, alignItems: "center", gap: 3 },
  summaryStatLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  summaryStatVal: { fontSize: 18, fontFamily: "Inter_700Bold" },
  summaryDivider: { width: 1, height: 34 },
  exportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  exportBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },

  tableCard: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  tableTopHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  tableTitle: { fontSize: 14, fontFamily: "Inter_700Bold" },
  tableHint: { fontSize: 11, fontFamily: "Inter_500Medium" },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    gap: 10,
  },
  tableHeaderRow: { paddingVertical: 9 },
  thText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  tdText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  tdTextBold: { fontSize: 12, fontFamily: "Inter_700Bold" },
  rightAlign: { textAlign: "right" },
  colOrderNo: { width: 64 },
  colDate: { width: 136 },
  colType: { width: 78, alignItems: "flex-start" },
  colRevised: { width: 92, alignItems: "flex-start" },
  colDelivery: { width: 122, alignItems: "flex-start" },
  colAmount: { width: 106 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  typeBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  statusChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 100,
    borderWidth: 1,
  },
  statusChipText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  emptyWrap: { alignItems: "center", paddingVertical: 34, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },

  groupListWrap: { paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  groupCard: { borderRadius: 10, borderWidth: 1, padding: 11, gap: 6 },
  groupHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  groupTitle: { flex: 1, fontSize: 13, fontFamily: "Inter_700Bold" },
  groupTotalVal: { fontSize: 13, fontFamily: "Inter_700Bold" },
  groupSubTotal: { fontSize: 11, fontFamily: "Inter_500Medium" },
  codeBreakdownList: { borderTopWidth: 1, paddingTop: 6, gap: 5 },
  codeBreakdownRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  codeBreakdownCode: { fontSize: 11, fontFamily: "Inter_700Bold" },
  codeStatusTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 100,
    borderWidth: 1,
  },
  codeStatusText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  codeBreakdownStats: { fontSize: 11, fontFamily: "Inter_500Medium", marginLeft: "auto" },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  calendarCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  calendarNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  calendarNavBtn: { padding: 6 },
  calendarTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  weekdayRow: { flexDirection: "row" },
  weekdayText: { flex: 1, textAlign: "center", fontSize: 11, fontFamily: "Inter_600SemiBold" },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: { width: "14.2857%", height: 36, alignItems: "center", justifyContent: "center" },
  dayText: { fontSize: 13, fontFamily: "Inter_500Medium" },
});
