import {
 CategoryBadge } from "@/components/CategoryBadge";
import { Product } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { CashType,
 PaymentMode } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet,
 TouchableOpacity,
 View ,
} from "react-native";
import { Text } from "@/components/ScaledText";

interface Props {
  product: Product;
  paymentMode: PaymentMode;
  cashType: CashType;
  absPolicyId: string | null;
  isInOrder: boolean;
  quantity: number;
  onAdd: () => void;
  onRemove: () => void;
  onQuantityChange: (qty: number) => void;
}

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

export function ProductCard({ product, paymentMode, cashType, absPolicyId, isInOrder, quantity, onAdd, onRemove, onQuantityChange }: Props) {
  const { colors } = useTheme();
  const { data, getEffectiveABSDiscount } = useAppData();
  const baseRates = data.categoryDiscounts[product.category] ?? { Cash: 0, BG: 0, Credit: 0 };
  let discountRate = baseRates[paymentMode === "Cash" ? "Cash" : paymentMode];

  let absInfo: string | null = null;
  if (paymentMode === "Cash" && cashType === "ABS") {
    let policiesForProduct = data.absPolicies;
    if (absPolicyId) {
      policiesForProduct = data.absPolicies.filter((p) => p.id === absPolicyId);
    }
    const absResult = getEffectiveABSDiscount(product.code, policiesForProduct);
    if (absResult) {
      discountRate = discountRate + absResult.rate;
      absInfo = `+${absResult.rate}% ABS`;
    }
  }

  const cartonListPrice = product.pricePerPack * (Number(product.packSize) || 1);
  const netPackPrice = product.pricePerPack * (1 - discountRate / 100);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    isInOrder ? onRemove() : onAdd();
  };

  const changeQty = (delta: number) => {
    Haptics.selectionAsync();
    if (!isInOrder) { onAdd(); return; }
    const newQty = Math.max(1, quantity + delta);
    onQuantityChange(newQty);
  };

  return (
    <View style={[styles.card, {
      backgroundColor: colors.card,
      borderColor: isInOrder ? colors.primaryText : colors.border,
      borderWidth: isInOrder ? 2 : 1,
    }]}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.code, { color: colors.mutedForeground }]}>#{product.code}</Text>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>{product.name}</Text>
          <View style={styles.badgeRow}>
            <CategoryBadge category={product.category} />
            {absInfo && (
              <View style={[styles.absBadge, { backgroundColor: `${colors.accent}28` }]}>
                <Text style={[styles.absText, { color: colors.amberText }]}>{absInfo}</Text>
              </View>
            )}
          </View>
        </View>
        <TouchableOpacity
          onPress={handlePress}
          style={[styles.addBtn, {
            backgroundColor: isInOrder ? colors.primary : colors.secondary,
            borderColor: isInOrder ? colors.primary : colors.border,
          }]}
          activeOpacity={0.8}
        >
          <Feather name={isInOrder ? "check" : "plus"} size={20} color={isInOrder ? colors.primaryForeground : colors.foreground} />
        </TouchableOpacity>
      </View>

      {isInOrder && (
        <View style={[styles.qtyRow, { borderTopColor: colors.border }]}>
          <TouchableOpacity onPress={() => changeQty(-1)} style={[styles.qtyBtn, { backgroundColor: colors.secondary }]} activeOpacity={0.7}>
            <Feather name="minus" size={15} color={colors.foreground} />
          </TouchableOpacity>
          <Text style={[styles.qtyText, { color: colors.foreground }]}>{quantity} ctns</Text>
          <TouchableOpacity onPress={() => changeQty(1)} style={[styles.qtyBtn, { backgroundColor: colors.secondary }]} activeOpacity={0.7}>
            <Feather name="plus" size={15} color={colors.foreground} />
          </TouchableOpacity>
        </View>
      )}

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        <View style={styles.priceBlock}>
          <Text style={[styles.priceLabel, { color: colors.mutedForeground }]}>Price / Pack</Text>
          <Text style={[styles.strikePrice, { color: colors.mutedForeground }]}>{fmt(product.pricePerPack)}</Text>
        </View>
        <View style={[styles.discountBubble, { backgroundColor: `${colors.primaryText}20` }]}>
          <Text style={[styles.discountText, { color: colors.primaryText }]}>{discountRate}% OFF</Text>
        </View>
        <View style={styles.priceBlock}>
          <Text style={[styles.priceLabel, { color: colors.mutedForeground }]}>Net / Pack</Text>
          <Text style={[styles.netPrice, { color: colors.primaryText }]}>{fmt(netPackPrice)}</Text>
        </View>
      </View>
      <Text style={[styles.packSize, { color: colors.mutedForeground }]}>{product.packSize}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, overflow: "hidden", padding: 14, gap: 10 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 12 },
  headerLeft: { flex: 1, gap: 5 },
  badgeRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  code: { fontSize: 11, fontFamily: "Inter_500Medium" },
  name: { fontSize: 15, fontFamily: "Inter_600SemiBold", lineHeight: 20 },
  addBtn: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, alignItems: "center", justifyContent: "center", marginTop: 2 },
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16, borderTopWidth: 1, paddingTop: 10 },
  qtyBtn: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  qtyText: { fontSize: 15, fontFamily: "Inter_700Bold", minWidth: 70, textAlign: "center" },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 10 },
  priceBlock: { alignItems: "center", gap: 2 },
  priceLabel: { fontSize: 10, fontFamily: "Inter_400Regular" },
  strikePrice: { fontSize: 12, fontFamily: "Inter_400Regular", textDecorationLine: "line-through" },
  netPrice: { fontSize: 14, fontFamily: "Inter_700Bold" },
  discountBubble: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  discountText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  packSize: { fontSize: 11, fontFamily: "Inter_400Regular" },
  absBadge: { borderRadius: 100, paddingHorizontal: 8, paddingVertical: 2 },
  absText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
});