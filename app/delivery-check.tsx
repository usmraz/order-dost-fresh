import { Product } from "@/constants/defaultData";
import {
  DeliveryCheckItem,
  DeliveryShortageReason,
  useAppData,
} from "@/context/AppDataContext";
import { DEFAULT_WHT_RATE, OrderItem, useOrder } from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SHORTAGE_REASONS: DeliveryShortageReason[] = [
  "Not Available",
  "Short Supply",
  "Damaged",
  "Missing",
];

interface RowState {
  productCode: string;
  productName: string;
  orderedQty: number;
  receivedText: string;
  reason?: DeliveryShortageReason;
  absPolicyId?: string | null;
}

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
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

export default function DeliveryCheckScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { colors } = useTheme();
  const { data, saveDeliveryCheck } = useAppData();
  const { loadDraft } = useOrder();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const order = useMemo(
    () => data.orders.find((o) => o.id === orderId),
    [data.orders, orderId]
  );

  const [rows, setRows] = useState<RowState[]>([]);
  const [reasonPickerCode, setReasonPickerCode] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string>("");
  const [shortageSummaryModal, setShortageSummaryModal] = useState<{
    summary: string;
    shortageItems: DeliveryCheckItem[];
  } | null>(null);

  useEffect(() => {
    if (!order) return;
    setRows(
      order.items.map((item) => {
        const existing = order.deliveryCheck?.items.find(
          (d) => d.productCode === item.productCode
        );
        const initialQty = existing ? existing.receivedQty : item.quantity;
        return {
          productCode: item.productCode,
          productName: item.productName,
          orderedQty: item.quantity,
          receivedText: String(initialQty),
          reason: existing?.reason,
          absPolicyId: item.absPolicyId,
        };
      })
    );
  }, [order]);

  const handleReceivedChange = (productCode: string, text: string) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode) return row;
        const parsed = parseInt(cleaned, 10);
        const keepReason =
          !isNaN(parsed) && parsed < row.orderedQty ? row.reason : undefined;
        return { ...row, receivedText: cleaned, reason: keepReason };
      })
    );
  };

  const handleTickToggle = (productCode: string) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode) return row;
        return {
          ...row,
          receivedText: String(row.orderedQty),
          reason: undefined,
        };
      })
    );
  };

  const handleAllSameAsOrder = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        receivedText: String(row.orderedQty),
        reason: undefined,
      }))
    );
  };

  const handleSelectReason = (productCode: string, reason: DeliveryShortageReason) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) =>
        row.productCode === productCode ? { ...row, reason } : row
      )
    );
    setReasonPickerCode(null);
  };

  const handleSave = () => {
    if (!order) return;

    for (const row of rows) {
      if (row.receivedText.trim() === "") {
        setValidationError(`Enter received quantity for ${row.productName}`);
        confirmAction(
          "Missing Quantity",
          `Please enter a valid received quantity for ${row.productName}.`,
          () => {},
          "OK"
        );
        return;
      }
      const received = parseInt(row.receivedText, 10);
      if (isNaN(received) || received < 0) {
        setValidationError(`Invalid quantity for ${row.productName}`);
        return;
      }
      if (received < row.orderedQty && !row.reason) {
        setValidationError(`Please pick a reason for ${row.productName}`);
        confirmAction(
          "Reason Required",
          `Please select a shortage reason for ${row.productName}.`,
          () => {},
          "OK"
        );
        return;
      }
    }

    const checkedItems: DeliveryCheckItem[] = rows.map((row) => {
      const receivedQty = parseInt(row.receivedText, 10);
      const shortageQty = Math.max(0, row.orderedQty - receivedQty);
      const excessQty = Math.max(0, receivedQty - row.orderedQty);
      return {
        productCode: row.productCode,
        productName: row.productName,
        orderedQty: row.orderedQty,
        receivedQty,
        shortageQty,
        excessQty,
        reason: shortageQty > 0 ? row.reason : undefined,
      };
    });

    const hasChanges = checkedItems.some(
      (i) => i.receivedQty !== i.orderedQty
    );

    saveDeliveryCheck(order.id, {
      status: hasChanges ? "With Changes" : "OK",
      checkedAt: new Date().toISOString(),
      items: checkedItems,
    });

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    const shortageItems = checkedItems.filter((i) => i.shortageQty > 0);
    if (shortageItems.length > 0) {
      const summaryParts = shortageItems.map(
        (i) =>
          `${i.productName} - ${i.shortageQty} ${i.shortageQty === 1 ? "ctn" : "ctns"} missing`
      );
      setShortageSummaryModal({
        summary: `Shortage: ${summaryParts.join(", ")}`,
        shortageItems,
      });
      return;
    }

    router.back();
  };

  const handleCreateShortageOrder = () => {
    if (!order || !shortageSummaryModal) return;

    const isCashOrAbs = order.paymentMode === "Cash" || order.paymentMode === "ABS";
    const fallbackPolicyId = isCashOrAbs
      ? order.absPolicyId ??
        (order.absPolicyName
          ? data.absPolicies.find((p) => p.name === order.absPolicyName)?.id ?? null
          : null)
      : null;

    const shortageOrderItems: OrderItem[] = shortageSummaryModal.shortageItems.map(
      (shortItem) => {
        const archivedItem = order.items.find(
          (i) => i.productCode === shortItem.productCode
        );
        const existingProduct = data.products.find(
          (p) => p.code === shortItem.productCode
        );
        const fallbackProduct: Product = existingProduct ?? {
          code: shortItem.productCode,
          name: shortItem.productName,
          category: "Core",
          packSize: archivedItem?.packSize ?? "1",
          pricePerPack:
            archivedItem?.pricePerPack !== undefined
              ? archivedItem.pricePerPack
              : archivedItem && archivedItem.quantity > 0
                ? Math.round(archivedItem.netValue / archivedItem.quantity)
                : 0,
          archived: true,
        };

        const itemPolicyId = isCashOrAbs
          ? archivedItem?.absPolicyId !== undefined
            ? archivedItem.absPolicyId
            : fallbackPolicyId
          : null;

        return {
          product: fallbackProduct,
          quantity: shortItem.shortageQty,
          absPolicyId: itemPolicyId,
        };
      }
    );

    loadDraft({
      items: shortageOrderItems,
      paymentMode: order.paymentMode === "ABS" ? "Cash" : order.paymentMode,
      cashType: order.paymentMode === "ABS" ? "ABS" : order.cashType,
      selectedAbsPolicyId: order.absPolicyId ?? null,
      whtRate: order.whtRate ?? DEFAULT_WHT_RATE,
      revisedFrom: null,
      activeDraftId: null,
    });

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setShortageSummaryModal(null);
    router.replace("/(tabs)");
  };

  const handleCloseWithChanges = () => {
    setShortageSummaryModal(null);
    router.back();
  };

  if (!order) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
              <Feather name="arrow-left" size={20} color="#fff" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Delivery Check</Text>
          </View>
        </View>
        <View style={styles.empty}>
          <Feather name="alert-circle" size={44} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Order not found</Text>
        </View>
      </View>
    );
  }

  const modeLabel = getModeLabel(order.paymentMode, order.cashType, order.absPolicyName);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 12 }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Delivery Check</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
              {order.items.length} products
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Order info card */}
        <View
          style={[
            styles.orderInfoCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.infoItem}>
            <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Date</Text>
            <Text style={[styles.infoVal, { color: colors.foreground }]}>
              {formatDate(order.date)}
            </Text>
          </View>
          <View style={styles.infoDividerRow}>
            <View style={styles.infoItem}>
              <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Payment Mode</Text>
              <Text style={[styles.infoVal, { color: colors.foreground }]}>{modeLabel}</Text>
            </View>
            <View style={[styles.infoItem, { alignItems: "flex-end" }]}>
              <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Order Total</Text>
              <Text style={[styles.infoVal, { color: colors.primary }]}>
                {fmt(order.netTotal)}
              </Text>
            </View>
          </View>
        </View>

        {/* Top button: All Received - Same as Order */}
        <TouchableOpacity
          onPress={handleAllSameAsOrder}
          style={[
            styles.allSameBtn,
            { backgroundColor: `${colors.success}18`, borderColor: colors.success },
          ]}
          activeOpacity={0.8}
        >
          <Feather name="check-circle" size={16} color={colors.success} />
          <Text style={[styles.allSameBtnText, { color: colors.success }]}>
            All Received - Same as Order
          </Text>
        </TouchableOpacity>

        {validationError !== "" && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: `${colors.destructive}15`, borderColor: colors.destructive },
            ]}
          >
            <Feather name="alert-triangle" size={14} color={colors.destructive} />
            <Text style={[styles.errorText, { color: colors.destructive }]}>
              {validationError}
            </Text>
          </View>
        )}

        {/* Table Header */}
        <View
          style={[
            styles.tableHeader,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.colHeaderName, { color: colors.mutedForeground }]}>Product</Text>
          <Text style={[styles.colHeaderOrdered, { color: colors.mutedForeground }]}>Ordered</Text>
          <Text style={[styles.colHeaderReceived, { color: colors.mutedForeground }]}>Received</Text>
          <Text style={[styles.colHeaderTick, { color: colors.mutedForeground }]}>Tick</Text>
        </View>

        {/* Product Rows */}
        {rows.map((row) => {
          const parsedReceived = parseInt(row.receivedText, 10);
          const hasValidQty = row.receivedText.trim() !== "" && !isNaN(parsedReceived);
          const isMatched = hasValidQty && parsedReceived === row.orderedQty;
          const isShortage = hasValidQty && parsedReceived < row.orderedQty;
          const isExcess = hasValidQty && parsedReceived > row.orderedQty;
          const shortageQty = isShortage ? row.orderedQty - parsedReceived : 0;
          const missingReason = isShortage && !row.reason;

          return (
            <View
              key={row.productCode}
              style={[
                styles.productCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.productRow}>
                <View style={styles.colName}>
                  <Text style={[styles.productName, { color: colors.foreground }]}>
                    {row.productName}
                  </Text>
                  <Text style={[styles.productCode, { color: colors.mutedForeground }]}>
                    #{row.productCode}
                  </Text>
                </View>

                <View style={styles.colOrdered}>
                  <Text style={[styles.orderedVal, { color: colors.foreground }]}>
                    {row.orderedQty} {row.orderedQty === 1 ? "ctn" : "ctns"}
                  </Text>
                </View>

                <View style={styles.colReceived}>
                  <TextInput
                    value={row.receivedText}
                    onChangeText={(text) => handleReceivedChange(row.productCode, text)}
                    keyboardType="numeric"
                    selectTextOnFocus
                    style={[
                      styles.qtyInput,
                      {
                        color: colors.foreground,
                        borderColor: !hasValidQty ? colors.destructive : colors.border,
                        backgroundColor: colors.background,
                      },
                    ]}
                  />
                </View>

                <TouchableOpacity
                  onPress={() => handleTickToggle(row.productCode)}
                  style={[
                    styles.tickBox,
                    {
                      backgroundColor: isMatched ? colors.success : "transparent",
                      borderColor: isMatched ? colors.success : colors.border,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  {isMatched && <Feather name="check" size={14} color="#fff" />}
                </TouchableOpacity>
              </View>

              {isShortage && (
                <View style={[styles.shortageBox, { borderTopColor: colors.border }]}>
                  <Text style={[styles.shortageLabel, { color: colors.destructive }]}>
                    Shortage: {shortageQty} {shortageQty === 1 ? "ctn" : "ctns"}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setReasonPickerCode(row.productCode)}
                    style={[
                      styles.reasonDropdown,
                      {
                        backgroundColor: colors.background,
                        borderColor: missingReason ? colors.destructive : colors.border,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.reasonDropdownText,
                        {
                          color: row.reason ? colors.foreground : colors.mutedForeground,
                        },
                      ]}
                    >
                      {row.reason ?? "Select Reason..."}
                    </Text>
                    <Feather name="chevron-down" size={15} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
              )}

              {isExcess && (
                <View style={[styles.excessRow, { borderTopColor: colors.border }]}>
                  <View
                    style={[
                      styles.excessTag,
                      { backgroundColor: "#F9E21928", borderColor: "#b8860b" },
                    ]}
                  >
                    <Feather name="plus-circle" size={12} color="#b8860b" />
                    <Text style={styles.excessTagText}>
                      Excess (+{parsedReceived - row.orderedQty}{" "}
                      {parsedReceived - row.orderedQty === 1 ? "ctn" : "ctns"})
                    </Text>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        {/* Save Delivery Check Button */}
        <TouchableOpacity
          onPress={handleSave}
          style={[styles.saveBtn, { backgroundColor: colors.accent }]}
          activeOpacity={0.85}
        >
          <Text style={styles.saveBtnText}>Save Delivery Check</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Reason Picker Modal */}
      <Modal
        visible={reasonPickerCode !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReasonPickerCode(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setReasonPickerCode(null)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Shortage Reason
            </Text>
            {SHORTAGE_REASONS.map((reason) => {
              const currentRow = rows.find((r) => r.productCode === reasonPickerCode);
              const selected = currentRow?.reason === reason;
              return (
                <TouchableOpacity
                  key={reason}
                  onPress={() =>
                    reasonPickerCode && handleSelectReason(reasonPickerCode, reason)
                  }
                  style={[
                    styles.reasonOption,
                    {
                      backgroundColor: selected ? `${colors.primary}18` : colors.background,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.reasonOptionText,
                      { color: selected ? colors.primary : colors.foreground },
                    ]}
                  >
                    {reason}
                  </Text>
                  {selected && <Feather name="check" size={16} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              onPress={() => setReasonPickerCode(null)}
              style={[
                styles.reasonCancelBtn,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.reasonCancelText, { color: colors.foreground }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Shortage Summary Modal */}
      <Modal
        visible={shortageSummaryModal !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCloseWithChanges}
      >
        <View style={styles.modalOverlay}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Delivery Saved With Shortage
            </Text>
            <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
              {shortageSummaryModal?.summary}
            </Text>
            <View style={styles.modalActionsCol}>
              <TouchableOpacity
                onPress={handleCreateShortageOrder}
                style={[styles.modalPrimaryBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.85}
              >
                <Text style={styles.modalPrimaryBtnText}>Create Shortage Order</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCloseWithChanges}
                style={[
                  styles.modalSecondaryBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalSecondaryBtnText, { color: colors.foreground }]}>
                  Close With Changes
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  orderInfoCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  infoItem: { gap: 2 },
  infoDividerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  infoLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  infoVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  allSameBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  allSameBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: { fontSize: 12, fontFamily: "Inter_600SemiBold", flex: 1 },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  colHeaderName: { flex: 1, fontSize: 11, fontFamily: "Inter_600SemiBold" },
  colHeaderOrdered: { width: 62, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colHeaderReceived: { width: 64, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colHeaderTick: { width: 32, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  productCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 10 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  colName: { flex: 1, gap: 2 },
  productName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  productCode: { fontSize: 10, fontFamily: "Inter_400Regular" },
  colOrdered: { width: 62, alignItems: "center" },
  orderedVal: { fontSize: 12, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colReceived: { width: 64, alignItems: "center" },
  qtyInput: {
    width: 58,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 4,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  tickBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  shortageBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  shortageLabel: { fontSize: 12, fontFamily: "Inter_700Bold" },
  reasonDropdown: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  reasonDropdownText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  excessRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
  },
  excessTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  excessTagText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#b8860b" },
  saveBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
    borderRadius: 12,
    marginTop: 6,
  },
  saveBtnText: { color: "#222222", fontSize: 15, fontFamily: "Inter_700Bold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 14, fontFamily: "Inter_500Medium", lineHeight: 21 },
  reasonOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  reasonOptionText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  reasonCancelBtn: {
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  reasonCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  modalActionsCol: { gap: 10, marginTop: 4 },
  modalPrimaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
  },
  modalPrimaryBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  modalSecondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalSecondaryBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
});
