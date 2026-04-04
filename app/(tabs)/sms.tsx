import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useMemo, useState } from "react";
import { Alert, Linking, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  calculateOrderTotal,
  generateSMS,
  useOrder,
} from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { useAppData } from "@/context/AppDataContext";

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function getOrderLabel(paymentMode: string, cashType: string, policyName?: string) {
  if (paymentMode === "BG") return "BG Order";
  if (paymentMode === "Credit") return "Credit Order";
  if (paymentMode === "Cash" && cashType === "ABS") return `ABS Order${policyName ? ` · ${policyName}` : ""}`;
  return "Cash Order";
}

export default function SMSScreen() {
  const { colors } = useTheme();
  const { state, clearOrder } = useOrder();
  const { data, getEffectiveABSDiscount, archiveOrder, getActivePolicies } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [copied, setCopied] = useState(false);
  const [phone, setPhone] = useState("");

  const activePolicies = useMemo(() => getActivePolicies(), [data.absPolicies]);
  const selectedPolicy = activePolicies.find((p) => p.id === state.selectedAbsPolicyId);
  const policyName = selectedPolicy?.name;

  const smsText = useMemo(() => generateSMS(state, policyName), [state, policyName]);

  const { grossTotal, totalDiscount, netTotal } = useMemo(
    () => calculateOrderTotal(state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount),
    [state, data]
  );

  const orderLabel = getOrderLabel(state.paymentMode, state.cashType, policyName);

  const handleCopy = async () => {
    if (!smsText) return;
    await Clipboard.setStringAsync(smsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const doArchive = () => {
    archiveOrder({
      id: Date.now().toString() + Math.random().toString(36).substr(2, 6),
      date: new Date().toISOString(),
      paymentMode: state.paymentMode,
      cashType: state.cashType,
      absPolicyId: state.selectedAbsPolicyId ?? undefined,
      absPolicyName: policyName,
      items: state.items.map((i) => ({
        productCode: i.product.code,
        productName: i.product.name,
        quantity: i.quantity,
        netValue: i.product.pricePerPack * (Number(i.product.packSize) || 1) * i.quantity,
      })),
      grossTotal,
      totalDiscount,
      netTotal,
      smsText,
    });
  };

  const handleSendSMS = () => {
    if (!smsText) return;
    if (!phone.trim()) { Alert.alert("Phone Number", "Enter supplier phone number first."); return; }
    doArchive();
    const encoded = encodeURIComponent(smsText);
    const url = Platform.OS === "ios" ? `sms:${phone}&body=${encoded}` : `sms:${phone}?body=${encoded}`;
    Linking.openURL(url).catch(() => Alert.alert("Error", "Could not open SMS app."));
  };

  const handleWhatsApp = () => {
    if (!smsText) return;
    if (!phone.trim()) { Alert.alert("Phone Number", "Enter supplier phone number first."); return; }
    doArchive();
    const clean = phone.replace(/[^0-9]/g, "");
    Linking.openURL(`https://wa.me/${clean}?text=${encodeURIComponent(smsText)}`).catch(() =>
      Alert.alert("Error", "WhatsApp not installed.")
    );
  };

  const handleShare = async () => {
    if (!smsText) return;
    doArchive();
    try { await Share.share({ message: smsText }); } catch {}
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
        <Text style={styles.headerTitle}>Send SMS</Text>
        <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>{orderLabel} · {state.items.length} products</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* SMS preview */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>SMS FORMAT</Text>
            <TouchableOpacity
              onPress={handleCopy}
              style={[styles.copyBtn, { backgroundColor: copied ? colors.success : colors.secondary }]}
              activeOpacity={0.8}
            >
              <Feather name={copied ? "check" : "copy"} size={14} color={copied ? "#fff" : colors.foreground} />
              <Text style={[styles.copyBtnText, { color: copied ? "#fff" : colors.foreground }]}>
                {copied ? "Copied!" : "Copy SMS"}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={[styles.smsBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Text style={[styles.smsText, { color: colors.foreground }]}>{smsText}</Text>
          </View>
          <View>
            {state.paymentMode === "Cash" && state.cashType !== "ABS" && (
              <Text style={[styles.formatNote, { color: colors.mutedForeground }]}>Cash: code qty, code qty, ...</Text>
            )}
            {state.paymentMode === "BG" && (
              <Text style={[styles.formatNote, { color: colors.mutedForeground }]}>BG prefix added for BG orders</Text>
            )}
            {state.paymentMode === "Credit" && (
              <Text style={[styles.formatNote, { color: colors.mutedForeground }]}>CR prefix added for Credit orders</Text>
            )}
            {state.paymentMode === "Cash" && state.cashType === "ABS" && (
              <Text style={[styles.formatNote, { color: colors.mutedForeground }]}>
                ABS prefix · policy name appended at end
              </Text>
            )}
          </View>
        </View>

        {/* Order summary */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>ORDER SUMMARY</Text>
          {state.items.map((item) => (
            <View key={item.product.code} style={[styles.itemRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={1}>{item.product.name}</Text>
              <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>{item.quantity} ctn</Text>
              <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>#{item.product.code}</Text>
            </View>
          ))}
          <View style={[styles.totals, { borderTopColor: colors.border }]}>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Gross</Text>
              <Text style={[styles.totalsVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Discount</Text>
              <Text style={[styles.totalsVal, { color: colors.success }]}>-{fmt(totalDiscount)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.netLabel, { color: colors.foreground }]}>Net Total</Text>
              <Text style={[styles.netVal, { color: colors.primary }]}>{fmt(netTotal)}</Text>
            </View>
          </View>
        </View>

        {/* Send */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>SEND ORDER</Text>
          <View style={[styles.phoneRow, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <Feather name="phone" size={15} color={colors.mutedForeground} />
            <TextInput
              placeholder="Supplier phone (e.g. 923001234567)"
              placeholderTextColor={colors.mutedForeground}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              style={[styles.phoneInput, { color: colors.foreground }]}
            />
          </View>
          <View style={styles.actions}>
            <TouchableOpacity onPress={handleSendSMS} style={[styles.actionBtn, { backgroundColor: colors.primary }]} activeOpacity={0.85}>
              <Feather name="message-square" size={17} color="#fff" />
              <Text style={styles.actionText}>SMS</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleWhatsApp} style={[styles.actionBtn, { backgroundColor: "#25D366" }]} activeOpacity={0.85}>
              <Feather name="send" size={17} color="#fff" />
              <Text style={styles.actionText}>WhatsApp</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleShare} style={[styles.actionBtn, { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.border }]} activeOpacity={0.85}>
              <Feather name="share-2" size={17} color={colors.foreground} />
              <Text style={[styles.actionText, { color: colors.foreground }]}>Share</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.archiveNote, { color: colors.mutedForeground }]}>
            Sending will save this order to Archive
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  scroll: { padding: 14, gap: 14 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8 },
  copyBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  smsBox: { borderRadius: 10, borderWidth: 1, padding: 14 },
  smsText: { fontSize: 15, fontFamily: "Inter_500Medium", lineHeight: 26 },
  formatNote: { fontSize: 11, fontFamily: "Inter_400Regular" },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, gap: 6 },
  itemName: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },
  itemQty: { fontSize: 13, fontFamily: "Inter_600SemiBold", minWidth: 50, textAlign: "right" },
  itemCode: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 55, textAlign: "right" },
  totals: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between" },
  totalsLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  totalsVal: { fontSize: 13, fontFamily: "Inter_500Medium" },
  netLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  netVal: { fontSize: 18, fontFamily: "Inter_700Bold" },
  phoneRow: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 10 },
  phoneInput: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular" },
  actions: { flexDirection: "row", gap: 10 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 13, borderRadius: 12 },
  actionText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  archiveNote: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular" },
});
