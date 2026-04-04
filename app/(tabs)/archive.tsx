import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { FlatList, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-PK", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function getModeLabel(paymentMode: string, cashType: string, policyName?: string) {
  if (paymentMode === "BG") return "BG";
  if (paymentMode === "Credit") return "Credit";
  if (cashType === "ABS") return `ABS${policyName ? ` · ${policyName}` : ""}`;
  return "Cash";
}

function getModeColor(paymentMode: string, cashType: string, colors: any) {
  if (paymentMode === "BG") return "#1976D2";
  if (paymentMode === "Credit") return "#C2185B";
  if (cashType === "ABS") return "#b8860b";
  return colors.primary;
}

export default function ArchiveScreen() {
  const { colors } = useTheme();
  const { data, deleteOrder } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleDelete = (id: string) => {
    confirmAction(
      "Delete Order",
      "Remove this order from archive? This cannot be undone.",
      () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        deleteOrder(id);
      },
      "Delete"
    );
  };

  const handleCopySMS = async (smsText: string, id: string) => {
    await Clipboard.setStringAsync(smsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
        <Text style={styles.headerTitle}>Order Archive</Text>
        <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>{data.orders.length} orders saved</Text>
      </View>

      {data.orders.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="archive" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No orders yet</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Orders are saved when you send SMS
          </Text>
        </View>
      ) : (
        <FlatList
          data={data.orders}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => {
            const expanded = expandedId === item.id;
            const modeLabel = getModeLabel(item.paymentMode, item.cashType, item.absPolicyName);
            const modeColor = getModeColor(item.paymentMode, item.cashType, colors);
            const isCopied = copiedId === item.id;

            return (
              <TouchableOpacity
                onPress={() => { Haptics.selectionAsync(); setExpandedId(expanded ? null : item.id); }}
                activeOpacity={0.85}
              >
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.cardTop}>
                    <View style={[styles.modeBadge, { backgroundColor: `${modeColor}18` }]}>
                      <Text style={[styles.modeText, { color: modeColor }]}>{modeLabel}</Text>
                    </View>
                    <Text style={[styles.date, { color: colors.mutedForeground }]}>{formatDate(item.date)}</Text>
                    <TouchableOpacity onPress={(e) => { e.stopPropagation(); handleDelete(item.id); }} style={styles.deleteBtn}>
                      <Feather name="trash-2" size={15} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.statsRow}>
                    <View style={styles.stat}>
                      <Text style={[styles.statVal, { color: colors.primary }]}>{fmt(item.netTotal)}</Text>
                      <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Net Total</Text>
                    </View>
                    <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
                    <View style={styles.stat}>
                      <Text style={[styles.statVal, { color: colors.foreground }]}>{item.items.length}</Text>
                      <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Products</Text>
                    </View>
                    <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
                    <View style={styles.stat}>
                      <Text style={[styles.statVal, { color: colors.success }]}>-{fmt(item.totalDiscount)}</Text>
                      <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Saved</Text>
                    </View>
                  </View>

                  {expanded && (
                    <View style={[styles.expandedSection, { borderTopColor: colors.border }]}>
                      {item.items.map((i) => (
                        <View key={i.productCode} style={[styles.itemRow, { borderBottomColor: colors.border }]}>
                          <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={1}>{i.productName}</Text>
                          <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>{i.quantity} ctn</Text>
                          <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>#{i.productCode}</Text>
                        </View>
                      ))}

                      <View style={[styles.smsSection, { backgroundColor: colors.background, borderColor: colors.border }]}>
                        <Text style={[styles.smsLabel, { color: colors.mutedForeground }]}>SMS TEXT</Text>
                        <Text style={[styles.smsText, { color: colors.foreground }]}>{item.smsText}</Text>
                      </View>

                      <TouchableOpacity
                        onPress={() => handleCopySMS(item.smsText, item.id)}
                        style={[styles.copyBtn, { backgroundColor: isCopied ? colors.success : colors.secondary, borderColor: colors.border }]}
                        activeOpacity={0.8}
                      >
                        <Feather name={isCopied ? "check" : "copy"} size={14} color={isCopied ? "#fff" : colors.foreground} />
                        <Text style={[styles.copyText, { color: isCopied ? "#fff" : colors.foreground }]}>
                          {isCopied ? "Copied!" : "Copy SMS"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={styles.expandHint}>
                    <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.mutedForeground} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  list: { padding: 14 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  modeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  modeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  date: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular" },
  deleteBtn: { padding: 4 },
  statsRow: { flexDirection: "row", alignItems: "center" },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  statVal: { fontSize: 15, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 10, fontFamily: "Inter_400Regular" },
  statDivider: { width: 1, height: 30 },
  expandedSection: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 7, borderBottomWidth: 1, gap: 6 },
  itemName: { flex: 1, fontSize: 12, fontFamily: "Inter_500Medium" },
  itemQty: { fontSize: 12, fontFamily: "Inter_600SemiBold", minWidth: 48, textAlign: "right" },
  itemCode: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 55, textAlign: "right" },
  smsSection: { borderRadius: 10, borderWidth: 1, padding: 12, gap: 6 },
  smsLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  smsText: { fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 22 },
  copyBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 10, borderWidth: 1 },
  copyText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  expandHint: { alignItems: "center" },
});