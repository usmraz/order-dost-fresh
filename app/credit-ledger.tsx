import { ScreenBackground, ScreenHeader, SectionHeader } from "@/components/DesignSystem";
import { SortToggleButton } from "@/components/SortToggleButton";
import { Text, TextInput } from "@/components/ScaledText";
import { sortByDate, useSortOrder } from "@/utils/sortPreferences";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import {
  ArchivedOrder,
  computeCreditDueDateYMD,
  getCreditDaysRemaining,
  isOrderSuperseded,
  toLocalCalendarParts,
  useAppData,
} from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { fmtRs, formatShortDate, toYMD } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type CreditFilterTab = "All" | "Unpaid" | "Partial" | "Paid" | "Overdue";
const FILTER_TABS: CreditFilterTab[] = ["All", "Unpaid", "Partial", "Paid", "Overdue"];

interface CreditLedgerEntry {
  order: ArchivedOrder;
  creditTotal: number;
  creditStatus: "Unpaid" | "Partial" | "Paid";
  creditPaidAmount: number;
  creditRemaining: number;
  dueDateYMD: string;
  daysRemaining: number;
}

export default function CreditLedgerScreen() {
  const { colors, isDark } = useTheme();
  const {
    data,
    recordCreditPayment,
    markCreditOrderPaid,
    restoreCreditOrderState,
  } = useAppData();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const [selectedFilter, setSelectedFilter] = useState<CreditFilterTab>("All");
  const [sortOrder, toggleSortOrder] = useSortOrder("credit_ledger", "desc");
  const [actionEntry, setActionEntry] = useState<CreditLedgerEntry | null>(null);
  const [pendingPayEntry, setPendingPayEntry] = useState<CreditLedgerEntry | null>(null);
  const [partialModalEntry, setPartialModalEntry] = useState<CreditLedgerEntry | null>(null);
  const [partialAmountText, setPartialAmountText] = useState("");
  const [partialError, setPartialError] = useState("");

  const { allEntries, totalOrderAmount, totalPaid, totalRemaining, counts } = useMemo(() => {
    const entries: CreditLedgerEntry[] = [];
    let orderSum = 0;
    let paidSum = 0;
    let remainingSum = 0;
    let unpaidCount = 0;
    let partialCount = 0;
    let paidCount = 0;
    let overdueCount = 0;

    for (const order of data.orders) {
      if (isOrderSuperseded(order, data.orders)) continue;
      if (order.paymentMode !== "Credit") continue;

      const creditTotal = order.creditTotal ?? order.finalAmount ?? order.netTotal;
      const creditStatus: "Unpaid" | "Partial" | "Paid" = order.creditStatus ?? "Unpaid";
      const creditPaidAmount =
        order.creditPaidAmount ?? (creditStatus === "Paid" ? creditTotal : 0);
      const creditRemaining = Math.max(0, creditTotal - creditPaidAmount);

      const dueParts = order.creditDueDate
        ? toLocalCalendarParts(order.creditDueDate)
        : null;
      const dueDateYMD = dueParts
        ? toYMD(dueParts.year, dueParts.month, dueParts.day)
        : computeCreditDueDateYMD(order.date);

      const daysRemaining = getCreditDaysRemaining(dueDateYMD);

      orderSum += creditTotal;
      paidSum += creditPaidAmount;
      remainingSum += creditRemaining;

      if (creditStatus !== "Paid") {
        if (creditStatus === "Partial") partialCount += 1;
        else unpaidCount += 1;

        if (daysRemaining < 0) {
          overdueCount += 1;
        }
      } else {
        paidCount += 1;
      }

      entries.push({
        order,
        creditTotal,
        creditStatus,
        creditPaidAmount,
        creditRemaining,
        dueDateYMD,
        daysRemaining,
      });
    }

    const sortedEntries = sortByDate(entries, (e) => e.order.date, sortOrder);

    return {
      allEntries: sortedEntries,
      totalOrderAmount: orderSum,
      totalPaid: paidSum,
      totalRemaining: remainingSum,
      counts: {
        All: entries.length,
        Unpaid: unpaidCount,
        Partial: partialCount,
        Paid: paidCount,
        Overdue: overdueCount,
      },
    };
  }, [data.orders, sortOrder]);

  const filteredEntries = useMemo(() => {
    if (selectedFilter === "All") return allEntries;
    if (selectedFilter === "Unpaid") {
      return allEntries.filter((e) => e.creditStatus === "Unpaid");
    }
    if (selectedFilter === "Partial") {
      return allEntries.filter((e) => e.creditStatus === "Partial");
    }
    if (selectedFilter === "Paid") {
      return allEntries.filter((e) => e.creditStatus === "Paid");
    }
    return allEntries.filter((e) => e.creditStatus !== "Paid" && e.daysRemaining < 0);
  }, [allEntries, selectedFilter]);

  const openPartialModal = (entry: CreditLedgerEntry) => {
    Haptics.selectionAsync();
    setPartialModalEntry(entry);
    setPartialAmountText("");
    setPartialError("");
  };

  const handlePartialAmountChange = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
    setPartialAmountText(normalized);
    if (partialError) setPartialError("");
  };

  const handleQuickFill = (amount: number) => {
    Haptics.selectionAsync();
    setPartialAmountText(String(Number(amount.toFixed(2))));
    setPartialError("");
  };

  const handleConfirmPartialPayment = () => {
    if (!partialModalEntry) return;
    const trimmed = partialAmountText.trim();
    const parsed = parseFloat(trimmed);
    if (trimmed === "" || isNaN(parsed) || parsed <= 0) {
      setPartialError("Enter an amount greater than Rs 0.");
      return;
    }
    if (parsed > partialModalEntry.creditRemaining + 0.0001) {
      setPartialError(
        `Amount cannot exceed remaining ${fmtRs(partialModalEntry.creditRemaining)}.`
      );
      return;
    }
    const clamped = Math.min(parsed, partialModalEntry.creditRemaining);
    const targetEntry = partialModalEntry;
    const orderLabel = `Credit Order · ${formatShortDate(targetEntry.order.date)}`;
    confirmAction(
      "Confirm Partial Payment",
      `Record partial payment of ${fmtRs(clamped)} for ${orderLabel}?`,
      () => {
        const previousCredit = {
          creditTotal: targetEntry.creditTotal,
          creditStatus: targetEntry.creditStatus,
          creditPaidAmount: targetEntry.creditPaidAmount,
          creditDueDate: targetEntry.order.creditDueDate ?? targetEntry.dueDateYMD,
          creditPayments: Array.isArray(targetEntry.order.creditPayments)
            ? [...targetEntry.order.creditPayments]
            : [],
        };
        const nextPaid = targetEntry.creditPaidAmount + clamped;
        const willBeFull = targetEntry.creditTotal - nextPaid <= 0.0001;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        recordCreditPayment(targetEntry.order.id, clamped);
        recordActivity({
          action: "Partial Payment",
          amountText: fmtRs(clamped),
          targetLabel: orderLabel,
          previousValue: `${targetEntry.creditStatus} (Paid: ${fmtRs(
            targetEntry.creditPaidAmount
          )})`,
          newValue: willBeFull
            ? `Paid (${fmtRs(targetEntry.creditTotal)})`
            : `Partial (Paid: ${fmtRs(nextPaid)})`,
          revertPayload: {
            kind: "credit_state",
            orderId: targetEntry.order.id,
            previousCredit,
          },
        });
        setPartialModalEntry(null);
        setPartialAmountText("");
        setPartialError("");
      },
      "Yes, Record Payment"
    );
  };

  const handleConfirmPaid = () => {
    if (!pendingPayEntry) return;
    const targetEntry = pendingPayEntry;
    const previousCredit = {
      creditTotal: targetEntry.creditTotal,
      creditStatus: targetEntry.creditStatus,
      creditPaidAmount: targetEntry.creditPaidAmount,
      creditDueDate: targetEntry.order.creditDueDate ?? targetEntry.dueDateYMD,
      creditPayments: Array.isArray(targetEntry.order.creditPayments)
        ? [...targetEntry.order.creditPayments]
        : [],
    };
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    markCreditOrderPaid(targetEntry.order.id);
    recordActivity({
      action: "Mark Paid",
      amountText: fmtRs(targetEntry.creditRemaining),
      targetLabel: `Credit Order · ${formatShortDate(targetEntry.order.date)}`,
      previousValue: `${targetEntry.creditStatus} (Due: ${formatShortDate(
        targetEntry.dueDateYMD
      )})`,
      newValue: `Paid (${fmtRs(targetEntry.creditTotal)})`,
      revertPayload: {
        kind: "credit_state",
        orderId: targetEntry.order.id,
        previousCredit,
      },
    });
    setPendingPayEntry(null);
  };

  const handleRequestMarkUnpaidAgain = (entry: CreditLedgerEntry) => {
    const restoredDueYMD =
      entry.order.creditDueDate ?? computeCreditDueDateYMD(entry.order.date);
    confirmAction(
      "Mark as Unpaid Again",
      `Mark ${fmtRs(entry.creditTotal)} as Unpaid again?`,
      () => {
        const previousCredit = {
          creditTotal: entry.creditTotal,
          creditStatus: entry.creditStatus,
          creditPaidAmount: entry.creditPaidAmount,
          creditDueDate: restoredDueYMD,
          creditPayments: Array.isArray(entry.order.creditPayments)
            ? [...entry.order.creditPayments]
            : [],
        };
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        restoreCreditOrderState(entry.order.id, {
          creditTotal: entry.creditTotal,
          creditStatus: "Unpaid",
          creditPaidAmount: 0,
          creditDueDate: restoredDueYMD,
          creditPayments: [],
        });
        recordActivity({
          action: "Mark Unpaid (Revert)",
          amountText: fmtRs(entry.creditTotal),
          targetLabel: `Credit Order · ${formatShortDate(entry.order.date)}`,
          previousValue: `Paid (${fmtRs(entry.creditTotal)})`,
          newValue: `Unpaid (Due: ${formatShortDate(restoredDueYMD)})`,
          revertPayload: {
            kind: "credit_state",
            orderId: entry.order.id,
            previousCredit,
          },
        });
      },
      "Yes"
    );
  };

  const openCount = counts.Unpaid + counts.Partial;
  const headerTint = colors.surfaceInner;
  const headerTextColor = isDark ? colors.titleText : colors.primaryText;
  const activeOrangeGradient = `linear-gradient(to right, ${colors.primaryCtaStart} 0%, ${colors.primaryCtaEnd} 100%)`;
  const inactiveTabBg = isDark ? colors.tileBg : colors.card;
  const inactiveTabBorder = colors.border;
  const inactiveTabText = colors.mutedForeground;
  const warmAccentText = isDark ? colors.amberText : colors.primaryText;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Credit Ledger"
        subtitle="90-day credit payables & payments"
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Totals Card: Total Order Amount, Total Paid, Total Remaining */}
        <View style={[getCardStyle(isDark, 16), styles.totalsCard]}>
          <SectionHeader>CREDIT SUMMARY</SectionHeader>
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
                Total Order Amount
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[styles.totalVal, { color: colors.titleText }]}
              >
                {fmtRs(totalOrderAmount)}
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
                Total Paid
              </Text>
              <Text
                selectable
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.65}
                style={[styles.totalVal, { color: colors.success }]}
              >
                {fmtRs(totalPaid)}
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
                  { color: totalRemaining > 0 ? colors.destructive : colors.success },
                ]}
              >
                {fmtRs(totalRemaining)}
              </Text>
            </View>
          </View>
        </View>

        {/* Filter Pills + Reorder Button */}
        <View style={styles.filterToolbarRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1, minWidth: 0 }}
            contentContainerStyle={styles.filterRow}
          >
            {FILTER_TABS.map((tab) => {
              const active = selectedFilter === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedFilter(tab);
                  }}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? colors.primaryCtaStart : inactiveTabBg,
                      borderColor: active ? colors.primaryCtaStart : inactiveTabBorder,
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
                      { color: active ? colors.primaryCtaText : inactiveTabText },
                    ]}
                  >
                    {tab} ({counts[tab]})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
        </View>

        {/* 5-Column Credit Ledger Table */}
        {filteredEntries.length === 0 ? (
          <View style={[getCardStyle(isDark, 24), styles.emptyCard]}>
            <Feather name="check-circle" size={34} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No {selectedFilter === "All" ? "credit" : selectedFilter.toLowerCase()} orders
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              Orders with Credit payment will appear here with 90-day due tracking.
            </Text>
          </View>
        ) : (
          <View style={[getCardStyle(isDark, 0), styles.tableCard]}>
            <View style={styles.tableTopRow}>
              <Text
                numberOfLines={1}
                style={[styles.tableTitle, { color: colors.titleText }]}
              >
                Credit Entries ({filteredEntries.length})
              </Text>
              {openCount > 0 && (
                <Text
                  numberOfLines={1}
                  style={[styles.tableHint, { color: colors.mutedForeground }]}
                >
                  Tap row for options
                </Text>
              )}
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
                    style={[styles.thText, styles.colDate, { color: headerTextColor }]}
                  >
                    Date
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.thText,
                      styles.colOrderAmount,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    Order Amount
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.thText,
                      styles.colPaid,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    Paid
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.thText,
                      styles.colRemaining,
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
                      styles.colDueDate,
                      styles.rightAlign,
                      { color: headerTextColor },
                    ]}
                  >
                    Due Date
                  </Text>
                </View>

                {filteredEntries.map((entry, idx) => {
                  const isPaid = entry.creditStatus === "Paid";
                  const isOverdue = !isPaid && entry.daysRemaining < 0;
                  const isLast = idx === filteredEntries.length - 1;

                  return (
                    <Pressable
                      key={entry.order.id}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setActionEntry(entry);
                      }}
                      style={({ pressed }) => [
                        styles.tableDataRow,
                        {
                          borderBottomWidth: isLast ? 0 : 1,
                          borderBottomColor: colors.divider,
                          backgroundColor: pressed
                            ? headerTint
                            : idx % 2 === 1
                              ? colors.surfaceInner
                              : colors.card,
                        },
                      ]}
                    >
                      <Text
                        numberOfLines={1}
                        style={[styles.tdText, styles.colDate, { color: colors.foreground }]}
                      >
                        {formatShortDate(entry.order.date)}
                      </Text>
                      <Text
                        selectable
                        numberOfLines={1}
                        style={[
                          styles.tdAmount,
                          styles.colOrderAmount,
                          styles.rightAlign,
                          { color: colors.titleText },
                        ]}
                      >
                        {fmtRs(entry.creditTotal)}
                      </Text>
                      <Text
                        selectable
                        numberOfLines={1}
                        style={[
                          styles.tdAmount,
                          styles.colPaid,
                          styles.rightAlign,
                          { color: colors.success },
                        ]}
                      >
                        {fmtRs(entry.creditPaidAmount)}
                      </Text>
                      <Text
                        selectable
                        numberOfLines={1}
                        style={[
                          styles.tdAmount,
                          styles.colRemaining,
                          styles.rightAlign,
                          { color: isPaid ? colors.success : colors.destructive },
                        ]}
                      >
                        {fmtRs(entry.creditRemaining)}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.tdText,
                          styles.colDueDate,
                          styles.rightAlign,
                          { color: isOverdue ? colors.destructive : colors.foreground },
                        ]}
                      >
                        {formatShortDate(entry.dueDateYMD)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </View>
        )}
      </ScrollView>

      {/* Row Action Modal */}
      <Modal
        visible={actionEntry !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActionEntry(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[getCardStyle(isDark, 20), styles.modalCard]}>
            <Text style={[styles.modalTitle, { color: colors.titleText }]}>
              {actionEntry?.creditStatus === "Paid" ? "Paid Credit Order" : "Credit Payment"}
            </Text>
            {actionEntry && (
              <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
                Order Date: {formatShortDate(actionEntry.order.date)}
                {"\n"}Order Amount: {fmtRs(actionEntry.creditTotal)}
                {"\n"}
                {actionEntry.creditStatus === "Paid"
                  ? `Status: Paid · Due: ${formatShortDate(actionEntry.dueDateYMD)}`
                  : `Remaining: ${fmtRs(actionEntry.creditRemaining)}`}
              </Text>
            )}
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => {
                  const target = actionEntry;
                  setActionEntry(null);
                  if (target) {
                    Haptics.selectionAsync();
                    router.push({
                      pathname: "/order-detail",
                      params: { orderId: target.order.id },
                    });
                  }
                }}
                style={[styles.modalBtnPrimary, getPrimaryCtaStyle(false, 46, isDark)]}
                activeOpacity={0.85}
              >
                <Text style={[styles.modalBtnPrimaryText, { color: colors.primaryCtaText }]}>
                  View Details
                </Text>
              </TouchableOpacity>

              {actionEntry?.creditStatus === "Paid" ? (
                <TouchableOpacity
                  onPress={() => {
                    const target = actionEntry;
                    setActionEntry(null);
                    if (target) handleRequestMarkUnpaidAgain(target);
                  }}
                  style={[styles.modalBtnPrimary, { backgroundColor: colors.destructive }]}
                  activeOpacity={0.85}
                >
                  <Text style={styles.modalBtnPrimaryText}>
                    Mark as Unpaid Again (Revert)
                  </Text>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    onPress={() => {
                      const target = actionEntry;
                      setActionEntry(null);
                      if (target) openPartialModal(target);
                    }}
                    style={[
                      styles.modalBtnPrimary,
                      {
                        backgroundColor: colors.surfaceInner,
                        borderWidth: 1,
                        borderColor: colors.divider,
                      },
                    ]}
                    activeOpacity={0.85}
                  >
                    <Text style={[styles.modalBtnPrimaryText, { color: colors.titleText }]}>
                      Partial Payment
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      const target = actionEntry;
                      setActionEntry(null);
                      if (target) {
                        Haptics.selectionAsync();
                        setPendingPayEntry(target);
                      }
                    }}
                    style={[styles.modalBtnPrimary, { backgroundColor: colors.success }]}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.modalBtnPrimaryText}>Mark as Paid</Text>
                  </TouchableOpacity>
                </>
              )}

              <TouchableOpacity
                onPress={() => setActionEntry(null)}
                style={[styles.modalBtnCancel, { borderColor: colors.divider }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnCancelText, { color: colors.mutedForeground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Record Partial Payment Modal */}
      <Modal
        visible={partialModalEntry !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPartialModalEntry(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[getCardStyle(isDark, 20), styles.modalCard]}>
            <Text style={[styles.modalTitle, { color: colors.titleText }]}>
              Record Partial Payment
            </Text>
            <Text style={[styles.modalRemainingText, { color: warmAccentText }]}>
              {partialModalEntry
                ? `Remaining Amount: ${fmtRs(partialModalEntry.creditRemaining)}`
                : ""}
            </Text>

            <View style={styles.inputFieldWrap}>
              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>
                Amount Paid (Rs)
              </Text>
              <TextInput
                value={partialAmountText}
                onChangeText={handlePartialAmountChange}
                keyboardType="decimal-pad"
                placeholder="Enter amount..."
                placeholderTextColor={colors.mutedForeground}
                selectTextOnFocus
                style={[
                  styles.amountInput,
                  {
                    color: colors.foreground,
                    backgroundColor: colors.inputBg,
                    borderColor: partialError ? colors.destructive : colors.input,
                  },
                ]}
              />
            </View>

            <View style={styles.quickFillRow}>
              <TouchableOpacity
                onPress={() => handleQuickFill(50000)}
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: inactiveTabBg, borderColor: inactiveTabBorder },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: warmAccentText }]}>50,000</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleQuickFill(100000)}
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: inactiveTabBg, borderColor: inactiveTabBorder },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: warmAccentText }]}>100,000</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  partialModalEntry && handleQuickFill(partialModalEntry.creditRemaining)
                }
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: inactiveTabBg, borderColor: inactiveTabBorder },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: warmAccentText }]}>
                  Full Remaining
                </Text>
              </TouchableOpacity>
            </View>

            {partialError !== "" && (
              <Text style={[styles.inlineErrorText, { color: colors.destructive }]}>
                {partialError}
              </Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={handleConfirmPartialPayment}
                style={[styles.modalBtnPrimary, getPrimaryCtaStyle(false, 44, isDark)]}
                activeOpacity={0.85}
              >
                <Text style={[styles.modalBtnPrimaryText, { color: colors.primaryCtaText }]}>
                  Confirm Payment
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPartialModalEntry(null)}
                style={[styles.modalBtnCancel, { borderColor: colors.divider }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnCancelText, { color: colors.mutedForeground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Mark as Paid Confirmation Modal */}
      <Modal
        visible={pendingPayEntry !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingPayEntry(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[getCardStyle(isDark, 20), styles.modalCard]}>
            <Text style={[styles.modalTitle, { color: colors.titleText }]}>
              Confirm Payment
            </Text>
            <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
              {pendingPayEntry
                ? `Mark ${fmtRs(pendingPayEntry.creditRemaining)} remaining for Credit Order (${formatShortDate(
                    pendingPayEntry.order.date
                  )}) as fully paid?`
                : ""}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={handleConfirmPaid}
                style={[styles.modalBtnPrimary, { backgroundColor: colors.success }]}
                activeOpacity={0.85}
              >
                <Text style={styles.modalBtnPrimaryText}>Confirm - Mark Paid</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPendingPayEntry(null)}
                style={[styles.modalBtnCancel, { borderColor: colors.divider }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnCancelText, { color: colors.mutedForeground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },

  totalsCard: { gap: 10 },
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

  filterToolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  filterRow: { gap: 6, paddingVertical: 2, paddingRight: 8 },
  filterPill: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },

  emptyCard: { alignItems: "center", gap: 8 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },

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
  tableDataRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  thText: {
    fontSize: 11.5,
    fontFamily: "Inter_700Bold",
    lineHeight: 15,
  },
  tdText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  tdAmount: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  rightAlign: { textAlign: "right" },
  colDate: { width: 110, minWidth: 110, flexShrink: 0 },
  colOrderAmount: { width: 140, minWidth: 140, flexShrink: 0 },
  colPaid: { width: 140, minWidth: 140, flexShrink: 0 },
  colRemaining: { width: 140, minWidth: 140, flexShrink: 0 },
  colDueDate: { width: 110, minWidth: 110, flexShrink: 0 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: { width: "100%", maxWidth: 360, gap: 12 },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalRemainingText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  inputFieldWrap: { gap: 6 },
  inputLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  amountInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  quickFillRow: { flexDirection: "row", gap: 6 },
  quickFillBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  quickFillText: { fontSize: 11.5, fontFamily: "Inter_700Bold" },
  inlineErrorText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  modalActions: { gap: 8, marginTop: 4 },
  modalBtnPrimary: {
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnPrimaryText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  modalBtnCancel: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnCancelText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});
