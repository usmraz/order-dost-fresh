import {
 ArchivedOrder,
 isOrderSuperseded,
 useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { resolveProductGroupDescriptor } from "@/utils/orderReport";
import { normalizeCode } from "@/utils/priceListPdf";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type DatePreset = "today" | "week" | "month" | "custom";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toYMD(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function getTodayYMD(): string {
  const now = new Date();
  return toYMD(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseYMD(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function formatShortDate(iso: string): string {
  if (!iso) return "";
  const parsed = parseYMD(iso);
  const d = parsed ? new Date(parsed.year, parsed.month, parsed.day) : new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtRs(n: number): string {
  return `Rs ${Math.round(n).toLocaleString("en-PK")}`;
}

function getDateRange(
  preset: DatePreset,
  customStart: string,
  customEnd: string
): { start: Date; end: Date } {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { start, end: endOfToday };
  }
  if (preset === "week") {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek, 0, 0, 0, 0);
    return { start, end: endOfToday };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { start, end: endOfToday };
  }

  const parsedStart = parseYMD(customStart);
  const parsedEnd = parseYMD(customEnd);
  const start = parsedStart
    ? new Date(parsedStart.year, parsedStart.month, parsedStart.day, 0, 0, 0, 0)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const end = parsedEnd
    ? new Date(parsedEnd.year, parsedEnd.month, parsedEnd.day, 23, 59, 59, 999)
    : endOfToday;
  return start <= end ? { start, end } : { start: end, end: start };
}

function isInRange(iso: string, start: Date, end: Date): boolean {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return false;
  return d >= start && d <= end;
}

interface RevisionDiff {
  removed: { productName: string; quantity: number }[];
  added: { productName: string; quantity: number }[];
  qtyChanged: { productName: string; oldQty: number; newQty: number }[];
}

function computeRevisionDiff(orig: ArchivedOrder, revised: ArchivedOrder): RevisionDiff {
  const origMap = new Map(orig.items.map((i) => [i.productCode, i]));
  const revMap = new Map(revised.items.map((i) => [i.productCode, i]));

  const removed: RevisionDiff["removed"] = [];
  const added: RevisionDiff["added"] = [];
  const qtyChanged: RevisionDiff["qtyChanged"] = [];

  for (const origItem of orig.items) {
    const revItem = revMap.get(origItem.productCode);
    if (!revItem) {
      removed.push({ productName: origItem.productName, quantity: origItem.quantity });
    } else if (origItem.quantity !== revItem.quantity) {
      qtyChanged.push({
        productName: revItem.productName,
        oldQty: origItem.quantity,
        newQty: revItem.quantity,
      });
    }
  }

  for (const revItem of revised.items) {
    if (!origMap.has(revItem.productCode)) {
      added.push({ productName: revItem.productName, quantity: revItem.quantity });
    }
  }

  return { removed, added, qtyChanged };
}

export default function OrderOutcomeReportScreen() {
  const { colors } = useTheme();
  const { data } = useAppData();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  // Draft filter selections (applied when user taps Show Report)
  const [datePreset, setDatePreset] = useState<DatePreset>("month");
  const [customStartDate, setCustomStartDate] = useState<string>(getTodayYMD());
  const [customEndDate, setCustomEndDate] = useState<string>(getTodayYMD());
  const [selectedProductCode, setSelectedProductCode] = useState<string>("ALL");

  // Applied filters
  const [appliedFilters, setAppliedFilters] = useState<{
    preset: DatePreset;
    customStart: string;
    customEnd: string;
    productCode: string;
  }>({
    preset: "month",
    customStart: getTodayYMD(),
    customEnd: getTodayYMD(),
    productCode: "ALL",
  });

  // Modals & expand state
  const [productPickerVisible, setProductPickerVisible] = useState(false);
  const [datePickerTarget, setDatePickerTarget] = useState<"start" | "end" | null>(null);
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth());
  const [expandedRevisedId, setExpandedRevisedId] = useState<string | null>(null);
  const [expandedDeliveryId, setExpandedDeliveryId] = useState<string | null>(null);

  const productOptions = useMemo(() => {
    const groupMap = new Map<
      string,
      { key: string; label: string; codes: Set<string>; codeList: string[] }
    >();
    const addEntry = (code: string, name: string) => {
      const desc = resolveProductGroupDescriptor(code, name, data.products);
      const normCode = normalizeCode(code);
      const existing = groupMap.get(desc.groupKey);
      if (existing) {
        if (!existing.codes.has(normCode)) {
          existing.codes.add(normCode);
          existing.codeList.push(code);
        }
      } else {
        groupMap.set(desc.groupKey, {
          key: desc.groupKey,
          label: desc.displayTitle,
          codes: new Set([normCode]),
          codeList: [code],
        });
      }
    };

    for (const p of data.products) {
      addEntry(p.code, p.name);
    }
    for (const o of data.orders) {
      for (const i of o.items) {
        addEntry(i.productCode, i.productName);
      }
    }
    return Array.from(groupMap.values())
      .map((g) => ({
        code: g.key,
        name: g.label,
        codes: g.codes,
        codesLabel: g.codeList.map((c) => `#${c}`).join(", "),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [data.products, data.orders]);

  const appliedProductCodesSet = useMemo(() => {
    if (appliedFilters.productCode === "ALL") return null;
    return productOptions.find((p) => p.code === appliedFilters.productCode)?.codes ?? null;
  }, [appliedFilters.productCode, productOptions]);

  const selectedProductLabel = useMemo(() => {
    if (selectedProductCode === "ALL") return "All Products";
    const found = productOptions.find((p) => p.code === selectedProductCode);
    return found ? `${found.name} (${found.codesLabel})` : "All Products";
  }, [selectedProductCode, productOptions]);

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

  const handleShowReport = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setAppliedFilters({
      preset: datePreset,
      customStart: customStartDate,
      customEnd: customEndDate,
      productCode: selectedProductCode,
    });
  };

  const { start: rangeStart, end: rangeEnd } = useMemo(
    () =>
      getDateRange(
        appliedFilters.preset,
        appliedFilters.customStart,
        appliedFilters.customEnd
      ),
    [appliedFilters]
  );

  // SECTION 1: Revised Orders
  const revisedOrdersList = useMemo(() => {
    return data.orders
      .filter((order) => {
        if (!order.revisedFromOrderId && !order.revisedFromDate) return false;
        if (!isInRange(order.date, rangeStart, rangeEnd)) return false;
        if (!appliedProductCodesSet) return true;
        const orig = order.revisedFromOrderId
          ? data.orders.find((o) => o.id === order.revisedFromOrderId)
          : undefined;
        const inRev = order.items.some((i) => appliedProductCodesSet.has(normalizeCode(i.productCode)));
        const inOrig =
          orig?.items.some((i) => appliedProductCodesSet.has(normalizeCode(i.productCode))) ?? false;
        return inRev || inOrig;
      })
      .map((rev) => {
        const orig = rev.revisedFromOrderId
          ? data.orders.find((o) => o.id === rev.revisedFromOrderId)
          : undefined;
        return {
          revised: rev,
          original: orig,
          diff: orig ? computeRevisionDiff(orig, rev) : null,
        };
      });
  }, [data.orders, rangeStart, rangeEnd, appliedProductCodesSet]);

  // SECTION 2: Delivery Check Orders (exclude superseded old orders)
  const deliveryCheckedList = useMemo(() => {
    return data.orders.filter((order) => {
      if (isOrderSuperseded(order, data.orders)) return false;
      if (!order.deliveryCheck) return false;
      const checkDate = order.deliveryCheck.checkedAt || order.date;
      if (!isInRange(checkDate, rangeStart, rangeEnd)) return false;
      if (!appliedProductCodesSet) return true;
      return order.deliveryCheck.items.some((i) =>
        appliedProductCodesSet.has(normalizeCode(i.productCode))
      );
    });
  }, [data.orders, rangeStart, rangeEnd, appliedProductCodesSet]);

  // SECTION 3: Shortage / Not Available Summary (grouped by BaseName + Packsize)
  const shortageSummary = useMemo(() => {
    const groupMap = new Map<
      string,
      {
        groupKey: string;
        displayTitle: string;
        totalShortageQty: number;
        orderIds: Set<string>;
        missingAmount: number;
        codeMap: Map<
          string,
          {
            productCode: string;
            isInactive: boolean;
            totalShortageQty: number;
            orderIds: Set<string>;
            missingAmount: number;
          }
        >;
      }
    >();
    const shortageOrderIds = new Set<string>();
    let totalMissingAmount = 0;

    for (const order of deliveryCheckedList) {
      if (!order.deliveryCheck) continue;
      const orderNetRatio = order.grossTotal > 0 ? order.netTotal / order.grossTotal : 1;

      for (const dItem of order.deliveryCheck.items) {
        if (dItem.shortageQty <= 0) continue;
        if (
          appliedProductCodesSet &&
          !appliedProductCodesSet.has(normalizeCode(dItem.productCode))
        ) {
          continue;
        }

        const archivedItem = order.items.find(
          (i) => i.productCode === dItem.productCode
        );
        const product = data.products.find((p) => p.code === dItem.productCode);

        let netPerCarton: number;
        if (archivedItem && archivedItem.quantity > 0 && archivedItem.pricePerPack !== undefined) {
          netPerCarton = archivedItem.netValue / archivedItem.quantity;
        } else {
          const rawPerCarton =
            archivedItem && archivedItem.quantity > 0
              ? archivedItem.netValue / archivedItem.quantity
              : product
                ? product.pricePerPack * (Number(product.packSize) || 1)
                : 0;

          if (product) {
            const baseRates = data.categoryDiscounts[product.category] ?? {
              Cash: 0,
              BG: 0,
              Credit: 0,
            };
            const baseMode = order.paymentMode === "ABS" ? "Cash" : order.paymentMode;
            const baseRate = baseRates[baseMode];
            const absPolicyId =
              order.paymentMode === "Cash" || order.paymentMode === "ABS"
                ? archivedItem?.absPolicyId ?? order.absPolicyId
                : null;
            const extraRate = absPolicyId
              ? data.absPolicies.find((p) => p.id === absPolicyId)?.extraDiscountPercent ?? 0
              : 0;
            netPerCarton = rawPerCarton * (1 - (baseRate + extraRate) / 100);
          } else {
            netPerCarton = rawPerCarton * orderNetRatio;
          }
        }

        const itemMissingAmount = netPerCarton * dItem.shortageQty;
        totalMissingAmount += itemMissingAmount;
        shortageOrderIds.add(order.id);

        const desc = resolveProductGroupDescriptor(
          dItem.productCode,
          dItem.productName,
          data.products
        );
        let grp = groupMap.get(desc.groupKey);
        if (!grp) {
          grp = {
            groupKey: desc.groupKey,
            displayTitle: desc.displayTitle,
            totalShortageQty: 0,
            orderIds: new Set([order.id]),
            missingAmount: 0,
            codeMap: new Map(),
          };
          groupMap.set(desc.groupKey, grp);
        }
        grp.totalShortageQty += dItem.shortageQty;
        grp.orderIds.add(order.id);
        grp.missingAmount += itemMissingAmount;

        const normCode = normalizeCode(dItem.productCode);
        const existingCode = grp.codeMap.get(normCode);
        if (existingCode) {
          existingCode.totalShortageQty += dItem.shortageQty;
          existingCode.orderIds.add(order.id);
          existingCode.missingAmount += itemMissingAmount;
        } else {
          grp.codeMap.set(normCode, {
            productCode: dItem.productCode,
            isInactive: desc.isInactive,
            totalShortageQty: dItem.shortageQty,
            orderIds: new Set([order.id]),
            missingAmount: itemMissingAmount,
          });
        }
      }
    }

    const rows = Array.from(groupMap.values())
      .map((r) => ({
        groupKey: r.groupKey,
        displayTitle: r.displayTitle,
        totalShortageQty: r.totalShortageQty,
        orderCount: r.orderIds.size,
        missingAmount: r.missingAmount,
        codes: Array.from(r.codeMap.values())
          .map((c) => ({
            productCode: c.productCode,
            isInactive: c.isInactive,
            totalShortageQty: c.totalShortageQty,
            orderCount: c.orderIds.size,
            missingAmount: c.missingAmount,
          }))
          .sort((a, b) => a.productCode.localeCompare(b.productCode)),
      }))
      .sort((a, b) => b.missingAmount - a.missingAmount);

    return {
      rows,
      totalMissingAmount,
      totalShortageOrders: shortageOrderIds.size,
    };
  }, [
    deliveryCheckedList,
    appliedProductCodesSet,
    data.products,
    data.categoryDiscounts,
    data.absPolicies,
  ]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Order Outcome Report</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
              {formatShortDate(rangeStart.toISOString())} – {formatShortDate(rangeEnd.toISOString())}
            </Text>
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
        {/* ── Filters Card ── */}
        <View
          style={[
            styles.filterCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>DATE FILTER</Text>
          <View style={styles.presetRow}>
            {(
              [
                { key: "today", label: "Today" },
                { key: "week", label: "This Week" },
                { key: "month", label: "This Month" },
                { key: "custom", label: "Custom Date" },
              ] as { key: DatePreset; label: string }[]
            ).map((opt) => {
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

          <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>
            PRODUCT FILTER
          </Text>
          <TouchableOpacity
            onPress={() => setProductPickerVisible(true)}
            style={[
              styles.dropdownBtn,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
            activeOpacity={0.8}
          >
            <Text
              style={[styles.dropdownText, { color: colors.foreground }]}
              numberOfLines={1}
            >
              {selectedProductLabel}
            </Text>
            <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleShowReport}
            style={[styles.showReportBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.85}
          >
            <Feather name="filter" size={15} color="#fff" />
            <Text style={styles.showReportBtnText}>Show Report</Text>
          </TouchableOpacity>
        </View>

        {/* ── SECTION 1: REVISED ORDERS ── */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              1. Revised Orders
            </Text>
            <View style={[styles.countBadge, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                {revisedOrdersList.length}
              </Text>
            </View>
          </View>

          {revisedOrdersList.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: colors.mutedForeground }]}>
              No revised orders in this period
            </Text>
          ) : (
            revisedOrdersList.map(({ revised, original, diff }) => {
              const expanded = expandedRevisedId === revised.id;
              return (
                <TouchableOpacity
                  key={revised.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setExpandedRevisedId(expanded ? null : revised.id);
                  }}
                  style={[
                    styles.itemSubCard,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowMetaLabel, { color: colors.mutedForeground }]}>
                        Original:{" "}
                        <Text style={{ color: colors.foreground }}>
                          {formatDateTime(original?.date ?? revised.revisedFromDate ?? "")}
                        </Text>
                      </Text>
                      <Text style={[styles.rowMetaLabel, { color: colors.mutedForeground }]}>
                        Revised:{" "}
                        <Text style={{ color: colors.foreground }}>
                          {formatDateTime(revised.date)}
                        </Text>
                      </Text>
                    </View>
                    <Feather
                      name={expanded ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={colors.mutedForeground}
                    />
                  </View>

                  <View style={styles.totalsPairRow}>
                    <Text style={[styles.totalPairText, { color: colors.mutedForeground }]}>
                      Original Total:{" "}
                      <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold" }}>
                        {original ? fmtRs(original.netTotal) : "—"}
                      </Text>
                    </Text>
                    <Text style={[styles.totalPairText, { color: colors.mutedForeground }]}>
                      Revised Total:{" "}
                      <Text style={{ color: colors.primary, fontFamily: "Inter_700Bold" }}>
                        {fmtRs(revised.netTotal)}
                      </Text>
                    </Text>
                  </View>

                  {expanded && (
                    <View style={[styles.expandedBox, { borderTopColor: colors.border }]}>
                      <Text style={[styles.whatChangedTitle, { color: colors.foreground }]}>
                        What Changed:
                      </Text>
                      {!diff ? (
                        <Text style={[styles.diffEmptyText, { color: colors.mutedForeground }]}>
                          Original order details unavailable
                        </Text>
                      ) : diff.removed.length === 0 &&
                        diff.added.length === 0 &&
                        diff.qtyChanged.length === 0 ? (
                        <Text style={[styles.diffEmptyText, { color: colors.mutedForeground }]}>
                          No product quantity changes
                        </Text>
                      ) : (
                        <View style={{ gap: 4 }}>
                          {diff.removed.map((r, idx) => (
                            <Text
                              key={`rem-${idx}`}
                              style={[styles.diffLine, { color: colors.destructive }]}
                            >
                              Removed: {r.productName} - {r.quantity}{" "}
                              {r.quantity === 1 ? "ctn" : "ctns"}
                            </Text>
                          ))}
                          {diff.added.map((a, idx) => (
                            <Text
                              key={`add-${idx}`}
                              style={[styles.diffLine, { color: colors.success }]}
                            >
                              Added: {a.productName} - {a.quantity}{" "}
                              {a.quantity === 1 ? "ctn" : "ctns"}
                            </Text>
                          ))}
                          {diff.qtyChanged.map((q, idx) => (
                            <Text
                              key={`qty-${idx}`}
                              style={[styles.diffLine, { color: "#b8860b" }]}
                            >
                              Qty Changed: {q.productName} {q.oldQty} -&gt; {q.newQty}{" "}
                              {q.newQty === 1 ? "ctn" : "ctns"}
                            </Text>
                          ))}
                        </View>
                      )}
                    </View>
                  )}
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* ── SECTION 2: DELIVERY CHECK ── */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              2. Delivery Check
            </Text>
            <View style={[styles.countBadge, { backgroundColor: `${colors.primary}18` }]}>
              <Text style={[styles.countBadgeText, { color: colors.primary }]}>
                {deliveryCheckedList.length}
              </Text>
            </View>
          </View>

          {deliveryCheckedList.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: colors.mutedForeground }]}>
              No delivery checks in this period
            </Text>
          ) : (
            deliveryCheckedList.map((order) => {
              const dc = order.deliveryCheck!;
              const expanded = expandedDeliveryId === order.id;
              const isOk = dc.status === "OK";
              const visibleItems = !appliedProductCodesSet
                ? dc.items
                : dc.items.filter((i) => appliedProductCodesSet.has(normalizeCode(i.productCode)));

              return (
                <TouchableOpacity
                  key={order.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setExpandedDeliveryId(expanded ? null : order.id);
                  }}
                  style={[
                    styles.itemSubCard,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[styles.rowMetaLabel, { color: colors.mutedForeground }]}>
                        Order Date:{" "}
                        <Text style={{ color: colors.foreground }}>
                          {formatDateTime(order.date)}
                        </Text>
                      </Text>
                      <Text style={[styles.rowMetaLabel, { color: colors.mutedForeground }]}>
                        Check Date:{" "}
                        <Text style={{ color: colors.foreground }}>
                          {formatDateTime(dc.checkedAt)}
                        </Text>
                      </Text>
                    </View>
                    <Feather
                      name={expanded ? "chevron-up" : "chevron-down"}
                      size={16}
                      color={colors.mutedForeground}
                    />
                  </View>

                  <View style={styles.statusRow}>
                    <View
                      style={[
                        styles.statusBadge,
                        isOk
                          ? { backgroundColor: `${colors.success}20`, borderColor: colors.success }
                          : { backgroundColor: "#F9E21928", borderColor: "#b8860b" },
                      ]}
                    >
                      <Feather
                        name={isOk ? "check-circle" : "alert-circle"}
                        size={11}
                        color={isOk ? colors.success : "#b8860b"}
                      />
                      <Text
                        style={[
                          styles.statusBadgeText,
                          { color: isOk ? colors.success : "#b8860b" },
                        ]}
                      >
                        {isOk ? "Received - OK" : "Received - With Changes"}
                      </Text>
                    </View>
                  </View>

                  {expanded && (
                    <View style={[styles.expandedBox, { borderTopColor: colors.border }]}>
                      {visibleItems.map((item) => (
                        <View
                          key={item.productCode}
                          style={[styles.dcItemRow, { borderBottomColor: colors.border }]}
                        >
                          <Text style={[styles.dcItemName, { color: colors.foreground }]}>
                            {item.productName}
                          </Text>
                          <Text style={[styles.dcItemStats, { color: colors.mutedForeground }]}>
                            Ordered: {item.orderedQty} vs Received: {item.receivedQty}
                            {item.shortageQty > 0 ? ` · Shortage: ${item.shortageQty}` : ""}
                          </Text>
                          {item.shortageQty > 0 && item.reason && (
                            <Text style={[styles.dcItemReason, { color: colors.destructive }]}>
                              Reason: {item.reason}
                            </Text>
                          )}
                          {item.excessQty > 0 && (
                            <Text style={[styles.dcItemReason, { color: "#b8860b" }]}>
                              Reason: Excess (+{item.excessQty})
                            </Text>
                          )}
                        </View>
                      ))}
                    </View>
                  )}
                </TouchableOpacity>
              );
            })
          )}
        </View>

        {/* ── SECTION 3: SHORTAGE / NOT AVAILABLE SUMMARY ── */}
        <View
          style={[
            styles.sectionCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              3. Shortage / Not Available Summary
            </Text>
            <View style={[styles.countBadge, { backgroundColor: `${colors.destructive}18` }]}>
              <Text style={[styles.countBadgeText, { color: colors.destructive }]}>
                {shortageSummary.rows.length}
              </Text>
            </View>
          </View>

          {shortageSummary.rows.length === 0 ? (
            <Text style={[styles.emptySectionText, { color: colors.mutedForeground }]}>
              No shortages in this period
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              {shortageSummary.rows.map((r) => (
                <View
                  key={r.groupKey}
                  style={[
                    styles.shortageSummaryRow,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.shortageSummaryText, { color: colors.foreground }]}>
                    {r.displayTitle} - Short {r.totalShortageQty}{" "}
                    {r.totalShortageQty === 1 ? "ctn" : "ctns"} in {r.orderCount}{" "}
                    {r.orderCount === 1 ? "order" : "orders"} - Missing Amount{" "}
                    {fmtRs(r.missingAmount)}
                  </Text>
                  <View style={{ marginTop: 4, gap: 2 }}>
                    {r.codes.map((c) => (
                      <Text
                        key={c.productCode}
                        style={[styles.dcItemStats, { color: colors.mutedForeground }]}
                      >
                        #{c.productCode} ({c.isInactive ? "Inactive" : "Active"}): Short{" "}
                        {c.totalShortageQty} {c.totalShortageQty === 1 ? "ctn" : "ctns"} ·{" "}
                        {fmtRs(c.missingAmount)}
                      </Text>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={[styles.summaryTotalsBox, { borderTopColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.summaryTotalLabel, { color: colors.mutedForeground }]}>
                Total Missing Amount:
              </Text>
              <Text style={[styles.summaryTotalVal, { color: colors.destructive }]}>
                {fmtRs(shortageSummary.totalMissingAmount)}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={[styles.summaryTotalLabel, { color: colors.mutedForeground }]}>
                Total Shortage Orders:
              </Text>
              <Text style={[styles.summaryTotalVal, { color: colors.foreground }]}>
                {shortageSummary.totalShortageOrders}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Product Filter Picker Modal */}
      <Modal
        visible={productPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setProductPickerVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setProductPickerVisible(false)}
        >
          <View
            style={[
              styles.pickerModalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Filter by Product
            </Text>
            <FlatList
              data={[{ code: "ALL", name: "All Products", codesLabel: "" }, ...productOptions]}
              keyExtractor={(item) => item.code}
              style={{ maxHeight: 340 }}
              renderItem={({ item }) => {
                const selected = selectedProductCode === item.code;
                return (
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedProductCode(item.code);
                      setProductPickerVisible(false);
                    }}
                    style={[
                      styles.pickerRow,
                      {
                        backgroundColor: selected ? `${colors.primary}18` : "transparent",
                        borderBottomColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickerRowText,
                        { color: selected ? colors.primary : colors.foreground },
                      ]}
                      numberOfLines={1}
                    >
                      {item.code === "ALL" ? "All Products" : `${item.name} (${item.codesLabel})`}
                    </Text>
                    {selected && <Feather name="check" size={16} color={colors.primary} />}
                  </TouchableOpacity>
                );
              }}
            />
          </View>
        </TouchableOpacity>
      </Modal>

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
                {MONTH_NAMES[calendarMonth]} {calendarYear}
              </Text>
              <TouchableOpacity
                onPress={() => changeCalendarMonth(1)}
                style={styles.calendarNavBtn}
              >
                <Feather name="chevron-right" size={20} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((d) => (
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
  scrollContent: { padding: 14, gap: 14 },
  filterCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  filterLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.8 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  presetPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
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
  dropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  dropdownText: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  showReportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 2,
  },
  showReportBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  sectionCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  countBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 100 },
  countBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  emptySectionText: { fontSize: 13, fontFamily: "Inter_400Regular", paddingVertical: 6 },
  itemSubCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowMetaLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  totalsPairRow: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  totalPairText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  expandedBox: { borderTopWidth: 1, paddingTop: 8, gap: 6 },
  whatChangedTitle: { fontSize: 12, fontFamily: "Inter_700Bold" },
  diffEmptyText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  diffLine: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  statusRow: { flexDirection: "row" },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  dcItemRow: { borderBottomWidth: 1, paddingBottom: 6, marginBottom: 4, gap: 2 },
  dcItemName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  dcItemStats: { fontSize: 12, fontFamily: "Inter_400Regular" },
  dcItemReason: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  shortageSummaryRow: { borderRadius: 10, borderWidth: 1, padding: 10 },
  shortageSummaryText: { fontSize: 13, fontFamily: "Inter_600SemiBold", lineHeight: 19 },
  summaryTotalsBox: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
  summaryTotalLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  summaryTotalVal: { fontSize: 15, fontFamily: "Inter_700Bold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  pickerModalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  modalTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  pickerRowText: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  calendarCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  calendarNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calendarNavBtn: { padding: 6 },
  calendarTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  weekdayRow: { flexDirection: "row" },
  weekdayText: { flex: 1, textAlign: "center", fontSize: 11, fontFamily: "Inter_600SemiBold" },
  daysGrid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.2857%",
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  dayText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});
