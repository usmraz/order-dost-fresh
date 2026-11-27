import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const REMINDED_IDS_KEY = "order_dost_delivery_reminded_ids_v1";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function fmtRs(n: number): string {
  return `Rs ${Math.round(n).toLocaleString("en-PK")}`;
}

function formatTodayDate(): string {
  return new Date().toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function WelcomeScreen() {
  const { colors } = useTheme();
  const { data, welcomeSummary, recalculateWelcomeSummary } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const tabBarClearance = (Platform.OS === "web" ? 84 : 64) + Math.max(insets.bottom, 12) + 16;

  const [remindedIds, setRemindedIds] = useState<string[]>([]);
  const [remindedLoaded, setRemindedLoaded] = useState(false);
  const [refreshedNotice, setRefreshedNotice] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(REMINDED_IDS_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) setRemindedIds(parsed);
          } catch {}
        }
      })
      .finally(() => setRemindedLoaded(true));

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const markOrdersReminded = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setRemindedIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids]));
      AsyncStorage.setItem(REMINDED_IDS_KEY, JSON.stringify(merged)).catch(() => {});
      return merged;
    });
  }, []);

  // All unchecked sent orders (oldest first)
  const uncheckedOrders = useMemo(() => {
    return data.orders
      .filter((o) => !o.deliveryCheck)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.orders]);

  // Overdue (> 1 day) unchecked orders not yet reminded
  const overdueUnremindedOrders = useMemo(() => {
    if (!remindedLoaded) return [];
    const now = Date.now();
    const remindedSet = new Set(remindedIds);
    return uncheckedOrders.filter((o) => {
      if (remindedSet.has(o.id)) return false;
      const t = new Date(o.date).getTime();
      return !isNaN(t) && now - t > ONE_DAY_MS;
    });
  }, [uncheckedOrders, remindedIds, remindedLoaded]);

  const handleCheckReminderNow = () => {
    if (overdueUnremindedOrders.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const oldest = overdueUnremindedOrders[0];
    markOrdersReminded(overdueUnremindedOrders.map((o) => o.id));
    router.push({ pathname: "/delivery-check", params: { orderId: oldest.id } });
  };

  const handleDismissReminder = () => {
    Haptics.selectionAsync();
    markOrdersReminded(overdueUnremindedOrders.map((o) => o.id));
  };

  const handleRefresh = () => {
    Haptics.selectionAsync();
    recalculateWelcomeSummary();
    setRefreshedNotice(true);
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => setRefreshedNotice(false), 1800);
  };

  const handleQuickCheckDelivery = () => {
    Haptics.selectionAsync();
    if (uncheckedOrders.length === 0) {
      confirmAction(
        "Delivery Check",
        "All sent orders have already been delivery checked.",
        () => {},
        "OK"
      );
      return;
    }
    router.push({
      pathname: "/delivery-check",
      params: { orderId: uncheckedOrders[0].id },
    });
  };

  const isAllDeliveredOk = welcomeSummary.lastNotDeliveredText === "All delivered OK";
  const isNoUnavailable = welcomeSummary.lastNotAvailableText === "No unavailable products";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Purple Header — Title + Date only, no buttons */}
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.headerTitle}>Order Dost</Text>
            <Text style={styles.headerSubtitle}>Welcome, Dealer</Text>
          </View>
          <View style={styles.headerDateBox}>
            <Text style={styles.headerDateText}>{formatTodayDate()}</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarClearance }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Refresh Bar */}
        <View style={styles.topRefreshBar}>
          <Text style={[styles.sectionHeading, { color: colors.mutedForeground }]}>
            ORDER OVERVIEW
          </Text>
          <TouchableOpacity
            onPress={handleRefresh}
            style={[
              styles.refreshBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            activeOpacity={0.8}
          >
            <Feather name="refresh-cw" size={12} color={colors.primary} />
            <Text style={[styles.refreshBtnText, { color: colors.primary }]}>
              {refreshedNotice ? "Refreshed" : "Refresh"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Delivery Not Checked Reminder Card */}
        {overdueUnremindedOrders.length > 0 && (
          <View style={[styles.reminderCard, { borderColor: colors.destructive }]}>
            <View style={styles.reminderTopRow}>
              <View style={styles.reminderIconWrap}>
                <Feather name="bell" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.reminderTitle}>
                  {overdueUnremindedOrders.length}{" "}
                  {overdueUnremindedOrders.length === 1 ? "Order" : "Orders"} Delivery Not Checked
                </Text>
                <Text style={styles.reminderSub}>
                  Older than 1 day — verify received stock now
                </Text>
              </View>
              <TouchableOpacity onPress={handleDismissReminder} style={styles.reminderDismissBtn}>
                <Feather name="x" size={16} color="#FFFFFFBB" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={handleCheckReminderNow}
              style={styles.checkNowBtn}
              activeOpacity={0.85}
            >
              <Feather name="check-square" size={15} color="#dc2626" />
              <Text style={styles.checkNowBtnText}>Check Now</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 3 Vertical Summary Cards */}
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.cardIconBox, { backgroundColor: "#ef444418" }]}>
            <Feather name="alert-triangle" size={20} color="#ef4444" />
          </View>
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: colors.mutedForeground }]}>
              Not Delivered in Last Order
            </Text>
            <Text
              style={[
                styles.cardValue,
                { color: isAllDeliveredOk ? colors.foreground : "#ef4444" },
              ]}
            >
              {welcomeSummary.lastNotDeliveredText}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.cardIconBox, { backgroundColor: "#f9731618" }]}>
            <Feather name="alert-circle" size={20} color="#f97316" />
          </View>
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: colors.mutedForeground }]}>
              Not Available
            </Text>
            <Text
              style={[
                styles.cardValue,
                { color: isNoUnavailable ? colors.foreground : "#f97316" },
              ]}
            >
              {welcomeSummary.lastNotAvailableText}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.summaryCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.cardIconBox, { backgroundColor: `${colors.success}20` }]}>
            <Feather name="trending-up" size={20} color={colors.success} />
          </View>
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: colors.mutedForeground }]}>
              Total Purchased
            </Text>
            <View style={styles.purchasedRow}>
              <Text style={[styles.purchasedVal, { color: colors.foreground }]}>
                This Month: {fmtRs(welcomeSummary.purchasedThisMonth)}
              </Text>
              <Text style={[styles.purchasedVal, { color: colors.success }]}>
                This Year: {fmtRs(welcomeSummary.purchasedThisYear)}
              </Text>
            </View>
          </View>
        </View>

        {/* Quick Actions: 2 Columns x 3 Rows + Archive */}
        <Text style={[styles.sectionHeading, { color: colors.mutedForeground, marginTop: 4 }]}>
          QUICK ACTIONS
        </Text>

        <View style={styles.quickGrid}>
          {/* Row 1 */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/(tabs)");
              }}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="plus-circle" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>New Order</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleQuickCheckDelivery}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="check-square" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>Check Delivery</Text>
            </TouchableOpacity>
          </View>

          {/* Row 2 */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push({ pathname: "/(tabs)/archive", params: { tab: "drafts" } });
              }}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="file-text" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>Drafts</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/order-report");
              }}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="bar-chart-2" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>Reports</Text>
            </TouchableOpacity>
          </View>

          {/* Row 3 */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/settings/products");
              }}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="package" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>Products</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/settings/abs");
              }}
              style={[
                styles.quickCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="star" size={24} color={colors.primary} />
              </View>
              <Text style={[styles.quickLabel, { color: colors.foreground }]}>ABS Policies</Text>
            </TouchableOpacity>
          </View>

          {/* 1-tap Archive access */}
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/(tabs)/archive");
            }}
            style={[
              styles.archiveQuickCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            activeOpacity={0.8}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: `${colors.primary}18` }]}>
              <Feather name="archive" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.archiveQuickTitle, { color: colors.foreground }]}>Archive</Text>
              <Text style={[styles.archiveQuickSub, { color: colors.mutedForeground }]}>
                View Sent Orders & Drafts
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 16 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSubtitle: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#FFFFFFCC", marginTop: 2 },
  headerDateBox: {
    backgroundColor: "#FFFFFF22",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  headerDateText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#fff" },
  scrollContent: { padding: 14, gap: 12 },
  topRefreshBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionHeading: { fontSize: 11, fontFamily: "Inter_700Bold", letterSpacing: 1 },
  refreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  refreshBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  reminderCard: {
    backgroundColor: "#dc2626",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  reminderTopRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  reminderIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#FFFFFF24",
    alignItems: "center",
    justifyContent: "center",
  },
  reminderTitle: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#fff" },
  reminderSub: { fontSize: 12, fontFamily: "Inter_400Regular", color: "#FFFFFFDD", marginTop: 2 },
  reminderDismissBtn: { padding: 4 },
  checkNowBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#fff",
    paddingVertical: 10,
    borderRadius: 10,
  },
  checkNowBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#dc2626" },
  summaryCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { flex: 1, gap: 4 },
  cardTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  cardValue: { fontSize: 14, fontFamily: "Inter_700Bold", lineHeight: 20 },
  purchasedRow: { gap: 3 },
  purchasedVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  quickGrid: { gap: 10 },
  quickRow: { flexDirection: "row", gap: 10 },
  quickCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  quickIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: { fontSize: 15, fontFamily: "Inter_700Bold", textAlign: "center" },
  archiveQuickCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  archiveQuickTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  archiveQuickSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
});
