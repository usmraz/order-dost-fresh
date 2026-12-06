import { CalendarPickerModal } from "@/components/CalendarPickerModal";
import { ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useAppData } from "@/context/AppDataContext";
import { useProductReturns } from "@/context/ProductReturnsContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { getReturnStatusCounts } from "@/utils/productReturns";
import { buildScopedStockSnapshot } from "@/utils/activityLog";
import { SortToggleButton } from "@/components/SortToggleButton";
import { Text, TextInput } from "@/components/ScaledText";
import { exportCompactStockA4Pdf, exportDetailedStockA4Pdf } from "@/utils/activeStockPdf";
import { confirmAction } from "@/utils/confirm";
import {
  sortByDate,
  sortStockBatches,
  StockSortBy,
  useSortOrder,
  useStockSort,
} from "@/utils/sortPreferences";
import {
  formatStockDate,
  getExpiryStatusInfo,
  normalizeStockCode,
  StockBatch,
} from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { Href, router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type StockTab = "active" | "history" | "audit";

export default function StockScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const {
    batches,
    adjustments,
    nextBatchSequence,
    updateBatchDetails,
    reallocateBatch,
  } = useStock();
  const { records: returnRecords } = useProductReturns();
  const returnCounts = useMemo(
    () => getReturnStatusCounts(returnRecords),
    [returnRecords]
  );
  const { recordActivity } = useActivityLog();
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const scrollBottomPad =
    Math.max(tabBarHeight, 66) + Math.max(Platform.OS === "web" ? 16 : insets.bottom, 16) + 24;

  const params = useLocalSearchParams<{ batch?: string }>();
  const [search, setSearch] = useState("");
  const [selectedTab, setSelectedTab] = useState<StockTab>("active");

  useEffect(() => {
    if (typeof params.batch === "string") {
      setSelectedTab("active");
      setSearch(params.batch.trim());
    }
  }, [params.batch]);
  const { sortBy: stockSortBy, sortDir: stockSortDir, cycleSortBy, toggleSortDir } =
    useStockSort();
  const [auditSortOrder, toggleAuditSortOrder] = useSortOrder("stock_audit", "desc");
  const [editingBatch, setEditingBatch] = useState<StockBatch | null>(null);
  const [editBatchRows, setEditBatchRows] = useState<
    { id: string; batchNoText: string; expiryDate: string | null; qtyText: string }[]
  >([]);
  const [expiryPickerBatchRowId, setExpiryPickerBatchRowId] = useState<string | null>(
    null
  );
  const [editBatchError, setEditBatchError] = useState<string>("");
  const [printingStock, setPrintingStock] = useState(false);
  const [expandedProducts, setExpandedProducts] = useState<Record<string, boolean>>({});

  const productNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of data.products) {
      map.set(normalizeStockCode(p.code), p.name);
    }
    return map;
  }, [data.products]);

  const totalUnitsInStock = useMemo(
    () => batches.reduce((sum, b) => sum + b.quantityRemaining, 0),
    [batches]
  );

  const activeBatchCount = useMemo(
    () => batches.filter((b) => b.quantityRemaining > 0).length,
    [batches]
  );

  const stockTableRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const relevantBatches =
      selectedTab === "active"
        ? batches.filter((b) => b.quantityRemaining > 0)
        : batches;

    const normalizedNameMap = new Map<string, string>();
    const filtered = relevantBatches.filter((b) => {
      const key = normalizeStockCode(b.productCode) || b.productCode;
      const resolvedName = productNameByCode.get(key) ?? b.productName;
      normalizedNameMap.set(b.productCode, resolvedName);
      if (!q) return true;
      return (
        resolvedName.toLowerCase().includes(q) ||
        b.productName.toLowerCase().includes(q) ||
        b.productCode.toLowerCase().includes(q) ||
        b.batchNo.toLowerCase().includes(q)
      );
    });

    return sortStockBatches(
      filtered,
      normalizedNameMap,
      stockSortBy,
      stockSortDir
    ).map((batch) => ({
      batch,
      displayName:
        normalizedNameMap.get(batch.productCode) ?? batch.productName,
      displayQtyPacks: batch.quantityRemaining,
    }));
  }, [
    batches,
    search,
    selectedTab,
    productNameByCode,
    stockSortBy,
    stockSortDir,
  ]);

  const groupedStockRows = useMemo(() => {
    const groups = new Map<string, {
      key: string;
      displayName: string;
      productCode: string;
      batches: typeof stockTableRows;
      totalQtyPacks: number;
      latestExpiry: string | null;
    }>();
    for (const row of stockTableRows) {
      const key = normalizeStockCode(row.batch.productCode) || row.batch.productCode;
      const existing = groups.get(key);
      if (existing) {
        existing.batches.push(row);
        existing.totalQtyPacks += row.displayQtyPacks;
        if (row.batch.expiryDate && (!existing.latestExpiry || row.batch.expiryDate > existing.latestExpiry)) {
          existing.latestExpiry = row.batch.expiryDate;
        }
      } else {
        groups.set(key, {
          key,
          displayName: row.displayName,
          productCode: row.batch.productCode,
          batches: [row],
          totalQtyPacks: row.displayQtyPacks,
          latestExpiry: row.batch.expiryDate,
        });
      }
    }
    return Array.from(groups.values());
  }, [stockTableRows]);

  const filteredAdjustments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matching = adjustments.filter((adj) => {
      if (!q) return true;
      const pName = (
        productNameByCode.get(normalizeStockCode(adj.productCode)) ?? ""
      ).toLowerCase();
      return (
        adj.productCode.toLowerCase().includes(q) ||
        adj.batchNo.toLowerCase().includes(q) ||
        pName.includes(q) ||
        adj.reason.toLowerCase().includes(q)
      );
    });
    return sortByDate(matching, (adj) => adj.date, auditSortOrder);
  }, [adjustments, search, productNameByCode, auditSortOrder]);

  const handleOpenEditExpiry = (batch: StockBatch) => {
    Haptics.selectionAsync();
    setEditingBatch(batch);
    setEditBatchRows([
      {
        id: batch.id,
        batchNoText: batch.batchNo,
        expiryDate: batch.expiryDate,
        qtyText: String(batch.quantityRemaining),
      },
    ]);
    setExpiryPickerBatchRowId(null);
    setEditBatchError("");
  };

  const hasUnsavedBatchEdits = useMemo(() => {
    if (!editingBatch) return false;
    if (editBatchRows.length !== 1) return true;
    const row0 = editBatchRows[0];
    if (!row0) return false;
    const trimmedBatch = row0.batchNoText.trim();
    const nextBatch = trimmedBatch !== "" ? trimmedBatch : editingBatch.batchNo;
    const nextExpiry =
      row0.expiryDate && row0.expiryDate.trim() !== ""
        ? row0.expiryDate.trim()
        : null;
    const prevExpiry =
      editingBatch.expiryDate && editingBatch.expiryDate.trim() !== ""
        ? editingBatch.expiryDate.trim()
        : null;
    const qtyVal = parseInt(row0.qtyText, 10);
    return (
      nextBatch !== editingBatch.batchNo ||
      nextExpiry !== prevExpiry ||
      qtyVal !== editingBatch.quantityRemaining
    );
  }, [editingBatch, editBatchRows]);

  const handleCloseEditBatch = useCallback(() => {
    if (!editingBatch) return;
    if (!hasUnsavedBatchEdits) {
      setEditingBatch(null);
      setEditBatchError("");
      return;
    }
    confirmAction(
      "Discard Changes?",
      "You have unsaved changes to this batch. Discard changes or continue editing?",
      () => {
        setEditingBatch(null);
        setEditBatchError("");
      },
      "Discard"
    );
  }, [editingBatch, hasUnsavedBatchEdits]);

  const handleAddEditBatchRow = () => {
    Haptics.selectionAsync();
    setEditBatchError("");
    setEditBatchRows((prev) => [
      ...prev,
      {
        id: `new_${Date.now()}_${prev.length + 1}`,
        batchNoText: "",
        expiryDate: null,
        qtyText: "",
      },
    ]);
  };

  const handleRemoveEditBatchRow = (rowId: string) => {
    const target = editBatchRows.find((r) => r.id === rowId);
    if (!target || editBatchRows.length <= 1) return;
    const qty = parseInt(target.qtyText, 10) || 0;
    if (qty > 0) {
      setEditBatchError(
        "Reassign or clear this batch's packs (set Packs to 0) before removing it."
      );
      return;
    }
    Haptics.selectionAsync();
    setEditBatchError("");
    setEditBatchRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const totalAllocatedPacks = useMemo(() => {
    let sum = 0;
    for (const r of editBatchRows) {
      const parsed = parseInt(r.qtyText, 10);
      if (!isNaN(parsed) && parsed > 0) sum += parsed;
    }
    return sum;
  }, [editBatchRows]);

  const handleSaveBatchEdits = () => {
    if (!editingBatch) return;
    const targetBatch = editingBatch;

    for (let i = 0; i < editBatchRows.length; i++) {
      const qty = parseInt(editBatchRows[i].qtyText, 10);
      if (editBatchRows[i].qtyText.trim() === "" || isNaN(qty) || qty <= 0) {
        setEditBatchError(
          `Batch #${i + 1} must have a quantity greater than 0 packs.`
        );
        return;
      }
    }

    if (totalAllocatedPacks !== targetBatch.quantityRemaining) {
      setEditBatchError(
        `Allocated total (${totalAllocatedPacks} packs) must equal existing stock (${targetBatch.quantityRemaining} packs).`
      );
      return;
    }

    const row0 = editBatchRows[0];
    const nextBatchLabel = row0.batchNoText.trim() || targetBatch.batchNo;
    const nextExpiryLabel =
      row0.expiryDate && row0.expiryDate.trim() !== ""
        ? formatStockDate(row0.expiryDate.trim())
        : "Not Entered";
    const prevExpiryLabel = targetBatch.expiryDate
      ? formatStockDate(targetBatch.expiryDate)
      : "Not Entered";

    const confirmMessage =
      editBatchRows.length === 1
        ? `Update batch/expiry for ${targetBatch.productName} (${targetBatch.quantityRemaining} packs, Batch ${nextBatchLabel})?`
        : `Split ${targetBatch.productName} (${targetBatch.quantityRemaining} packs) across ${editBatchRows.length} batches? Total stock remains ${targetBatch.quantityRemaining} packs.`;

    confirmAction(
      "Confirm Stock Update",
      confirmMessage,
      () => {
        const revertPayload = buildScopedStockSnapshot(
          [targetBatch.productCode],
          batches,
          adjustments,
          nextBatchSequence
        );

        if (editBatchRows.length === 1) {
          updateBatchDetails(targetBatch.id, row0.batchNoText, row0.expiryDate);
        } else {
          const err = reallocateBatch({
            sourceBatchId: targetBatch.id,
            entries: editBatchRows.map((r) => ({
              batchNoInput: r.batchNoText,
              expiryDate: r.expiryDate,
              quantity: parseInt(r.qtyText, 10),
            })),
          });
          if (err) {
            setEditBatchError(err);
            return;
          }
        }

        const newSummary =
          editBatchRows.length === 1
            ? `${nextBatchLabel} · Exp: ${nextExpiryLabel}`
            : editBatchRows
                .map((r, idx) => `${r.batchNoText.trim() || `Batch ${idx + 1}`} (${r.qtyText})`)
                .join(", ");

        recordActivity({
          action: "Update Stock",
          amountText: `${targetBatch.quantityRemaining} packs`,
          targetLabel: targetBatch.productName,
          previousValue: `${targetBatch.batchNo} (${targetBatch.quantityRemaining}) · Exp: ${prevExpiryLabel}`,
          newValue: newSummary,
          revertPayload,
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setEditingBatch(null);
        setEditBatchError("");
      },
      "Confirm"
    );
  };

  const handlePrintActiveStock = async () => {
    if (printingStock) return;
    const rowsForPrint = groupedStockRows.map((group) => ({
      productName: group.displayName,
      qty: group.totalQtyPacks,
      expiryLabel: group.latestExpiry ? formatStockDate(group.latestExpiry) : "Not Entered",
    }));
    if (rowsForPrint.length === 0) {
      confirmAction("Active Stock Empty", "There are no active stock items to print.", () => {}, "OK");
      return;
    }
    try {
      setPrintingStock(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await exportCompactStockA4Pdf(rowsForPrint, new Date());
    } catch {
      confirmAction("Print Failed", "Could not generate the compact Active Stock PDF. Please try again.", () => {}, "OK");
    } finally {
      setPrintingStock(false);
    }
  };

  const handlePrintDetailedStock = async () => {
    if (printingStock) return;
    const rowsForPrint = groupedStockRows.map((group) => ({
      productName: group.displayName,
      totalQty: group.totalQtyPacks,
      batches: group.batches.map(({ batch, displayQtyPacks }) => ({
        batchNo: batch.batchNo,
        qty: displayQtyPacks,
        expiryLabel: batch.expiryDate ? formatStockDate(batch.expiryDate) : "Not Entered",
      })),
    }));
    if (rowsForPrint.length === 0) {
      confirmAction("Active Stock Empty", "There are no active stock items to print.", () => {}, "OK");
      return;
    }
    try {
      setPrintingStock(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await exportDetailedStockA4Pdf(rowsForPrint, new Date());
    } catch {
      confirmAction("Print Failed", "Could not generate the Stock with Batch PDF. Please try again.", () => {}, "OK");
    } finally {
      setPrintingStock(false);
    }
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Stock Management"
        subtitle={`${totalUnitsInStock} packs in stock · ${activeBatchCount} active ${
          activeBatchCount === 1 ? "batch" : "batches"
        }`}
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: scrollBottomPad },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 3 Stock Out Actions */}
        <View style={styles.actionsRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/stock-sales" as Href);
            }}
            style={({ pressed }) => [
              getPrimaryCtaStyle(pressed, 56, isDark),
              {
                flex: 1,
                height: undefined,
                minHeight: 56,
                paddingHorizontal: 6,
                paddingVertical: 8,
                gap: 4,
              },
            ]}
          >
            <Feather name="shopping-bag" size={14} color={colors.primaryCtaText} />
            <Text
              style={[styles.actionBtnText, { color: colors.primaryCtaText }]}
              numberOfLines={2}
            >
              Sales Entry
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/stock-manual" as Href);
            }}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.pillBg,
                borderColor: colors.divider,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}
          >
            <Feather name="edit-3" size={14} color={colors.pillText} />
            <Text
              style={[styles.actionBtnText, { color: colors.pillText }]}
              numberOfLines={2}
            >
              Manual Update
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/stock-photo" as Href);
            }}
            style={({ pressed }) => [
              styles.actionBtn,
              {
                backgroundColor: colors.accent,
                borderColor: colors.accent,
                transform: [{ scale: pressed ? 0.96 : 1 }],
              },
            ]}
          >
            <Feather name="camera" size={14} color={colors.accentForeground} />
            <Text
              style={[styles.actionBtnText, { color: colors.accentForeground }]}
              numberOfLines={2}
            >
              Photo Sheet
            </Text>
          </Pressable>
        </View>

        {/* Product Returns Entry */}
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/product-returns" as Href);
          }}
          style={({ pressed }) => [
            getCardStyle(isDark, 0),
            {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 14,
              paddingVertical: 11,
              borderRadius: 12,
              borderWidth: 1,
              backgroundColor: colors.card,
              borderColor: colors.border,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
            <Feather name="corner-up-left" size={16} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  fontSize: 13,
                  fontFamily: "Inter_700Bold",
                  color: colors.foreground,
                }}
              >
                Product Returns
              </Text>
              <Text
                style={{
                  fontSize: 11,
                  fontFamily: "Inter_500Medium",
                  color: colors.mutedForeground,
                }}
              >
                {returnCounts.dispatched > 0
                  ? `${returnCounts.dispatched} awaiting credit · ${returnCounts.draft} draft`
                  : `${returnCounts.total} ${returnCounts.total === 1 ? "return" : "returns"}`}
              </Text>
            </View>
          </View>
          <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
        </Pressable>

        {/* Search Input */}
        <View
          style={[
            getCardStyle(isDark, 0),
            styles.searchBox,
            { backgroundColor: colors.inputBg, borderColor: colors.input },
          ]}
        >
          <Feather name="search" size={16} color={colors.mutedForeground} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search product, code or batch..."
            placeholderTextColor={colors.mutedForeground}
            numberOfLines={1}
            multiline={false}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x-circle" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        {/* View Tabs */}
        <View style={styles.tabRow}>
          {(
            [
              { key: "active", label: "Active Stock" },
              { key: "history", label: `All Batches (${batches.length})` },
              { key: "audit", label: `Audit Log (${adjustments.length})` },
            ] as { key: StockTab; label: string }[]
          ).map((tab) => {
            const active = selectedTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => {
                  Haptics.selectionAsync();
                  setSelectedTab(tab.key);
                }}
                style={[
                  styles.tabPill,
                  {
                    backgroundColor: active ? colors.primary : colors.pillBg,
                    borderColor: active ? colors.primary : colors.divider,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? colors.primaryForeground : colors.pillText },
                  ]}
                  numberOfLines={2}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Batches List (4-Column Report Table) */}
        {selectedTab !== "audit" && (() => {
          const sortFieldLabels: Record<StockSortBy, string> = {
            expiry: "By: Expiry",
            product: "By: Product",
            quantity: "By: Qty",
          };
          const sortDirLabel =
            stockSortBy === "expiry"
              ? stockSortDir === "desc"
                ? "Latest"
                : "Oldest"
              : stockSortBy === "product"
                ? stockSortDir === "desc"
                  ? "Z–A"
                  : "A–Z"
                : stockSortDir === "desc"
                  ? "High–Low"
                  : "Low–High";
          const headerTint = colors.surfaceInner;
          const headerTextColor = isDark ? colors.titleText : colors.primaryText;
          const pillBg = colors.pillBg;
          const pillText = isDark ? colors.amberText : colors.pillText;
          const pillBorder = colors.border;

          return (
            <View style={{ gap: 10 }}>
              {selectedTab === "active" && (
                <>
                  <Pressable
                    onPress={handlePrintActiveStock}
                    disabled={printingStock}
                    style={({ pressed }) => [getPrimaryCtaStyle(pressed, 50, isDark), { opacity: printingStock ? 0.7 : 1 }]}
                  >
                    {printingStock ? <ActivityIndicator size="small" color={colors.primaryCtaText} /> : <Feather name="printer" size={16} color={colors.primaryCtaText} />}
                    <Text style={[styles.printBtnText, { color: colors.primaryCtaText }]}>{printingStock ? "Preparing A4 PDF..." : "Print Active Stock"}</Text>
                  </Pressable>
                  <Pressable
                    onPress={handlePrintDetailedStock}
                    disabled={printingStock}
                    style={({ pressed }) => [
                      styles.actionBtn,
                      { minHeight: 46, backgroundColor: colors.pillBg, borderColor: colors.divider, opacity: printingStock ? 0.7 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
                    ]}
                  >
                    <Feather name="file-text" size={15} color={colors.pillText} />
                    <Text style={[styles.actionBtnText, { color: colors.pillText }]}>Print Stock with Batch</Text>
                  </Pressable>
                </>
              )}

              <View style={[getCardStyle(isDark, 0), styles.tableCard]}>
                <View style={styles.tableTopToolbar}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.tableTitle, { color: colors.titleText }]}>
                      {selectedTab === "active" ? "Active Stock" : "All Batches"} (
                      {groupedStockRows.length})
                    </Text>
                    <Text style={[styles.tableHint, { color: colors.mutedForeground }]}>
                      Tap row to edit batch or expiry
                    </Text>
                  </View>

                  <View style={styles.sortControlsWrap}>
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        cycleSortBy();
                      }}
                      style={({ pressed }) => [
                        styles.sortFieldPill,
                        {
                          backgroundColor: pillBg,
                          borderColor: pillBorder,
                          transform: [{ scale: pressed ? 0.98 : 1 }],
                        },
                      ]}
                    >
                      <Text style={[styles.sortFieldPillText, { color: pillText }]}>
                        {sortFieldLabels[stockSortBy]}
                      </Text>
                    </Pressable>
                    <SortToggleButton
                      sortOrder={stockSortDir}
                      onToggle={toggleSortDir}
                      labelOverride={sortDirLabel}
                    />
                  </View>
                </View>

                {stockTableRows.length === 0 ? (
                  <View style={styles.tableEmptyWrap}>
                    <Feather name="box" size={34} color={colors.mutedForeground} />
                    <Text style={[styles.emptyTitle, { color: colors.titleText }]}>
                      {batches.length === 0 ? "No Stock Batches Yet" : "No Matching Batches"}
                    </Text>
                    <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                      {batches.length === 0
                        ? "Mark products received in Delivery Check to auto-create stock batches."
                        : "Try clearing the search filter or switching to All Batches."}
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={true}
                    nestedScrollEnabled={true}
                  >
                    <View>
                      <View
                        style={[
                          styles.tableHeaderRow,
                          { backgroundColor: headerTint, borderBottomColor: colors.divider },
                        ]}
                      >
                        <View style={styles.colProductName}>
                          <Text style={[styles.thText, { color: headerTextColor }]}>
                            Product Name
                          </Text>
                        </View>
                        <View style={styles.colQty}>
                          <Text
                            style={[
                              styles.thText,
                              styles.centerAlign,
                              { color: headerTextColor },
                            ]}
                          >
                            Qty (Packs)
                          </Text>
                        </View>
                        <View style={styles.colExpiry}>
                          <Text
                            style={[
                              styles.thText,
                              styles.centerAlign,
                              { color: headerTextColor },
                            ]}
                          >
                            Expiry
                          </Text>
                        </View>
                        <View style={styles.colBatch}>
                          <Text style={[styles.thText, styles.centerAlign, { color: headerTextColor }]}>
                            Batches
                          </Text>
                        </View>
                      </View>

                      {groupedStockRows.map((group, idx) => {
                        const isExpanded = !!expandedProducts[group.key];
                        const latestExpiryLabel = group.latestExpiry
                          ? formatStockDate(group.latestExpiry)
                          : "Not Entered";
                        const summaryLabel = group.batches.length === 1
                          ? group.batches[0].batch.batchNo
                          : `${group.batches.length} batches`;
                        return (
                          <View key={group.key}>
                            <TouchableOpacity
                              onPress={() => {
                                if (group.batches.length === 1) {
                                  handleOpenEditExpiry(group.batches[0].batch);
                                  return;
                                }
                                setExpandedProducts((current) => ({
                                  ...current,
                                  [group.key]: !current[group.key],
                                }));
                              }}
                              style={[
                                styles.tableDataRow,
                                { borderBottomWidth: 1, borderBottomColor: colors.divider },
                                idx % 2 === 1 && { backgroundColor: isDark ? "rgba(255,255,255,0.02)" : "rgba(255,241,229,0.35)" },
                              ]}
                              activeOpacity={0.75}
                            >
                              <View style={styles.colProductName}>
                                <Text style={[styles.tdProductText, { color: colors.foreground }]}>{group.displayName}</Text>
                                {group.batches.length > 1 && (
                                  <Text style={{ color: colors.mutedForeground, fontSize: 10, marginTop: 2 }}>
                                    {isExpanded ? "Tap to collapse" : "Tap to view batches"}
                                  </Text>
                                )}
                              </View>
                              <View style={styles.colQty}>
                                <Text style={[styles.tdQtyText, styles.centerAlign, { color: colors.success }]}>
                                  {group.totalQtyPacks}
                                </Text>
                              </View>
                              <View style={styles.colExpiry}>
                                <Text style={[styles.tdCellText, styles.centerAlign, { color: group.latestExpiry ? getExpiryStatusInfo(group.latestExpiry).color : colors.mutedForeground }]}>
                                  {latestExpiryLabel}
                                </Text>
                              </View>
                              <View style={styles.colBatch}>
                                <Text style={[styles.tdBatchText, styles.centerAlign, { color: colors.primaryText }]}>
                                  {summaryLabel}
                                </Text>
                                {group.batches.length > 1 && (
                                  <Feather name={isExpanded ? "chevron-up" : "chevron-down"} size={13} color={colors.mutedForeground} />
                                )}
                              </View>
                            </TouchableOpacity>
                            {isExpanded && group.batches.map(({ batch, displayQtyPacks }) => {
                              const expiryInfo = getExpiryStatusInfo(batch.expiryDate);
                              return (
                                <TouchableOpacity
                                  key={batch.id}
                                  onPress={() => handleOpenEditExpiry(batch)}
                                  style={[styles.tableDataRow, { backgroundColor: isDark ? "rgba(255,255,255,0.035)" : colors.surfaceInner, borderBottomWidth: 1, borderBottomColor: colors.divider, paddingLeft: 14 }]}
                                  activeOpacity={0.75}
                                >
                                  <View style={styles.colProductName}>
                                    <Text style={[styles.tdProductText, { color: colors.foreground, fontSize: 11 }]}>{batch.batchNo}</Text>
                                  </View>
                                  <View style={styles.colQty}>
                                    <Text style={[styles.tdQtyText, styles.centerAlign, { color: colors.success }]}>{displayQtyPacks}</Text>
                                  </View>
                                  <View style={styles.colExpiry}>
                                    <Text style={[styles.tdCellText, styles.centerAlign, { color: batch.expiryDate ? expiryInfo.color : colors.mutedForeground }]}>
                                      {batch.expiryDate ? formatStockDate(batch.expiryDate) : "Not Entered"}
                                    </Text>
                                  </View>
                                  <View style={styles.colBatch}>
                                    <Text style={[styles.tdBatchText, styles.centerAlign, { color: colors.primaryText }]}>{batch.batchNo}</Text>
                                  </View>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                )}
              </View>
            </View>
          );
        })()}

        {/* Audit Log Tab */}
        {selectedTab === "audit" && (
          <>
            {filteredAdjustments.length > 0 && (
              <View style={styles.auditToolbarRow}>
                <Text style={[styles.tableHint, { color: colors.mutedForeground }]}>
                  {filteredAdjustments.length}{" "}
                  {filteredAdjustments.length === 1 ? "entry" : "entries"}
                </Text>
                <SortToggleButton
                  sortOrder={auditSortOrder}
                  onToggle={toggleAuditSortOrder}
                />
              </View>
            )}
            {filteredAdjustments.length === 0 ? (
              <View style={[getCardStyle(isDark, 28), styles.emptyCard]}>
                <Feather name="clipboard" size={34} color={colors.mutedForeground} />
                <Text style={[styles.emptyTitle, { color: colors.titleText }]}>
                  No Stock Adjustments Yet
                </Text>
                <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                  Sales Entries, Manual Updates, and Photo Sheet updates appear here.
                </Text>
              </View>
            ) : (
              filteredAdjustments.map((adj) => {
                const pName =
                  productNameByCode.get(normalizeStockCode(adj.productCode)) ??
                  `#${adj.productCode}`;
                const isAdd = adj.quantityChange > 0;
                return (
                  <View
                    key={adj.id}
                    style={[getCardStyle(isDark, 16), styles.auditCard]}
                  >
                    <View style={styles.auditTopRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.auditProduct, { color: colors.foreground }]}>
                          {pName}
                        </Text>
                        <Text style={[styles.auditMeta, { color: colors.mutedForeground }]}>
                          #{adj.productCode} · Batch {adj.batchNo} ·{" "}
                          {formatStockDate(adj.date)}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.auditDelta,
                          { color: isAdd ? colors.success : colors.destructive },
                        ]}
                      >
                        {isAdd ? `+${adj.quantityChange}` : adj.quantityChange} packs
                      </Text>
                    </View>
                    <View style={styles.auditBottomRow}>
                      <View
                        style={[
                          styles.methodBadge,
                          { backgroundColor: `${colors.primary}18` },
                        ]}
                      >
                        <Text style={[styles.methodBadgeText, { color: colors.primary }]}>
                          {adj.method}
                        </Text>
                      </View>
                      <Text
                        style={[styles.auditReason, { color: colors.mutedForeground }]}
                        numberOfLines={1}
                      >
                        {adj.reason}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>

      {/* Edit Batch No & Expiry Modal */}
      <Modal
        visible={editingBatch !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCloseEditBatch}
      >
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={handleCloseEditBatch}
          >
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => {}}
              style={[getCardStyle(isDark, 18), styles.modalCard]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <TouchableOpacity
                  onPress={handleCloseEditBatch}
                  accessibilityLabel="Back"
                  hitSlop={8}
                  style={{ padding: 2 }}
                >
                  <Feather name="arrow-left" size={18} color={colors.foreground} />
                </TouchableOpacity>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  Edit Batch &amp; Expiry
                </Text>
              </View>

              {editingBatch && (
                <View style={styles.modalSummaryWrap}>
                  <Text style={[styles.modalSub, { color: colors.mutedForeground }]}>
                    {editingBatch.productName} (#{editingBatch.productCode})
                  </Text>
                  <Text
                    style={[
                      styles.modalAllocationText,
                      {
                        color:
                          totalAllocatedPacks === editingBatch.quantityRemaining
                            ? colors.success
                            : colors.destructive,
                      },
                    ]}
                  >
                    Allocated: {totalAllocatedPacks} / {editingBatch.quantityRemaining} packs
                    {totalAllocatedPacks !== editingBatch.quantityRemaining
                      ? totalAllocatedPacks < editingBatch.quantityRemaining
                        ? ` (${editingBatch.quantityRemaining - totalAllocatedPacks} remaining)`
                        : ` (${totalAllocatedPacks - editingBatch.quantityRemaining} over)`
                      : ""}
                  </Text>
                </View>
              )}

              {editBatchError !== "" && (
                <View
                  style={[
                    styles.modalErrorBox,
                    {
                      backgroundColor: `${colors.destructive}15`,
                      borderColor: colors.destructive,
                    },
                  ]}
                >
                  <Feather name="alert-circle" size={14} color={colors.destructive} />
                  <Text style={[styles.modalErrorText, { color: colors.destructive }]}>
                    {editBatchError}
                  </Text>
                </View>
              )}

              <KeyboardAwareScrollViewCompat
                style={styles.modalScroll}
                contentContainerStyle={styles.modalScrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {editBatchRows.map((bRow, idx) => (
                  <View
                    key={bRow.id}
                    style={[
                      styles.modalBatchRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: colors.divider, paddingTop: 12 },
                    ]}
                  >
                    <View style={styles.modalBatchFieldWide}>
                      <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
                        Batch No
                      </Text>
                      <TextInput
                        value={bRow.batchNoText}
                        onChangeText={(txt) => {
                          setEditBatchError("");
                          setEditBatchRows((prev) =>
                            prev.map((r) =>
                              r.id === bRow.id ? { ...r, batchNoText: txt } : r
                            )
                          );
                        }}
                        placeholder={idx === 0 ? "e.g. LOT-8842" : "Auto B-001..."}
                        placeholderTextColor={colors.mutedForeground}
                        autoCapitalize="characters"
                        style={[
                          styles.modalInput,
                          {
                            color: colors.foreground,
                            borderColor: colors.input,
                            backgroundColor: colors.inputBg,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.modalExpiryField}>
                      <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
                        Expiry Date
                      </Text>
                      <View style={styles.modalExpiryRow}>
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.selectionAsync();
                            Keyboard.dismiss();
                            setExpiryPickerBatchRowId(bRow.id);
                          }}
                          style={[
                            styles.modalExpiryBtn,
                            {
                              borderColor: bRow.expiryDate ? colors.primary : colors.input,
                              backgroundColor: colors.inputBg,
                            },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather
                            name="calendar"
                            size={14}
                            color={bRow.expiryDate ? colors.primary : colors.mutedForeground}
                          />
                          <Text
                            style={[
                              styles.modalExpiryText,
                              {
                                color: bRow.expiryDate
                                  ? colors.foreground
                                  : colors.mutedForeground,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {bRow.expiryDate
                              ? formatStockDate(bRow.expiryDate)
                              : "Expiry Not Entered"}
                          </Text>
                        </TouchableOpacity>
                        {bRow.expiryDate && (
                          <TouchableOpacity
                            onPress={() => {
                              setEditBatchError("");
                              setEditBatchRows((prev) =>
                                prev.map((r) =>
                                  r.id === bRow.id ? { ...r, expiryDate: null } : r
                                )
                              );
                            }}
                            style={[
                              styles.modalClearBtn,
                              { backgroundColor: colors.pillBg, borderColor: colors.divider },
                            ]}
                          >
                            <Feather name="x" size={14} color={colors.pillText} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    <View style={styles.modalQtyField}>
                      <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
                        Packs
                      </Text>
                      <TextInput
                        value={bRow.qtyText}
                        onChangeText={(txt) => {
                          const clean = txt.replace(/[^0-9]/g, "");
                          setEditBatchError("");
                          setEditBatchRows((prev) =>
                            prev.map((r) =>
                              r.id === bRow.id ? { ...r, qtyText: clean } : r
                            )
                          );
                        }}
                        placeholder="0"
                        placeholderTextColor={colors.mutedForeground}
                        keyboardType="numeric"
                        editable={editBatchRows.length > 1}
                        style={[
                          styles.modalQtyInput,
                          {
                            color: colors.foreground,
                            borderColor:
                              bRow.qtyText.trim() === "" ||
                              (parseInt(bRow.qtyText, 10) || 0) <= 0
                                ? colors.destructive
                                : colors.input,
                            backgroundColor:
                              editBatchRows.length === 1
                                ? colors.secondary
                                : colors.inputBg,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.modalActionWrap}>
                      {idx === 0 ? (
                        <TouchableOpacity
                          onPress={handleAddEditBatchRow}
                          accessibilityLabel="Add batch row"
                          style={[
                            styles.modalRowActionBtn,
                            { backgroundColor: colors.secondary, borderColor: colors.border },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather name="plus" size={14} color={colors.primary} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => handleRemoveEditBatchRow(bRow.id)}
                          accessibilityLabel={`Remove batch ${idx + 1}`}
                          style={[
                            styles.modalRowActionBtn,
                            { backgroundColor: colors.secondary, borderColor: colors.border },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather name="x" size={14} color={colors.mutedForeground} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
              </KeyboardAwareScrollViewCompat>

              <View style={styles.modalActionsRow}>
                <TouchableOpacity
                  onPress={handleCloseEditBatch}
                  style={[
                    styles.modalCancelBtn,
                    { backgroundColor: colors.pillBg, borderColor: colors.divider },
                  ]}
                >
                  <Text style={[styles.modalCancelText, { color: colors.pillText }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleSaveBatchEdits}
                  style={[styles.modalSaveBtn, getPrimaryCtaStyle(false, 46, isDark)]}
                >
                  <Text style={[styles.modalSaveText, { color: colors.primaryCtaText }]}>Save</Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardProvider>
      </Modal>

      <CalendarPickerModal
        visible={expiryPickerBatchRowId !== null}
        title="Select Expiry Date"
        value={
          expiryPickerBatchRowId
            ? editBatchRows.find((r) => r.id === expiryPickerBatchRowId)?.expiryDate ??
              null
            : null
        }
        allowClear
        clearLabel="Clear (Expiry Not Entered)"
        onSelect={(ymd) => {
          if (expiryPickerBatchRowId) {
            setEditBatchError("");
            setEditBatchRows((prev) =>
              prev.map((r) =>
                r.id === expiryPickerBatchRowId ? { ...r, expiryDate: ymd } : r
              )
            );
          }
          setExpiryPickerBatchRowId(null);
        }}
        onClose={() => setExpiryPickerBatchRowId(null)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  scrollContent: { padding: 14, gap: 12 },
  actionsRow: { flexDirection: "row", gap: 8 },
  actionBtn: {
    flex: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11.5,
    lineHeight: 14,
    fontFamily: "Inter_700Bold",
    flexShrink: 1,
    textAlign: "center",
  },
  searchBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    paddingVertical: 0,
    includeFontPadding: false,
  },
  tabRow: { flexDirection: "row", gap: 8 },
  tabPill: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  tabText: {
    fontSize: 12,
    lineHeight: 15,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 19,
  },
  tableCard: {
    borderRadius: 18,
    overflow: "hidden",
  },
  tableTopToolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  tableTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  tableHint: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  sortControlsWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    flexShrink: 0,
    gap: 6,
  },
  sortFieldPill: {
    height: 32,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  sortFieldPillText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  printBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: "#141B2D",
  },
  tableEmptyWrap: {
    padding: 28,
    alignItems: "center",
    gap: 8,
  },
  tableHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tableDataRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
  },
  thText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  colProductName: { width: 190, minWidth: 180, paddingHorizontal: 16 },
  colQty: { width: 90, minWidth: 70, paddingHorizontal: 16 },
  colExpiry: { width: 145, minWidth: 130, paddingHorizontal: 16 },
  colBatch: { width: 120, minWidth: 110, paddingHorizontal: 16 },
  centerAlign: { textAlign: "center" },
  tdProductText: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_600SemiBold" },
  tdQtyText: { fontSize: 12.5, lineHeight: 17, fontFamily: "Inter_700Bold" },
  tdCellText: { fontSize: 12, lineHeight: 17, fontFamily: "Inter_600SemiBold" },
  tdBatchText: { fontSize: 12, lineHeight: 17, fontFamily: "Inter_700Bold" },
  auditToolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
  },
  auditCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 6 },
  auditTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  auditProduct: { fontSize: 14, fontFamily: "Inter_700Bold" },
  auditMeta: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  auditDelta: { fontSize: 14, fontFamily: "Inter_700Bold" },
  auditBottomRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  methodBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  methodBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  auditReason: { flex: 1, fontSize: 11, fontFamily: "Inter_400Regular" },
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
    maxHeight: "88%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalSummaryWrap: { gap: 2 },
  modalSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  modalAllocationText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  modalErrorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  modalErrorText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  modalScroll: { flex: 0, flexGrow: 0, maxHeight: 340 },
  modalScrollContent: { gap: 12 },
  modalBatchRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: 8,
  },
  modalBatchFieldWide: { flexBasis: "100%", gap: 4 },
  modalExpiryField: { flex: 1, minWidth: 140, gap: 4 },
  modalQtyField: { width: 68, gap: 4 },
  modalActionWrap: { width: 36, justifyContent: "flex-end", alignItems: "center" },
  modalRowActionBtn: {
    width: 36,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  modalInput: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 12,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  modalQtyInput: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 8,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  modalExpiryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  modalExpiryBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalExpiryText: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },
  modalClearBtn: {
    width: 40,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalActionsRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  modalCancelBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  modalSaveBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
  },
  modalSaveText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#222222" },
});
