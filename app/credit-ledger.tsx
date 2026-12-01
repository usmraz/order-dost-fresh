import {
  ArchivedOrder,
  computeCreditDueDateYMD,
  CreditPaymentEntry,
  getCreditDaysRemaining,
  isOrderSuperseded,
  toLocalCalendarParts,
  useAppData,
} from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import {
  buildOrderNumberMap,
  fmtRs,
  formatShortDate,
  toYMD,
} from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type CreditFilterTab = "All" | "Unpaid" | "Partial" | "Paid" | "Overdue";
const FILTER_TABS: CreditFilterTab[] = ["All", "Unpaid", "Partial", "Paid", "Overdue"];

interface CreditLedgerEntry {
  order: ArchivedOrder;
  orderNumber: string | null;
  creditTotal: number;
  creditStatus: "Unpaid" | "Partial" | "Paid";
  creditPaidAmount: number;
  creditRemaining: number;
  creditPayments: CreditPaymentEntry[];
  dueDateYMD: string;
  daysRemaining: number;
  dueBadgeLabel: string;
  dueBadgeColor: string;
  dueBadgeBg: string;
}

function getDueBadgeStyle(daysRemaining: number): {
  label: string;
  color: string;
  bg: string;
} {
  if (daysRemaining > 30) {
    return {
      label: `${daysRemaining} Days Left`,
      color: "#4f7942",
      bg: "#4f79421A",
    };
  }
  if (daysRemaining >= 1) {
    return {
      label: `${daysRemaining} Days Left`,
      color: "#b8860b",
      bg: "#F9E21933",
    };
  }
  if (daysRemaining === 0) {
    return {
      label: "Due Today",
      color: "#EA580C",
      bg: "#EA580C1A",
    };
  }
  return {
    label: `Overdue by ${Math.abs(daysRemaining)} Days`,
    color: "#ef4444",
    bg: "#ef44441A",
  };
}

function getStatusBadgeStyle(status: "Unpaid" | "Partial" | "Paid"): {
  color: string;
  bg: string;
} {
  if (status === "Paid") {
    return { color: "#4f7942", bg: "#4f79421A" };
  }
  if (status === "Partial") {
    return { color: "#b8860b", bg: "#F9E21933" };
  }
  return { color: "#7A2B83", bg: "#7A2B8318" };
}

export default function CreditLedgerScreen() {
  const { colors } = useTheme();
  const { data, recordCreditPayment, markCreditOrderPaid } = useAppData();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const [selectedFilter, setSelectedFilter] = useState<CreditFilterTab>("All");
  const [pendingPayEntry, setPendingPayEntry] = useState<CreditLedgerEntry | null>(null);
  const [partialModalEntry, setPartialModalEntry] = useState<CreditLedgerEntry | null>(null);
  const [partialAmountText, setPartialAmountText] = useState("");
  const [partialError, setPartialError] = useState("");

  const orderNumberMap = useMemo(() => buildOrderNumberMap(data.orders), [data.orders]);

  const { allEntries, totalUnpaid, totalOverdue, counts } = useMemo(() => {
    const entries: CreditLedgerEntry[] = [];
    let unpaidSum = 0;
    let overdueSum = 0;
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
      const creditPayments = Array.isArray(order.creditPayments)
        ? [...order.creditPayments].sort((a, b) => a.date.localeCompare(b.date))
        : [];

      const dueParts = order.creditDueDate
        ? toLocalCalendarParts(order.creditDueDate)
        : null;
      const dueDateYMD = dueParts
        ? toYMD(dueParts.year, dueParts.month, dueParts.day)
        : computeCreditDueDateYMD(order.date);

      const daysRemaining = getCreditDaysRemaining(dueDateYMD);
      const badge = getDueBadgeStyle(daysRemaining);

      if (creditStatus !== "Paid") {
        unpaidSum += creditRemaining;
        if (creditStatus === "Partial") partialCount += 1;
        else unpaidCount += 1;

        if (daysRemaining < 0) {
          overdueSum += creditRemaining;
          overdueCount += 1;
        }
      } else {
        paidCount += 1;
      }

      entries.push({
        order,
        orderNumber: orderNumberMap.get(order.id) ?? null,
        creditTotal,
        creditStatus,
        creditPaidAmount,
        creditRemaining,
        creditPayments,
        dueDateYMD,
        daysRemaining,
        dueBadgeLabel: badge.label,
        dueBadgeColor: badge.color,
        dueBadgeBg: badge.bg,
      });
    }

    entries.sort((a, b) => {
      const cmp = a.dueDateYMD.localeCompare(b.dueDateYMD);
      if (cmp !== 0) return cmp;
      return a.order.date.localeCompare(b.order.date);
    });

    return {
      allEntries: entries,
      totalUnpaid: unpaidSum,
      totalOverdue: overdueSum,
      counts: {
        All: entries.length,
        Unpaid: unpaidCount,
        Partial: partialCount,
        Paid: paidCount,
        Overdue: overdueCount,
      },
    };
  }, [data.orders, orderNumberMap]);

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
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    recordCreditPayment(partialModalEntry.order.id, clamped);
    setPartialModalEntry(null);
    setPartialAmountText("");
    setPartialError("");
  };

  const handleConfirmPaid = () => {
    if (!pendingPayEntry) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    markCreditOrderPaid(pendingPayEntry.order.id);
    setPendingPayEntry(null);
  };

  const openCount = counts.Unpaid + counts.Partial;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Credit Ledger</Text>
            <Text style={styles.headerSub}>90-day credit payables & partial payments</Text>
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
        {/* Summary Header */}
        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { backgroundColor: "#7A2B83" }]}>
            <Text style={styles.summaryCardLabel}>TOTAL UNPAID</Text>
            <Text style={styles.summaryCardValYellow}>{fmtRs(totalUnpaid)}</Text>
            <Text style={styles.summaryCardSub}>
              {openCount} open {openCount === 1 ? "order" : "orders"}
            </Text>
          </View>

          <View
            style={[
              styles.summaryCard,
              {
                backgroundColor: colors.card,
                borderColor: counts.Overdue > 0 ? "#ef4444" : colors.border,
                borderWidth: 1,
              },
            ]}
          >
            <Text style={[styles.summaryCardLabelDark, { color: colors.mutedForeground }]}>
              TOTAL OVERDUE
            </Text>
            <Text
              style={[
                styles.summaryCardVal,
                { color: totalOverdue > 0 ? "#ef4444" : "#4f7942" },
              ]}
            >
              {fmtRs(totalOverdue)}
            </Text>
            <Text style={[styles.summaryCardSubDark, { color: colors.mutedForeground }]}>
              {counts.Overdue} overdue {counts.Overdue === 1 ? "order" : "orders"}
            </Text>
          </View>
        </View>

        {/* Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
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
                    backgroundColor: active ? "#7A2B83" : colors.card,
                    borderColor: active ? "#7A2B83" : colors.border,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: active ? "#FFFFFF" : colors.foreground },
                  ]}
                  numberOfLines={1}
                >
                  {tab} ({counts[tab]})
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Credit Orders List */}
        {filteredEntries.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Feather name="check-circle" size={34} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No {selectedFilter === "All" ? "credit" : selectedFilter.toLowerCase()} orders
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              Orders with Credit payment will appear here with 90-day due tracking.
            </Text>
          </View>
        ) : (
          filteredEntries.map((entry) => {
            const isPaid = entry.creditStatus === "Paid";
            const statusStyle = getStatusBadgeStyle(entry.creditStatus);
            const orderLabel = entry.orderNumber
              ? `Order ${entry.orderNumber}`
              : `Order #${entry.order.id.slice(-6)}`;
            const paidRatio =
              entry.creditTotal > 0
                ? Math.min(1, Math.max(0, entry.creditPaidAmount / entry.creditTotal))
                : isPaid
                  ? 1
                  : 0;
            const paidPct = Math.round(paidRatio * 100);

            return (
              <View
                key={entry.order.id}
                style={[
                  styles.orderCard,
                  {
                    backgroundColor: colors.card,
                    borderColor:
                      !isPaid && entry.daysRemaining < 0 ? "#ef4444" : colors.border,
                  },
                ]}
              >
                {/* Top Row: Order ID + Date + Status Badge */}
                <View style={styles.cardTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.orderTitle, { color: colors.foreground }]}>
                      {orderLabel} · {formatShortDate(entry.order.date)}
                    </Text>
                    <Text style={[styles.orderIdMeta, { color: colors.mutedForeground }]}>
                      ID: {entry.order.id}
                    </Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: statusStyle.color }]}>
                      {entry.creditStatus}
                    </Text>
                  </View>
                </View>

                {/* Due Date & Days Remaining */}
                <View style={[styles.dueRow, { borderTopColor: colors.border }]}>
                  <View style={styles.dueDateWrap}>
                    <Feather name="calendar" size={13} color={colors.mutedForeground} />
                    <Text style={[styles.dueDateText, { color: colors.foreground }]}>
                      Due Date: {formatShortDate(entry.dueDateYMD)}
                    </Text>
                  </View>
                  {!isPaid && (
                    <View style={[styles.dueBadge, { backgroundColor: entry.dueBadgeBg }]}>
                      <Text style={[styles.dueBadgeText, { color: entry.dueBadgeColor }]}>
                        {entry.dueBadgeLabel}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Financial Figures */}
                <View
                  style={[
                    styles.amountsGrid,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.amountCol}>
                    <Text style={[styles.amountLabel, { color: colors.mutedForeground }]}>
                      Credit Total
                    </Text>
                    <Text style={[styles.amountVal, { color: colors.foreground }]}>
                      {fmtRs(entry.creditTotal)}
                    </Text>
                  </View>
                  <View style={styles.amountCol}>
                    <Text style={[styles.amountLabel, { color: colors.mutedForeground }]}>
                      Paid
                    </Text>
                    <Text style={[styles.amountVal, { color: "#4f7942" }]}>
                      {fmtRs(entry.creditPaidAmount)}
                    </Text>
                  </View>
                  <View style={styles.amountCol}>
                    <Text style={[styles.amountLabel, { color: colors.mutedForeground }]}>
                      Remaining
                    </Text>
                    <Text
                      style={[
                        styles.amountVal,
                        { color: isPaid ? "#4f7942" : "#7A2B83" },
                      ]}
                    >
                      {fmtRs(entry.creditRemaining)}
                    </Text>
                  </View>
                </View>

                {/* Progress Indicator (Paid / Credit Total) */}
                <View style={styles.progressWrap}>
                  <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          backgroundColor: isPaid ? "#4f7942" : "#7A2B83",
                          width: `${paidRatio * 100}%`,
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.progressCaption, { color: colors.mutedForeground }]}>
                    {paidPct}% paid ({fmtRs(entry.creditPaidAmount)} / {fmtRs(entry.creditTotal)})
                  </Text>
                </View>

                {/* Payment History */}
                {entry.creditPayments.length > 0 && (
                  <View
                    style={[
                      styles.historyBox,
                      { backgroundColor: colors.background, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.historyTitle, { color: colors.mutedForeground }]}>
                      PAYMENT HISTORY
                    </Text>
                    {entry.creditPayments.map((payment) => (
                      <View key={payment.id} style={styles.historyRow}>
                        <Feather name="check" size={12} color="#4f7942" />
                        <Text style={[styles.historyText, { color: colors.foreground }]}>
                          {formatShortDate(payment.date)} — {fmtRs(payment.amount)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Action Buttons (Unpaid or Partial) */}
                {!isPaid && (
                  <View style={styles.cardActionsRow}>
                    <TouchableOpacity
                      onPress={() => openPartialModal(entry)}
                      style={[styles.partialBtn, { backgroundColor: "#7A2B83" }]}
                      activeOpacity={0.85}
                    >
                      <Feather name="plus-circle" size={14} color="#FFFFFF" />
                      <Text style={styles.actionBtnText}>Partial Payment</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        Haptics.selectionAsync();
                        setPendingPayEntry(entry);
                      }}
                      style={[styles.markPaidBtn, { backgroundColor: "#4f7942" }]}
                      activeOpacity={0.85}
                    >
                      <Feather name="check-circle" size={14} color="#FFFFFF" />
                      <Text style={styles.actionBtnText}>Mark as Paid</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Record Partial Payment Modal */}
      <Modal
        visible={partialModalEntry !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPartialModalEntry(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Record Partial Payment
            </Text>
            <Text style={[styles.modalRemainingText, { color: "#7A2B83" }]}>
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
                    backgroundColor: colors.background,
                    borderColor: partialError ? "#ef4444" : colors.border,
                  },
                ]}
              />
            </View>

            {/* Quick Actions */}
            <View style={styles.quickFillRow}>
              <TouchableOpacity
                onPress={() => handleQuickFill(50000)}
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: colors.primary }]}>50,000</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => handleQuickFill(100000)}
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: colors.primary }]}>100,000</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  partialModalEntry && handleQuickFill(partialModalEntry.creditRemaining)
                }
                style={[
                  styles.quickFillBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.quickFillText, { color: colors.primary }]}>
                  Full Remaining
                </Text>
              </TouchableOpacity>
            </View>

            {partialError !== "" && (
              <Text style={styles.inlineErrorText}>{partialError}</Text>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={handleConfirmPartialPayment}
                style={[styles.modalBtnPrimary, { backgroundColor: "#7A2B83" }]}
                activeOpacity={0.85}
              >
                <Text style={styles.modalBtnPrimaryText}>Confirm Payment</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPartialModalEntry(null)}
                style={[styles.modalBtnCancel, { borderColor: colors.border }]}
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
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Confirm Payment
            </Text>
            <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
              {pendingPayEntry
                ? `Mark remaining ${fmtRs(pendingPayEntry.creditRemaining)} as fully paid?`
                : ""}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={handleConfirmPaid}
                style={[styles.modalBtnPrimary, { backgroundColor: "#4f7942" }]}
                activeOpacity={0.85}
              >
                <Text style={styles.modalBtnPrimaryText}>Confirm - Mark Paid</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setPendingPayEntry(null)}
                style={[styles.modalBtnCancel, { borderColor: colors.border }]}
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

  summaryRow: { flexDirection: "row", gap: 10 },
  summaryCard: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
    gap: 3,
  },
  summaryCardLabel: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFFCC",
    letterSpacing: 0.7,
  },
  summaryCardLabelDark: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.7,
  },
  summaryCardValYellow: {
    fontSize: 19,
    fontFamily: "Inter_700Bold",
    color: "#F9E219",
  },
  summaryCardVal: {
    fontSize: 19,
    fontFamily: "Inter_700Bold",
  },
  summaryCardSub: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: "#FFFFFFCC",
  },
  summaryCardSubDark: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },

  filterRow: {
    gap: 6,
    paddingVertical: 2,
  },
  filterPill: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },

  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },

  orderCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  orderTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  orderIdMeta: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
  },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },

  dueRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
    flexWrap: "wrap",
  },
  dueDateWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  dueDateText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  dueBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  dueBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },

  amountsGrid: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  amountCol: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  amountLabel: { fontSize: 10, fontFamily: "Inter_500Medium" },
  amountVal: { fontSize: 13, fontFamily: "Inter_700Bold" },

  progressWrap: { gap: 4 },
  progressTrack: {
    height: 7,
    borderRadius: 100,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 100,
  },
  progressCaption: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textAlign: "right",
  },

  historyBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 5,
  },
  historyTitle: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  historyText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },

  cardActionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  partialBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingVertical: 10,
  },
  markPaidBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingVertical: 10,
  },
  actionBtnText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontFamily: "Inter_700Bold",
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalRemainingText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  inputFieldWrap: { gap: 6 },
  inputLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  amountInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  quickFillRow: {
    flexDirection: "row",
    gap: 6,
  },
  quickFillBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  quickFillText: {
    fontSize: 11.5,
    fontFamily: "Inter_700Bold",
  },
  inlineErrorText: {
    color: "#ef4444",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  modalActions: { gap: 8, marginTop: 4 },
  modalBtnPrimary: {
    borderRadius: 10,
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
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnCancelText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
});
