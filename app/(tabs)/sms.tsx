import {
 ArchivedOrder,
 computeCreditDueDateYMD,
 useAppData } from "@/context/AppDataContext";
import {
  calculateItemTotal,
  calculateOrderTotal,
  generateSMSGroups,
  SMSGroup,
  useOrder,
} from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React,
 { useMemo,
 useState } from "react";
import {
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function formatRevisedDate(iso: string) {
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

// ── Single SMS Group Card ─────────────────────────────────────────────────────
interface SMSCardProps {
  group: SMSGroup;
  index: number;
  total: number;
  phone: string;
  onSendSMS: (text: string) => void;

  onShare: (text: string) => void;
}

function SMSGroupCard({ group, index, total, phone, onSendSMS, onShare }: SMSCardProps) {
  const { colors, isDark } = useTheme();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(group.smsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isABS = group.policyId !== null;
  const badgeColor = isABS ? "#b8860b" : group.label.startsWith("BG") ? "#1976D2" :
    group.label.startsWith("Credit") ? "#C2185B" : colors.primary;

  const middleCardBg = isDark ? "#24152A" : "#F8F0FA";
  const topLabelColor = isDark ? "#D4A3DC" : "#7A2B83";
  const smsHighlightBg = isDark ? "#C9A700" : "#FFF9C4";
  const smsHighlightBorder = isDark ? "#A68900" : "#F0E080";

  return (
    <View
      style={[
        styles.middleCard,
        {
          backgroundColor: middleCardBg,
          borderColor: "#7A2B83",
          shadowOpacity: isDark ? 0.35 : 0.18,
        },
      ]}
    >
      {/* Prominent top label */}
      <Text style={[styles.middleTopLabel, { color: topLabelColor }]}>
        YOUR SMS - CHECK BEFORE SENDING
      </Text>

      {/* Card header */}
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <View style={[styles.groupBadge, { backgroundColor: `${badgeColor}18` }]}>
            <Text style={[styles.groupBadgeText, { color: badgeColor }]}>{group.label}</Text>
          </View>
          {total > 1 && (
            <Text style={[styles.groupCount, { color: colors.mutedForeground }]}>
              SMS {index + 1} of {total}
            </Text>
          )}
        </View>
      </View>

      {/* SMS code highlight box + Copy button on same row */}
      <View
        style={[
          styles.smsHighlightBox,
          { backgroundColor: smsHighlightBg, borderColor: smsHighlightBorder },
        ]}
      >
        <View style={styles.smsHighlightRow}>
          <Text style={styles.smsHighlightText} selectable>
            {group.smsText}
          </Text>
          <TouchableOpacity
            onPress={handleCopy}
            style={[
              styles.copyBtn,
              {
                backgroundColor: copied ? colors.success : isDark ? "#1F1F23" : "#FFFFFF",
                borderColor: copied ? colors.success : isDark ? "#3A3A40" : "#D6C5DC",
                borderWidth: 1,
              },
            ]}
            activeOpacity={0.8}
          >
            <Feather
              name={copied ? "check" : "copy"}
              size={14}
              color={copied ? "#fff" : isDark ? "#FFFFFF" : "#222222"}
            />
            <Text
              style={[
                styles.copyBtnText,
                { color: copied ? "#fff" : isDark ? "#FFFFFF" : "#222222" },
              ]}
            >
              {copied ? "Copied!" : "Copy"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Items in this group — subtle secondary list */}
      <View style={styles.groupItems}>
        {group.items.map((item) => (
          <View key={item.product.code} style={[styles.itemRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.itemName, { color: colors.mutedForeground }]} numberOfLines={1}>
              {item.product.name}
            </Text>
            <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>{item.quantity} ctn</Text>
            <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>#{item.product.code}</Text>
          </View>
        ))}
      </View>

      {/* Send buttons */}
      <View style={styles.actions}>
        <TouchableOpacity
          onPress={() => onSendSMS(group.smsText)}
          style={[styles.actionBtn, { backgroundColor: "#7A2B83", borderWidth: 1, borderColor: "#7A2B83" }]}
          activeOpacity={0.85}
        >
          <Feather name="send" size={14} color="#fff" />
          <Text style={styles.actionText} numberOfLines={1}>Send SMS</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onShare(group.smsText)}
          style={[styles.actionBtn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
          activeOpacity={0.85}
        >
          <Feather name="share" size={15} color={colors.foreground} />
          <Text style={[styles.actionText, { color: colors.foreground }]} numberOfLines={1}>Share</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function SMSScreen() {
  const { colors } = useTheme();
  const { state, setActiveDraftId, clearOrder } = useOrder();
  const { data, getEffectiveABSDiscount, archiveOrder, deleteDraft, getActivePolicies } = useAppData();
  const tabBarHeight = useBottomTabBarHeight();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;
  const [phone, setPhone] = useState("8670");
  const [showClearOrderModal, setShowClearOrderModal] = useState(false);

  // Generate SMS groups
  const smsGroups = useMemo(() =>
    generateSMSGroups(state, data.absPolicies, getActivePolicies, getEffectiveABSDiscount),
    [state, data.absPolicies, getActivePolicies, getEffectiveABSDiscount]
  );

  const revisedFromDateFormatted = state.revisedFrom
    ? formatRevisedDate(state.revisedFrom.fromOrderDate)
    : null;

  // Combined SMS text for archiving (all groups joined)
  const combinedSmsText = smsGroups.map((g) => g.smsText).join("\n\n");

  const { grossTotal, totalDiscount, netTotal, whtAmount, finalAmount } = useMemo(
    () => calculateOrderTotal(state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount),
    [state, data]
  );

  const headerLabel = state.paymentMode === "BG" ? "BG Order" :
    state.paymentMode === "Credit" ? "Credit Order" :
    smsGroups.length > 1 ? `Cash Order · ${smsGroups.length} SMS groups` : "Cash Order";

  const doArchive = () => {
    const resolvedItems = state.items.map((i) => {
      const selectedPaymentMode = i.paymentMode ?? state.paymentMode;
      const baseRates = data.categoryDiscounts[i.product.category] ?? { Cash: 0, BG: 0, Credit: 0 };
      const categoryDiscountPercent = baseRates[selectedPaymentMode];

      let resolvedAbs: { rate: number; policyName: string; policyId: string } | null = null;
      if (selectedPaymentMode === "Cash") {
        if (i.absPolicyId) {
          const policy = data.absPolicies.find((p) => p.id === i.absPolicyId);
          resolvedAbs = policy ? getEffectiveABSDiscount(i.product.code, [policy]) : null;
        } else if (!i.absOptOut) {
          resolvedAbs = getEffectiveABSDiscount(i.product.code);
        }
      }

      const resolvedAbsPolicyId = resolvedAbs?.policyId ?? null;
      const absPolicyName = resolvedAbs?.policyName ?? null;
      const absDiscountPercent = resolvedAbs?.rate ?? 0;

      const itemHasAbs = selectedPaymentMode === "Cash" && Boolean(resolvedAbsPolicyId);
      const itemCashType: "Regular" | "ABS" = itemHasAbs ? "ABS" : "Regular";
      const itemPaymentMode: "Cash" | "BG" | "Credit" | "ABS" =
        selectedPaymentMode === "BG"
          ? "BG"
          : selectedPaymentMode === "Credit"
            ? "Credit"
            : itemHasAbs
              ? "ABS"
              : "Cash";

      const { netValue } = calculateItemTotal(
        i,
        state,
        data.categoryDiscounts,
        data.absPolicies,
        getEffectiveABSDiscount
      );

      return {
        productCode: i.product.code,
        productName: i.product.name,
        quantity: i.quantity,
        packSize: i.product.packSize,
        pricePerPack: i.product.pricePerPack,
        categoryDiscountPercent,
        absPolicyId: resolvedAbsPolicyId,
        absPolicyName,
        absDiscountPercent,
        netValue,
        paymentMode: itemPaymentMode,
        cashType: itemCashType,
        category: i.product.category,
      };
    });

    const hasAbsItem =
      state.paymentMode === "Cash" &&
      resolvedItems.some((item) => Boolean(item.absPolicyId));

    const archivedPaymentMode: ArchivedOrder["paymentMode"] =
      state.paymentMode === "BG"
        ? "BG"
        : state.paymentMode === "Credit"
          ? "Credit"
          : hasAbsItem
            ? "ABS"
            : "Cash";

    const usedAbsPolicyNames = Array.from(
      new Set(
        resolvedItems
          .map((item) => item.absPolicyName)
          .filter((name): name is string => Boolean(name))
      )
    );
    const absGroup = smsGroups.find((g) => g.policyId);
    const firstAbsItem = resolvedItems.find((item) => Boolean(item.absPolicyId));

    const orderDateIso = new Date().toISOString();

    archiveOrder({
      id: Date.now().toString() + Math.random().toString(36).substr(2, 6),
      date: orderDateIso,
      paymentMode: archivedPaymentMode,
      cashType: hasAbsItem || absGroup ? "ABS" : state.cashType,
      absPolicyId: firstAbsItem?.absPolicyId ?? absGroup?.policyId ?? state.selectedAbsPolicyId ?? undefined,
      absPolicyName:
        usedAbsPolicyNames.length > 0
          ? usedAbsPolicyNames.join(", ")
          : absGroup?.policyName ?? undefined,
      absPolicyNames: usedAbsPolicyNames.length > 0 ? usedAbsPolicyNames : undefined,
      whtRate: state.whtRate,
      whtAmount,
      finalAmount,
      ...(archivedPaymentMode === "Credit"
        ? {
            creditTotal: finalAmount,
            creditStatus: "Unpaid" as const,
            creditDueDate: computeCreditDueDateYMD(orderDateIso),
            creditPaidAmount: 0,
          }
        : {}),
      items: resolvedItems,
      grossTotal,
      totalDiscount,
      netTotal,
      smsText: combinedSmsText,
      revisedFromOrderId: state.revisedFrom?.fromOrderId,
      revisedFromDate: state.revisedFrom?.fromOrderDate,
    });
  };

  const checkPhone = (): boolean => {
    if (!phone.trim()) {
      confirmAction(
        "Phone Number Required",
        "Please enter the supplier phone number before sending.",
        () => {},
        "OK"
      );
      return false;
    }
    return true;
  };

  const handleSendSMS = (text: string) => {
    if (!checkPhone()) return;
    const draftIdToDelete = state.activeDraftId;
    doArchive();
    const encoded = encodeURIComponent(text);
    const url = Platform.OS === "ios" ? `sms:${phone}&body=${encoded}` : `sms:${phone}?body=${encoded}`;
    Linking.openURL(url)
      .then(() => {
        if (draftIdToDelete) {
          deleteDraft(draftIdToDelete);
          setActiveDraftId(null);
        }
        setShowClearOrderModal(true);
      })
      .catch(() =>
        confirmAction("Error", "Could not open SMS app.", () => {}, "OK")
      );
  };

  

  const handleShare = async (text: string) => {
    const draftIdToDelete = state.activeDraftId;
    doArchive();
    try {
      const result = await Share.share({ message: text });
      if (result.action !== Share.dismissedAction) {
        if (draftIdToDelete) {
          deleteDraft(draftIdToDelete);
          setActiveDraftId(null);
        }
        setShowClearOrderModal(true);
      }
    } catch {}
  };

  const handleCopyAll = async () => {
    await Clipboard.setStringAsync(combinedSmsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (state.items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
          <Text style={styles.headerTitle}>Send SMS</Text>
        </View>
        <View style={styles.empty}>
          <Feather name="message-circle" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No order to send</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Build your order first</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Send SMS</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
              {headerLabel} · {state.items.length} products
            </Text>
          </View>
          {smsGroups.length > 1 && (
            <TouchableOpacity
              onPress={handleCopyAll}
              style={[styles.copyAllBtn, { backgroundColor: "#FFFFFF22" }]}
              activeOpacity={0.8}
            >
              <Feather name="copy" size={14} color="#fff" />
              <Text style={styles.copyAllText}>Copy All</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarHeight + 20 }]}
        showsVerticalScrollIndicator={false}
      >
        {state.revisedFrom && revisedFromDateFormatted && (
          <View style={[styles.revisedCard, { backgroundColor: "#F9E21922", borderColor: "#b8860b" }]}>
            <View style={styles.revisedCardTop}>
              <Feather name="repeat" size={15} color="#b8860b" />
              <Text style={styles.revisedBannerTitle}>
                REVISED ORDER - Replaces Previous Order
              </Text>
            </View>
            <Text style={[styles.revisedDateField, { color: colors.foreground }]}>
              Revised From Order Date: {revisedFromDateFormatted}
            </Text>
          </View>
        )}

        {/* Phone input — always at top */}
        <View style={[styles.phoneCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>SUPPLIER PHONE</Text>
          <View style={[styles.phoneRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Feather name="phone" size={15} color={colors.mutedForeground} />
            <TextInput
              
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              style={[styles.phoneInput, { color: colors.foreground }]}
            />
          </View>
          <Text style={[styles.archiveNote, { color: colors.mutedForeground }]}>
            Sending any SMS will save this order to Archive
          </Text>
        </View>

        {/* One card per SMS group */}
        {smsGroups.map((group, idx) => (
          <SMSGroupCard
            key={group.policyId ?? "cash-" + idx}
            group={group}
            index={idx}
            total={smsGroups.length}
            phone={phone}
            onSendSMS={handleSendSMS}
            onShare={handleShare}
          />
        ))}

        {/* Combined order summary — one for the whole order */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>ORDER SUMMARY</Text>
          
          <View style={[styles.totals, { borderTopColor: colors.border }]}>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Gross Total</Text>
              <Text style={[styles.totalsVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Discount</Text>
              <Text style={[styles.totalsVal, { color: colors.success }]}>-{fmt(totalDiscount)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Net Total</Text>
              <Text style={[styles.totalsVal, { color: colors.foreground }]}>{fmt(netTotal)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
              <Text style={[styles.totalsVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
            </View>
            <View style={[styles.finalRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.finalLabel, { color: colors.foreground }]}>Final Amount</Text>
              <Text style={[styles.finalVal, { color: colors.primary }]}>{fmt(finalAmount)}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={showClearOrderModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowClearOrderModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Order Sent</Text>
            <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
              Order sent. Clear current order?
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowClearOrderModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnText, { color: colors.foreground }]}>Keep Order</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  setShowClearOrderModal(false);
                  clearOrder();
                }}
                style={[styles.modalBtn, { backgroundColor: colors.destructive, borderColor: colors.destructive }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnText, { color: "#fff" }]}>Clear Order</Text>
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
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  copyAllBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  copyAllText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#fff" },
  scroll: { padding: 14, gap: 14 },

  // Phone card
  revisedCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 6 },
  revisedCardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  revisedBannerTitle: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#b8860b", flex: 1 },
  revisedDateField: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  phoneCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 10 },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  phoneRow: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 10 },
  phoneInput: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular" },
  archiveNote: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },

  // SMS group card (prominent middle card)
  card: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  middleCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 20,
    gap: 14,
    shadowColor: "#7A2B83",
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 6,
  },
  middleTopLabel: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  groupBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  groupBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  groupCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    flexShrink: 0,
  },
  copyBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  smsHighlightBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  smsHighlightRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  smsHighlightText: {
    flex: 1,
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    lineHeight: 30,
    color: "#000000",
  },
  groupItems: { gap: 0 },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, borderBottomWidth: 1, gap: 6 },
  itemName: { flex: 1, fontSize: 11, fontFamily: "Inter_400Regular" },
  itemQty: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 46, textAlign: "right" },
  itemCode: { fontSize: 10, fontFamily: "Inter_400Regular", minWidth: 50, textAlign: "right" },
  actions: { flexDirection: "row", gap: 10 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 12 },
  actionText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },

  // Summary
  totals: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between" },
  totalsLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  totalsVal: { fontSize: 13, fontFamily: "Inter_500Medium" },
  finalRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 10, marginTop: 2 },
  finalLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  finalVal: { fontSize: 20, fontFamily: "Inter_700Bold" },

  // Empty
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular" },

  // Clear order modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20 },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  modalBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
});