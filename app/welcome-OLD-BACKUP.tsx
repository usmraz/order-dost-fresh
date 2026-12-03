import {
 isOrderSuperseded,
 useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { buildAbsSnapshotItems } from "@/utils/absSnapshot";
import { confirmAction } from "@/utils/confirm";
import { buildCreditSnapshotSummary } from "@/utils/creditSnapshot";
import {
  getDefaultHomeSectionPreferences,
  HOME_SECTIONS,
  HomeSectionId,
  HomeSectionPreferences,
  loadHomeSectionPreferences,
} from "@/utils/homeSections";
import { formatStockDate,
 getExpiringSoonGroups } from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { Href,
 router,
 useFocusEffect } from "expo-router";
import React,
 { useCallback,
 useEffect,
 useMemo,
 useRef,
 useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";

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
  const { colors, isDark } = useTheme();
  const { data, drafts, welcomeSummary, recalculateWelcomeSummary } = useAppData();
  const { batches } = useStock();
  const tabBarHeight = useBottomTabBarHeight();
  const headerTopPad = Platform.OS === "web" ? 16 : 8;
  const tabBarClearance = tabBarHeight + 24;

  const [remindedIds, setRemindedIds] = useState<string[]>([]);
  const [remindedLoaded, setRemindedLoaded] = useState(false);
  const [refreshedNotice, setRefreshedNotice] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sectionPreferences, setSectionPreferences] =
    useState<HomeSectionPreferences>(getDefaultHomeSectionPreferences);
  const sectionVisibility = sectionPreferences.visibility;
  const [showAllExpiring, setShowAllExpiring] = useState(false);

  const refreshSectionPreferences = useCallback(() => {
    loadHomeSectionPreferences().then(setSectionPreferences);
  }, []);

  useEffect(() => {
    refreshSectionPreferences();
  }, [refreshSectionPreferences]);

  useFocusEffect(
    useCallback(() => {
      refreshSectionPreferences();
    }, [refreshSectionPreferences])
  );

  const allSectionsHidden = useMemo(
    () => HOME_SECTIONS.every((s) => !sectionVisibility[s.id]),
    [sectionVisibility]
  );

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

  // All active (non-superseded) unchecked sent orders (oldest first)
  const uncheckedOrders = useMemo(() => {
    return data.orders
      .filter((o) => !o.deliveryCheck && !isOrderSuperseded(o, data.orders))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.orders]);

  // Confirmed (non-superseded) orders whose delivery is not verified yet (oldest first)
  const uncheckedConfirmedOrders = useMemo(() => {
    return data.orders
      .filter((o) => !o.deliveryCheck && !isOrderSuperseded(o, data.orders))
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
    markOrdersReminded(overdueUnremindedOrders.map((o) => o.id));
    router.push("/delivery-check");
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
    router.push("/delivery-check");
  };

  const isAllDeliveredOk = welcomeSummary.lastNotDeliveredText === "All delivered OK";
  const isNoUnavailable = welcomeSummary.lastNotAvailableText === "No unavailable products";

  const expiringGroups = useMemo(() => getExpiringSoonGroups(batches), [batches]);
  const redExpiryCount = useMemo(
    () =>
      expiringGroups.dated.filter(
        (x) => x.status.state === "expired" || x.status.state === "urgent"
      ).length,
    [expiringGroups.dated]
  );
  const yellowExpiryCount = useMemo(
    () => expiringGroups.dated.filter((x) => x.status.state === "warning").length,
    [expiringGroups.dated]
  );
  const greenExpiryCount = useMemo(
    () => expiringGroups.dated.filter((x) => x.status.state === "good").length,
    [expiringGroups.dated]
  );
  const visibleDatedExpiry = showAllExpiring
    ? expiringGroups.dated
    : expiringGroups.dated.slice(0, 3);
  const visibleNoExpiry = showAllExpiring
    ? expiringGroups.notEntered
    : expiringGroups.notEntered.slice(0, 2);

  const absSnapshotItems = useMemo(
    () => buildAbsSnapshotItems(data.absPolicies, data.orders),
    [data.absPolicies, data.orders]
  );

  const creditSnapshot = useMemo(
    () => buildCreditSnapshotSummary(data.orders),
    [data.orders]
  );

  const visibleOrder = useMemo(
    () => sectionPreferences.order.filter((id) => sectionVisibility[id]),
    [sectionPreferences.order, sectionVisibility]
  );

  const productsAlertIdx = visibleOrder.indexOf("products_not_received");
  const warehouseAlertIdx = visibleOrder.indexOf("warehouse_unavailable");
  const showBothAlertsCombinedOk =
    isAllDeliveredOk &&
    isNoUnavailable &&
    productsAlertIdx !== -1 &&
    warehouseAlertIdx !== -1 &&
    Math.abs(productsAlertIdx - warehouseAlertIdx) === 1;
  const combinedOkAnchorId: HomeSectionId =
    productsAlertIdx <= warehouseAlertIdx
      ? "products_not_received"
      : "warehouse_unavailable";
  const showRefreshInHeader =
    sectionVisibility.order_overview_refresh &&
    sectionPreferences.order[0] === "order_overview_refresh";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Purple Header with Date & Inline Refresh */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Order Dost</Text>
            <Text style={styles.headerSubtitle}>Welcome, Dealer</Text>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/welcome-NEW-DESIGN");
              }}
              style={styles.headerDateBox}
              activeOpacity={0.8}
            >
              <Text style={styles.headerDateText}>New UI</Text>
            </TouchableOpacity>
            <View style={styles.headerDateBox}>
              <Text style={styles.headerDateText}>{formatTodayDate()}</Text>
            </View>
            {showRefreshInHeader && (
              <TouchableOpacity
                onPress={handleRefresh}
                style={styles.headerRefreshBtn}
                activeOpacity={0.8}
                accessibilityLabel="Refresh Overview"
              >
                <Feather
                  name={refreshedNotice ? "check" : "refresh-cw"}
                  size={16}
                  color={refreshedNotice ? "#F9E219" : "#fff"}
                />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarClearance }]}
        showsVerticalScrollIndicator={false}
      >
        {(() => {
          const sectionNodes: Record<HomeSectionId, React.ReactNode> = {
            order_overview_refresh: showRefreshInHeader ? null : (
              <View
                style={[
                  styles.overviewStrip,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View>
                  <Text style={[styles.overviewStripTitle, { color: colors.foreground }]}>
                    Order Overview
                  </Text>
                  <Text style={[styles.overviewStripSub, { color: colors.mutedForeground }]}>
                    {data.orders.length} archived {data.orders.length === 1 ? "order" : "orders"}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleRefresh}
                  style={[
                    styles.overviewRefreshBtn,
                    {
                      backgroundColor: refreshedNotice
                        ? "#4f7942"
                        : `${colors.primaryText}1F`,
                      borderColor: refreshedNotice ? "#4f7942" : `${colors.primaryText}50`,
                    },
                  ]}
                  activeOpacity={0.8}
                  accessibilityLabel="Refresh Overview"
                >
                  <Feather
                    name={refreshedNotice ? "check" : "refresh-cw"}
                    size={14}
                    color={refreshedNotice ? "#fff" : colors.primaryText}
                  />
                  <Text
                    style={[
                      styles.overviewRefreshText,
                      { color: refreshedNotice ? "#fff" : colors.primaryText },
                    ]}
                  >
                    {refreshedNotice ? "Updated" : "Refresh"}
                  </Text>
                </TouchableOpacity>
              </View>
            ),
            quick_actions: (
          <View style={styles.heroSection}>
            <Text style={[styles.sectionHeading, { color: colors.mutedForeground }]}>
              QUICK ACTIONS
            </Text>
            {/* Full-Width Accent Yellow Hero CTA */}
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                router.push("/(tabs)");
              }}
              style={[styles.heroOrderBtn, { backgroundColor: colors.accent }]}
              activeOpacity={0.85}
            >
              <View style={styles.heroPlusCircle}>
                <Feather name="plus" size={18} color="#F9E219" />
              </View>
              <Text
                style={styles.heroOrderText}
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit={false}
              >
                New Order &amp; SMS
              </Text>
            </TouchableOpacity>

            {/* 2x3 Quick Actions Equal Box Grid */}
            <View style={styles.quickGrid}>
              {/* Row 1: Check Delivery | Drafts & SMS */}
              <View style={styles.quickRow}>
                <TouchableOpacity
                  onPress={handleQuickCheckDelivery}
                  style={[
                    styles.quickActionBox,
                    { backgroundColor: "#4f7942", borderColor: "#4f7942" },
                  ]}
                  activeOpacity={0.85}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="check-square" size={20} color="#FFFFFF" />
                    <Text
                      style={[styles.quickBoxText, { color: "#FFFFFF" }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      Check Delivery
                    </Text>
                  </View>
                  {uncheckedOrders.length > 0 && (
                    <View style={styles.dueBadge}>
                      <Text style={styles.dueBadgeText} numberOfLines={1}>
                        {uncheckedOrders.length} Due
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push({ pathname: "/(tabs)/archive", params: { tab: "drafts" } });
                  }}
                  style={[
                    styles.quickActionBox,
                    {
                      backgroundColor: colors.card,
                      borderColor: isDark ? "#9C4CA6" : "#7A2B83",
                      borderWidth: 1.5,
                    },
                  ]}
                  activeOpacity={0.85}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="message-square" size={20} color={colors.primaryText} />
                    <Text
                      style={[styles.quickBoxText, { color: colors.primaryText }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      Drafts &amp; SMS
                    </Text>
                  </View>
                  {drafts.length > 0 && (
                    <View
                      style={[
                        styles.draftsCountBadge,
                        { backgroundColor: isDark ? "#D48CE0" : "#7A2B83" },
                      ]}
                    >
                      <Text
                        style={[
                          styles.draftsCountText,
                          { color: isDark ? "#17141D" : "#FFFFFF" },
                        ]}
                        numberOfLines={1}
                      >
                        {drafts.length} Saved
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>

              {/* Row 2: Products | ABS Policies */}
              <View style={styles.quickRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/settings/products");
                  }}
                  style={[
                    styles.quickActionBox,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="box" size={20} color={colors.foreground} />
                    <Text
                      style={[styles.quickBoxText, { color: colors.foreground }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      Products
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/settings/abs");
                  }}
                  style={[
                    styles.quickActionBox,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="file-text" size={20} color={colors.foreground} />
                    <Text
                      style={[styles.quickBoxText, { color: colors.foreground }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      ABS Policies
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Row 3: Reports | Old Orders */}
              <View style={styles.quickRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/order-report");
                  }}
                  style={[
                    styles.quickActionBox,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="bar-chart-2" size={20} color={colors.foreground} />
                    <Text
                      style={[styles.quickBoxText, { color: colors.foreground }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      Reports
                    </Text>
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/(tabs)/archive");
                  }}
                  style={[
                    styles.quickActionBox,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.quickBoxLeft}>
                    <Feather name="clock" size={20} color={colors.foreground} />
                    <Text
                      style={[styles.quickBoxText, { color: colors.foreground }]}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                      adjustsFontSizeToFit={false}
                    >
                      Old Orders
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          </View>
            ),
            delivery_reminder:
              overdueUnremindedOrders.length > 0 ? (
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
              ) : null,
            expiring_soon: (
          <View
            style={[
              styles.expiryCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.expiryHeaderRow}>
              <View style={styles.expiryTitleWrap}>
                <View style={[styles.expiryIconBox, { backgroundColor: `${colors.primaryText}20` }]}>
                  <Feather name="clock" size={18} color={colors.primaryText} />
                </View>
                <View>
                  <Text style={[styles.expiryCardTitle, { color: colors.foreground }]}>
                    Expiring Soon
                  </Text>
                  <Text style={[styles.expiryCardSub, { color: colors.mutedForeground }]}>
                    Sorted by nearest expiry first
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push("/stock" as Href);
                }}
                style={[styles.openStockPill, { backgroundColor: `${colors.primaryText}20` }]}
              >
                <Text style={[styles.openStockPillText, { color: colors.primaryText }]}>
                  Open Stock
                </Text>
              </TouchableOpacity>
            </View>

            {expiringGroups.dated.length === 0 && expiringGroups.notEntered.length === 0 ? (
              <Text style={[styles.expiryEmptyText, { color: colors.mutedForeground }]}>
                No active stock batches yet.
              </Text>
            ) : (
              <>
                <View style={styles.expiryCountsRow}>
                  <View style={[styles.countPill, { backgroundColor: "#ef444422" }]}>
                    <Text style={[styles.countPillText, { color: "#ef4444" }]}>
                      Exp/30d: {redExpiryCount}
                    </Text>
                  </View>
                  <View style={[styles.countPill, { backgroundColor: "#F9E21933" }]}>
                    <Text style={[styles.countPillText, { color: colors.amberText }]}>
                      31-90d: {yellowExpiryCount}
                    </Text>
                  </View>
                  <View style={[styles.countPill, { backgroundColor: `${colors.successText}22` }]}>
                    <Text style={[styles.countPillText, { color: colors.successText }]}>
                      90+d: {greenExpiryCount}
                    </Text>
                  </View>
                </View>

                {visibleDatedExpiry.map(({ batch, status }) => (
                  <TouchableOpacity
                    key={batch.id}
                    onPress={() => {
                      Haptics.selectionAsync();
                      router.push("/stock" as Href);
                    }}
                    style={[
                      styles.expiryRow,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    ]}
                    activeOpacity={0.8}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        style={[styles.expiryProductName, { color: colors.foreground }]}
                        numberOfLines={1}
                      >
                        {batch.productName}
                      </Text>
                      <Text style={[styles.expiryBatchMeta, { color: colors.mutedForeground }]}>
                        {batch.batchNo} · {batch.quantityRemaining} ctns · Exp:{" "}
                        {formatStockDate(batch.expiryDate)}
                      </Text>
                    </View>
                    <View style={[styles.expiryBadge, { backgroundColor: status.bgColor }]}>
                      <Text style={[styles.expiryBadgeText, { color: status.color }]}>
                        {status.label}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}

                {/* Separate Grey Section: Expiry Not Entered */}
                {expiringGroups.notEntered.length > 0 && (
                  <View
                    style={[
                      styles.noExpirySection,
                      { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.noExpirySectionTitle, { color: colors.mutedForeground }]}>
                      EXPIRY NOT ENTERED ({expiringGroups.notEntered.length})
                    </Text>
                    {visibleNoExpiry.map(({ batch }) => (
                      <TouchableOpacity
                        key={batch.id}
                        onPress={() => {
                          Haptics.selectionAsync();
                          router.push("/stock" as Href);
                        }}
                        style={styles.noExpiryRow}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[styles.noExpiryProduct, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {batch.productName} ({batch.batchNo})
                        </Text>
                        <Text style={[styles.noExpiryQty, { color: colors.mutedForeground }]}>
                          {batch.quantityRemaining} ctns
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {(expiringGroups.dated.length > 3 ||
                  expiringGroups.notEntered.length > 2) && (
                  <TouchableOpacity
                    onPress={() => setShowAllExpiring((v) => !v)}
                    style={styles.toggleExpiryBtn}
                  >
                    <Text style={[styles.toggleExpiryText, { color: colors.primaryText }]}>
                      {showAllExpiring ? "Show Less" : "Show All Batches"}
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
            ),
            total_purchased: (
          <View
            style={[
              styles.purchasedM3Card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.purchasedHeaderRow}>
              <View style={[styles.purchasedIconBox, { backgroundColor: `${colors.successText}22` }]}>
                <Feather name="trending-up" size={18} color={colors.successText} />
              </View>
              <Text style={[styles.purchasedCardTitle, { color: colors.foreground }]}>
                Total Purchased
              </Text>
            </View>

            <View style={styles.purchasedSplitRow}>
              <View style={styles.purchasedMetricCol}>
                <Text style={[styles.purchasedMetricLabel, { color: colors.mutedForeground }]}>
                  This Month
                </Text>
                <Text style={[styles.purchasedMetricVal, { color: colors.foreground }]}>
                  {fmtRs(welcomeSummary.purchasedThisMonth)}
                </Text>
              </View>
              <View style={[styles.purchasedVertDivider, { backgroundColor: colors.border }]} />
              <View style={styles.purchasedMetricCol}>
                <Text style={[styles.purchasedMetricLabel, { color: colors.mutedForeground }]}>
                  This Year
                </Text>
                <Text style={[styles.purchasedMetricVal, { color: colors.successText }]}>
                  {fmtRs(welcomeSummary.purchasedThisYear)}
                </Text>
              </View>
            </View>

            {uncheckedConfirmedOrders.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  router.push("/delivery-check");
                }}
                style={[
                  styles.verifyStripBtn,
                  { backgroundColor: isDark ? "#FBBF2418" : "#EA580C12" },
                ]}
                activeOpacity={0.75}
              >
                <Feather name="alert-triangle" size={14} color={colors.amberText} />
                <Text style={[styles.verifyStripText, { color: colors.foreground }]}>
                  {uncheckedConfirmedOrders.length}{" "}
                  {uncheckedConfirmedOrders.length === 1 ? "order" : "orders"} delivery not verified
                </Text>
                <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
              </TouchableOpacity>
            ) : (
              <View
                style={[
                  styles.verifyStripBtn,
                  { backgroundColor: `${colors.successText}18` },
                ]}
              >
                <Feather name="check-circle" size={14} color={colors.successText} />
                <Text style={[styles.verifyStripText, { color: colors.successText }]}>
                  All deliveries verified
                </Text>
              </View>
            )}
          </View>
            ),
            abs_snapshot: (
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/settings/abs");
            }}
            style={[
              styles.absSnapshotCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            activeOpacity={0.85}
          >
            <View style={styles.absCardHeaderRow}>
              <View style={styles.expiryTitleWrap}>
                <View style={[styles.expiryIconBox, { backgroundColor: `${colors.primaryText}20` }]}>
                  <Feather name="star" size={18} color={colors.primaryText} />
                </View>
                <View>
                  <Text style={[styles.expiryCardTitle, { color: colors.foreground }]}>
                    ABS Snapshot
                  </Text>
                  <Text style={[styles.expiryCardSub, { color: colors.mutedForeground }]}>
                    Active policies sorted by last date
                  </Text>
                </View>
              </View>
              <Feather name="chevron-right" size={18} color={colors.primaryText} />
            </View>

            {absSnapshotItems.length === 0 ? (
              <Text style={[styles.absEmptyText, { color: colors.mutedForeground }]}>
                No Active ABS Policy
              </Text>
            ) : (
              <View style={styles.absSubCardsWrap}>
                {absSnapshotItems.map((item) => {
                  const fillColor = item.isLowRemaining ? "#EF4444" : colors.successText;
                  const remainingColor = item.remaining > 0 ? colors.successText : "#EF4444";
                  return (
                    <TouchableOpacity
                      key={item.policy.id}
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push({
                          pathname: "/settings/abs",
                          params: { focusPolicyId: item.policy.id },
                        });
                      }}
                      style={[
                        styles.absSubCard,
                        { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                      ]}
                      activeOpacity={0.8}
                    >
                      {/* Row 1: Policy Name (15pt Bold) + Yellow Discount Pill */}
                      <View style={styles.absRow1}>
                        <Text
                          style={[styles.absPolicyName, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {item.policy.name}
                        </Text>
                        <View style={styles.absDiscountPill}>
                          <Text style={styles.absDiscountPillText}>
                            {item.policy.extraDiscountPercent}% EXTRA
                          </Text>
                        </View>
                      </View>

                      {/* Row 2: Progress Bar + % Used */}
                      <View style={styles.absProgressRow}>
                        <View style={[styles.absProgressTrack, { backgroundColor: colors.border }]}>
                          <View
                            style={[
                              styles.absProgressFill,
                              {
                                width: `${item.clampedPercent}%`,
                                backgroundColor: fillColor,
                              },
                            ]}
                          />
                        </View>
                        <Text style={[styles.absPercentText, { color: colors.foreground }]}>
                          {item.usedPercent}% Used
                        </Text>
                      </View>

                      {/* Row 3: Two Columns — Consumed | Remaining */}
                      <View style={styles.absMetricsRow}>
                        <View style={styles.absMetricCol}>
                          <Text style={[styles.absMetricLabel, { color: colors.mutedForeground }]}>
                            Consumed
                          </Text>
                          <Text style={[styles.absConsumedVal, { color: colors.foreground }]}>
                            {fmtRs(item.used)}
                          </Text>
                        </View>
                        <View style={[styles.absMetricCol, { alignItems: "flex-end" }]}>
                          <Text style={[styles.absMetricLabel, { color: colors.mutedForeground }]}>
                            Remaining
                          </Text>
                          <Text style={[styles.absRemainingVal, { color: remainingColor }]}>
                            {fmtRs(item.remaining)}
                          </Text>
                        </View>
                      </View>

                      {/* Row 4: Bottom Line — Total | Last Date */}
                      <View style={[styles.absBottomRow, { borderTopColor: colors.border }]}>
                        <Text style={[styles.absTotalText, { color: colors.mutedForeground }]}>
                          Total: {fmtRs(item.absAmount)}
                        </Text>
                        <View style={styles.absDateWrap}>
                          <Feather
                            name="calendar"
                            size={12}
                            color={item.isEndSoon ? "#ef4444" : colors.mutedForeground}
                          />
                          <Text
                            style={[
                              styles.absLastDateText,
                              {
                                color: item.isEndSoon ? "#ef4444" : colors.mutedForeground,
                                fontFamily: item.isEndSoon
                                  ? "Inter_700Bold"
                                  : "Inter_500Medium",
                              },
                            ]}
                          >
                            Last Date: {item.formattedEndDate}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </TouchableOpacity>
            ),
            credit_snapshot: (() => {
          const pillBg =
            creditSnapshot.urgencyLevel === "overdue"
              ? "#EF4444"
              : creditSnapshot.urgencyLevel === "due_soon"
                ? "#F9E219"
                : colors.success;
          const pillText =
            creditSnapshot.urgencyLevel === "due_soon" ? "#17141D" : "#FFFFFF";
          const hasOverdue = creditSnapshot.overdueCount > 0;
          const isDueSoon =
            !hasOverdue &&
            creditSnapshot.nextDueDaysLeft !== null &&
            creditSnapshot.nextDueDaysLeft <= 7;
          const nextDueColor = hasOverdue
            ? "#EF4444"
            : isDueSoon
              ? colors.amberText
              : colors.mutedForeground;

          return (
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/credit-ledger");
              }}
              style={[
                styles.creditSnapshotCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.85}
            >
              {/* Header Row */}
              <View style={styles.creditHeaderRow}>
                <Text style={[styles.creditTitle, { color: colors.foreground }]}>
                  Credit Snapshot
                </Text>
                {creditSnapshot.unpaidOrdersCount > 0 && (
                  <View style={[styles.creditCountPill, { backgroundColor: pillBg }]}>
                    <Text style={[styles.creditCountPillText, { color: pillText }]}>
                      {creditSnapshot.unpaidOrdersCount} Unpaid
                    </Text>
                  </View>
                )}
              </View>

              {creditSnapshot.unpaidOrdersCount === 0 ? (
                <View style={styles.creditAllPaidRow}>
                  <Feather name="check-circle" size={18} color={colors.successText} />
                  <Text style={[styles.creditAllPaidText, { color: colors.successText }]}>
                    No Credit Outstanding — All Paid
                  </Text>
                </View>
              ) : (
                <>
                  {/* Row 1: Total Credit Due */}
                  <View style={styles.creditDueRow}>
                    <Text style={[styles.absMetricLabel, { color: colors.mutedForeground }]}>
                      Total Credit Due
                    </Text>
                    <Text
                      style={[
                        styles.creditTotalDueVal,
                        { color: hasOverdue ? "#EF4444" : colors.foreground },
                      ]}
                    >
                      {fmtRs(creditSnapshot.totalCreditDue)}
                    </Text>
                  </View>

                  {/* Row 2: Progress Bar */}
                  <View style={styles.absProgressRow}>
                    <View style={[styles.absProgressTrack, { backgroundColor: colors.border }]}>
                      <View
                        style={[
                          styles.absProgressFill,
                          {
                            width: `${creditSnapshot.clampedPaidPercent}%`,
                            backgroundColor: colors.successText,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.absPercentText, { color: colors.foreground }]}>
                      {creditSnapshot.paidPercent}% Paid
                    </Text>
                  </View>

                  {/* Row 3: Two Columns — Paid | Unpaid */}
                  <View style={styles.absMetricsRow}>
                    <View style={styles.absMetricCol}>
                      <Text style={[styles.absMetricLabel, { color: colors.mutedForeground }]}>
                        Paid
                      </Text>
                      <Text style={[styles.creditPaidVal, { color: colors.successText }]}>
                        {fmtRs(creditSnapshot.totalPaid)}
                      </Text>
                    </View>
                    <View style={[styles.absMetricCol, { alignItems: "flex-end" }]}>
                      <Text style={[styles.absMetricLabel, { color: colors.mutedForeground }]}>
                        Unpaid
                      </Text>
                      <Text style={[styles.creditUnpaidVal, { color: "#EF4444" }]}>
                        {fmtRs(creditSnapshot.totalCreditDue)}
                      </Text>
                    </View>
                  </View>

                  {/* Row 4: Bottom Line — Overdue | Next Due */}
                  <View style={[styles.absBottomRow, { borderTopColor: colors.border }]}>
                    <Text
                      style={[
                        styles.creditOverdueText,
                        {
                          color: hasOverdue ? "#EF4444" : colors.successText,
                          fontFamily: hasOverdue ? "Inter_700Bold" : "Inter_600SemiBold",
                        },
                      ]}
                    >
                      Overdue: {creditSnapshot.overdueCount}
                    </Text>
                    {creditSnapshot.formattedNextDueDate && (
                      <View style={styles.absDateWrap}>
                        <Feather name="calendar" size={12} color={nextDueColor} />
                        <Text
                          style={[
                            styles.absLastDateText,
                            {
                              color: nextDueColor,
                              fontFamily:
                                hasOverdue || isDueSoon
                                  ? "Inter_700Bold"
                                  : "Inter_500Medium",
                            },
                          ]}
                        >
                          {hasOverdue ? "Overdue Next Due: " : "Next Due: "}
                          {creditSnapshot.formattedNextDueDate}
                        </Text>
                      </View>
                    )}
                  </View>
                </>
              )}
            </TouchableOpacity>
          );
        })(),
            products_not_received:
              showBothAlertsCombinedOk &&
              combinedOkAnchorId !== "products_not_received" ? null : showBothAlertsCombinedOk ? (
                <View
                  style={[
                    styles.allOkStrip,
                    { backgroundColor: `${colors.success}14`, borderColor: `${colors.success}40` },
                  ]}
                >
                  <Feather name="check-circle" size={15} color={colors.success} />
                  <Text style={[styles.allOkStripText, { color: colors.success }]}>
                    All delivered OK · No unavailable warehouse items
                  </Text>
                </View>
              ) : (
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
                      Products Not Received As Per Order SMS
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
              ),
            warehouse_unavailable:
              showBothAlertsCombinedOk &&
              combinedOkAnchorId !== "warehouse_unavailable" ? null : showBothAlertsCombinedOk ? (
                <View
                  style={[
                    styles.allOkStrip,
                    { backgroundColor: `${colors.success}14`, borderColor: `${colors.success}40` },
                  ]}
                >
                  <Feather name="check-circle" size={15} color={colors.success} />
                  <Text style={[styles.allOkStripText, { color: colors.success }]}>
                    All delivered OK · No unavailable warehouse items
                  </Text>
                </View>
              ) : (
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
                      Product Warehouse Men Mojood Nahi Hai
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
              ),
            purchase_reports: (
          <>
            <Text style={[styles.sectionHeading, { color: colors.mutedForeground, marginTop: 4 }]}>
              PURCHASE REPORTS
            </Text>
            <View style={styles.quickGrid}>
              <View style={styles.quickRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/purchases-by-payment-mode");
                  }}
                  style={[
                    styles.reportTile,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="credit-card" size={18} color={colors.primaryText} />
                  <Text style={[styles.reportTileLabel, { color: colors.foreground }]}>
                    By Payment Mode
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/purchases-by-category");
                  }}
                  style={[
                    styles.reportTile,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="layers" size={18} color={colors.primaryText} />
                  <Text style={[styles.reportTileLabel, { color: colors.foreground }]}>
                    By Category
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.quickRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/purchases-by-abs-policy");
                  }}
                  style={[
                    styles.reportTile,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="star" size={18} color={colors.primaryText} />
                  <Text style={[styles.reportTileLabel, { color: colors.foreground }]}>
                    By ABS Policy
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push("/credit-ledger");
                  }}
                  style={[
                    styles.reportTile,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="clock" size={18} color={colors.primaryText} />
                  <Text style={[styles.reportTileLabel, { color: colors.foreground }]}>
                    Credit Ledger
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </>
            ),
          };

          let businessHeadingRendered = false;
          const BUSINESS_SECTION_IDS = new Set<HomeSectionId>([
            "expiring_soon",
            "total_purchased",
            "abs_snapshot",
            "credit_snapshot",
            "products_not_received",
            "warehouse_unavailable",
          ]);

          return visibleOrder.map((sectionId) => {
            const node = sectionNodes[sectionId];
            if (!node) return null;
            const showBusinessHeading =
              !businessHeadingRendered && BUSINESS_SECTION_IDS.has(sectionId);
            if (showBusinessHeading) {
              businessHeadingRendered = true;
            }
            return (
              <React.Fragment key={sectionId}>
                {showBusinessHeading && (
                  <Text
                    style={[
                      styles.sectionHeading,
                      { color: colors.mutedForeground, marginTop: 4 },
                    ]}
                  >
                    BUSINESS OVERVIEW
                  </Text>
                )}
                {node}
              </React.Fragment>
            );
          });
        })()}

        {allSectionsHidden && (
          <View
            style={[
              styles.emptyStateCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={[styles.emptyStateIcon, { backgroundColor: `${colors.primary}18` }]}>
              <Feather name="layout" size={24} color={colors.primary} />
            </View>
            <Text style={[styles.emptyStateText, { color: colors.foreground }]}>
              No sections selected — Go to Settings → Home Screen Settings to add sections.
            </Text>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/settings/home");
              }}
              style={[styles.emptyStateBtn, { backgroundColor: colors.primary }]}
              activeOpacity={0.85}
            >
              <Feather name="sliders" size={15} color="#fff" />
              <Text style={styles.emptyStateBtnText}>Home Screen Settings</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSubtitle: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#FFFFFFCC", marginTop: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerDateBox: {
    backgroundColor: "#FFFFFF24",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  headerDateText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "#fff" },
  headerRefreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FFFFFF24",
    alignItems: "center",
    justifyContent: "center",
  },
  overviewStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  overviewStripTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  overviewStripSub: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 1 },
  overviewRefreshBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  overviewRefreshText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  scrollContent: { padding: 14, gap: 12 },
  heroSection: { gap: 10 },
  heroOrderBtn: {
    minHeight: 56,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  heroPlusCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#222222",
    alignItems: "center",
    justifyContent: "center",
  },
  heroOrderText: { fontSize: 17, fontFamily: "Inter_700Bold", color: "#222222" },
  quickGrid: { gap: 10 },
  quickRow: { flexDirection: "row", gap: 10 },
  quickActionBox: {
    flex: 1,
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  quickBoxLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  quickBoxText: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  dueBadge: {
    flexShrink: 0,
    backgroundColor: "#F9E219",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 100,
  },
  dueBadgeText: { fontSize: 10, fontFamily: "Inter_700Bold", color: "#17141D" },
  draftsCountBadge: {
    flexShrink: 0,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 100,
  },
  draftsCountText: { fontSize: 10, fontFamily: "Inter_700Bold" },
  sectionHeading: { fontSize: 11, fontFamily: "Inter_700Bold", letterSpacing: 1 },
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
  expiryCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  expiryHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  expiryTitleWrap: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  expiryIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  expiryCardTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  expiryCardSub: { fontSize: 11, fontFamily: "Inter_500Medium" },
  openStockPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  openStockPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  expiryEmptyText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  expiryCountsRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  countPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  countPillText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  expiryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  expiryProductName: { fontSize: 13, fontFamily: "Inter_700Bold" },
  expiryBatchMeta: { fontSize: 11, fontFamily: "Inter_500Medium" },
  expiryBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 100 },
  expiryBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  noExpirySection: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  noExpirySectionTitle: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    color: "#6B6470",
    letterSpacing: 0.7,
  },
  noExpiryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  noExpiryProduct: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  noExpiryQty: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#6B6470" },
  toggleExpiryBtn: { alignItems: "center", paddingTop: 2 },
  toggleExpiryText: { fontSize: 12, fontFamily: "Inter_700Bold" },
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
  deliveryVerifyLineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  deliveryVerifyLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  deliveryVerifyText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  allOkStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  allOkStripText: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },
  reportTile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 12,
  },
  reportTileLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },
  emptyStateCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    marginTop: 16,
  },
  emptyStateIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyStateText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    lineHeight: 21,
  },
  emptyStateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  emptyStateBtnText: {
    color: "#fff",
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  purchasedM3Card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  purchasedHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  purchasedIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  purchasedCardTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  purchasedSplitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  purchasedMetricCol: { flex: 1, gap: 2 },
  purchasedMetricLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  purchasedMetricVal: { fontSize: 16, fontFamily: "Inter_700Bold" },
  purchasedVertDivider: { width: 1, height: 34 },
  verifyStripBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  verifyStripText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  absSnapshotCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  absCardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  absEmptyText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    paddingVertical: 4,
  },
  absSubCardsWrap: { gap: 10 },
  absSubCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 9,
  },
  absRow1: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  absPolicyName: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  absDiscountPill: {
    backgroundColor: "#F9E219",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 100,
  },
  absDiscountPillText: {
    color: "#222222",
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  absProgressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  absProgressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#E5E7EB",
    overflow: "hidden",
  },
  absProgressFill: {
    height: "100%",
    borderRadius: 4,
  },
  absPercentText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  absMetricsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 10,
  },
  absMetricCol: { gap: 2 },
  absMetricLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  absConsumedVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  absRemainingVal: { fontSize: 17, fontFamily: "Inter_700Bold" },
  absBottomRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  absTotalText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  absDateWrap: { flexDirection: "row", alignItems: "center", gap: 4 },
  absLastDateText: { fontSize: 12 },
  creditSnapshotCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  creditHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  creditTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  creditCountPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 100,
  },
  creditCountPillText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  creditAllPaidRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  creditAllPaidText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: "#4f7942",
  },
  creditDueRow: { gap: 2 },
  creditTotalDueVal: { fontSize: 20, fontFamily: "Inter_700Bold" },
  creditPaidVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  creditUnpaidVal: { fontSize: 17, fontFamily: "Inter_700Bold" },
  creditOverdueText: { fontSize: 12 },
});
