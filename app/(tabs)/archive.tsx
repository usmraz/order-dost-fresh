import { ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { SortToggleButton } from "@/components/SortToggleButton";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { sortByDate, useSortOrder } from "@/utils/sortPreferences";
import { Product } from "@/constants/defaultData";
import { useActivityLog } from "@/context/ActivityLogContext";
import {
  ArchivedOrder,
  DraftOrder,
  isOrderSuperseded,
  resolveLatestOrderInChain,
  useAppData,
} from "@/context/AppDataContext";
import { DEFAULT_WHT_RATE, OrderItem, useOrder } from "@/context/OrderContext";
import { useTaxRates } from "@/context/TaxRatesContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { round2 } from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ScaledText";

type ArchiveModeFilter = "All" | "Cash" | "ABS" | "Credit" | "BG";
const MODE_FILTERS: ArchiveModeFilter[] = ["All", "Cash", "ABS", "Credit", "BG"];

function formatPkNum(n: number): string {
  const clean = round2(n);
  const isWhole = Math.abs(clean - Math.round(clean)) < 0.005;
  return clean.toLocaleString("en-PK", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function fmt(n: number) {
  return `₨ ${formatPkNum(n)}`;
}

function fmtRs(n: number) {
  return `Rs ${formatPkNum(n)}`;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getModeLabel(paymentMode: string, cashType: string, policyName?: string) {
  if (paymentMode === "BG") return "BG";
  if (paymentMode === "Credit") return "Credit";
  if (paymentMode === "ABS" || cashType === "ABS") return `ABS${policyName ? ` · ${policyName}` : ""}`;
  return "Cash";
}

function getModeColor(paymentMode: string, cashType: string, colors: any) {
  if (paymentMode === "BG") return "#1976D2";
  if (paymentMode === "Credit") return "#C2185B";
  if (paymentMode === "ABS" || cashType === "ABS") return "#b8860b";
  return colors.primary;
}

export default function ArchiveScreen() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const { colors, isDark } = useTheme();
  const { data, drafts, deleteOrder, markOrderRevised, deleteDraft } = useAppData();
  const { state, loadOrderForRevision, loadDraft, setActiveDraftId } = useOrder();
  const { rates: activeTaxRates } = useTaxRates();
  const { recordActivity } = useActivityLog();
  const tabBarHeight = useBottomTabBarHeight();
  const [activeTab, setActiveTab] = useState<"sent" | "drafts">(
    tab === "drafts" ? "drafts" : "sent"
  );
  const [modeFilter, setModeFilter] = useState<ArchiveModeFilter>("All");
  const [sortOrder, toggleSortOrder] = useSortOrder("archive", "desc");
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null);

  useEffect(() => {
    if (tab === "drafts") setActiveTab("drafts");
    else if (tab === "sent") setActiveTab("sent");
  }, [tab]);

  const filteredOrders = useMemo(() => {
    const matched =
      modeFilter === "All"
        ? data.orders
        : data.orders.filter((order) => order.paymentMode === modeFilter);
    return sortByDate(matched, (order) => order.date, sortOrder);
  }, [data.orders, modeFilter, sortOrder]);

  const sortedDrafts = useMemo(
    () => sortByDate(drafts, (draft) => draft.date, sortOrder),
    [drafts, sortOrder]
  );

  const supersededOrderIds = useMemo(() => {
    const ids = new Set<string>();
    for (const o of data.orders) {
      if (isOrderSuperseded(o, data.orders)) ids.add(o.id);
    }
    return ids;
  }, [data.orders]);

  const filterSummaryText = useMemo(() => {
    let totalAmount = 0;
    let unpaidAmount = 0;
    let count = 0;

    // Superseded orders remain visible in the archive for history, but must not
    // be counted alongside their replacement in active order totals.
    for (const order of filteredOrders) {
      if (isOrderSuperseded(order, data.orders)) continue;
      count += 1;
      const amount = order.finalAmount ?? order.netTotal;
      totalAmount += amount;
      if (order.paymentMode === "Credit" && order.creditStatus !== "Paid") {
        unpaidAmount += order.creditTotal ?? amount;
      }
    }

    if (modeFilter === "All") {
      return `Total Orders: ${count} - Total Amount: ${fmtRs(totalAmount)}`;
    }
    if (modeFilter === "Credit") {
      return `Total Credit Orders: ${count} - Total Amount: ${fmtRs(totalAmount)} - Unpaid: ${fmtRs(unpaidAmount)}`;
    }
    return `Total ${modeFilter} Orders: ${count} - Total Amount: ${fmtRs(totalAmount)}`;
  }, [filteredOrders, modeFilter, data.orders]);

  const handleDelete = (order: ArchivedOrder) => {
    const orderAmount = order.finalAmount ?? order.netTotal;
    const itemSummary =
      order.items.length > 0
        ? `${order.items[0].productName}${
            order.items.length > 1 ? ` (+${order.items.length - 1} more)` : ""
          }`
        : "0 items";
    confirmAction(
      "Delete Order",
      `Delete Order (${formatDate(order.date)}, ${fmtRs(orderAmount)}, ${itemSummary})?`,
      () => {
        const prevIndex = data.orders.findIndex((o) => o.id === order.id);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        deleteOrder(order.id);
        recordActivity({
          action: "Delete Order",
          amountText: fmtRs(orderAmount),
          targetLabel: `Order · ${formatDate(order.date)} (${itemSummary})`,
          previousValue: "Saved in Archive",
          newValue: "Deleted",
          revertPayload: {
            kind: "deleted_order",
            order,
            previousIndex: prevIndex >= 0 ? prevIndex : 0,
          },
        });
      },
      "Delete"
    );
  };

  const buildCartItemsFromOrder = (order: ArchivedOrder): OrderItem[] => {
    const isCashOrAbs = order.paymentMode === "Cash" || order.paymentMode === "ABS";

    // Resolve policy fallback for older archived orders that didn't store per-item absPolicyId
    const fallbackPolicyId = isCashOrAbs
      ? order.absPolicyId ??
        (order.absPolicyName
          ? data.absPolicies.find((p) => p.name === order.absPolicyName)?.id ?? null
          : null)
      : null;

    // Load ALL products + quantities into New Order cart.
    // Never auto-creates missing products in data.products.
    return order.items.map((archivedItem) => {
      const existingProduct = data.products.find((p) => p.code === archivedItem.productCode);
      const fallbackProduct: Product = existingProduct ?? {
        code: archivedItem.productCode,
        name: archivedItem.productName,
        category: "Core",
        packSize: archivedItem.packSize ?? "1",
        pricePerPack:
          archivedItem.pricePerPack !== undefined
            ? archivedItem.pricePerPack
            : archivedItem.quantity > 0
              ? Math.round(archivedItem.netValue / archivedItem.quantity)
              : 0,
        archived: true,
      };

      const itemPolicyId = isCashOrAbs
        ? archivedItem.absPolicyId !== undefined
          ? archivedItem.absPolicyId
          : fallbackPolicyId
        : null;

      return {
        product: fallbackProduct,
        quantity: archivedItem.quantity,
        absPolicyId: itemPolicyId,
      };
    });
  };

  const handleReviseAndResend = (order: ArchivedOrder) => {
    if (isOrderSuperseded(order, data.orders)) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const cartItems = buildCartItemsFromOrder(order);

    loadOrderForRevision({
      items: cartItems,
      paymentMode: order.paymentMode === "ABS" ? "Cash" : order.paymentMode,
      cashType: order.paymentMode === "ABS" ? "ABS" : order.cashType,
      selectedAbsPolicyId: order.absPolicyId ?? null,
      whtRate: order.whtRate ?? DEFAULT_WHT_RATE,
      salesTaxRate: order.salesTaxRate ?? 0,
      furtherTaxRate: order.furtherTaxRate ?? 0,
      revisedFrom: {
        fromOrderId: order.id,
        fromOrderDate: order.date,
      },
    });

    // Mark old order as Revised (do NOT delete old order)
    markOrderRevised(order.id);

    // Open New Order screen so user can edit cart
    router.push("/(tabs)");
  };

  const handleRegenerateOrder = (order: ArchivedOrder) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Always use latest active version in chain, never an old superseded order
    const targetOrder = resolveLatestOrderInChain(order, data.orders);
    const cartItems = buildCartItemsFromOrder(targetOrder);
    const previousCartState = {
      items: [...state.items],
      paymentMode: state.paymentMode,
      cashType: state.cashType,
      selectedAbsPolicyId: state.selectedAbsPolicyId,
      whtRate: state.whtRate,
      revisedFrom: state.revisedFrom,
      activeDraftId: state.activeDraftId,
    };

    // Load as a brand-new fresh order using current Tax Rates Setup (revisedFrom = null, old order stays untouched)
    loadDraft({
      items: cartItems,
      paymentMode: targetOrder.paymentMode === "ABS" ? "Cash" : targetOrder.paymentMode,
      cashType: targetOrder.paymentMode === "ABS" ? "ABS" : targetOrder.cashType,
      selectedAbsPolicyId: targetOrder.absPolicyId ?? null,
      whtRate: activeTaxRates.whtRate,
      salesTaxRate: activeTaxRates.salesTaxRate,
      furtherTaxRate: activeTaxRates.furtherTaxRate,
      revisedFrom: null,
      activeDraftId: null,
    });

    recordActivity({
      action: "Duplicate Order",
      amountText: fmtRs(targetOrder.finalAmount ?? targetOrder.netTotal),
      targetLabel: `Order · ${formatDate(targetOrder.date)} (${cartItems.length} items)`,
      previousValue: `Cart (${previousCartState.items.length} items)`,
      newValue: `Loaded duplicate (${cartItems.length} items)`,
      revertPayload: {
        kind: "duplicate_order",
        previousCartState,
      },
    });

    router.push("/(tabs)");
  };

  const handleContinueDraft = (draft: DraftOrder) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const cartItems: OrderItem[] = draft.items.map((draftItem) => {
      const existingProduct = data.products.find((p) => p.code === draftItem.product.code);
      return {
        product: existingProduct ?? draftItem.product,
        quantity: draftItem.quantity,
        absPolicyId: draft.paymentMode === "Cash" ? draftItem.absPolicyId : null,
      };
    });

    loadDraft({
      items: cartItems,
      paymentMode: draft.paymentMode,
      cashType: draft.cashType,
      selectedAbsPolicyId: draft.selectedAbsPolicyId,
      whtRate: draft.whtRate ?? DEFAULT_WHT_RATE,
      salesTaxRate: draft.salesTaxRate,
      furtherTaxRate: draft.furtherTaxRate,
      revisedFrom: draft.revisedFrom ?? null,
      activeDraftId: draft.id,
      smsProgress: draft.smsProgress ?? null,
    });

    router.push("/(tabs)");
  };

  const handleDeleteDraft = (id: string) => {
    confirmAction(
      "Delete Draft",
      "Delete this draft?",
      () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        deleteDraft(id);
        if (state.activeDraftId === id) {
          setActiveDraftId(null);
        }
      },
      "Delete"
    );
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Order Archive"
        subtitle={
          activeTab === "sent"
            ? `${data.orders.length} orders saved`
            : `${drafts.length} drafts saved`
        }
        showBack
        bottomSlot={
          <View style={styles.tabBar}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setActiveTab("sent");
              }}
              style={[
                styles.tabPill,
                {
                  backgroundColor:
                    activeTab === "sent"
                      ? isDark
                        ? "#FFB800"
                        : colors.primary
                      : colors.pillBg,
                },
              ]}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.tabPillText,
                  {
                    color:
                      activeTab === "sent"
                        ? isDark
                          ? "#141B2D"
                          : "#FFFFFF"
                        : colors.pillText,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit={false}
              >
                Sent Orders
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setActiveTab("drafts");
              }}
              style={[
                styles.tabPill,
                {
                  backgroundColor:
                    activeTab === "drafts"
                      ? isDark
                        ? "#FFB800"
                        : colors.primary
                      : colors.pillBg,
                },
              ]}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.tabPillText,
                  {
                    color:
                      activeTab === "drafts"
                        ? isDark
                          ? "#141B2D"
                          : "#FFFFFF"
                        : colors.pillText,
                  },
                ]}
                numberOfLines={1}
                ellipsizeMode="tail"
                adjustsFontSizeToFit={false}
              >
                Drafts
              </Text>
            </TouchableOpacity>
          </View>
        }
      />

      {activeTab === "drafts" ? (
        drafts.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="file-text" size={52} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No drafts yet</Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Tap Save Draft in New Order to save an order without sending
            </Text>
          </View>
        ) : (
          <FlatList
            data={sortedDrafts}
            keyExtractor={(item) => item.id}
            ListHeaderComponent={
              <View style={styles.draftSortRow}>
                <Text style={[styles.totalsBarText, { color: colors.mutedForeground }]}>
                  {sortedDrafts.length} {sortedDrafts.length === 1 ? "draft" : "drafts"}
                </Text>
                <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
              </View>
            }
            contentContainerStyle={[
              styles.list,
              { paddingBottom: tabBarHeight + 20 },
            ]}
            ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => {
              const expanded = expandedDraftId === item.id;
              const modeLabel = getModeLabel(item.paymentMode, item.cashType, item.absPolicyName);
              const modeColor = getModeColor(item.paymentMode, item.cashType, colors);

              return (
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setExpandedDraftId(expanded ? null : item.id);
                  }}
                  activeOpacity={0.85}
                >
                  <View style={[getCardStyle(isDark, 18), styles.card]}>
                    <View style={styles.cardTop}>
                      <View style={[styles.modeBadge, { backgroundColor: `${modeColor}18` }]}>
                        <Text style={[styles.modeText, { color: modeColor }]}>{modeLabel}</Text>
                      </View>
                      <Text style={[styles.date, { color: colors.mutedForeground }]}>
                        {formatDate(item.date)}
                      </Text>
                    </View>

                    <View style={styles.revisionTagRow}>
                      <View
                        style={[
                          styles.draftTag,
                          { backgroundColor: "#F9E21928", borderColor: colors.amberText },
                        ]}
                      >
                        <Feather name="clock" size={11} color={colors.amberText} />
                        <Text style={[styles.draftTagText, { color: colors.amberText }]}>Draft - Not Sent</Text>
                      </View>
                    </View>

                    <View style={styles.statsRow}>
                      <View style={styles.stat}>
                        <Text style={[styles.statVal, { color: colors.primaryText }]}>
                          {fmt(item.netTotal)}
                        </Text>
                        <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                          Net Total
                        </Text>
                      </View>
                      <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
                      <View style={styles.stat}>
                        <Text style={[styles.statVal, { color: colors.foreground }]}>
                          {item.items.length}
                        </Text>
                        <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                          Products
                        </Text>
                      </View>
                      <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
                      <View style={styles.stat}>
                        <Text style={[styles.statVal, { color: colors.success }]}>
                          -{fmt(item.totalDiscount)}
                        </Text>
                        <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>
                          Saved
                        </Text>
                      </View>
                    </View>

                    <View style={styles.draftActionsRow}>
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation();
                          handleContinueDraft(item);
                        }}
                        style={[
                          styles.draftContinueBtn,
                          getPrimaryCtaStyle(false, 42),
                        ]}
                        activeOpacity={0.85}
                      >
                        <Feather name="edit-3" size={14} color="#0B1120" />
                        <Text style={styles.draftContinueBtnText}>Continue Order</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation();
                          handleDeleteDraft(item.id);
                        }}
                        style={[
                          styles.draftDeleteBtn,
                          {
                            backgroundColor: `${colors.destructive}15`,
                            borderColor: colors.destructive,
                          },
                        ]}
                        activeOpacity={0.8}
                      >
                        <Feather name="trash-2" size={14} color={colors.destructive} />
                        <Text style={[styles.draftDeleteBtnText, { color: colors.destructive }]}>
                          Delete Draft
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {expanded && (
                      <View style={[styles.expandedSection, { borderTopColor: colors.border }]}>
                        {item.items.map((i) => (
                          <View
                            key={i.product.code}
                            style={[styles.itemRow, { borderBottomColor: colors.border }]}
                          >
                            <Text
                              style={[styles.itemName, { color: colors.foreground }]}
                              numberOfLines={1}
                            >
                              {i.product.name}
                            </Text>
                            <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>
                              {i.quantity} ctn
                            </Text>
                            <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>
                              #{i.product.code}
                            </Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={styles.expandHint}>
                      <Feather
                        name={expanded ? "chevron-up" : "chevron-down"}
                        size={16}
                        color={colors.mutedForeground}
                      />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        )
      ) : data.orders.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="archive" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No orders yet</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Orders are saved when you send SMS
          </Text>
        </View>
      ) : (
        <View style={styles.sentSectionContainer}>
          <View style={styles.filterToolbarRow}>
            <View style={styles.filterRow}>
              {MODE_FILTERS.map((filter) => {
                const isSelected = modeFilter === filter;
                const activeChipBg = isDark ? "#FFB800" : colors.primary;
                const activeChipText = isDark ? "#141B2D" : "#FFFFFF";
                return (
                  <TouchableOpacity
                    key={filter}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setModeFilter(filter);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: isSelected ? activeChipBg : colors.pillBg,
                        borderColor: isSelected ? activeChipBg : colors.divider,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        { color: isSelected ? activeChipText : colors.pillText },
                      ]}
                      numberOfLines={1}
                    >
                      {filter}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
          </View>

          <View style={[getCardStyle(isDark, 12), styles.totalsBar]}>
            <Text style={[styles.totalsBarText, { color: colors.foreground }]}>
              {filterSummaryText}
            </Text>
          </View>

          {filteredOrders.length === 0 ? (
            <View style={styles.empty}>
              <Feather name="filter" size={44} color={colors.mutedForeground} />
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                No {modeFilter} orders
              </Text>
              <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                No archived orders match the {modeFilter} filter
              </Text>
            </View>
          ) : (
            <FlatList
              data={filteredOrders}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.list,
                { paddingTop: 10, paddingBottom: tabBarHeight + 20 },
              ]}
              ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const modeLabel = getModeLabel(item.paymentMode, item.cashType, item.absPolicyName);
                const modeColor = getModeColor(item.paymentMode, item.cashType, colors);
                const isRevised = supersededOrderIds.has(item.id);
                const visibleItems = item.items.slice(0, 2);
                const remainingCount = item.items.length - visibleItems.length;

                return (
                  <View
                    style={[
                      getCardStyle(isDark, 18),
                      styles.card,
                      isRevised && {
                        backgroundColor: colors.muted,
                        opacity: 0.82,
                      },
                    ]}
                  >
                    {/* Top Row: Mode pill + Date + Delete */}
                    <View style={styles.cardTop}>
                      <View style={[styles.modeBadge, { backgroundColor: `${modeColor}18` }]}>
                        <Text style={[styles.modeText, { color: modeColor }]}>{modeLabel}</Text>
                      </View>
                      <Text style={[styles.date, { color: colors.mutedForeground }]}>
                        {formatDate(item.date)}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleDelete(item)}
                        style={styles.deleteBtn}
                      >
                        <Feather name="trash-2" size={15} color={colors.destructive} />
                      </TouchableOpacity>
                    </View>

                    {/* Tags Row: Max 2 tags (Order Status + Delivery Status) */}
                    <View style={styles.revisionTagRow}>
                      <View
                        style={[
                          styles.revisedTag,
                          isRevised
                            ? { backgroundColor: "#6B647024", borderColor: "#6B6470" }
                            : { backgroundColor: `${colors.success}20`, borderColor: colors.success },
                        ]}
                      >
                        <Feather
                          name={isRevised ? "repeat" : "check-circle"}
                          size={11}
                          color={isRevised ? "#6B6470" : colors.success}
                        />
                        <Text
                          style={[
                            styles.revisedTagText,
                            { color: isRevised ? "#6B6470" : colors.success },
                          ]}
                        >
                          {isRevised ? "Revised / Superseded" : "Confirmed"}
                        </Text>
                      </View>

                      {item.deliveryCheck ? (
                        <View
                          style={[
                            styles.deliveryStatusTag,
                            item.deliveryCheck.status === "OK"
                              ? {
                                  backgroundColor: `${colors.success}20`,
                                  borderColor: colors.success,
                                }
                              : { backgroundColor: "#F9E21928", borderColor: "#b8860b" },
                          ]}
                        >
                          <Feather
                            name={
                              item.deliveryCheck.status === "OK"
                                ? "check-circle"
                                : "alert-circle"
                            }
                            size={11}
                            color={
                              item.deliveryCheck.status === "OK" ? colors.success : "#b8860b"
                            }
                          />
                          <Text
                            style={[
                              styles.deliveryStatusText,
                              {
                                color:
                                  item.deliveryCheck.status === "OK"
                                    ? colors.success
                                    : "#b8860b",
                              },
                            ]}
                          >
                            {item.deliveryCheck.status === "OK"
                              ? "Received"
                              : "Received - With Changes"}
                          </Text>
                        </View>
                      ) : (
                        <View
                          style={[
                            styles.deliveryStatusTag,
                            {
                              backgroundColor: "#9E8EA620",
                              borderColor: "#9E8EA6",
                            },
                          ]}
                        >
                          <Feather name="clock" size={11} color="#9E8EA6" />
                          <Text
                            style={[styles.deliveryStatusText, { color: colors.mutedForeground }]}
                          >
                            Not Checked Yet
                          </Text>
                        </View>
                      )}
                    </View>

                    {/* Middle: Product List (first 2 + "+X more", no product code) */}
                    <View style={styles.cardProductsList}>
                      {visibleItems.map((prod) => (
                        <Text
                          key={`${prod.productCode}-${prod.productName}`}
                          style={[styles.cardProductLine, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {prod.productName} - {prod.quantity}{" "}
                          {prod.quantity === 1 ? "ctn" : "ctns"}
                        </Text>
                      ))}
                      {remainingCount > 0 && (
                        <Text style={[styles.moreProductsText, { color: colors.mutedForeground }]}>
                          +{remainingCount} more
                        </Text>
                      )}
                    </View>

                    {/* Bottom: Final Amount (Big, Bold) */}
                    <View style={[styles.netTotalRow, { borderTopColor: colors.border }]}>
                      <Text style={[styles.netTotalLabel, { color: colors.foreground }]}>
                        Final Amount:{" "}
                        <Text style={[styles.netTotalVal, { color: colors.primaryText }]}>
                          {fmtRs(item.finalAmount ?? item.netTotal)}
                        </Text>
                      </Text>
                    </View>

                    {/* Action Buttons */}
                    {isRevised ? (
                      item.deliveryCheck ? (
                        <View style={styles.cardButtonsWrap}>
                          <Pressable
                            onPress={() => {
                              Haptics.selectionAsync();
                              router.push({
                                pathname: "/delivery-check",
                                params: { orderId: item.id, viewOnly: "1" },
                              });
                            }}
                            style={({ pressed }) => [
                              styles.viewDeliveryLink,
                              { opacity: pressed ? 0.7 : 1 },
                            ]}
                          >
                            <Text style={styles.viewDeliveryLinkText}>
                              View Delivery
                            </Text>
                          </Pressable>
                        </View>
                      ) : null
                    ) : (
                      <View style={styles.cardButtonsWrap}>
                        {/* Row 1: Check Delivery — Full-width PRIMARY */}
                        <Pressable
                          onPress={() => {
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                            router.push({
                              pathname: "/delivery-check",
                              params: { orderId: item.id },
                            });
                          }}
                          style={({ pressed }) => getPrimaryCtaStyle(pressed, 52)}
                        >
                          <Feather name="check-square" size={16} color="#141B2D" />
                          <Text style={styles.checkDeliveryPrimaryText}>
                            Check Delivery
                          </Text>
                        </Pressable>

                        {/* Row 2: Revise Order & Duplicate this Order — 50/50 SECONDARY */}
                        <View style={styles.sentActionsRow}>
                          <Pressable
                            onPress={() => handleReviseAndResend(item)}
                            style={({ pressed }) => [
                              styles.secondaryActionTile,
                              {
                                backgroundColor: isDark ? "#252D3F" : "#FFFFFF",
                                borderColor: isDark
                                  ? "rgba(255, 255, 255, 0.14)"
                                  : "rgba(20, 27, 45, 0.10)",
                                shadowColor: isDark ? "#000000" : "#2E3A59",
                                shadowOpacity: isDark ? 0.3 : 0.08,
                                transform: [{ scale: pressed ? 0.96 : 1 }],
                              },
                              process.env.EXPO_OS !== "ios"
                                ? {
                                    boxShadow: isDark
                                      ? "0 6px 12px rgba(0, 0, 0, 0.30)"
                                      : "0 4px 10px rgba(20, 27, 45, 0.08)",
                                  }
                                : null,
                            ]}
                          >
                            <Feather
                              name="refresh-cw"
                              size={14}
                              color={isDark ? "#FFFFFF" : "#141B2D"}
                            />
                            <Text
                              style={[
                                styles.secondaryActionTileText,
                                { color: isDark ? "#FFFFFF" : "#141B2D" },
                              ]}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.85}
                            >
                              Revise Order
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => handleRegenerateOrder(item)}
                            style={({ pressed }) => [
                              styles.secondaryActionTile,
                              {
                                backgroundColor: isDark ? "#252D3F" : "#FFFFFF",
                                borderColor: isDark
                                  ? "rgba(255, 255, 255, 0.14)"
                                  : "rgba(20, 27, 45, 0.10)",
                                shadowColor: isDark ? "#000000" : "#2E3A59",
                                shadowOpacity: isDark ? 0.3 : 0.08,
                                transform: [{ scale: pressed ? 0.96 : 1 }],
                              },
                              process.env.EXPO_OS !== "ios"
                                ? {
                                    boxShadow: isDark
                                      ? "0 6px 12px rgba(0, 0, 0, 0.30)"
                                      : "0 4px 10px rgba(20, 27, 45, 0.08)",
                                  }
                                : null,
                            ]}
                          >
                            <Feather
                              name="copy"
                              size={14}
                              color={isDark ? "#FFFFFF" : "#141B2D"}
                            />
                            <Text
                              style={[
                                styles.secondaryActionTileText,
                                { color: isDark ? "#FFFFFF" : "#141B2D" },
                              ]}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.85}
                            >
                              Duplicate this Order
                            </Text>
                          </Pressable>
                        </View>

                        {/* Row 3: View Delivery — Small centred Orange text link */}
                        <Pressable
                          onPress={() => {
                            Haptics.selectionAsync();
                            router.push({
                              pathname: "/delivery-check",
                              params: { orderId: item.id, viewOnly: "1" },
                            });
                          }}
                          style={({ pressed }) => [
                            styles.viewDeliveryLink,
                            { opacity: pressed ? 0.7 : 1 },
                          ]}
                        >
                          <Text style={styles.viewDeliveryLinkText}>
                            View Delivery
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              }}
        />
          )}
        </View>
      )}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  tabBar: { flexDirection: "row", gap: 8, marginTop: 12 },
  tabPill: {
    flex: 1,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: 16,
  },
  tabPillText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  draftTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  draftTagText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#b8860b" },
  draftActionsRow: { flexDirection: "row", gap: 8 },
  draftContinueBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  draftContinueBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#0B1120" },
  draftDeleteBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  draftDeleteBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  sentSectionContainer: { flex: 1 },
  draftSortRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  filterToolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  filterRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  filterPill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  filterPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  totalsBar: {
    marginHorizontal: 14,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  totalsBarText: { fontSize: 12, fontFamily: "Inter_600SemiBold", lineHeight: 18 },
  list: { padding: 14 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  card: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  modeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  modeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  date: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular" },
  deleteBtn: { padding: 4 },
  revisionTagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" },
  revisedTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  revisedTagText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#b8860b" },
  cardProductsList: { gap: 4 },
  cardProductLine: { fontSize: 13, fontFamily: "Inter_500Medium" },
  moreProductsText: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginTop: 1 },
  netTotalRow: { borderTopWidth: 1, paddingTop: 10 },
  netTotalLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  netTotalVal: { fontSize: 18, fontFamily: "Inter_700Bold" },
  cardButtonsWrap: { gap: 10 },
  checkDeliveryPrimaryText: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    color: "#141B2D",
  },
  sentActionsRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  secondaryActionTile: {
    flex: 1,
    minHeight: 46,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 10,
    elevation: 3,
  },
  secondaryActionTileText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  viewDeliveryLink: {
    alignSelf: "center",
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  viewDeliveryLinkText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  statsRow: { flexDirection: "row", alignItems: "center" },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  statVal: { fontSize: 15, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 10, fontFamily: "Inter_400Regular" },
  statDivider: { width: 1, height: 30 },
  deliveryStatusTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  deliveryStatusText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  checkedStatusPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  checkedStatusPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  expandedSection: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
    borderBottomWidth: 1,
    gap: 6,
  },
  itemName: { flex: 1, fontSize: 12, fontFamily: "Inter_500Medium" },
  itemQty: { fontSize: 12, fontFamily: "Inter_600SemiBold", minWidth: 48, textAlign: "right" },
  itemCode: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 55, textAlign: "right" },
  smsSection: { borderRadius: 10, borderWidth: 1, padding: 12, gap: 6 },
  smsLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  smsText: { fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 22 },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  copyText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  expandHint: { alignItems: "center" },
});
