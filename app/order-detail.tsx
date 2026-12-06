import { ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { Product } from "@/constants/defaultData";
import { isOrderSuperseded,
 useAppData } from "@/context/AppDataContext";
import { DEFAULT_WHT_RATE,
 OrderItem,
 useOrder } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { cartonsToPacks } from "@/utils/packQuantity";
import { formatTaxRateValue } from "@/utils/taxRates";
import {
  buildOrderNumberMap,
  fmtRs,
  formatDateTime,
  formatShortDate,
  getItemReportRows,
  getOrderFinancials,
  getOrderRevisionSummary,
  getOrderTypeBadge,
  getOrderTypeColor,
} from "@/utils/orderReport";
import { buildOrderReportPdfHtml,
 exportAndShareA4Pdf } from "@/utils/orderReportPdf";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router,
 useLocalSearchParams } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function OrderDetailScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { colors, isDark } = useTheme();
  const { data, markOrderRevised } = useAppData();
  const { loadOrderForRevision } = useOrder();
  const insets = useSafeAreaInsets();

  const [smsModalVisible, setSmsModalVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const orderNumberMap = useMemo(() => buildOrderNumberMap(data.orders), [data.orders]);
  const order = useMemo(
    () => data.orders.find((o) => o.id === orderId),
    [data.orders, orderId]
  );

  const orderNo = order ? orderNumberMap.get(order.id) ?? "#---" : "#---";

  const itemRows = useMemo(() => {
    if (!order) return [];
    return getItemReportRows(
      order,
      data.products,
      data.categoryDiscounts,
      data.absPolicies
    );
  }, [order, data.products, data.categoryDiscounts, data.absPolicies]);

  const financials = useMemo(() => {
    if (!order) return null;
    return getOrderFinancials(order);
  }, [order]);

  const revisionSummary = useMemo(() => {
    if (!order) return null;
    return getOrderRevisionSummary(order, data.orders);
  }, [order, data.orders]);

  const handleCopySms = async () => {
    if (!order) return;
    await Clipboard.setStringAsync(order.smsText || "");
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReviseAndResend = () => {
    if (!order) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const isCashOrAbs = order.paymentMode === "Cash" || order.paymentMode === "ABS";
    const fallbackPolicyId = isCashOrAbs
      ? order.absPolicyId ??
        (order.absPolicyName
          ? data.absPolicies.find((p) => p.name === order.absPolicyName)?.id ?? null
          : null)
      : null;

    const cartItems: OrderItem[] = order.items.map((archivedItem) => {
      const existingProduct = data.products.find(
        (p) => p.code === archivedItem.productCode
      );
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

    markOrderRevised(order.id);
    router.push("/(tabs)");
  };

  const handleCheckDelivery = () => {
    if (!order) return;
    Haptics.selectionAsync();
    router.push({ pathname: "/delivery-check", params: { orderId: order.id } });
  };

  const handleSharePdf = async () => {
    if (!order || sharingPdf) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setSharingPdf(true);
    try {
      const dateStr = formatShortDate(order.date);
      const html = buildOrderReportPdfHtml({
        reportTitle: `Order ${orderNo}`,
        dateRangeLabel: dateStr,
        orders: [order],
        allOrders: data.orders,
        orderNumberMap,
        products: data.products,
        categoryDiscounts: data.categoryDiscounts,
        absPolicies: data.absPolicies,
      });
      await exportAndShareA4Pdf(html, `OrderDost-Order-${orderNo.replace("#", "")}.pdf`);
    } catch (err: any) {
      confirmAction(
        "PDF Share Failed",
        err?.message || "Could not generate or share PDF.",
        () => {},
        "OK"
      );
    } finally {
      setSharingPdf(false);
    }
  };

  if (!order || !financials || !revisionSummary) {
    return (
      <ScreenBackground>
        <ScreenHeader title="Order Detail" showBack />
        <View style={styles.emptyWrap}>
          <Feather name="alert-circle" size={44} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.titleText }]}>Order not found</Text>
          <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
            This order may have been deleted from Archive.
          </Text>
        </View>
      </ScreenBackground>
    );
  }

  const orderType = getOrderTypeBadge(order);
  const typeColor = getOrderTypeColor(orderType, colors.primary);
  const deliveryChecked = Boolean(order.deliveryCheck);
  const isSuperseded = isOrderSuperseded(order, data.orders);

  return (
    <ScreenBackground>
      <ScreenHeader
        title={`Order ${orderNo}`}
        subtitle={formatDateTime(order.date)}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Order Header Info Card */}
        <View style={[getCardStyle(isDark, 18), styles.card]}>
          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.mutedForeground }]}>ORDER #</Text>
              <Text style={[styles.metaVal, { color: colors.primary }]}>{orderNo}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.mutedForeground }]}>ORDER TYPE</Text>
              <View style={[styles.badge, { backgroundColor: `${typeColor}1E` }]}>
                <Text style={[styles.badgeText, { color: typeColor }]}>
                  {orderType}
                  {order.absPolicyName ? ` · ${order.absPolicyName}` : ""}
                </Text>
              </View>
            </View>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.mutedForeground }]}>
                ORDER STATUS
              </Text>
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: revisionSummary.isRevised
                      ? "#EA580C20"
                      : `${colors.success}20`,
                    borderWidth: 1,
                    borderColor: revisionSummary.isRevised ? "#EA580C" : colors.success,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: revisionSummary.isRevised ? "#EA580C" : colors.success },
                  ]}
                >
                  {revisionSummary.statusLabel}
                </Text>
              </View>
            </View>
            <View style={styles.metaItem}>
              <Text style={[styles.metaLabel, { color: colors.mutedForeground }]}>
                DELIVERY STATUS
              </Text>
              <Text
                style={[
                  styles.metaVal,
                  { color: deliveryChecked ? colors.success : colors.mutedForeground },
                ]}
              >
                {deliveryChecked ? "Delivery Checked" : "Not Checked"}
              </Text>
            </View>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionsGrid}>
          <View style={styles.actionsRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setSmsModalVisible(true);
              }}
              style={[
                styles.actionBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <Feather name="message-square" size={14} color={colors.primary} />
              <Text style={[styles.actionBtnText, { color: colors.foreground }]}>
                View SMS Text
              </Text>
            </TouchableOpacity>

            {!isSuperseded && (
              <TouchableOpacity
                onPress={handleReviseAndResend}
                style={[
                  styles.actionBtn,
                  { backgroundColor: `${colors.primary}15`, borderColor: colors.primary },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="refresh-cw" size={14} color={colors.primary} />
                <Text style={[styles.actionBtnText, { color: colors.primary }]}>
                  Revise & Resend
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.actionsRow}>
            {(!isSuperseded || deliveryChecked) && (
              <TouchableOpacity
                onPress={handleCheckDelivery}
                style={[
                  styles.actionBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Feather
                  name={deliveryChecked ? "eye" : "check-square"}
                  size={14}
                  color={colors.foreground}
                />
                <Text style={[styles.actionBtnText, { color: colors.foreground }]}>
                  {deliveryChecked ? "View Delivery" : "Check Delivery"}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={handleSharePdf}
              disabled={sharingPdf}
              style={[
                styles.actionBtn,
                getPrimaryCtaStyle(false, 42, isDark),
                {
                  borderWidth: 0,
                  opacity: sharingPdf ? 0.7 : 1,
                },
              ]}
              activeOpacity={0.85}
            >
              {sharingPdf ? (
                <ActivityIndicator size="small" color={colors.primaryCtaText} />
              ) : (
                <Feather name="share-2" size={14} color={colors.primaryCtaText} />
              )}
              <Text style={[styles.actionBtnText, { color: colors.primaryCtaText }]}>
                {sharingPdf ? "Exporting..." : "Share PDF for This Order"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Products Table */}
        <View
          style={[
            styles.tableCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitlePad, { color: colors.mutedForeground }]}>
            PRODUCTS ({itemRows.length})
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={true}>
            <View>
              <View
                style={[
                  styles.prodRow,
                  styles.prodHeaderRow,
                  { backgroundColor: colors.secondary, borderBottomColor: colors.border },
                ]}
              >
                <Text style={[styles.thText, styles.pColCode, { color: colors.foreground }]}>
                  Code
                </Text>
                <Text style={[styles.thText, styles.pColName, { color: colors.foreground }]}>
                  Product
                </Text>
                <Text
                  style={[
                    styles.thText,
                    styles.pColNum,
                    styles.rightAlign,
                    { color: colors.foreground },
                  ]}
                >
                  Pack
                </Text>
                <Text
                  style={[
                    styles.thText,
                    styles.pColNum,
                    styles.rightAlign,
                    { color: colors.foreground },
                  ]}
                >
                  Qty (Packs)
                </Text>
                <Text
                  style={[
                    styles.thText,
                    styles.pColPrice,
                    styles.rightAlign,
                    { color: colors.foreground },
                  ]}
                >
                  Price
                </Text>
                <Text
                  style={[
                    styles.thText,
                    styles.pColDisc,
                    styles.rightAlign,
                    { color: colors.foreground },
                  ]}
                >
                  Discount
                </Text>
                <Text
                  style={[
                    styles.thText,
                    styles.pColNet,
                    styles.rightAlign,
                    { color: colors.foreground },
                  ]}
                >
                  Net
                </Text>
              </View>

              {itemRows.map((item, idx) => (
                <View
                  key={`${item.productCode}-${idx}`}
                  style={[
                    styles.prodRow,
                    {
                      borderBottomColor: colors.border,
                      backgroundColor: idx % 2 === 1 ? colors.surfaceElevated : colors.card,
                    },
                  ]}
                >
                  <Text
                    style={[styles.tdText, styles.pColCode, { color: colors.mutedForeground }]}
                  >
                    #{item.productCode}
                  </Text>
                  <Text
                    style={[styles.tdTextBold, styles.pColName, { color: colors.foreground }]}
                    numberOfLines={2}
                  >
                    {item.productName}
                  </Text>
                  <Text
                    style={[
                      styles.tdText,
                      styles.pColNum,
                      styles.rightAlign,
                      { color: colors.foreground },
                    ]}
                  >
                    {item.packSize}
                  </Text>
                  <Text
                    style={[
                      styles.tdTextBold,
                      styles.pColNum,
                      styles.rightAlign,
                      { color: colors.foreground },
                    ]}
                  >
                    {cartonsToPacks(item.quantity, item.packSize)}
                  </Text>
                  <Text
                    style={[
                      styles.tdText,
                      styles.pColPrice,
                      styles.rightAlign,
                      { color: colors.foreground },
                    ]}
                  >
                    {item.pricePerPack !== null ? fmtRs(item.pricePerPack) : "-"}
                  </Text>
                  <Text
                    style={[
                      styles.tdText,
                      styles.pColDisc,
                      styles.rightAlign,
                      { color: colors.primary },
                    ]}
                  >
                    {item.discountLabel}
                  </Text>
                  <Text
                    style={[
                      styles.tdTextBold,
                      styles.pColNet,
                      styles.rightAlign,
                      { color: colors.foreground },
                    ]}
                  >
                    {fmtRs(item.netValue)}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>

        {/* Totals Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>TOTALS</Text>
          <View style={styles.totalsList}>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>Gross</Text>
              <Text style={[styles.totalVal, { color: colors.foreground }]}>
                {fmtRs(financials.grossTotal)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>Discount</Text>
              <Text style={[styles.totalVal, { color: colors.success }]}>
                -{fmtRs(financials.baseDiscount)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                ABS Discount
              </Text>
              <Text style={[styles.totalVal, { color: colors.amberText }]}>
                -{fmtRs(financials.absDiscount)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                After Discount
              </Text>
              <Text style={[styles.totalVal, { color: colors.foreground }]}>
                {fmtRs(financials.netTotal)}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                {financials.salesTaxAmount > 0
                  ? `Sales Tax (${formatTaxRateValue(financials.salesTaxRate)}%)`
                  : "Sales Tax"}
              </Text>
              <Text style={[styles.totalVal, { color: colors.mutedForeground }]}>
                {financials.salesTaxAmount > 0 ? `+${fmtRs(financials.salesTaxAmount)}` : "Rs 0"}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                {financials.furtherTaxAmount > 0
                  ? `Further Tax (${formatTaxRateValue(financials.furtherTaxRate)}%)`
                  : "Further Tax"}
              </Text>
              <Text style={[styles.totalVal, { color: colors.mutedForeground }]}>
                {financials.furtherTaxAmount > 0 ? `+${fmtRs(financials.furtherTaxAmount)}` : "Rs 0"}
              </Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
                WHT ({financials.whtRate}%)
              </Text>
              <Text style={[styles.totalVal, { color: colors.mutedForeground }]}>
                +{fmtRs(financials.whtAmount)}
              </Text>
            </View>
            <View style={[styles.finalRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.finalLabel, { color: colors.foreground }]}>Final Amount</Text>
              <Text style={[styles.finalVal, { color: colors.primary }]}>
                {fmtRs(financials.finalAmount)}
              </Text>
            </View>
          </View>
        </View>

        {/* Delivery Details Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            DELIVERY DETAILS
          </Text>
          {!order.deliveryCheck ? (
            <Text style={[styles.mutedBody, { color: colors.mutedForeground }]}>
              Delivery Not Checked Yet
            </Text>
          ) : (
            <View style={{ gap: 8 }}>
              <Text
                style={[
                  styles.deliveryHeadline,
                  {
                    color:
                      order.deliveryCheck.status === "OK" ? colors.success : colors.amberText,
                  },
                ]}
              >
                {order.deliveryCheck.status === "OK"
                  ? "Received - OK"
                  : "Received - With Changes"}{" "}
                ({formatDateTime(order.deliveryCheck.checkedAt)})
              </Text>
              {order.deliveryCheck.items.map((dItem) => (
                <View
                  key={dItem.productCode}
                  style={[
                    styles.deliveryItemBox,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.deliveryItemName, { color: colors.foreground }]}>
                    {dItem.productName}
                  </Text>
                  <Text style={[styles.deliveryItemMeta, { color: colors.mutedForeground }]}>
                    Ordered: {dItem.orderedQty} {dItem.orderedQty === 1 ? "ctn" : "ctns"}
                    {typeof dItem.expectedPacks === "number"
                      ? ` (${dItem.expectedPacks} ${dItem.expectedPacks === 1 ? "pack" : "packs"})`
                      : ""}{" "}
                    vs Received: {dItem.receivedQty}{" "}
                    {dItem.receivedQty === 1 ? "pack" : "packs"}
                    {dItem.shortageQty > 0
                      ? ` · Shortage: ${dItem.shortageQty} ${
                          dItem.shortageQty === 1 ? "pack" : "packs"
                        }`
                      : ""}
                    {dItem.excessQty > 0
                      ? ` · Excess: +${dItem.excessQty} ${
                          dItem.excessQty === 1 ? "pack" : "packs"
                        }`
                      : ""}
                  </Text>
                  {dItem.shortageQty > 0 && dItem.reason && (
                    <Text style={[styles.deliveryItemReason, { color: colors.destructive }]}>
                      Reason: {dItem.reason}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Revised Details Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
            REVISED DETAILS
          </Text>
          {!revisionSummary.hasRevisionDetails ? (
            <Text style={[styles.mutedBody, { color: colors.mutedForeground }]}>-</Text>
          ) : (
            <View style={{ gap: 6 }}>
              {revisionSummary.directionText && (
                <Text style={[styles.revHeadline, { color: colors.foreground }]}>
                  {revisionSummary.directionText}
                </Text>
              )}
              {!revisionSummary.diff ? (
                <Text style={[styles.mutedBody, { color: colors.mutedForeground }]}>
                  Original order details unavailable
                </Text>
              ) : revisionSummary.diff.removed.length === 0 &&
                revisionSummary.diff.added.length === 0 &&
                revisionSummary.diff.qtyChanged.length === 0 ? (
                <Text style={[styles.mutedBody, { color: colors.mutedForeground }]}>
                  No product quantity changes
                </Text>
              ) : (
                <View style={{ gap: 4 }}>
                  {revisionSummary.diff.removed.map((r, idx) => (
                    <Text
                      key={`rem-${idx}`}
                      style={[styles.diffLine, { color: colors.destructive }]}
                    >
                      Removed: {r.productName} - {r.quantity}{" "}
                      {r.quantity === 1 ? "ctn" : "ctns"}
                    </Text>
                  ))}
                  {revisionSummary.diff.added.map((a, idx) => (
                    <Text
                      key={`add-${idx}`}
                      style={[styles.diffLine, { color: colors.success }]}
                    >
                      Added: {a.productName} - {a.quantity}{" "}
                      {a.quantity === 1 ? "ctn" : "ctns"}
                    </Text>
                  ))}
                  {revisionSummary.diff.qtyChanged.map((q, idx) => (
                    <Text
                      key={`qty-${idx}`}
                      style={[styles.diffLine, { color: colors.amberText }]}
                    >
                      Qty Changed: {q.productName} {q.oldQty} -&gt; {q.newQty}{" "}
                      {q.newQty === 1 ? "ctn" : "ctns"}
                    </Text>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>

        {/* SMS Text Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.smsHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>SMS TEXT</Text>
            <TouchableOpacity
              onPress={handleCopySms}
              style={[
                styles.smallCopyBtn,
                {
                  backgroundColor: copied ? colors.success : colors.secondary,
                  borderColor: colors.border,
                },
              ]}
              activeOpacity={0.8}
            >
              <Feather
                name={copied ? "check" : "copy"}
                size={12}
                color={copied ? "#fff" : colors.foreground}
              />
              <Text
                style={[
                  styles.smallCopyText,
                  { color: copied ? "#fff" : colors.foreground },
                ]}
              >
                {copied ? "Copied" : "Copy"}
              </Text>
            </TouchableOpacity>
          </View>
          <View
            style={[
              styles.smsBox,
              { backgroundColor: colors.background, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.smsText, { color: colors.foreground }]}>
              {order.smsText || "-"}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* View SMS Text Modal */}
      <Modal
        visible={smsModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setSmsModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setSmsModalVisible(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.smsHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                SMS Text ({orderNo})
              </Text>
              <TouchableOpacity onPress={() => setSmsModalVisible(false)}>
                <Feather name="x" size={18} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280 }}>
              <View
                style={[
                  styles.smsBox,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.smsText, { color: colors.foreground }]}>
                  {order.smsText || "-"}
                </Text>
              </View>
            </ScrollView>
            <View style={styles.modalBtnsRow}>
              <TouchableOpacity
                onPress={handleCopySms}
                style={[styles.modalBtn, getPrimaryCtaStyle(false, 44, isDark)]}
              >
                <Feather name={copied ? "check" : "copy"} size={14} color={colors.primaryCtaText} />
                <Text style={[styles.modalBtnTextWhite, { color: colors.primaryCtaText }]}>
                  {copied ? "Copied!" : "Copy SMS"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setSmsModalVisible(false)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: colors.secondary, borderWidth: 1, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: colors.foreground }]}>Close</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  scrollContent: { padding: 14, gap: 12 },

  card: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1 },
  sectionTitlePad: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
  },

  metaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  metaItem: { width: "47%", gap: 4 },
  metaLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold", letterSpacing: 0.6 },
  metaVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 100,
  },
  badgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },

  actionsGrid: { gap: 8 },
  actionsRow: { flexDirection: "row", gap: 8 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  actionBtnText: { fontSize: 12, fontFamily: "Inter_700Bold", textAlign: "center" },

  tableCard: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  prodRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    gap: 8,
  },
  prodHeaderRow: { paddingVertical: 8 },
  thText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  tdText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  tdTextBold: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  rightAlign: { textAlign: "right" },
  pColCode: { width: 58 },
  pColName: { width: 150 },
  pColNum: { width: 46 },
  pColPrice: { width: 74 },
  pColDisc: { width: 88 },
  pColNet: { width: 88 },

  totalsList: { gap: 6 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  totalVal: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  finalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    paddingTop: 8,
    marginTop: 4,
  },
  finalLabel: { fontSize: 15, fontFamily: "Inter_700Bold" },
  finalVal: { fontSize: 18, fontFamily: "Inter_700Bold" },

  mutedBody: { fontSize: 13, fontFamily: "Inter_400Regular" },
  deliveryHeadline: { fontSize: 13, fontFamily: "Inter_700Bold" },
  deliveryItemBox: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 3 },
  deliveryItemName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  deliveryItemMeta: { fontSize: 12, fontFamily: "Inter_400Regular" },
  deliveryItemReason: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  revHeadline: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  diffLine: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  smsHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  smallCopyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  smallCopyText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  smsBox: { borderRadius: 10, borderWidth: 1, padding: 12 },
  smsText: { fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 21 },

  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, padding: 32 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  emptySub: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  modalTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  modalBtnsRow: { flexDirection: "row", gap: 8 },
  modalBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
  },
  modalBtnTextWhite: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#0B1120" },
  modalBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
});
