import { CategoryBadge } from "@/components/CategoryBadge";
import { getCardStyle } from "@/constants/colors";
import { useAppData } from "@/context/AppDataContext";
import { calculateItemTotal, OrderItem, OrderState } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text, TextInput } from "@/components/ScaledText";

interface Props {
  item: OrderItem;
  state: OrderState;
  onQuantityChange: (code: string, qty: number) => void;
  onRemove: (code: string) => void;
}

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

export function OrderItemRow({ item, state, onQuantityChange, onRemove }: Props) {
  const { colors, isDark } = useTheme();
  const { data, getEffectiveABSDiscount } = useAppData();
  const { grossValue, discountRate, netValue } = calculateItemTotal(
    item,
    state,
    data.categoryDiscounts,
    data.absPolicies,
    getEffectiveABSDiscount
  );

  const handleRemove = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onRemove(item.product.code);
  };

  const handleQuantityChange = (text: string) => {
    const num = parseInt(text, 10);
    if (!isNaN(num) && num > 0) onQuantityChange(item.product.code, num);
  };

  const changeQty = (delta: number) => {
    Haptics.selectionAsync();
    onQuantityChange(item.product.code, Math.max(1, item.quantity + delta));
  };

  return (
    <View style={[getCardStyle(isDark, 16), styles.container]}>
      <View style={styles.topRow}>
        <View style={styles.productInfo}>
          <Text style={[styles.code, { color: colors.mutedForeground }]}>#{item.product.code}</Text>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={1}>
            {item.product.name}
          </Text>
          <CategoryBadge category={item.product.category} />
        </View>
        <TouchableOpacity onPress={handleRemove} style={styles.removeBtn} activeOpacity={0.7}>
          <Feather name="x" size={18} color={colors.destructive} />
        </TouchableOpacity>
      </View>
      <View style={styles.bottomRow}>
        <View style={styles.qtyContainer}>
          <TouchableOpacity
            onPress={() => changeQty(-1)}
            style={[styles.qtyBtn, { backgroundColor: colors.pillBg, borderColor: colors.divider }]}
            activeOpacity={0.7}
          >
            <Feather name="minus" size={16} color={colors.pillText} />
          </TouchableOpacity>
          <TextInput
            value={item.quantity.toString()}
            onChangeText={handleQuantityChange}
            keyboardType="numeric"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.qtyInput, { backgroundColor: colors.inputBg, color: colors.foreground, borderColor: colors.input }]}
            selectTextOnFocus
          />
          <TouchableOpacity
            onPress={() => changeQty(1)}
            style={[styles.qtyBtn, { backgroundColor: colors.pillBg, borderColor: colors.divider }]}
            activeOpacity={0.7}
          >
            <Feather name="plus" size={16} color={colors.pillText} />
          </TouchableOpacity>
          <Text style={[styles.ctnsLabel, { color: colors.mutedForeground }]}>ctns</Text>
        </View>
        <View style={styles.valueBlock}>
          <View style={styles.discountRow}>
            <Text style={[styles.discountRate, { color: colors.primaryText }]}>{discountRate}% off</Text>
            <Text style={[styles.grossValue, { color: colors.mutedForeground }]}>{fmt(grossValue)}</Text>
          </View>
          <Text style={[styles.netValue, { color: colors.foreground }]}>{fmt(netValue)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 12 },
  topRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  productInfo: { flex: 1, gap: 4 },
  code: { fontSize: 10, fontFamily: "Inter_500Medium" },
  name: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  removeBtn: { padding: 4 },
  bottomRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  qtyContainer: { flexDirection: "row", alignItems: "center", gap: 6 },
  qtyBtn: { width: 38, height: 38, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  qtyInput: {
    width: 68,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 6,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  ctnsLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  valueBlock: { alignItems: "flex-end" },
  discountRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  discountRate: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  grossValue: { fontSize: 11, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  netValue: { fontSize: 15, fontFamily: "Inter_700Bold" },
});
