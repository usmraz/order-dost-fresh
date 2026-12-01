import {
 Product } from "@/constants/defaultData";
import {
  ArchivedOrder,
  DraftOrder,
  isOrderSuperseded,
  resolveLatestOrderInChain,
  useAppData,
} from "@/context/AppDataContext";
import { DEFAULT_WHT_RATE,
 OrderItem,
 useOrder } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { router,
 useLocalSearchParams } from "expo-router";
import React,
 { useEffect,
 useMemo,
 useState } from "react";
import { FlatList,
 Platform,
 StyleSheet,
 TouchableOpacity,
 View ,
} from "react-native";
import { Text } from "@/components/ScaledText";

type ArchiveModeFilter = "All" | "Cash" | "ABS" | "Credit" | "BG";
const MODE_FILTERS: ArchiveModeFilter[] = ["All", "Cash", "ABS", "Credit", "BG"];

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function fmtRs(n: number) {
  return `Rs ${Math.round(n).toLocaleString("en-PK")}`;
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
  const { colors } = useTheme();
  const { data, drafts, deleteOrder, markOrderRevised, deleteDraft } = useAppData();
  const { state, loadOrderForRevision, loadDraft, setActiveDraftId } = useOrder();
  const tabBarHeight = useBottomTabBarHeight();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;
  const [activeTab, setActiveTab] = useState<"sent" | "drafts">(
    tab === "drafts" ? "drafts" : "sent"
  );
  const [modeFilter, setModeFilter] = useState<ArchiveModeFilter>("All");
  const [expandedDraftId, setExpandedDraftId] = useState<string | null>(null);

  useEffect(() => {
    if (tab === "drafts") setActiveTab("drafts");
    else if (tab === "sent") setActiveTab("sent");
  }, [tab]);

  const filteredOrders = useMemo(() => {
    if (modeFilter === "All") return data.orders;
    return data.orders.filter((order) => order.paymentMode === modeFilter);
  }, [data.orders, modeFilter]);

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

    // Load as a brand-new fresh order (revisedFrom = null, old order stays untouched)
    loadDraft({
      items: cartItems,
      paymentMode: targetOrder.paymentMode === "ABS" ? "Cash" : targetOrder.paymentMode,
      cashType: targetOrder.paymentMode === "ABS" ? "ABS" : targetOrder.cashType,
      selectedAbsPolicyId: targetOrder.absPolicyId ?? null,
      whtRate: targetOrder.whtRate ?? DEFAULT_WHT_RATE,
      revisedFrom: null,
      activeDraftId: null,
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
      revisedFrom: draft.revisedFrom ?? null,
      activeDraftId: draft.id,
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
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Order Archive</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
              {activeTab === "sent"
                ? `${data.orders.length} orders saved`
                : `${drafts.length} drafts saved`}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/order-outcome-report");
            }}
            style={styles.reportBtn}
            activeOpacity={0.85}
          >
            <Feather name="bar-chart-2" size={13} color="#fff" />
            <Text style={styles.reportBtnText}>Outcome Report</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.tabBar}>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab("sent");
            }}
            style={[
              styles.tabPill,
              { backgroundColor: activeTab === "sent" ? "#FFFFFF" : "#FFFFFF22" },
            ]}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.tabPillText,
                { color: activeTab === "sent" ? "#7A2B83" : "#FFFFFF" },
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
              { backgroundColor: activeTab === "drafts" ? "#FFFFFF" : "#FFFFFF22" },
            ]}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.tabPillText,
                { color: activeTab === "drafts" ? "#7A2B83" : "#FFFFFF" },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Drafts
            </Text>
          </TouchableOpacity>
        </View>
      </View>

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
            data={drafts}
            keyExtractor={(item) => item.id}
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
                  <View
                    style={[
                      styles.card,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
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
                        <Text style={[styles.statVal, { color: colors.successText }]}>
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
                          { backgroundColor: colors.primary },
                        ]}
                        activeOpacity={0.85}
                      >
                        <Feather name="edit-3" size={14} color="#fff" />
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
          <View style={styles.filterRow}>
            {MODE_FILTERS.map((filter) => {
              const isSelected = modeFilter === filter;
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
                      backgroundColor: isSelected ? colors.primary : colors.card,
                      borderColor: isSelected ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      { color: isSelected ? "#FFFFFF" : colors.foreground },
                    ]}
                    numberOfLines={1}
                  >
                    {filter}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View
            style={[
              styles.totalsBar,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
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
                      styles.card,
                      {
                        backgroundColor: isRevised ? colors.muted : colors.card,
                        borderColor: colors.border,
                        opacity: isRevised ? 0.8 : 1,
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
                        onPress={() => handleDelete(item.id)}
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

                    {/* Bottom: Net Total ONLY (Big, Bold) */}
                    <View style={[styles.netTotalRow, { borderTopColor: colors.border }]}>
                      <Text style={[styles.netTotalLabel, { color: colors.foreground }]}>
                        Net Total:{" "}
                        <Text style={[styles.netTotalVal, { color: colors.primaryText }]}>
                          {fmtRs(item.netTotal)}
                        </Text>
                      </Text>
                    </View>

                    {/* Action Buttons */}
                    {isRevised ? (
                      item.deliveryCheck ? (
                        <View style={styles.cardButtonsWrap}>
                          <TouchableOpacity
                            onPress={() => {
                              Haptics.selectionAsync();
                              router.push({
                                pathname: "/delivery-check",
                                params: { orderId: item.id },
                              });
                            }}
                            style={[
                              styles.checkDeliveryBtn,
                              {
                                backgroundColor: colors.secondary,
                                borderColor: colors.border,
                                borderWidth: 1,
                              },
                            ]}
                            activeOpacity={0.85}
                          >
                            <Feather name="eye" size={14} color={colors.foreground} />
                            <Text
                              style={[
                                styles.checkDeliveryBtnText,
                                { color: colors.foreground },
                              ]}
                            >
                              View Delivery
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : null
                    ) : (
                      <View style={styles.cardButtonsWrap}>
                        <View style={styles.sentActionsRow}>
                          <TouchableOpacity
                            onPress={() => handleReviseAndResend(item)}
                            style={[
                              styles.reviseBtn,
                              {
                                backgroundColor: `${colors.primaryText}18`,
                                borderColor: colors.primaryText,
                              },
                            ]}
                            activeOpacity={0.8}
                          >
                            <Feather name="refresh-cw" size={14} color={colors.primaryText} />
                            <Text style={[styles.reviseBtnText, { color: colors.primaryText }]}>
                              Revise & Resend
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            onPress={() => {
                              Haptics.selectionAsync();
                              router.push({
                                pathname: "/delivery-check",
                                params: { orderId: item.id },
                              });
                            }}
                            style={[
                              styles.checkDeliveryBtn,
                              {
                                backgroundColor: item.deliveryCheck
                                  ? colors.secondary
                                  : colors.primary,
                                borderColor: item.deliveryCheck ? colors.border : colors.primary,
                                borderWidth: 1,
                              },
                            ]}
                            activeOpacity={0.85}
                          >
                            <Feather
                              name={item.deliveryCheck ? "eye" : "check-square"}
                              size={14}
                              color={item.deliveryCheck ? colors.foreground : "#fff"}
                            />
                            <Text
                              style={[
                                styles.checkDeliveryBtnText,
                                { color: item.deliveryCheck ? colors.foreground : "#fff" },
                              ]}
                            >
                              {item.deliveryCheck ? "View Delivery" : "Check Delivery"}
                            </Text>
                          </TouchableOpacity>
                        </View>

                        <TouchableOpacity
                          onPress={() => handleRegenerateOrder(item)}
                          style={[
                            styles.regenerateBtn,
                            {
                              backgroundColor: `${colors.successText}1A`,
                              borderColor: colors.successText,
                            },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather name="copy" size={14} color={colors.successText} />
                          <Text style={[styles.regenerateBtnText, { color: colors.successText }]}>
                            Regenerate Order
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              }}
        />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  reportBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFFFFF24",
    borderWidth: 1,
    borderColor: "#FFFFFF44",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexShrink: 0,
  },
  reportBtnText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: "#fff" },
  tabBar: { flexDirection: "row", gap: 8, marginTop: 12 },
  tabPill: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: 10,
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
  draftContinueBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" },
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
  filterRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 12,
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
  cardButtonsWrap: { gap: 8 },
  regenerateBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  regenerateBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  statsRow: { flexDirection: "row", alignItems: "center" },
  stat: { flex: 1, alignItems: "center", gap: 3 },
  statVal: { fontSize: 15, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 10, fontFamily: "Inter_400Regular" },
  statDivider: { width: 1, height: 30 },
  reviseBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  reviseBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  sentActionsRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  checkDeliveryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  checkDeliveryBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" },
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
