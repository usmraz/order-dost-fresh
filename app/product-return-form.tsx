import { CalendarPickerModal } from "@/components/CalendarPickerModal";
import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useAppData } from "@/context/AppDataContext";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useProductReturns } from "@/context/ProductReturnsContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction, confirmDiscardChanges } from "@/utils/confirm";
import { ProductReturnItem } from "@/utils/productReturns";
import {
  codesMatch,
  formatStockDate,
  getTodayYMDLocal,
  normalizeStockCode,
  sortBatchesFifoOldestFirst,
  StockBatch,
} from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const RETURN_REASONS = [
  "Expired",
  "Near Expiry",
  "Damaged",
  "Slow Moving",
  "Excess Stock",
  "Other",
];

interface DraftBatchRow {
  id: string;
  batchId: string;
  batchNo: string;
  expiryDate: string | null;
  availableQty: number;
  qtyText: string;
}

interface DraftProductRow {
  id: string;
  productCode: string;
  productName: string;
  batches: DraftBatchRow[];
}

function makeBlankBatchRow(): DraftBatchRow {
  return {
    id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    batchId: "",
    batchNo: "",
    expiryDate: null,
    availableQty: 0,
    qtyText: "",
  };
}

function makeBlankProductRow(): DraftProductRow {
  return {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    productCode: "",
    productName: "",
    batches: [makeBlankBatchRow()],
  };
}

function serializeReturnFormSnapshot(params: {
  returnDate: string;
  productRows: readonly DraftProductRow[];
  referenceAmount: string;
  reason: string;
  notes: string;
}): string {
  return JSON.stringify({
    returnDate: params.returnDate,
    referenceAmount: params.referenceAmount.trim(),
    reason: params.reason.trim(),
    notes: params.notes.trim(),
    items: params.productRows.map((p) => ({
      productCode: p.productCode,
      batches: p.batches.map((b) => ({
        batchId: b.batchId,
        qtyText: b.qtyText.trim(),
      })),
    })),
  });
}

export default function ProductReturnFormScreen() {
  const { returnId } = useLocalSearchParams<{ returnId?: string }>();
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const { batches } = useStock();
  const { records, saveDraft } = useProductReturns();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const editingRecord = useMemo(
    () => (returnId ? records.find((r) => r.id === returnId) : undefined),
    [records, returnId]
  );

  const [returnDate, setReturnDate] = useState<string>(getTodayYMDLocal());
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [productRows, setProductRows] = useState<DraftProductRow[]>([
    makeBlankProductRow(),
  ]);
  const [referenceAmount, setReferenceAmount] = useState("");
  const [reason, setReason] = useState("Expired");
  const [notes, setNotes] = useState("");

  const navigation = useNavigation();
  const allowLeaveRef = useRef(false);
  const initialSnapshotRef = useRef<string | null>(null);
  if (initialSnapshotRef.current === null && !editingRecord) {
    initialSnapshotRef.current = serializeReturnFormSnapshot({
      returnDate,
      productRows,
      referenceAmount,
      reason,
      notes,
    });
  }

  const [productPickerRowId, setProductPickerRowId] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [batchPickerTarget, setBatchPickerTarget] = useState<{
    productRowId: string;
    batchRowId: string;
    productCode: string;
  } | null>(null);

  // Live batch lookup map by id
  const liveBatchById = useMemo(() => {
    const map = new Map<string, StockBatch>();
    for (const b of batches) {
      map.set(b.id, b);
    }
    return map;
  }, [batches]);

  // Hydrate when editing an existing Draft
  useEffect(() => {
    if (!editingRecord) return;
    const nextDate = editingRecord.returnDate || getTodayYMDLocal();
    const nextRefAmount = editingRecord.referenceAmount ?? "";
    const nextReason = editingRecord.reason || "Expired";
    const nextNotes = editingRecord.notes ?? "";
    const nextRows: DraftProductRow[] = editingRecord.items.map((item) => ({
      id: item.id,
      productCode: item.productCode,
      productName: item.productName,
      batches: item.batches.map((b) => {
        const live = liveBatchById.get(b.batchId);
        return {
          id: b.id,
          batchId: b.batchId,
          batchNo: live?.batchNo ?? b.batchNo,
          expiryDate: live ? live.expiryDate : b.expiryDate,
          availableQty: live ? live.quantityRemaining : b.availableQtyAtEdit,
          qtyText: String(b.returnQty),
        };
      }),
    }));
    setReturnDate(nextDate);
    setReferenceAmount(nextRefAmount);
    setReason(nextReason);
    setNotes(nextNotes);
    setProductRows(nextRows);
    initialSnapshotRef.current = serializeReturnFormSnapshot({
      returnDate: nextDate,
      productRows: nextRows,
      referenceAmount: nextRefAmount,
      reason: nextReason,
      notes: nextNotes,
    });
  }, [editingRecord, liveBatchById]);

  const hasUnsavedChanges = useMemo(() => {
    if (editingRecord && editingRecord.status !== "Draft") return false;
    if (initialSnapshotRef.current === null) return false;
    const current = serializeReturnFormSnapshot({
      returnDate,
      productRows,
      referenceAmount,
      reason,
      notes,
    });
    return current !== initialSnapshotRef.current;
  }, [editingRecord, returnDate, productRows, referenceAmount, reason, notes]);

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (e) => {
      if (allowLeaveRef.current || !hasUnsavedChanges) return;
      e.preventDefault();
      confirmDiscardChanges(
        "You have unsaved changes to this product return. Discard changes or continue editing?",
        () => {
          allowLeaveRef.current = true;
          navigation.dispatch(e.data.action);
        },
        "Continue Editing"
      );
    });
    return unsubscribe;
  }, [navigation, hasUnsavedChanges]);

  // Products with active stock > 0
  const stockedProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const map = new Map<
      string,
      { code: string; name: string; totalPacks: number; batchCount: number }
    >();

    for (const b of batches) {
      if (b.quantityRemaining <= 0) continue;
      const key = normalizeStockCode(b.productCode) || b.productCode;
      const master = data.products.find((p) => codesMatch(p.code, b.productCode));
      const name = master?.name ?? b.productName;
      const existing = map.get(key);
      if (existing) {
        existing.totalPacks += b.quantityRemaining;
        existing.batchCount += 1;
      } else {
        map.set(key, {
          code: master?.code ?? b.productCode,
          name,
          totalPacks: b.quantityRemaining,
          batchCount: 1,
        });
      }
    }

    return Array.from(map.values())
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [batches, data.products, productSearch]);

  const pickerBatchesForProduct = useMemo(() => {
    if (!batchPickerTarget) return [];
    const parentRow = productRows.find((r) => r.id === batchPickerTarget.productRowId);
    const usedBatchIds = new Set(
      (parentRow?.batches ?? [])
        .filter((b) => b.id !== batchPickerTarget.batchRowId && b.batchId)
        .map((b) => b.batchId)
    );
    return sortBatchesFifoOldestFirst(
      batches.filter(
        (b) =>
          b.quantityRemaining > 0 &&
          codesMatch(b.productCode, batchPickerTarget.productCode) &&
          !usedBatchIds.has(b.id)
      )
    );
  }, [batchPickerTarget, batches, productRows]);

  const totalReturnPacks = useMemo(() => {
    let total = 0;
    for (const p of productRows) {
      for (const b of p.batches) {
        const qty = parseInt(b.qtyText, 10);
        if (!isNaN(qty) && qty > 0) total += qty;
      }
    }
    return total;
  }, [productRows]);

  if (editingRecord && editingRecord.status !== "Draft") {
    return (
      <ScreenBackground>
        <ScreenHeader title="Edit Return Draft" showBack />
        <View style={styles.lockedWrap}>
          <Feather name="lock" size={38} color={colors.mutedForeground} />
          <Text style={[styles.lockedTitle, { color: colors.foreground }]}>
            Return Cannot Be Edited
          </Text>
          <Text style={[styles.lockedSub, { color: colors.mutedForeground }]}>
            Only Draft returns can be edited. This return is {editingRecord.status}.
          </Text>
        </View>
      </ScreenBackground>
    );
  }

  const handleSelectProduct = (
    rowId: string,
    product: { code: string; name: string }
  ) => {
    Haptics.selectionAsync();
    const productBatches = sortBatchesFifoOldestFirst(
      batches.filter(
        (b) => b.quantityRemaining > 0 && codesMatch(b.productCode, product.code)
      )
    );
    const firstBatch = productBatches[0];

    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          productCode: product.code,
          productName: product.name,
          batches: [
            firstBatch
              ? {
                  id: `b_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  batchId: firstBatch.id,
                  batchNo: firstBatch.batchNo,
                  expiryDate: firstBatch.expiryDate,
                  availableQty: firstBatch.quantityRemaining,
                  qtyText: "",
                }
              : makeBlankBatchRow(),
          ],
        };
      })
    );
    setProductPickerRowId(null);
    setProductSearch("");
  };

  const handleSelectBatch = (
    productRowId: string,
    batchRowId: string,
    batch: StockBatch
  ) => {
    Haptics.selectionAsync();
    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== productRowId) return row;
        return {
          ...row,
          batches: row.batches.map((b) => {
            if (b.id !== batchRowId) return b;
            const currentQty = parseInt(b.qtyText, 10);
            const clampedQty =
              !isNaN(currentQty) && currentQty > batch.quantityRemaining
                ? String(batch.quantityRemaining)
                : b.qtyText;
            return {
              ...b,
              batchId: batch.id,
              batchNo: batch.batchNo,
              expiryDate: batch.expiryDate,
              availableQty: batch.quantityRemaining,
              qtyText: clampedQty,
            };
          }),
        };
      })
    );
    setBatchPickerTarget(null);
  };

  const handleQtyChange = (
    productRowId: string,
    batchRowId: string,
    text: string
  ) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== productRowId) return row;
        return {
          ...row,
          batches: row.batches.map((b) => {
            if (b.id !== batchRowId) return b;
            return { ...b, qtyText: cleaned };
          }),
        };
      })
    );
  };

  const handleAddBatchRow = (productRowId: string) => {
    Haptics.selectionAsync();
    setProductRows((prev) =>
      prev.map((row) =>
        row.id === productRowId
          ? { ...row, batches: [...row.batches, makeBlankBatchRow()] }
          : row
      )
    );
  };

  const handleRemoveBatchRow = (productRowId: string, batchRowId: string) => {
    Haptics.selectionAsync();
    setProductRows((prev) =>
      prev.map((row) => {
        if (row.id !== productRowId || row.batches.length <= 1) return row;
        return {
          ...row,
          batches: row.batches.filter((b) => b.id !== batchRowId),
        };
      })
    );
  };

  const handleAddProductRow = () => {
    Haptics.selectionAsync();
    setProductRows((prev) => [...prev, makeBlankProductRow()]);
  };

  const handleRemoveProductRow = (productRowId: string) => {
    Haptics.selectionAsync();
    if (productRows.length <= 1) return;
    setProductRows((prev) => prev.filter((r) => r.id !== productRowId));
  };

  const handleSaveDraft = () => {
    if (!reason.trim()) {
      confirmAction("Reason Required", "Please select or enter a return reason.", () => {}, "OK");
      return;
    }

    const builtItems: ProductReturnItem[] = [];
    for (let i = 0; i < productRows.length; i++) {
      const pRow = productRows[i];
      if (!pRow.productCode) {
        confirmAction(
          "Select Product",
          `Please select a product for item #${i + 1}.`,
          () => {},
          "OK"
        );
        return;
      }

      const seenBatchIds = new Set<string>();
      const builtBatches: ProductReturnItem["batches"] = [];

      for (let j = 0; j < pRow.batches.length; j++) {
        const bRow = pRow.batches[j];
        if (!bRow.batchId) {
          confirmAction(
            "Select Batch",
            `Please select a stock batch for ${pRow.productName} (Batch #${j + 1}).`,
            () => {},
            "OK"
          );
          return;
        }
        if (seenBatchIds.has(bRow.batchId)) {
          confirmAction(
            "Duplicate Batch",
            `Batch ${bRow.batchNo} is selected more than once for ${pRow.productName}.`,
            () => {},
            "OK"
          );
          return;
        }
        seenBatchIds.add(bRow.batchId);

        const live = liveBatchById.get(bRow.batchId);
        const available = live ? live.quantityRemaining : bRow.availableQty;
        const qty = parseInt(bRow.qtyText, 10);

        if (bRow.qtyText.trim() === "" || isNaN(qty) || qty <= 0) {
          confirmAction(
            "Invalid Quantity",
            `Please enter a valid return quantity (> 0 packs) for ${pRow.productName} · ${bRow.batchNo}.`,
            () => {},
            "OK"
          );
          return;
        }

        if (qty > available) {
          confirmAction(
            "Exceeds Available Stock",
            `${pRow.productName} (${bRow.batchNo}) only has ${available} packs available.`,
            () => {},
            "OK"
          );
          return;
        }

        builtBatches.push({
          id: bRow.id,
          batchId: bRow.batchId,
          batchNo: bRow.batchNo,
          expiryDate: bRow.expiryDate,
          availableQtyAtEdit: available,
          returnQty: qty,
        });
      }

      builtItems.push({
        id: pRow.id,
        productCode: pRow.productCode,
        productName: pRow.productName,
        batches: builtBatches,
      });
    }

    const saved = saveDraft({
      id: editingRecord?.id,
      returnDate,
      items: builtItems,
      referenceAmount,
      reason,
      notes,
    });

    const describeReturn = (items: ProductReturnItem[]) => items
      .map((item) => `${item.productName}: ${item.batches.map((batch) => `${batch.batchNo} (${batch.returnQty} packs)`).join(", ")}`)
      .join("; ");
    recordActivity({
      action: editingRecord ? "Edit Product Return" : "Create Product Return",
      amountText: `${builtItems.reduce((sum, item) => sum + item.batches.reduce((subtotal, batch) => subtotal + batch.returnQty, 0), 0)} packs`,
      targetLabel: saved.referenceNo,
      previousValue: editingRecord ? describeReturn(editingRecord.items) : "No return draft",
      newValue: describeReturn(saved.items),
      revertPayload: { kind: "none" },
      showToast: false,
    });

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    allowLeaveRef.current = true;
    router.replace({
      pathname: "/product-return-detail",
      params: { returnId: saved.id },
    });
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title={editingRecord ? `Edit ${editingRecord.referenceNo}` : "New Product Return"}
        subtitle={`${totalReturnPacks} ${totalReturnPacks === 1 ? "pack" : "packs"} in draft`}
        showBack
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Return Date & Reason */}
        <View
          style={[
            getCardStyle(isDark, 0),
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              Return Date
            </Text>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setDatePickerVisible(true);
              }}
              style={[
                styles.pickerBtn,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
              activeOpacity={0.8}
            >
              <Feather name="calendar" size={15} color={colors.primary} />
              <Text style={[styles.pickerBtnText, { color: colors.foreground }]}>
                {formatStockDate(returnDate)}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              Return Reason
            </Text>
            <View style={styles.chipRow}>
              {RETURN_REASONS.map((r) => {
                const active = reason === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setReason(r);
                    }}
                    style={[
                      styles.reasonChip,
                      {
                        backgroundColor: active ? colors.primary : colors.pillBg,
                        borderColor: active ? colors.primary : colors.divider,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.reasonChipText,
                        { color: active ? colors.primaryForeground : colors.pillText },
                      ]}
                    >
                      {r}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>

        {/* Product & Batch Entries */}
        {productRows.map((pRow, pIndex) => (
          <View
            key={pRow.id}
            style={[
              getCardStyle(isDark, 0),
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                Product #{pIndex + 1}
              </Text>
              {productRows.length > 1 && (
                <TouchableOpacity
                  onPress={() => handleRemoveProductRow(pRow.id)}
                  style={[
                    styles.removeTextBtn,
                    { backgroundColor: `${colors.destructive}14` },
                  ]}
                >
                  <Feather name="trash-2" size={13} color={colors.destructive} />
                  <Text style={[styles.removeText, { color: colors.destructive }]}>
                    Remove
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setProductSearch("");
                setProductPickerRowId(pRow.id);
              }}
              style={[
                styles.pickerBtn,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
              activeOpacity={0.8}
            >
              <Feather name="package" size={15} color={colors.primary} />
              <Text
                style={[
                  styles.pickerBtnText,
                  {
                    color: pRow.productCode
                      ? colors.foreground
                      : colors.mutedForeground,
                  },
                ]}
                numberOfLines={1}
              >
                {pRow.productCode
                  ? `${pRow.productName} (#${pRow.productCode})`
                  : "Select Product..."}
              </Text>
              <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>

            {pRow.productCode ? (
              <View style={styles.batchesWrap}>
                {pRow.batches.map((bRow, bIndex) => {
                  const live = bRow.batchId ? liveBatchById.get(bRow.batchId) : undefined;
                  const available = live ? live.quantityRemaining : bRow.availableQty;
                  const qtyNum = parseInt(bRow.qtyText, 10);
                  const exceeds = !isNaN(qtyNum) && qtyNum > available;

                  return (
                    <View
                      key={bRow.id}
                      style={[
                        styles.batchBox,
                        {
                          backgroundColor: colors.background,
                          borderColor: exceeds ? colors.destructive : colors.border,
                        },
                      ]}
                    >
                      <View style={styles.batchTopRow}>
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.selectionAsync();
                            setBatchPickerTarget({
                              productRowId: pRow.id,
                              batchRowId: bRow.id,
                              productCode: pRow.productCode,
                            });
                          }}
                          style={[
                            styles.batchPickerBtn,
                            {
                              backgroundColor: colors.inputBg,
                              borderColor: colors.input,
                            },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Text
                            style={[
                              styles.batchPickerText,
                              {
                                color: bRow.batchId
                                  ? colors.foreground
                                  : colors.mutedForeground,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {bRow.batchId
                              ? `${bRow.batchNo}${
                                  bRow.expiryDate
                                    ? ` · Exp ${formatStockDate(bRow.expiryDate)}`
                                    : ""
                                }`
                              : `Select Batch #${bIndex + 1}...`}
                          </Text>
                          <Feather
                            name="chevron-down"
                            size={14}
                            color={colors.mutedForeground}
                          />
                        </TouchableOpacity>

                        {pRow.batches.length > 1 && (
                          <TouchableOpacity
                            onPress={() => handleRemoveBatchRow(pRow.id, bRow.id)}
                            style={[
                              styles.smallIconBtn,
                              {
                                backgroundColor: colors.secondary,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Feather name="x" size={14} color={colors.mutedForeground} />
                          </TouchableOpacity>
                        )}
                      </View>

                      {bRow.batchId ? (
                        <View style={styles.batchQtyRow}>
                          <Text
                            style={[
                              styles.availableLabel,
                              { color: colors.mutedForeground },
                            ]}
                          >
                            Available:{" "}
                            <Text
                              style={{
                                color: colors.foreground,
                                fontFamily: "Inter_700Bold",
                              }}
                            >
                              {available} {available === 1 ? "pack" : "packs"}
                            </Text>
                          </Text>

                          <View style={styles.qtyInputWrap}>
                            <Text
                              style={[
                                styles.qtyPrefix,
                                { color: colors.mutedForeground },
                              ]}
                            >
                              Return:
                            </Text>
                            <TextInput
                              value={bRow.qtyText}
                              onChangeText={(txt) =>
                                handleQtyChange(pRow.id, bRow.id, txt)
                              }
                              placeholder="0"
                              placeholderTextColor={colors.mutedForeground}
                              keyboardType="numeric"
                              selectTextOnFocus
                              style={[
                                styles.qtyInput,
                                {
                                  color: colors.foreground,
                                  borderColor: exceeds
                                    ? colors.destructive
                                    : colors.input,
                                  backgroundColor: colors.inputBg,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      ) : null}

                      {exceeds && (
                        <Text style={[styles.errorHint, { color: colors.destructive }]}>
                          Cannot exceed {available} available packs
                        </Text>
                      )}
                    </View>
                  );
                })}

                <TouchableOpacity
                  onPress={() => handleAddBatchRow(pRow.id)}
                  style={[
                    styles.addBatchBtn,
                    { backgroundColor: colors.pillBg, borderColor: colors.divider },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="plus" size={14} color={colors.pillText} />
                  <Text style={[styles.addBatchText, { color: colors.pillText }]}>
                    Add Another Batch
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ))}

        <TouchableOpacity
          onPress={handleAddProductRow}
          style={[
            styles.addProductBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          activeOpacity={0.8}
        >
          <Feather name="plus-circle" size={16} color={colors.primary} />
          <Text style={[styles.addProductText, { color: colors.primary }]}>
            Add Another Product
          </Text>
        </TouchableOpacity>

        {/* Optional Reference Amount & Notes */}
        <View
          style={[
            getCardStyle(isDark, 0),
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              Reference Amount (Optional · Informational Only)
            </Text>
            <TextInput
              value={referenceAmount}
              onChangeText={setReferenceAmount}
              placeholder="e.g. 12,500"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="numeric"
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
              Notes (Optional)
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Any remarks or carton details..."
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
        </View>

        <PrimaryCtaButton
          label={editingRecord ? "Update Draft" : "Save Draft"}
          iconName="save"
          onPress={handleSaveDraft}
        />
      </ScrollView>

      {/* Return Date Picker */}
      <CalendarPickerModal
        visible={datePickerVisible}
        title="Return Date"
        value={returnDate}
        onSelect={(ymd) => {
          if (ymd) setReturnDate(ymd);
          setDatePickerVisible(false);
        }}
        onClose={() => setDatePickerVisible(false)}
      />

      {/* Product Picker Modal */}
      <Modal
        visible={productPickerRowId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setProductPickerRowId(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setProductPickerRowId(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Product (In Stock)
            </Text>
            <TextInput
              value={productSearch}
              onChangeText={setProductSearch}
              placeholder="Search product name or code..."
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
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {stockedProducts.length === 0 ? (
                <Text style={[styles.modalEmpty, { color: colors.mutedForeground }]}>
                  No active stock found.
                </Text>
              ) : (
                stockedProducts.map((p) => (
                  <TouchableOpacity
                    key={p.code}
                    onPress={() =>
                      productPickerRowId && handleSelectProduct(productPickerRowId, p)
                    }
                    style={[
                      styles.modalOption,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modalOptionTitle, { color: colors.foreground }]}>
                        {p.name}
                      </Text>
                      <Text style={[styles.modalOptionSub, { color: colors.mutedForeground }]}>
                        #{p.code} · {p.batchCount}{" "}
                        {p.batchCount === 1 ? "batch" : "batches"}
                      </Text>
                    </View>
                    <Text style={[styles.modalOptionQty, { color: colors.primary }]}>
                      {p.totalPacks} packs
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <TouchableOpacity
              onPress={() => setProductPickerRowId(null)}
              style={[
                styles.modalCancelBtn,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalCancelText, { color: colors.foreground }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Batch Picker Modal */}
      <Modal
        visible={batchPickerTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setBatchPickerTarget(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setBatchPickerTarget(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Stock Batch
            </Text>
            <ScrollView style={styles.modalList} showsVerticalScrollIndicator={false}>
              {pickerBatchesForProduct.length === 0 ? (
                <Text style={[styles.modalEmpty, { color: colors.mutedForeground }]}>
                  No more available batches for this product.
                </Text>
              ) : (
                pickerBatchesForProduct.map((b) => (
                  <TouchableOpacity
                    key={b.id}
                    onPress={() =>
                      batchPickerTarget &&
                      handleSelectBatch(
                        batchPickerTarget.productRowId,
                        batchPickerTarget.batchRowId,
                        b
                      )
                    }
                    style={[
                      styles.modalOption,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modalOptionTitle, { color: colors.foreground }]}>
                        {b.batchNo}
                      </Text>
                      <Text style={[styles.modalOptionSub, { color: colors.mutedForeground }]}>
                        Exp: {formatStockDate(b.expiryDate)}
                      </Text>
                    </View>
                    <Text style={[styles.modalOptionQty, { color: colors.primary }]}>
                      {b.quantityRemaining} packs
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
            <TouchableOpacity
              onPress={() => setBatchPickerTarget(null)}
              style={[
                styles.modalCancelBtn,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.modalCancelText, { color: colors.foreground }]}>
                Cancel
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 12 },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  pickerBtn: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pickerBtnText: { flex: 1, fontSize: 13, fontFamily: "Inter_600SemiBold" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reasonChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 100,
    borderWidth: 1,
  },
  reasonChipText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: { fontSize: 14, fontFamily: "Inter_700Bold" },
  removeTextBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  removeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  batchesWrap: { gap: 8 },
  batchBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  batchTopRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  batchPickerBtn: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  batchPickerText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  smallIconBtn: {
    width: 34,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  batchQtyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  availableLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  qtyInputWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  qtyPrefix: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  qtyInput: {
    width: 68,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 8,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  errorHint: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  addBatchBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  addBatchText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  addProductBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  addProductText: { fontSize: 13, fontFamily: "Inter_700Bold" },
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
    minHeight: 70,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlignVertical: "top",
  },
  lockedWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  lockedTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  lockedSub: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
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
    maxHeight: "78%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  modalList: { maxHeight: 300 },
  modalEmpty: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    paddingVertical: 20,
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  modalOptionTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  modalOptionSub: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  modalOptionQty: { fontSize: 13, fontFamily: "Inter_700Bold" },
  modalCancelBtn: {
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
