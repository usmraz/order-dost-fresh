import { Text } from "@/components/ScaledText";
import { isOrderSuperseded, useAppData } from "@/context/AppDataContext";
import { useProductReturns } from "@/context/ProductReturnsContext";
import { useSalesTargets } from "@/context/SalesTargetContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { getReturnStatusCounts } from "@/utils/productReturns";
import { buildAbsSnapshotItems } from "@/utils/absSnapshot";
import { confirmAction } from "@/utils/confirm";
import { buildCreditSnapshotSummary } from "@/utils/creditSnapshot";
import { getHomeAlertStates } from "@/utils/homeAlerts";
import {
  getDefaultHomeSectionPreferences,
  HOME_SECTIONS,
  HomeSectionId,
  HomeSectionPreferences,
  loadHomeSectionPreferences,
} from "@/utils/homeSections";
import { getHomeTargetProgress } from "@/utils/salesTarget";
import { formatStockDate, getExpiringSoonGroups } from "@/utils/stock";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import * as Haptics from "expo-haptics";
import { Href, router, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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

interface ThemeTokens {
  background: string;
  surface: string;
  surfaceInner: string;
  border: string;
  divider: string;
  cardBorderWidth: number;
  cardRadius: number;
  primaryAccent: string;
  primaryAccentText: string;
  secondaryAccent: string;
  secondaryPillBg: string;
  secondaryText: string;
  heroAccent: string;
  heroTintBg: string;
  success: string;
  successTintBg: string;
  primaryText: string;
  mutedText: string;
  iconBoxBg: string;
  warning: string;
  warningTintBg: string;
  danger: string;
  dangerTintBg: string;
  sectionHeading: string;
  cardShadow: string;
}

const DARK_TOKENS: ThemeTokens = {
  background: "#101522",
  surface: "#212838",
  surfaceInner: "#181F2E",
  border: "rgba(255,255,255,0.1)",
  divider: "rgba(255,255,255,0.08)",
  cardBorderWidth: 1,
  cardRadius: 22,
  primaryAccent: "#FFB800",
  primaryAccentText: "#0B1120",
  secondaryAccent: "#38BDF8",
  secondaryPillBg: "#2B384E",
  secondaryText: "#38BDF8",
  heroAccent: "#10B981",
  heroTintBg: "#0D2B26",
  success: "#10B981",
  successTintBg: "#0D2B26",
  primaryText: "#FFFFFF",
  mutedText: "#94A3B8",
  iconBoxBg: "#252D3F",
  warning: "#F59E0B",
  warningTintBg: "#2B2110",
  danger: "#F0625D",
  dangerTintBg: "#2C1418",
  sectionHeading: "#64C8E8",
  cardShadow: "0 6px 14px rgba(0, 0, 0, 0.28)",
};

const LIGHT_TOKENS: ThemeTokens = {
  background: "#FFF9EF",
  surface: "#FFFFFF",
  surfaceInner: "#FFF9EF",
  border: "#FFFFFF",
  divider: "#FFF1E5",
  cardBorderWidth: 1.5,
  cardRadius: 22,
  primaryAccent: "#FFB800",
  primaryAccentText: "#141B2D",
  secondaryAccent: "#C2410C",
  secondaryPillBg: "#FFF1E5",
  secondaryText: "#C2410C",
  heroAccent: "#C2410C",
  heroTintBg: "#FFF1E5",
  success: "#16A34A",
  successTintBg: "#DCFCE7",
  primaryText: "#141B2D",
  mutedText: "#5A6582",
  iconBoxBg: "#FFFFFF",
  warning: "#C2410C",
  warningTintBg: "#FFF1E5",
  danger: "#DC2626",
  dangerTintBg: "#FEE2E2",
  sectionHeading: "#C2410C",
  cardShadow: "0 6px 14px rgba(46, 58, 89, 0.06)",
};

interface PlatformIconProps {
  sfName: string;
  mdName: React.ComponentProps<typeof MaterialIcons>["name"];
  size: number;
  color: string;
  glow?: boolean;
  glowColor?: string;
  glowRadius?: number;
}

function PlatformIcon({
  sfName,
  mdName,
  size,
  color,
  glow,
  glowColor = "rgba(130,170,255,0.45)",
  glowRadius = 8,
}: PlatformIconProps) {
  if (process.env.EXPO_OS === "ios") {
    return (
      <SymbolView
        name={sfName as any}
        size={size}
        tintColor={color}
        style={[
          { width: size, height: size },
          glow && {
            shadowColor: glowColor,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: 1,
            shadowRadius: glowRadius,
          },
        ]}
      />
    );
  }
  return (
    <MaterialIcons
      name={mdName}
      size={size}
      color={color}
      style={
        glow
          ? {
              textShadowColor: glowColor,
              textShadowOffset: { width: 0, height: 0 },
              textShadowRadius: glowRadius,
            }
          : undefined
      }
    />
  );
}

interface NotificationBadgeProps {
  count: number;
  backgroundColor: string;
  textColor: string;
}

function NotificationBadge({
  count,
  backgroundColor,
  textColor,
}: NotificationBadgeProps) {
  if (count <= 0) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: -6,
        right: -6,
        minWidth: 24,
        height: 22,
        borderRadius: 12,
        paddingHorizontal: 6,
        backgroundColor,
        alignItems: "center",
        justifyContent: "center",
        zIndex: 20,
        elevation: 10,
      }}
    >
      <Text
        style={{
          fontSize: 12,
          fontFamily: "Inter_700Bold",
          color: textColor,
          fontVariant: ["tabular-nums"],
          textAlign: "center",
          lineHeight: 14,
        }}
        numberOfLines={1}
      >
        {count > 99 ? "99+" : count}
      </Text>
    </View>
  );
}

const CAROUSEL_SECTION_IDS = new Set<HomeSectionId>([
  "total_purchased",
  "abs_snapshot",
  "credit_snapshot",
  "expiring_soon",
]);

const BUSINESS_SECTION_IDS = new Set<HomeSectionId>([
  "expiring_soon",
  "total_purchased",
  "abs_snapshot",
  "credit_snapshot",
  "products_not_received",
  "warehouse_unavailable",
]);

export default function WelcomeScreen() {
  const { isDark } = useTheme();
  const t = isDark ? DARK_TOKENS : LIGHT_TOKENS;
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { data, welcomeSummary, recalculateWelcomeSummary } = useAppData();
  const { targetsByYear } = useSalesTargets();
  const { batches } = useStock();
  const { records: returnRecords } = useProductReturns();
  const returnCounts = useMemo(
    () => getReturnStatusCounts(returnRecords),
    [returnRecords]
  );

  const [refreshedNotice, setRefreshedNotice] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sectionPreferences, setSectionPreferences] =
    useState<HomeSectionPreferences>(getDefaultHomeSectionPreferences);
  const sectionVisibility = sectionPreferences.visibility;
  const [showAllExpiring, setShowAllExpiring] = useState(false);
  const [activeCarouselIndex, setActiveCarouselIndex] = useState(0);

  const refreshSectionPreferences = useCallback(() => {
    loadHomeSectionPreferences().then(setSectionPreferences);
  }, []);

  useEffect(() => {
    refreshSectionPreferences();
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, [refreshSectionPreferences]);

  useFocusEffect(
    useCallback(() => {
      refreshSectionPreferences();
    }, [refreshSectionPreferences])
  );

  const allSectionsHidden = useMemo(
    () =>
      HOME_SECTIONS.every(
        (s) =>
          s.id === "order_overview_refresh" ||
          s.id === "delivery_reminder" ||
          !sectionVisibility[s.id]
      ),
    [sectionVisibility]
  );

  // All active (non-superseded) unchecked sent orders (latest first)
  const uncheckedOrders = useMemo(() => {
    return data.orders
      .filter((o) => !o.deliveryCheck && !isOrderSuperseded(o, data.orders))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.orders]);

  // Confirmed (non-superseded) orders whose delivery is not verified yet (latest first)
  const uncheckedConfirmedOrders = useMemo(() => {
    return data.orders
      .filter((o) => !o.deliveryCheck && !isOrderSuperseded(o, data.orders))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.orders]);

  const handleRefresh = () => {
    Haptics.selectionAsync();
    setIsRefreshing(true);
    recalculateWelcomeSummary();
    setRefreshedNotice(true);
    setTimeout(() => setIsRefreshing(false), 300);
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

  const alertStates = useMemo(
    () => getHomeAlertStates(welcomeSummary),
    [welcomeSummary]
  );

  const expiringGroups = useMemo(() => getExpiringSoonGroups(batches), [batches]);
  const expiringUnder120Count = useMemo(
    () =>
      expiringGroups.dated.filter(
        (x) => x.status.daysRemaining !== null && x.status.daysRemaining < 120
      ).length,
    [expiringGroups.dated]
  );
  const expiringSummaryText = `${expiringUnder120Count} ${
    expiringUnder120Count <= 1 ? "batch" : "batches"
  } expiring under 120 days`;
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

  const homeTargetProgress = useMemo(
    () => getHomeTargetProgress(data.orders, targetsByYear),
    [data.orders, targetsByYear]
  );

  const visibleOrder = useMemo(
    () => sectionPreferences.order.filter((id) => sectionVisibility[id]),
    [sectionPreferences.order, sectionVisibility]
  );

  const visibleCarouselIds = useMemo(
    () => visibleOrder.filter((id) => CAROUSEL_SECTION_IDS.has(id)),
    [visibleOrder]
  );

  useEffect(() => {
    if (activeCarouselIndex >= visibleCarouselIds.length && visibleCarouselIds.length > 0) {
      setActiveCarouselIndex(0);
    }
  }, [activeCarouselIndex, visibleCarouselIds.length]);

  const showRefreshInHeader =
    sectionVisibility.order_overview_refresh &&
    sectionPreferences.order[0] === "order_overview_refresh";

  // Easypaisa-style horizontal carousel sizing (~85% of screen with right-edge peek)
  const carouselCardWidth = Math.round(windowWidth * 0.85);
  const carouselCardGap = 12;
  const carouselSnapInterval = carouselCardWidth + carouselCardGap;
  const carouselCardHeight = 340;

  const handleCarouselScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const idx = Math.round(x / carouselSnapInterval);
      const clamped = Math.max(0, Math.min(idx, Math.max(0, visibleCarouselIds.length - 1)));
      if (clamped !== activeCarouselIndex) {
        setActiveCarouselIndex(clamped);
      }
    },
    [carouselSnapInterval, visibleCarouselIds.length, activeCarouselIndex]
  );

  const hasDueDeliveries = uncheckedOrders.length > 0;

  const quickActionTiles: {
    key: string;
    label: string;
    sfName: string;
    mdName: React.ComponentProps<typeof MaterialIcons>["name"];
    onPress: () => void;
    highlightBlue?: boolean;
    badgeCount?: number;
    badgeBg?: string;
    badgeText?: string;
  }[] = [
    {
      key: "check_delivery",
      label: "Check Delivery",
      sfName: "checkmark.square",
      mdName: "check-box",
      onPress: handleQuickCheckDelivery,
      highlightBlue: hasDueDeliveries,
      badgeCount: uncheckedOrders.length,
      badgeBg: isDark ? "#F0625D" : "#EF5350",
      badgeText: "#FFFFFF",
    },
    {
      key: "drafts_sms",
      label: "Drafts & SMS",
      sfName: "text.bubble",
      mdName: "sms",
      onPress: () => {
        Haptics.selectionAsync();
        router.push({
          pathname: "/(tabs)/archive",
          params: { tab: "drafts" },
        });
      },
    },
    {
      key: "products",
      label: "Products",
      sfName: "shippingbox",
      mdName: "inventory-2",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/settings/products");
      },
    },
    {
      key: "category_manager",
      label: "Category Manager",
      sfName: "folder",
      mdName: "category",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/settings/categories");
      },
    },
    {
      key: "abs_policies",
      label: "ABS Policies",
      sfName: "doc.text",
      mdName: "description",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/settings/abs");
      },
      badgeCount: absSnapshotItems.length,
      badgeBg: isDark ? "#29B6F6" : "#FF7A00",
      badgeText: "#FFFFFF",
    },
    {
      key: "reports",
      label: "Reports",
      sfName: "chart.bar",
      mdName: "bar-chart",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/reports" as Href);
      },
    },
    {
      key: "old_orders",
      label: "Old Orders",
      sfName: "clock",
      mdName: "history",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/(tabs)/archive");
      },
    },
    {
      key: "stock_manager",
      label: "Stock Manager",
      sfName: "archivebox",
      mdName: "warehouse",
      onPress: () => {
        Haptics.selectionAsync();
        router.push("/stock" as Href);
      },
    },
  ];

  const renderCarouselCard = (sectionId: HomeSectionId) => {
    if (sectionId === "total_purchased") {
      const targetBarGradient = "linear-gradient(to right, #FF7A00 0%, #FFB800 100%)";
      const renderTargetBlock = (
        label: string,
        targetVal: number,
        achievedVal: number,
        remainingVal: number,
        percentVal: number | null,
        barPercentVal: number
      ) => (
        <View
          style={{
            backgroundColor: t.surfaceInner,
            borderRadius: 12,
            borderCurve: "continuous",
            padding: 10,
            gap: 6,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text
              style={{
                fontSize: 11.5,
                fontFamily: "Inter_700Bold",
                color: t.primaryText,
              }}
            >
              {label}
            </Text>
            <Text
              style={{
                fontSize: 11.5,
                fontFamily: "Inter_700Bold",
                color: t.sectionHeading,
                fontVariant: ["tabular-nums"],
              }}
            >
              {percentVal ?? 0}%
            </Text>
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
            <Text
              selectable
              style={{
                flex: 1,
                fontSize: 10.5,
                fontFamily: "Inter_600SemiBold",
                color: t.mutedText,
                fontVariant: ["tabular-nums"],
              }}
            >
              Target: {fmtRs(targetVal)}
            </Text>
            <Text
              selectable
              style={{
                flex: 1,
                fontSize: 10.5,
                fontFamily: "Inter_600SemiBold",
                color: t.success,
                textAlign: "center",
                fontVariant: ["tabular-nums"],
              }}
            >
              Achieved: {fmtRs(achievedVal)}
            </Text>
            <Text
              selectable
              style={{
                flex: 1,
                fontSize: 10.5,
                fontFamily: "Inter_600SemiBold",
                color: remainingVal > 0 ? t.danger : t.success,
                textAlign: "right",
                fontVariant: ["tabular-nums"],
              }}
            >
              Remaining: {fmtRs(remainingVal)}
            </Text>
          </View>
          <View
            style={{
              height: 6,
              borderRadius: 999,
              backgroundColor: t.divider,
              overflow: "hidden",
            }}
          >
            {barPercentVal > 0 && (
              <View
                style={{
                  width: `${barPercentVal}%`,
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: "#FF7A00",
                  ...(process.env.EXPO_OS === "web"
                    ? ({ backgroundImage: targetBarGradient } as object)
                    : ({ experimental_backgroundImage: targetBarGradient } as object)),
                }}
              />
            )}
          </View>
        </View>
      );

      const renderSetTargetButton = () => (
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/sales-target");
          }}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderRadius: 12,
            borderCurve: "continuous",
            paddingHorizontal: 12,
            paddingVertical: 11,
            backgroundColor: t.secondaryPillBg,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          })}
        >
          <PlatformIcon
            sfName="target"
            mdName="track-changes"
            size={16}
            color={t.secondaryText}
          />
          <Text
            style={{
              fontSize: 12.5,
              fontFamily: "Inter_700Bold",
              color: t.secondaryText,
            }}
          >
            No Target Set — Tap to Set Target
          </Text>
        </Pressable>
      );

      return (
        <View
          key="total_purchased"
          style={{
            width: carouselCardWidth,
            height: carouselCardHeight,
            backgroundColor: t.surface,
            borderRadius: t.cardRadius,
            borderCurve: "continuous",
            borderWidth: t.cardBorderWidth,
            borderColor: t.border,
            padding: 16,
            gap: 10,
            justifyContent: "space-between",
            boxShadow: t.cardShadow,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                borderCurve: "continuous",
                backgroundColor: t.heroTintBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlatformIcon
                sfName="chart.line.uptrend.xyaxis"
                mdName="trending-up"
                size={18}
                color={t.heroAccent}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 16,
                  fontFamily: "Inter_700Bold",
                  color: t.primaryText,
                }}
              >
                Total Purchased
              </Text>
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: "Inter_500Medium",
                  color: t.mutedText,
                }}
              >
                Purchase volume &amp; target progress
              </Text>
            </View>
          </View>

          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingBottom: 2 }}
          >
            <View style={{ gap: 8 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontFamily: "Inter_500Medium",
                    color: t.mutedText,
                  }}
                >
                  This Month
                </Text>
                <Text
                  selectable
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={{
                    flexShrink: 1,
                    textAlign: "right",
                    fontSize: 18,
                    fontFamily: "Inter_700Bold",
                    color: t.primaryText,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {fmtRs(welcomeSummary.purchasedThisMonth)}
                </Text>
              </View>

              <View
                style={{
                  height: 1,
                  backgroundColor: t.divider,
                }}
              />

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontFamily: "Inter_500Medium",
                    color: t.mutedText,
                  }}
                >
                  This Year
                </Text>
                <Text
                  selectable
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                  style={{
                    flexShrink: 1,
                    textAlign: "right",
                    fontSize: 18,
                    fontFamily: "Inter_700Bold",
                    color: t.heroAccent,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {fmtRs(welcomeSummary.purchasedThisYear)}
                </Text>
              </View>
            </View>

            {/* Sales Target Section */}
            {!homeTargetProgress.hasYearTarget && !homeTargetProgress.hasMonthTarget ? (
              renderSetTargetButton()
            ) : (
              <View style={{ gap: 8 }}>
                {homeTargetProgress.hasMonthTarget
                  ? renderTargetBlock(
                      "This Month Target",
                      homeTargetProgress.monthTarget,
                      homeTargetProgress.monthAchieved,
                      homeTargetProgress.monthRemaining,
                      homeTargetProgress.monthPercent,
                      homeTargetProgress.monthBarPercent
                    )
                  : renderSetTargetButton()}

                {homeTargetProgress.hasYearTarget &&
                  renderTargetBlock(
                    "This Year Target",
                    homeTargetProgress.yearTarget,
                    homeTargetProgress.yearAchieved,
                    homeTargetProgress.yearRemaining,
                    homeTargetProgress.yearPercent,
                    homeTargetProgress.yearBarPercent
                  )}
              </View>
            )}
          </ScrollView>

          {uncheckedConfirmedOrders.length > 0 ? (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/delivery-check");
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 12,
                borderCurve: "continuous",
                paddingHorizontal: 12,
                paddingVertical: 11,
                backgroundColor: t.warningTintBg,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <PlatformIcon
                sfName="exclamationmark.triangle"
                mdName="warning"
                size={15}
                color={t.warning}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontFamily: "Inter_600SemiBold",
                  color: t.primaryText,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {uncheckedConfirmedOrders.length}{" "}
                {uncheckedConfirmedOrders.length === 1 ? "order" : "orders"}{" "}
                delivery not verified
              </Text>
              <PlatformIcon
                sfName="chevron.right"
                mdName="chevron-right"
                size={15}
                color={t.mutedText}
              />
            </Pressable>
          ) : (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 12,
                borderCurve: "continuous",
                paddingHorizontal: 12,
                paddingVertical: 11,
                backgroundColor: t.successTintBg,
              }}
            >
              <PlatformIcon
                sfName="checkmark.circle"
                mdName="check-circle"
                size={15}
                color={t.success}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontFamily: "Inter_600SemiBold",
                  color: t.success,
                }}
              >
                All deliveries verified
              </Text>
            </View>
          )}
        </View>
      );
    }

    if (sectionId === "abs_snapshot") {
      return (
        <View
          key="abs_snapshot"
          style={{
            width: carouselCardWidth,
            height: carouselCardHeight,
            backgroundColor: t.surface,
            borderRadius: t.cardRadius,
            borderCurve: "continuous",
            borderWidth: t.cardBorderWidth,
            borderColor: t.border,
            padding: 16,
            gap: 12,
            boxShadow: t.cardShadow,
          }}
        >
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/settings/abs");
            }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  borderCurve: "continuous",
                  backgroundColor: t.secondaryPillBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PlatformIcon
                  sfName="star"
                  mdName="star-outline"
                  size={18}
                  color={t.secondaryAccent}
                />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text
                  style={{
                    fontSize: 15,
                    fontFamily: "Inter_700Bold",
                    color: t.primaryText,
                  }}
                >
                  ABS Snapshot
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: "Inter_500Medium",
                    color: t.mutedText,
                  }}
                  numberOfLines={1}
                >
                  Active policies sorted by last date
                </Text>
              </View>
            </View>
            <PlatformIcon
              sfName="chevron.right"
              mdName="chevron-right"
              size={18}
              color={t.secondaryAccent}
            />
          </Pressable>

          {absSnapshotItems.length === 0 ? (
            <View style={{ flex: 1, justifyContent: "center" }}>
              <Text
                style={{
                  fontSize: 13,
                  fontFamily: "Inter_600SemiBold",
                  color: t.mutedText,
                }}
              >
                No Active ABS Policy
              </Text>
            </View>
          ) : (
            <ScrollView
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingBottom: 2 }}
            >
              {absSnapshotItems.map((item) => {
                const fillColor = item.isLowRemaining
                  ? t.danger
                  : t.secondaryAccent;
                const remainingColor =
                  item.remaining > 0 ? t.secondaryText : t.danger;

                return (
                  <Pressable
                    key={item.policy.id}
                    onPress={() => {
                      Haptics.selectionAsync();
                      router.push({
                        pathname: "/settings/abs",
                        params: { focusPolicyId: item.policy.id },
                      });
                    }}
                    style={({ pressed }) => ({
                      backgroundColor: t.surfaceInner,
                      borderRadius: 14,
                      borderCurve: "continuous",
                      borderWidth: isDark ? 1 : 0,
                      borderColor: t.border,
                      padding: 12,
                      gap: 9,
                      opacity: pressed ? 0.85 : 1,
                    })}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 14,
                          fontFamily: "Inter_700Bold",
                          color: t.primaryText,
                        }}
                        numberOfLines={1}
                      >
                        {item.policy.name}
                      </Text>
                      <View
                        style={{
                          backgroundColor: t.primaryAccent,
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontFamily: "Inter_700Bold",
                            color: t.primaryAccentText,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {item.policy.extraDiscountPercent}% EXTRA
                        </Text>
                      </View>
                    </View>

                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <View
                        style={{
                          flex: 1,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: t.divider,
                          overflow: "hidden",
                        }}
                      >
                        <View
                          style={{
                            width: `${item.clampedPercent}%`,
                            height: "100%",
                            borderRadius: 4,
                            backgroundColor: fillColor,
                          }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 12,
                          fontFamily: "Inter_700Bold",
                          color: t.primaryText,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        {item.usedPercent}% Used
                      </Text>
                    </View>

                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "flex-end",
                        gap: 10,
                      }}
                    >
                      <View style={{ gap: 2 }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontFamily: "Inter_500Medium",
                            color: t.mutedText,
                          }}
                        >
                          Consumed
                        </Text>
                        <Text
                          selectable
                          style={{
                            fontSize: 14,
                            fontFamily: "Inter_700Bold",
                            color: t.primaryText,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {fmtRs(item.used)}
                        </Text>
                      </View>

                      <View style={{ gap: 2, alignItems: "flex-end" }}>
                        <Text
                          style={{
                            fontSize: 11,
                            fontFamily: "Inter_500Medium",
                            color: t.mutedText,
                          }}
                        >
                          Remaining
                        </Text>
                        <Text
                          selectable
                          style={{
                            fontSize: 16,
                            fontFamily: "Inter_700Bold",
                            color: remainingColor,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {fmtRs(item.remaining)}
                        </Text>
                      </View>
                    </View>

                    <View
                      style={{
                        borderTopWidth: 1,
                        borderTopColor: t.divider,
                        paddingTop: 8,
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        selectable
                        style={{
                          fontSize: 11,
                          fontFamily: "Inter_600SemiBold",
                          color: t.mutedText,
                          fontVariant: ["tabular-nums"],
                        }}
                      >
                        Total: {fmtRs(item.absAmount)}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <PlatformIcon
                          sfName="calendar"
                          mdName="calendar-today"
                          size={12}
                          color={item.isEndSoon ? t.danger : t.mutedText}
                        />
                        <Text
                          style={{
                            fontSize: 11,
                            fontFamily: item.isEndSoon
                              ? "Inter_700Bold"
                              : "Inter_500Medium",
                            color: item.isEndSoon ? t.danger : t.mutedText,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          Last Date: {item.formattedEndDate}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      );
    }

    if (sectionId === "credit_snapshot") {
      const pillBg =
        creditSnapshot.urgencyLevel === "overdue"
          ? t.danger
          : creditSnapshot.urgencyLevel === "due_soon"
            ? t.primaryAccent
            : t.success;
      const pillText =
        creditSnapshot.urgencyLevel === "due_soon"
          ? t.primaryAccentText
          : "#FFFFFF";
      const hasOverdue = creditSnapshot.overdueCount > 0;
      const isDueSoon =
        !hasOverdue &&
        creditSnapshot.nextDueDaysLeft !== null &&
        creditSnapshot.nextDueDaysLeft <= 7;
      const nextDueColor = hasOverdue
        ? t.danger
        : isDueSoon
          ? t.warning
          : t.mutedText;

      return (
        <Pressable
          key="credit_snapshot"
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/credit-ledger");
          }}
          style={({ pressed }) => ({
            width: carouselCardWidth,
            height: carouselCardHeight,
            backgroundColor: t.surface,
            borderRadius: t.cardRadius,
            borderCurve: "continuous",
            borderWidth: t.cardBorderWidth,
            borderColor: t.border,
            padding: 16,
            justifyContent: "space-between",
            boxShadow: t.cardShadow,
            transform: [{ scale: pressed ? 0.99 : 1 }],
          })}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  borderCurve: "continuous",
                  backgroundColor:
                    creditSnapshot.unpaidOrdersCount === 0
                      ? t.successTintBg
                      : t.secondaryPillBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PlatformIcon
                  sfName="creditcard"
                  mdName="account-balance-wallet"
                  size={18}
                  color={
                    creditSnapshot.unpaidOrdersCount === 0
                      ? t.success
                      : t.secondaryAccent
                  }
                />
              </View>
              <Text
                style={{
                  fontSize: 15,
                  fontFamily: "Inter_700Bold",
                  color: t.primaryText,
                }}
              >
                Credit Snapshot
              </Text>
            </View>

            {creditSnapshot.unpaidOrdersCount > 0 && (
              <View
                style={{
                  backgroundColor: pillBg,
                  paddingHorizontal: 9,
                  paddingVertical: 4,
                  borderRadius: 999,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: "Inter_700Bold",
                    color: pillText,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {creditSnapshot.unpaidOrdersCount} Unpaid
                </Text>
              </View>
            )}
          </View>

          {creditSnapshot.unpaidOrdersCount === 0 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: t.successTintBg,
                borderRadius: 12,
                borderCurve: "continuous",
                paddingHorizontal: 12,
                paddingVertical: 12,
              }}
            >
              <PlatformIcon
                sfName="checkmark.circle"
                mdName="check-circle"
                size={16}
                color={t.success}
              />
              <Text
                style={{
                  fontSize: 13,
                  fontFamily: "Inter_700Bold",
                  color: t.success,
                }}
              >
                No Credit Outstanding — All Paid
              </Text>
            </View>
          ) : (
            <>
              <View style={{ gap: 2 }}>
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: "Inter_500Medium",
                    color: t.mutedText,
                  }}
                >
                  Total Credit Due
                </Text>
                <Text
                  selectable
                  style={{
                    fontSize: 22,
                    fontFamily: "Inter_700Bold",
                    color: hasOverdue ? t.danger : t.primaryText,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {fmtRs(creditSnapshot.totalCreditDue)}
                </Text>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View
                  style={{
                    flex: 1,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: t.divider,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${creditSnapshot.clampedPaidPercent}%`,
                      height: "100%",
                      borderRadius: 4,
                      backgroundColor: t.success,
                    }}
                  />
                </View>
                <Text
                  style={{
                    fontSize: 12,
                    fontFamily: "Inter_700Bold",
                    color: t.primaryText,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {creditSnapshot.paidPercent}% Paid
                </Text>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  gap: 10,
                }}
              >
                <View style={{ gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontFamily: "Inter_500Medium",
                      color: t.mutedText,
                    }}
                  >
                    Paid
                  </Text>
                  <Text
                    selectable
                    style={{
                      fontSize: 15,
                      fontFamily: "Inter_700Bold",
                      color: t.success,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {fmtRs(creditSnapshot.totalPaid)}
                  </Text>
                </View>

                <View style={{ gap: 2, alignItems: "flex-end" }}>
                  <Text
                    style={{
                      fontSize: 11,
                      fontFamily: "Inter_500Medium",
                      color: t.mutedText,
                    }}
                  >
                    Unpaid
                  </Text>
                  <Text
                    selectable
                    style={{
                      fontSize: 17,
                      fontFamily: "Inter_700Bold",
                      color: t.danger,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {fmtRs(creditSnapshot.totalCreditDue)}
                  </Text>
                </View>
              </View>

              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: t.divider,
                  paddingTop: 10,
                  paddingRight: 16,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontFamily: hasOverdue
                      ? "Inter_700Bold"
                      : "Inter_600SemiBold",
                    color: hasOverdue ? t.danger : t.success,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  Overdue: {creditSnapshot.overdueCount}
                </Text>
                {creditSnapshot.formattedNextDueDate && (
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily:
                        hasOverdue || isDueSoon
                          ? "Inter_700Bold"
                          : "Inter_500Medium",
                      color: nextDueColor,
                      fontVariant: ["tabular-nums"],
                      flexShrink: 1,
                    }}
                  >
                    {"•  Next Due: "}
                    {creditSnapshot.formattedNextDueDate}
                  </Text>
                )}
              </View>
            </>
          )}
        </Pressable>
      );
    }

    // expiring_soon
    return (
      <View
        key="expiring_soon"
        style={{
          width: carouselCardWidth,
          height: carouselCardHeight,
          backgroundColor: isDark ? "#212838" : "#FFFFFF",
          borderRadius: 22,
          borderCurve: "continuous",
          borderWidth: isDark ? 1 : 1.5,
          borderColor: isDark ? "rgba(255,255,255,0.1)" : "#FFFFFF",
          padding: 18,
          gap: 12,
          shadowColor: "#2E3A59",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: isDark ? 0 : 0.06,
          shadowRadius: 14,
          elevation: isDark ? 0 : 3,
          ...(process.env.EXPO_OS !== "ios" && !isDark
            ? { boxShadow: "0 6px 14px rgba(46, 58, 89, 0.06)" }
            : {}),
        }}
      >
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push({ pathname: "/stock", params: { batch: "" } } as Href);
          }}
          accessibilityRole="button"
          accessibilityLabel="Expiring Soon — Stock Report"
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            opacity: pressed ? 0.78 : 1,
          })}
        >
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              borderCurve: "continuous",
              backgroundColor: isDark ? "rgba(255,184,0,0.16)" : "#FF7A00",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <PlatformIcon
              sfName="clock"
              mdName="schedule"
              size={20}
              color={isDark ? "#FFB800" : "#FFFFFF"}
            />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              style={{
                fontSize: 15,
                fontFamily: "Inter_700Bold",
                color: t.primaryText,
              }}
              numberOfLines={1}
            >
              Expiring Soon
            </Text>
            <Text
              style={{
                fontSize: 13,
                fontFamily: "Inter_500Medium",
                color: isDark ? t.mutedText : "#5A6582",
                fontVariant: ["tabular-nums"],
              }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {expiringSummaryText}
            </Text>
          </View>
        </Pressable>

        {expiringGroups.dated.length === 0 &&
        expiringGroups.notEntered.length === 0 ? (
          <View style={{ flex: 1, justifyContent: "center" }}>
            <Text
              style={{
                fontSize: 13,
                fontFamily: "Inter_400Regular",
                color: isDark ? t.mutedText : "#5A6582",
              }}
            >
              No active stock batches yet.
            </Text>
          </View>
        ) : (
          <ScrollView
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
          >
            {visibleDatedExpiry.map(({ batch, status }) => {
              const daysLeft = status.daysRemaining;
              const daysLeftColor =
                daysLeft !== null && daysLeft <= 30
                  ? isDark
                    ? "#F87171"
                    : "#DC2626"
                  : daysLeft !== null && daysLeft <= 90
                    ? isDark
                      ? "#FFB800"
                      : "#C2410C"
                    : isDark
                      ? "#10B981"
                      : "#16A34A";

              return (
                <Pressable
                  key={batch.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    router.push({
                      pathname: "/stock",
                      params: { batch: batch.batchNo },
                    } as Href);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: "column",
                    gap: 4,
                    borderRadius: 12,
                    borderCurve: "continuous",
                    borderWidth: isDark ? 1 : 0,
                    borderColor: t.border,
                    backgroundColor: t.surfaceInner,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 16,
                        fontFamily: "Inter_700Bold",
                        color: isDark ? t.primaryText : "#141B2D",
                      }}
                      numberOfLines={1}
                    >
                      {batch.productName}
                    </Text>
                    <Text
                      style={{
                        fontSize: 14,
                        fontFamily: "Inter_500Medium",
                        color: daysLeftColor,
                        fontVariant: ["tabular-nums"],
                        flexShrink: 0,
                      }}
                      numberOfLines={1}
                    >
                      {status.label}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13,
                      fontFamily: "Inter_500Medium",
                      color: isDark ? t.mutedText : "#5A6582",
                      fontVariant: ["tabular-nums"],
                    }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                  >
                    {batch.batchNo} · {batch.quantityRemaining} packs · Exp:{" "}
                    {formatStockDate(batch.expiryDate)}
                  </Text>
                </Pressable>
              );
            })}

            {expiringGroups.notEntered.length > 0 && (
              <View
                style={{
                  borderRadius: 12,
                  borderCurve: "continuous",
                  borderWidth: isDark ? 1 : 0,
                  borderColor: t.border,
                  backgroundColor: t.surfaceInner,
                  padding: 12,
                  gap: 8,
                }}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontFamily: "Inter_700Bold",
                    letterSpacing: 0.7,
                    color: isDark ? t.mutedText : "#5A6582",
                  }}
                >
                  EXPIRY NOT ENTERED ({expiringGroups.notEntered.length})
                </Text>
                {visibleNoExpiry.map(({ batch }) => (
                  <Pressable
                    key={batch.id}
                    onPress={() => {
                      Haptics.selectionAsync();
                      router.push({
                        pathname: "/stock",
                        params: { batch: batch.batchNo },
                      } as Href);
                    }}
                    style={({ pressed }) => ({
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      opacity: pressed ? 0.75 : 1,
                    })}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 13,
                        fontFamily: "Inter_600SemiBold",
                        color: isDark ? t.primaryText : "#141B2D",
                      }}
                      numberOfLines={1}
                    >
                      {batch.productName} ({batch.batchNo})
                    </Text>
                    <Text
                      style={{
                        fontSize: 13,
                        fontFamily: "Inter_500Medium",
                        color: isDark ? t.mutedText : "#5A6582",
                        fontVariant: ["tabular-nums"],
                      }}
                      numberOfLines={1}
                    >
                      {batch.quantityRemaining} packs
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            {(expiringGroups.dated.length > 3 ||
              expiringGroups.notEntered.length > 2) && (
              <Pressable
                onPress={() => setShowAllExpiring((v) => !v)}
                style={{ alignItems: "center", paddingTop: 2 }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontFamily: "Inter_700Bold",
                    color: t.secondaryText,
                  }}
                >
                  {showAllExpiring ? "Show Less" : "Show All Batches"}
                </Text>
              </Pressable>
            )}
          </ScrollView>
        )}
      </View>
    );
  };

  const renderTileItem = (tile: (typeof quickActionTiles)[number]) => (
    <View
      key={tile.key}
      style={{ flex: 1, alignItems: "center", overflow: "visible" }}
    >
      <View
        style={{
          width: 58,
          height: 58,
          position: "relative",
          overflow: "visible",
        }}
      >
        <Pressable
          onPress={tile.onPress}
          style={({ pressed }) => ({
            width: 58,
            height: 58,
            borderRadius: 16,
            borderCurve: "continuous",
            backgroundColor: isDark ? "#252D3F" : "#FFFFFF",
            borderWidth: 1,
            borderColor: isDark
              ? "rgba(255,255,255,0.14)"
              : "rgba(255,255,255,0.95)",
            alignItems: "center",
            justifyContent: "center",
            shadowColor: isDark ? "#000000" : "#2E3A59",
            shadowOffset: { width: 0, height: isDark ? 8 : 6 },
            shadowOpacity: isDark ? 0.35 : 0.08,
            shadowRadius: 12,
            elevation: isDark ? 6 : 3,
            ...(process.env.EXPO_OS !== "ios"
              ? {
                  boxShadow: isDark
                    ? "0 8px 12px rgba(0, 0, 0, 0.35)"
                    : "0 6px 12px rgba(46, 58, 89, 0.08)",
                }
              : {}),
            transform: [{ scale: pressed ? 0.96 : 1 }],
          })}
        >
          <PlatformIcon
            sfName={tile.sfName}
            mdName={tile.mdName}
            size={24}
            color={isDark ? "#FFFFFF" : "#141B2D"}
            glow={isDark}
            glowColor="rgba(130,170,255,0.45)"
            glowRadius={8}
          />
        </Pressable>

        {typeof tile.badgeCount === "number" && tile.badgeCount > 0 && (
          <NotificationBadge
            count={tile.badgeCount}
            backgroundColor={tile.badgeBg ?? (isDark ? "#F0625D" : "#EF5350")}
            textColor={tile.badgeText ?? "#FFFFFF"}
          />
        )}
      </View>

      <Text
        style={{
          marginTop: 7,
          fontSize: 12,
          fontFamily: "Inter_500Medium",
          color: isDark ? "#E2E8F0" : "#141B2D",
          textAlign: "center",
          lineHeight: 15,
        }}
        numberOfLines={2}
      >
        {tile.label}
      </Text>
    </View>
  );

  const screenLinearGradient = "linear-gradient(to bottom, #101522 0%, #161D2E 100%)";

  const topRadialGlowGradient =
    "radial-gradient(ellipse at 50% 15%, rgba(59, 91, 255, 0.24) 0%, rgba(37, 84, 245, 0.08) 45%, rgba(16, 21, 34, 0) 75%)";

  return (
    <View
      style={{
        flex: 1,
        overflow: "hidden",
        backgroundColor: isDark ? "#101522" : "#FFF9EF",
        ...(isDark
          ? process.env.EXPO_OS === "web"
            ? ({ backgroundImage: screenLinearGradient } as object)
            : ({ experimental_backgroundImage: screenLinearGradient } as object)
          : {}),
      }}
    >
      {isDark && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -40,
            left: -24,
            right: -24,
            height: 340,
            ...(process.env.EXPO_OS === "web"
              ? ({ backgroundImage: topRadialGlowGradient } as object)
              : ({ experimental_backgroundImage: topRadialGlowGradient } as object)),
          }}
        />
      )}

      {/* 1. Header */}
      <View
        style={{
          backgroundColor: "transparent",
          paddingHorizontal: 16,
          paddingTop: insets.top + (process.env.EXPO_OS === "web" ? 10 : 6),
          paddingBottom: 6,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 21,
                fontFamily: "Inter_700Bold",
                color: isDark ? "#FFFFFF" : "#141B2D",
                letterSpacing: -0.4,
              }}
            >
              Order Dost
            </Text>
          </View>

          {showRefreshInHeader && (
            <Pressable
              onPress={handleRefresh}
              accessibilityLabel="Refresh Overview"
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                borderRadius: 999,
                backgroundColor: refreshedNotice
                  ? t.successTintBg
                  : isDark
                    ? "#232B3E"
                    : "#FFF1E5",
                borderWidth: isDark ? 1 : 0,
                borderColor: refreshedNotice ? t.success : "rgba(255,255,255,0.12)",
                alignItems: "center",
                justifyContent: "center",
                transform: [{ scale: pressed ? 0.95 : 1 }],
              })}
            >
              <PlatformIcon
                sfName={refreshedNotice ? "checkmark" : "arrow.clockwise"}
                mdName={refreshedNotice ? "check" : "refresh"}
                size={18}
                color={
                  refreshedNotice
                    ? t.success
                    : isDark
                      ? "#FFFFFF"
                      : "#141B2D"
                }
              />
            </Pressable>
          )}
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "nowrap",
            alignItems: "center",
            gap: 8,
            marginTop: 4,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              fontSize: 13,
              fontFamily: "Inter_500Medium",
              color: t.mutedText,
              flexShrink: 1,
            }}
          >
            Welcome
          </Text>

          <View
            style={{
              flexShrink: 0,
              backgroundColor: isDark ? "#232B3E" : "#FFF1E5",
              borderWidth: isDark ? 1 : 0,
              borderColor: "rgba(255,255,255,0.1)",
              paddingHorizontal: 10,
              paddingVertical: 3,
              borderRadius: 12,
              borderCurve: "continuous",
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 11,
                fontFamily: "Inter_700Bold",
                color: isDark ? "#E2E8F0" : "#C2410C",
                fontVariant: ["tabular-nums"],
              }}
            >
              {formatTodayDate()}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={t.secondaryAccent}
          />
        }
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 16) + 96,
          gap: 16,
        }}
      >
        {(() => {
          const sectionNodes: Record<HomeSectionId, React.ReactNode> = {
            /* Removed per request */
            order_overview_refresh: null,
            delivery_reminder: null,
            expiring_soon: null,
            total_purchased: null,
            abs_snapshot: null,
            credit_snapshot: null,

            /* Quick Actions = Tactile Pop 4x2 Tiles */
            quick_actions: (
              <View style={{ gap: 14, overflow: "visible" }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontFamily: "Inter_700Bold",
                    letterSpacing: 1.1,
                    textTransform: "uppercase",
                    color: t.sectionHeading,
                  }}
                >
                  QUICK ACTIONS
                </Text>

                {/* Primary CTA: Full-width LinearGradient #FF7A00 -> #FFB800 */}
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    router.push("/(tabs)");
                  }}
                  style={({ pressed }) => ({
                    height: 56,
                    borderRadius: 16,
                    borderCurve: "continuous",
                    backgroundColor: "#FF7A00",
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    paddingHorizontal: 16,
                    shadowColor: "#FF7A00",
                    shadowOffset: { width: 0, height: 6 },
                    shadowOpacity: 0.3,
                    shadowRadius: 12,
                    elevation: 6,
                    ...(process.env.EXPO_OS !== "ios"
                      ? { boxShadow: "0 6px 12px rgba(255, 122, 0, 0.30)" }
                      : {}),
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                    ...(process.env.EXPO_OS === "web"
                      ? ({
                          backgroundImage:
                            "linear-gradient(to right, #FF7A00 0%, #FFB800 100%)",
                        } as object)
                      : ({
                          experimental_backgroundImage:
                            "linear-gradient(to right, #FF7A00 0%, #FFB800 100%)",
                        } as object)),
                  })}
                >
                  <PlatformIcon
                    sfName="plus"
                    mdName="add"
                    size={20}
                    color="#0B1120"
                  />
                  <Text
                    style={{
                      fontSize: 17,
                      fontFamily: "Inter_700Bold",
                      color: "#0B1120",
                    }}
                    numberOfLines={1}
                  >
                    New Order &amp; SMS
                  </Text>
                </Pressable>

                {/* 4 per row x 2 rows Square Tiles */}
                <View style={{ gap: 12, overflow: "visible" }}>
                  <View style={{ flexDirection: "row", gap: 12, overflow: "visible" }}>
                    {quickActionTiles.slice(0, 4).map(renderTileItem)}
                  </View>
                  <View style={{ flexDirection: "row", gap: 12, overflow: "visible" }}>
                    {quickActionTiles.slice(4, 8).map(renderTileItem)}
                  </View>
                </View>
              </View>
            ),

            /* Products Not Received */
            products_not_received: !alertStates.showNotReceived ? null : (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  backgroundColor: t.surface,
                  borderRadius: t.cardRadius,
                  borderCurve: "continuous",
                  borderWidth: t.cardBorderWidth,
                  borderColor: t.border,
                  padding: 16,
                  boxShadow: t.cardShadow,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    borderCurve: "continuous",
                    backgroundColor: t.dangerTintBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <PlatformIcon
                    sfName="exclamationmark.triangle"
                    mdName="warning"
                    size={18}
                    color={t.danger}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: "Inter_600SemiBold",
                      color: t.mutedText,
                    }}
                  >
                    Products Not Received As Per Order SMS
                  </Text>
                  <Text
                    selectable
                    style={{
                      fontSize: 14,
                      fontFamily: "Inter_700Bold",
                      color: t.danger,
                      lineHeight: 20,
                    }}
                  >
                    {alertStates.notReceivedText}
                  </Text>
                </View>
              </View>
            ),

            /* Warehouse Unavailable */
            warehouse_unavailable: !alertStates.showWarehouseUnavailable ? null : (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  backgroundColor: t.surface,
                  borderRadius: t.cardRadius,
                  borderCurve: "continuous",
                  borderWidth: t.cardBorderWidth,
                  borderColor: t.border,
                  padding: 16,
                  boxShadow: t.cardShadow,
                }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    borderCurve: "continuous",
                    backgroundColor: t.warningTintBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <PlatformIcon
                    sfName="exclamationmark.circle"
                    mdName="error-outline"
                    size={18}
                    color={t.warning}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: "Inter_600SemiBold",
                      color: t.mutedText,
                    }}
                  >
                    Product Warehouse Men Mojood Nahi Hai
                  </Text>
                  <Text
                    selectable
                    style={{
                      fontSize: 14,
                      fontFamily: "Inter_700Bold",
                      color: t.warning,
                      lineHeight: 20,
                    }}
                  >
                    {alertStates.warehouseUnavailableText}
                  </Text>
                </View>
              </View>
            ),

            /* Purchase Reports */
            purchase_reports: (
              <View style={{ gap: 10, marginTop: 2 }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontFamily: "Inter_700Bold",
                    letterSpacing: 1.1,
                    textTransform: "uppercase",
                    color: t.sectionHeading,
                  }}
                >
                  PURCHASE REPORTS
                </Text>

                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push("/purchases-by-payment-mode");
                      }}
                      style={({ pressed }) => ({
                        flex: 1,
                        height: 60,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 9,
                        backgroundColor: t.surface,
                        borderRadius: t.cardRadius,
                        borderCurve: "continuous",
                        borderWidth: t.cardBorderWidth,
                        borderColor: t.border,
                        paddingHorizontal: 12,
                        boxShadow: t.cardShadow,
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      })}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          backgroundColor: t.secondaryPillBg,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <PlatformIcon
                          sfName="creditcard"
                          mdName="credit-card"
                          size={17}
                          color={t.secondaryAccent}
                        />
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 13,
                          fontFamily: "Inter_600SemiBold",
                          color: t.primaryText,
                        }}
                        numberOfLines={2}
                      >
                        By Payment Mode
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push("/purchases-by-category");
                      }}
                      style={({ pressed }) => ({
                        flex: 1,
                        height: 60,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 9,
                        backgroundColor: t.surface,
                        borderRadius: t.cardRadius,
                        borderCurve: "continuous",
                        borderWidth: t.cardBorderWidth,
                        borderColor: t.border,
                        paddingHorizontal: 12,
                        boxShadow: t.cardShadow,
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      })}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          backgroundColor: t.secondaryPillBg,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <PlatformIcon
                          sfName="square.stack.3d.up"
                          mdName="layers"
                          size={17}
                          color={t.secondaryAccent}
                        />
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 13,
                          fontFamily: "Inter_600SemiBold",
                          color: t.primaryText,
                        }}
                        numberOfLines={2}
                      >
                        By Category
                      </Text>
                    </Pressable>
                  </View>

                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push("/purchases-by-abs-policy");
                      }}
                      style={({ pressed }) => ({
                        flex: 1,
                        height: 60,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 9,
                        backgroundColor: t.surface,
                        borderRadius: t.cardRadius,
                        borderCurve: "continuous",
                        borderWidth: t.cardBorderWidth,
                        borderColor: t.border,
                        paddingHorizontal: 12,
                        boxShadow: t.cardShadow,
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      })}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          backgroundColor: t.secondaryPillBg,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <PlatformIcon
                          sfName="star"
                          mdName="star-outline"
                          size={17}
                          color={t.secondaryAccent}
                        />
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 13,
                          fontFamily: "Inter_600SemiBold",
                          color: t.primaryText,
                        }}
                        numberOfLines={2}
                      >
                        By ABS Policy
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        router.push("/credit-ledger");
                      }}
                      style={({ pressed }) => ({
                        flex: 1,
                        height: 60,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 9,
                        backgroundColor: t.surface,
                        borderRadius: t.cardRadius,
                        borderCurve: "continuous",
                        borderWidth: t.cardBorderWidth,
                        borderColor: t.border,
                        paddingHorizontal: 12,
                        boxShadow: t.cardShadow,
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      })}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          borderCurve: "continuous",
                          backgroundColor: t.secondaryPillBg,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <PlatformIcon
                          sfName="clock"
                          mdName="schedule"
                          size={17}
                          color={t.secondaryAccent}
                        />
                      </View>
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 13,
                          fontFamily: "Inter_600SemiBold",
                          color: t.primaryText,
                        }}
                        numberOfLines={2}
                      >
                        Credit Ledger
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ),
          };

          let businessHeadingRendered = false;
          let carouselRendered = false;

          return visibleOrder.map((sectionId) => {
            const isCarouselItem = CAROUSEL_SECTION_IDS.has(sectionId);
            const showBusinessHeading =
              !businessHeadingRendered && BUSINESS_SECTION_IDS.has(sectionId);

            if (isCarouselItem) {
              if (carouselRendered) return null;
              carouselRendered = true;
              businessHeadingRendered = true;

              return (
                <React.Fragment key="business_carousel_group">
                  {showBusinessHeading && (
                    <Text
                      style={{
                        fontSize: 13,
                        fontFamily: "Inter_700Bold",
                        letterSpacing: 1.1,
                        textTransform: "uppercase",
                        color: t.sectionHeading,
                        marginTop: 4,
                      }}
                    >
                      BUSINESS OVERVIEW
                    </Text>
                  )}

                  <View style={{ gap: 10 }}>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={carouselSnapInterval}
                      snapToAlignment="start"
                      disableIntervalMomentum
                      onScroll={handleCarouselScroll}
                      scrollEventThrottle={16}
                      style={{ marginHorizontal: -16 }}
                      contentContainerStyle={{
                        paddingHorizontal: 16,
                        paddingVertical: 4,
                        gap: carouselCardGap,
                      }}
                    >
                      {visibleCarouselIds.map(renderCarouselCard)}
                    </ScrollView>

                    {visibleCarouselIds.length > 1 && (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                        }}
                      >
                        {visibleCarouselIds.map((id, idx) => {
                          const isActive = idx === activeCarouselIndex;
                          return (
                            <View
                              key={id}
                              style={{
                                width: isActive ? 20 : 6,
                                height: 6,
                                borderRadius: 999,
                                backgroundColor: isActive
                                  ? isDark
                                    ? t.primaryAccent
                                    : t.heroAccent
                                  : isDark
                                    ? t.border
                                    : "#D6CEC0",
                              }}
                            />
                          );
                        })}
                      </View>
                    )}
                  </View>
                </React.Fragment>
              );
            }

            const node = sectionNodes[sectionId];
            if (!node) return null;
            if (showBusinessHeading) {
              businessHeadingRendered = true;
            }
            return (
              <React.Fragment key={sectionId}>
                {showBusinessHeading && (
                  <Text
                    style={{
                      fontSize: 13,
                      fontFamily: "Inter_700Bold",
                      letterSpacing: 1.1,
                      textTransform: "uppercase",
                      color: t.sectionHeading,
                      marginTop: 4,
                    }}
                  >
                    BUSINESS OVERVIEW
                  </Text>
                )}
                {node}
              </React.Fragment>
            );
          });
        })()}

        {/* Product Returns Dashboard Card */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/product-returns" as Href);
          }}
          style={({ pressed }) => ({
            backgroundColor: t.surface,
            borderRadius: t.cardRadius,
            borderCurve: "continuous",
            borderWidth: t.cardBorderWidth,
            borderColor: t.border,
            padding: 16,
            gap: 12,
            boxShadow: t.cardShadow,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  borderCurve: "continuous",
                  backgroundColor: t.secondaryPillBg,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <PlatformIcon
                  sfName="arrow.uturn.left"
                  mdName="assignment-return"
                  size={18}
                  color={t.secondaryAccent}
                />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text
                  style={{
                    fontSize: 15,
                    fontFamily: "Inter_700Bold",
                    color: t.primaryText,
                  }}
                >
                  Product Returns
                </Text>
                <Text
                  style={{
                    fontSize: 11,
                    fontFamily: "Inter_500Medium",
                    color: returnCounts.dispatched > 0 ? t.warning : t.mutedText,
                  }}
                  numberOfLines={1}
                >
                  {returnCounts.dispatched > 0
                    ? `${returnCounts.dispatched} dispatched awaiting vendor credit`
                    : "Tap to manage vendor returns"}
                </Text>
              </View>
            </View>
            <PlatformIcon
              sfName="chevron.right"
              mdName="chevron-right"
              size={18}
              color={t.secondaryAccent}
            />
          </View>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <View
              style={{
                flex: 1,
                backgroundColor: t.surfaceInner,
                borderRadius: 10,
                borderCurve: "continuous",
                borderWidth: isDark ? 1 : 0,
                borderColor: t.border,
                paddingVertical: 10,
                paddingHorizontal: 10,
                gap: 2,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: "Inter_500Medium",
                  color: t.mutedText,
                }}
                numberOfLines={1}
              >
                Draft
              </Text>
              <Text
                style={{
                  fontSize: 16,
                  fontFamily: "Inter_700Bold",
                  color: t.primaryText,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {returnCounts.draft}
              </Text>
            </View>

            <View
              style={{
                flex: 1,
                backgroundColor:
                  returnCounts.dispatched > 0 ? t.warningTintBg : t.surfaceInner,
                borderRadius: 10,
                borderCurve: "continuous",
                borderWidth: isDark || returnCounts.dispatched > 0 ? 1 : 0,
                borderColor:
                  returnCounts.dispatched > 0 ? t.warning : t.border,
                paddingVertical: 10,
                paddingHorizontal: 10,
                gap: 2,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: "Inter_600SemiBold",
                  color: returnCounts.dispatched > 0 ? t.warning : t.mutedText,
                }}
                numberOfLines={1}
              >
                Dispatched
              </Text>
              <Text
                style={{
                  fontSize: 16,
                  fontFamily: "Inter_700Bold",
                  color: returnCounts.dispatched > 0 ? t.warning : t.primaryText,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {returnCounts.dispatched}
              </Text>
            </View>

            <View
              style={{
                flex: 1,
                backgroundColor: t.surfaceInner,
                borderRadius: 10,
                borderCurve: "continuous",
                borderWidth: isDark ? 1 : 0,
                borderColor: t.border,
                paddingVertical: 10,
                paddingHorizontal: 10,
                gap: 2,
              }}
            >
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: "Inter_500Medium",
                  color: t.mutedText,
                }}
                numberOfLines={1}
              >
                Completed
              </Text>
              <Text
                style={{
                  fontSize: 16,
                  fontFamily: "Inter_700Bold",
                  color: t.success,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {returnCounts.completed}
              </Text>
            </View>
          </View>
        </Pressable>

        {/* Empty state if all sections hidden */}
        {allSectionsHidden && (
          <View
            style={{
              backgroundColor: t.surface,
              borderRadius: t.cardRadius,
              borderCurve: "continuous",
              borderWidth: t.cardBorderWidth,
              borderColor: t.border,
              padding: 24,
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              marginTop: 12,
              boxShadow: t.cardShadow,
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 12,
                borderCurve: "continuous",
                backgroundColor: t.secondaryPillBg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlatformIcon
                sfName="square.grid.2x2"
                mdName="dashboard-customize"
                size={24}
                color={t.secondaryAccent}
              />
            </View>
            <Text
              style={{
                fontSize: 14,
                fontFamily: "Inter_500Medium",
                color: t.primaryText,
                textAlign: "center",
                lineHeight: 21,
              }}
            >
              No sections selected — Go to Settings → Home Screen Settings to add sections.
            </Text>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                router.push("/settings/home");
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 16,
                paddingVertical: 11,
                borderRadius: 12,
                borderCurve: "continuous",
                backgroundColor: t.primaryAccent,
                marginTop: 4,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              })}
            >
              <PlatformIcon
                sfName="slider.horizontal.3"
                mdName="tune"
                size={16}
                color={t.primaryAccentText}
              />
              <Text
                style={{
                  fontSize: 14,
                  fontFamily: "Inter_700Bold",
                  color: t.primaryAccentText,
                }}
              >
                Home Screen Settings
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
