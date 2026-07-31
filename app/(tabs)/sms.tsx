import { useAppData } from "@/context/AppDataContext";
import {
  calculateOrderTotal,
  generateSMSGroups,
  SMSGroup,
  useOrder,
} from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useMemo, useState } from "react";
import {
  Linking,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

// ── Single SMS Group Card ─────────────────────────────────────────────────────
interface SMSCardProps {
  group: SMSGroup;
  index: number;
  total: number;
  phone: string;
  onSendSMS: (text: string) => void;
  onWhatsApp: (text: string) => void;
  onShare: (text: string) => void;
}

function SMSGroupCard({ group, index, total, phone, onSendSMS, onWhatsApp, onShare }: SMSCardProps) {
  const { colors } = useTheme();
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

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
        <TouchableOpacity
          onPress={handleCopy}
          style={[styles.copyBtn, { backgroundColor: copied ? colors.success : colors.secondary }]}
          activeOpacity={0.8}
        >
          <Feather name={copied ? "check" : "copy"} size={14} color={copied ? "#fff" : colors.foreground} />
          <Text style={[styles.copyBtnText, { color: copied ? "#fff" : colors.foreground }]}>
            {copied ? "Copied!" : "Copy"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* SMS text */}
      <View style={[styles.smsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <Text style={[styles.smsText, { color: colors.foreground }]}>{group.smsText}</Text>
      </View>

      {/* Items in this group */}
      <View style={styles.groupItems}>
        {group.items.map((item) => (
          <View key={item.product.code} style={[styles.itemRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={1}>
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
          style={[styles.actionBtn, { backgroundColor: colors.primary }]}
          activeOpacity={0.85}
        >
          <Feather name="message-square" size={15} color="#fff" />
          <Text style={styles.actionText}>SMS</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onWhatsApp(group.smsText)}
          style={[styles.actionBtn, { backgroundColor: "#25D366" }]}
          activeOpacity={0.85}
        >
          <Feather name="send" size={15} color="#fff" />
          <Text style={styles.actionText}>WhatsApp</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onShare(group.smsText)}
          style={[styles.actionBtn, { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.border }]}
          activeOpacity={0.85}
        >
          <Feather name="share-2" size={15} color={colors.foreground} />
          <Text style={[styles.actionText, { color: colors.foreground }]}>Share</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function SMSScreen() {
  const { colors } = useTheme();
  const { state, clearOrder } = useOrder();
  const { data, getEffectiveABSDiscount, archiveOrder, getActivePolicies } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [phone, setPhone] = useState("8670");

  // Generate SMS groups
  const smsGroups = useMemo(() =>
    generateSMSGroups(state, data.absPolicies, getActivePolicies),
    [state, data.absPolicies]
  );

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
    archiveOrder({
      id: Date.now().toString() + Math.random().toString(36).substr(2, 6),
      date: new Date().toISOString(),
      paymentMode: state.paymentMode,
      cashType: state.cashType,
      absPolicyId: state.selectedAbsPolicyId ?? undefined,
      absPolicyName: smsGroups.find((g) => g.policyId)?.policyName ?? undefined,
      items: state.items.map((i) => ({
        productCode: i.product.code,
        productName: i.product.name,
        quantity: i.quantity,
        netValue: i.product.pricePerPack * (Number(i.product.packSize) || 1) * i.quantity,
      })),
      grossTotal,
      totalDiscount,
      netTotal,
      smsText: combinedSmsText,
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
    doArchive();
    const encoded = encodeURIComponent(text);
    const url = Platform.OS === "ios" ? `sms:${phone}&body=${encoded}` : `sms:${phone}?body=${encoded}`;
    Linking.openURL(url).catch(() =>
      confirmAction("Error", "Could not open SMS app.", () => {}, "OK")
    );
  };

  const handleWhatsApp = (text: string) => {
    if (!checkPhone()) return;
    doArchive();
    const clean = phone.replace(/[^0-9]/g, "");
    Linking.openURL(`https://wa.me/${clean}?text=${encodeURIComponent(text)}`).catch(() =>
      confirmAction("Error", "WhatsApp not installed.", () => {}, "OK")
    );
  };

  const handleShare = async (text: string) => {
    doArchive();
    try { await Share.share({ message: text }); } catch {}
  };

  const handleCopyAll = async () => {
    await Clipboard.setStringAsync(combinedSmsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (state.items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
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
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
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
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
      >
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
            onWhatsApp={handleWhatsApp}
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
  phoneCard: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 10 },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  phoneRow: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 10 },
  phoneInput: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular" },
  archiveNote: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },

  // SMS group card
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  groupBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  groupBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  groupCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  copyBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  smsBox: { borderRadius: 10, borderWidth: 1, padding: 14 },
  smsText: { fontSize: 15, fontFamily: "Inter_500Medium", lineHeight: 26 },
  groupItems: { gap: 0 },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 7, borderBottomWidth: 1, gap: 6 },
  itemName: { flex: 1, fontSize: 12, fontFamily: "Inter_500Medium" },
  itemQty: { fontSize: 12, fontFamily: "Inter_600SemiBold", minWidth: 50, textAlign: "right" },
  itemCode: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 55, textAlign: "right" },
  actions: { flexDirection: "row", gap: 8 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 12 },
  actionText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },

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
});