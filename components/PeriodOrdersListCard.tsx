import { SectionHeader } from "@/components/DesignSystem";
import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { ArchivedOrder } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs, formatShortDate } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

interface PeriodOrdersListCardProps {
  title?: string;
  orders: ArchivedOrder[];
  headerRight?: React.ReactNode;
  emptyText?: string;
}

/**
 * Shared chronological orders list card used across monthly breakdown reports.
 */
export function PeriodOrdersListCard({
  title = "ORDERS IN PERIOD",
  orders,
  headerRight,
  emptyText = "No matching orders in this period.",
}: PeriodOrdersListCardProps) {
  const { colors, isDark } = useTheme();

  return (
    <View style={[getCardStyle(isDark, 18), styles.card]}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <SectionHeader>{title}</SectionHeader>
        </View>
        {headerRight}
      </View>

      {orders.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
          {emptyText}
        </Text>
      ) : (
        orders.map((order, idx) => {
          const isLast = idx === orders.length - 1;
          const modeLabel =
            order.paymentMode === "Cash" && order.cashType === "ABS"
              ? `ABS${order.absPolicyName ? ` · ${order.absPolicyName}` : ""}`
              : order.paymentMode;
          return (
            <Pressable
              key={order.id}
              onPress={() => {
                Haptics.selectionAsync();
                router.push({
                  pathname: "/order-detail",
                  params: { orderId: order.id },
                });
              }}
              style={({ pressed }) => [
                styles.row,
                !isLast && { borderBottomWidth: 1, borderBottomColor: colors.divider },
                { opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.dateText, { color: colors.titleText }]}>
                  {formatShortDate(order.date)}
                </Text>
                <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                  {modeLabel} · {order.items.length}{" "}
                  {order.items.length === 1 ? "item" : "items"}
                </Text>
              </View>
              <Text style={[styles.amountText, { color: colors.foreground }]}>
                {fmtRs(order.finalAmount ?? order.netTotal)}
              </Text>
              <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    paddingVertical: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
  },
  dateText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  metaText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  amountText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
});
