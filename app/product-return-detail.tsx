import { CalendarPickerModal } from "@/components/CalendarPickerModal";
import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useProductReturns } from "@/context/ProductReturnsContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { getReturnTotalPacks } from "@/utils/productReturns";
import { formatStockDate, getTodayYMDLocal } from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function ProductReturnDetailScreen() {
  const { returnId } = useLocalSearchParams<{ returnId: string }>();
  const { colors, isDark } = useTheme();
  const { records, deleteDraft, dispatchReturn, markVendorProcessed } =
    useProductReturns();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const record = useMemo(
    () => records.find((r) => r.id === returnId),
    [records, returnId]
  );

  const [processModalVisible, setProcessModalVisible] = useState(false);
  const [processedDate, setProcessedDate] = useState(getTodayYMDLocal());
  const [processedDatePickerVisible, setProcessedDatePickerVisible] =
    useState(false);
  const [vendorReference, setVendorReference] = useState("");
  const [vendorRemarks, setVendorRemarks] = useState("");

  if (!record) {
    return (
      <ScreenBackground>
        <ScreenHeader title="Return Details" showBack />
        <View style={styles.emptyWrap}>
          <Feather name="alert-circle" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            Return Not Found
          </Text>
        </View>
      </ScreenBackground>
    );
  }

  const totalPacks = getReturnTotalPacks(record);
  const isDraft = record.status === "Draft";
  const isDispatched = record.status === "Dispatched – Awaiting Credit";
  const isCompleted = record.status === "Completed";

  const handleEditDraft = () => {
    if (!isDraft) return;
    Haptics.selectionAsync();
    router.push({
      pathname: "/product-return-form",
      params: { returnId: record.id },
    });
  };

  const handleDeleteDraft = () => {
    if (!isDraft) return;
    confirmAction(
      "Delete Draft",
      `Delete draft return ${record.referenceNo}? No stock will be affected.`,
      () => {
        deleteDraft(record.id);
        recordActivity({
          action: "Delete Product Return Draft",
          amountText: `${getReturnTotalPacks(record)} packs`,
          targetLabel: record.referenceNo,
          previousValue: `${record.status} · ${record.items.map((item) => `${item.productName}: ${item.batches.map((batch) => `${batch.batchNo} (${batch.returnQty} packs)`).join(", ")}`).join("; ")}`,
          newValue: "Deleted",
          revertPayload: { kind: "none" },
          showToast: false,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      },
      "Delete"
    );
  };

  const handleConfirmDispatch = () => {
    if (!isDraft) return;
    confirmAction(
      "Confirm Dispatch",
      `Dispatch ${record.referenceNo} (${totalPacks} ${
        totalPacks === 1 ? "pack" : "packs"
      })? This will deduct quantities from the selected stock batches.`,
      () => {
        const result = dispatchReturn(record.id, getTodayYMDLocal());
        if (!result.ok) {
          if (result.reason === "insufficient_stock" && result.stockError) {
            const err = result.stockError;
            confirmAction(
              "Insufficient Stock",
              `Cannot dispatch: ${err.productName} (Batch ${err.batchNo}) has ${err.availableQty} packs available, but ${err.requestedQty} packs requested.`,
              () => {},
              "OK"
            );
          } else {
            confirmAction(
              "Dispatch Blocked",
              "This return cannot be dispatched or has already been dispatched.",
              () => {},
              "OK"
            );
          }
          return;
        }
        recordActivity({
          action: "Dispatch Product Return",
          amountText: `${getReturnTotalPacks(result.record)} packs`,
          targetLabel: result.record.referenceNo,
          previousValue: "Draft",
          newValue: `Dispatched · ${result.record.items.map((item) => `${item.productName}: ${item.batches.map((batch) => `${batch.batchNo} (${batch.returnQty} packs)`).join(", ")}`).join("; ")}`,
          revertPayload: { kind: "none" },
          showToast: false,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
      "Confirm Dispatch"
    );
  };

  const handleOpenProcessModal = () => {
    if (!isDispatched) return;
    Haptics.selectionAsync();
    setProcessedDate(getTodayYMDLocal());
    setVendorReference("");
    setVendorRemarks("");
    setProcessModalVisible(true);
  };

  const handleConfirmVendorProcessed = () => {
    if (!isDispatched) return;
    const ok = markVendorProcessed({
      returnId: record.id,
      processedDate,
      vendorReference,
      vendorRemarks,
    });
    setProcessModalVisible(false);
    if (ok) {
      recordActivity({
        action: "Process Product Return",
        amountText: `${getReturnTotalPacks(record)} packs`,
        targetLabel: record.referenceNo,
        previousValue: record.status,
        newValue: `Completed · ${processedDate}${vendorReference.trim() ? ` · ${vendorReference.trim()}` : ""}`,
        revertPayload: { kind: "none" },
        showToast: false,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title={record.referenceNo}
        subtitle={record.status}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Summary Card */}
        <View
          style={[
            getCardStyle(isDark, 0),
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
              Status
            </Text>
            <Text style={[styles.summaryValue, { color: colors.foreground }]}>
              {record.status}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
              Return Date
            </Text>
            <Text style={[styles.summaryValue, { color: colors.foreground }]}>
              {formatStockDate(record.returnDate)}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
              Total Returned
            </Text>
            <Text style={[styles.summaryValue, { color: colors.primary }]}>
              {totalPacks} {totalPacks === 1 ? "pack" : "packs"} ({record.items.length}{" "}
              {record.items.length === 1 ? "product" : "products"})
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
              Reason
            </Text>
            <Text style={[styles.summaryValue, { color: colors.foreground }]}>
              {record.reason}
            </Text>
          </View>
          {record.referenceAmount ? (
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                Reference Amount
              </Text>
              <Text style={[styles.summaryValue, { color: colors.foreground }]}>
                {record.referenceAmount}
              </Text>
            </View>
          ) : null}
          {record.notes ? (
            <View style={styles.notesBlock}>
              <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                Notes
              </Text>
              <Text style={[styles.notesValue, { color: colors.foreground }]}>
                {record.notes}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Dispatch & Processing History */}
        {(isDispatched || isCompleted) && (
          <View
            style={[
              getCardStyle(isDark, 0),
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
              Dispatch &amp; Processing History
            </Text>
            {record.dispatchDate ? (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  Dispatched Date
                </Text>
                <Text style={[styles.summaryValue, { color: colors.foreground }]}>
                  {formatStockDate(record.dispatchDate)}
                </Text>
              </View>
            ) : null}
            <View style={styles.summaryRow}>
              <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                Stock Deducted
              </Text>
              <Text style={[styles.summaryValue, { color: colors.success }]}>
                {record.stockDeducted ? "Yes (Exact Batches)" : "No"}
              </Text>
            </View>
            {isCompleted && record.processedDate ? (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  Vendor Processed
                </Text>
                <Text style={[styles.summaryValue, { color: colors.success }]}>
                  {formatStockDate(record.processedDate)}
                </Text>
              </View>
            ) : null}
            {isCompleted && record.vendorReference ? (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  Vendor Reference
                </Text>
                <Text style={[styles.summaryValue, { color: colors.foreground }]}>
                  {record.vendorReference}
                </Text>
              </View>
            ) : null}
            {isCompleted && record.vendorRemarks ? (
              <View style={styles.notesBlock}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  Vendor Remarks
                </Text>
                <Text style={[styles.notesValue, { color: colors.foreground }]}>
                  {record.vendorRemarks}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Items & Batches */}
        <View
          style={[
            getCardStyle(isDark, 0),
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            Returned Products &amp; Batches
          </Text>

          {record.items.map((item) => (
            <View
              key={item.id}
              style={[
                styles.itemBlock,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.itemName, { color: colors.foreground }]}>
                {item.productName}{" "}
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                  #{item.productCode}
                </Text>
              </Text>

              {item.batches.map((b) => (
                <View
                  key={b.id}
                  style={[styles.batchLine, { borderTopColor: colors.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.batchNo, { color: colors.foreground }]}>
                      Batch: {b.batchNo}
                    </Text>
                    <Text style={[styles.batchExp, { color: colors.mutedForeground }]}>
                      Exp: {formatStockDate(b.expiryDate)}
                    </Text>
                  </View>
                  <Text style={[styles.batchQty, { color: colors.primary }]}>
                    {b.returnQty} {b.returnQty === 1 ? "pack" : "packs"}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        {/* Actions */}
        {isDraft && (
          <View style={styles.actionsWrap}>
            <PrimaryCtaButton
              label="Confirm Dispatch"
              iconName="send"
              onPress={handleConfirmDispatch}
            />

            <View style={styles.secondaryRow}>
              <TouchableOpacity
                onPress={handleEditDraft}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: colors.pillBg, borderColor: colors.divider },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="edit-2" size={14} color={colors.pillText} />
                <Text style={[styles.secondaryBtnText, { color: colors.pillText }]}>
                  Edit Draft
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleDeleteDraft}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: `${colors.destructive}14`,
                    borderColor: colors.destructive,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="trash-2" size={14} color={colors.destructive} />
                <Text
                  style={[
                    styles.secondaryBtnText,
                    { color: colors.destructive },
                  ]}
                >
                  Delete Draft
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {isDispatched && (
          <PrimaryCtaButton
            label="Mark Vendor Processed"
            iconName="check-circle"
            onPress={handleOpenProcessModal}
          />
        )}
      </ScrollView>

      {/* Mark Vendor Processed Confirmation Popup */}
      <Modal
        visible={processModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setProcessModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setProcessModalVisible(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Mark Vendor Processed
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>
                Processed Date
              </Text>
              <TouchableOpacity
                onPress={() => setProcessedDatePickerVisible(true)}
                style={[
                  styles.pickerBtn,
                  {
                    backgroundColor: colors.inputBg,
                    borderColor: colors.input,
                  },
                ]}
              >
                <Feather name="calendar" size={14} color={colors.primary} />
                <Text style={[styles.pickerBtnText, { color: colors.foreground }]}>
                  {formatStockDate(processedDate)}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>
                Vendor Reference (Optional)
              </Text>
              <TextInput
                value={vendorReference}
                onChangeText={setVendorReference}
                placeholder="e.g. CN-4021"
                placeholderTextColor={colors.mutedForeground}
                style={[
                  styles.textInput,
                  {
                    color: colors.foreground,
                    borderColor: colors.input,
                    backgroundColor: colors.inputBg,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>
                Remarks (Optional)
              </Text>
              <TextInput
                value={vendorRemarks}
                onChangeText={setVendorRemarks}
                placeholder="Optional notes..."
                placeholderTextColor={colors.mutedForeground}
                multiline
                style={[
                  styles.notesInput,
                  {
                    color: colors.foreground,
                    borderColor: colors.input,
                    backgroundColor: colors.inputBg,
                  },
                ]}
              />
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => setProcessModalVisible(false)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: colors.foreground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmVendorProcessed}
                style={[
                  styles.modalBtn,
                  { backgroundColor: colors.primary, borderColor: colors.primary },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: colors.primaryForeground }]}>
                  Confirm
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <CalendarPickerModal
        visible={processedDatePickerVisible}
        title="Processed Date"
        value={processedDate}
        onSelect={(ymd) => {
          if (ymd) setProcessedDate(ymd);
          setProcessedDatePickerVisible(false);
        }}
        onClose={() => setProcessedDatePickerVisible(false)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 14, fontFamily: "Inter_700Bold" },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  summaryLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  summaryValue: { fontSize: 13, fontFamily: "Inter_700Bold", textAlign: "right", flex: 1 },
  notesBlock: { gap: 4, paddingTop: 4 },
  notesValue: { fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 18 },
  itemBlock: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  itemName: { fontSize: 13, fontFamily: "Inter_700Bold" },
  batchLine: {
    borderTopWidth: 1,
    paddingTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  batchNo: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  batchExp: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  batchQty: { fontSize: 13, fontFamily: "Inter_700Bold" },
  actionsWrap: { gap: 10 },
  secondaryRow: { flexDirection: "row", gap: 10 },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  secondaryBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  pickerBtn: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pickerBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  textInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 12,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  notesInput: {
    minHeight: 64,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlignVertical: "top",
  },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
});
