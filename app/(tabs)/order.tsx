import { OrderItemRow } from "@/components/OrderItemRow";
import { useAppData } from "@/context/AppDataContext";
import { calculateOrderTotal, useOrder } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React from "react";
import { FlatList, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

export default function OrderScreen() {
  const { colors } = useTheme();
  const { state, removeItem, setQuantity, clearOrder } = useOrder();
  const { data, getEffectiveABSDiscount } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { grossTotal, totalDiscount, netTotal, whtAmount, finalAmount } = calculateOrderTotal(
    state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount
  );

  const handleClear = () => {
    if (state.items.length === 0) return;
    confirmAction(
      "Clear Order",
      "Remove all items from this order?",
      () => {
        clearOrder();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      },
      "Clear All"
    );
  };

  const modeLabel =
    state.paymentMode === "Cash"
      ? state.cashType === "ABS" ? "Cash – ABS" : "Cash – Regular"
      : state.paymentMode;

  if (state.items.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
          <Text style={styles.headerTitle}>Order Review</Text>
        </View>
        <View style={styles.empty}>
          <Feather name="shopping-cart" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No items yet</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Add products from New Order</Text>
          <TouchableOpacity onPress={() => router.push("/(tabs)")} style={[styles.browseBtn, { backgroundColor: colors.primary }]}>
            <Text style={styles.browseBtnText}>Browse Products</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Order Review</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>{modeLabel} · {state.items.length} products</Text>
          </View>
          <TouchableOpacity onPress={handleClear} style={styles.clearBtn}>
            <Feather name="trash-2" size={18} color="#FFFFFF99" />
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={state.items}
        keyExtractor={(item) => item.product.code}
        renderItem={({ item }) => (
          <OrderItemRow item={item} state={state} onQuantityChange={setQuantity} onRemove={removeItem} />
        )}
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === "web" ? 260 : insets.bottom + 260 }]}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        showsVerticalScrollIndicator={false}
      />

      <View style={[styles.summary, { backgroundColor: colors.card, borderTopColor: colors.border, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 16 }]}>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Gross Total</Text>
          <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Discount</Text>
          <Text style={[styles.summaryVal, { color: colors.success }]}>-{fmt(totalDiscount)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Net Total</Text>
          <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(netTotal)}</Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
          <Text style={[styles.summaryVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
        </View>
        <View style={[styles.totalRow, { borderTopColor: colors.border }]}>
          <Text style={[styles.totalLabel, { color: colors.foreground }]}>Final Amount</Text>
          <Text style={[styles.totalVal, { color: colors.primary }]}>{fmt(finalAmount)}</Text>
        </View>
        <TouchableOpacity
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); router.push("/(tabs)/sms"); }}
          style={[styles.smsBtn, { backgroundColor: colors.primary }]}
          activeOpacity={0.85}
        >
          <Feather name="message-square" size={18} color="#fff" />
          <Text style={styles.smsBtnText}>Preview & Send SMS</Text>
          <Feather name="arrow-right" size={16} color="#fff" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  clearBtn: { padding: 6 },
  list: { padding: 14 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  browseBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, marginTop: 6 },
  browseBtnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_600SemiBold" },
  summary: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 14, gap: 8 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  summaryLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  summaryVal: { fontSize: 14, fontFamily: "Inter_500Medium" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 10, marginTop: 2 },
  totalLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  totalVal: { fontSize: 20, fontFamily: "Inter_700Bold" },
  smsBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14, marginTop: 2 },
  smsBtnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_700Bold", flex: 1, textAlign: "center" },
});