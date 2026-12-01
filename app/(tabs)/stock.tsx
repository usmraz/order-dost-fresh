import {
 CalendarPickerModal } from "@/components/CalendarPickerModal";
import { useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import {
  formatStockDate,
  getExpiryStatusInfo,
  normalizeStockCode,
  sortBatchesFifoOldestFirst,
  StockBatch,
} from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { Href,
 router } from "expo-router";
import React,
 { useMemo,
 useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";

type StockTab = "active" | "history" | "audit";

export default function StockScreen() {
  const { colors } = useTheme();
  const { data } = useAppData();
  const { batches, adjustments, updateBatchDetails } = useStock();
  const tabBarHeight = useBottomTabBarHeight();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const [search, setSearch] = useState("");
  const [selectedTab, setSelectedTab] = useState<StockTab>("active");
  const [editingBatch, setEditingBatch] = useState<StockBatch | null>(null);
  const [editBatchNo, setEditBatchNo] = useState("");
  const [editExpiryDate, setEditExpiryDate] = useState<string | null>(null);
  const [expiryCalendarVisible, setExpiryCalendarVisible] = useState(false);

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

  const groupedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const relevantBatches =
      selectedTab === "active"
        ? batches.filter((b) => b.quantityRemaining > 0)
        : batches;

    const groups = new Map<
      string,
      {
        productCode: string;
        productName: string;
        totalRemaining: number;
        batches: StockBatch[];
      }
    >();

    for (const b of relevantBatches) {
      const matches =
        !q ||
        b.productName.toLowerCase().includes(q) ||
        b.productCode.toLowerCase().includes(q) ||
        b.batchNo.toLowerCase().includes(q);
      if (!matches) continue;

      const key = normalizeStockCode(b.productCode) || b.productCode;
      const existing = groups.get(key);
      if (existing) {
        existing.totalRemaining += b.quantityRemaining;
        existing.batches.push(b);
      } else {
        groups.set(key, {
          productCode: b.productCode,
          productName: productNameByCode.get(key) ?? b.productName,
          totalRemaining: b.quantityRemaining,
          batches: [b],
        });
      }
    }

    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        batches: sortBatchesFifoOldestFirst(g.batches),
      }))
      .sort((a, b) => a.productName.localeCompare(b.productName));
  }, [batches, search, selectedTab, productNameByCode]);

  const filteredAdjustments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return adjustments.filter((adj) => {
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
  }, [adjustments, search, productNameByCode]);

  const handleOpenEditExpiry = (batch: StockBatch) => {
    Haptics.selectionAsync();
    setEditingBatch(batch);
    setEditBatchNo(batch.batchNo);
    setEditExpiryDate(batch.expiryDate);
    setExpiryCalendarVisible(false);
  };

  const handleSaveBatchEdits = () => {
    if (!editingBatch) return;
    updateBatchDetails(editingBatch.id, editBatchNo, editExpiryDate);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditingBatch(null);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Purple Header */}
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <Text style={styles.headerTitle}>Stock Management</Text>
        <Text style={[styles.headerSub, { color: "#FFFFFFCC" }]}>
          {totalUnitsInStock} ctns in stock · {activeBatchCount} active{" "}
          {activeBatchCount === 1 ? "batch" : "batches"}
        </Text>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: tabBarHeight + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 3 Stock Out Actions */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/stock-sales" as Href);
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            activeOpacity={0.85}
          >
            <Feather name="shopping-bag" size={14} color="#fff" />
            <Text
              style={[styles.actionBtnText, { color: "#fff" }]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Sales Entry
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/stock-manual" as Href);
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.success, borderColor: colors.success },
            ]}
            activeOpacity={0.85}
          >
            <Feather name="edit-3" size={14} color="#fff" />
            <Text
              style={[styles.actionBtnText, { color: "#fff" }]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Manual Update
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              router.push("/stock-photo" as Href);
            }}
            style={[
              styles.actionBtn,
              { backgroundColor: colors.accent, borderColor: "#d4bd00" },
            ]}
            activeOpacity={0.85}
          >
            <Feather name="camera" size={14} color="#222" />
            <Text
              style={[styles.actionBtnText, { color: "#222" }]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Photo Sheet
            </Text>
          </TouchableOpacity>
        </View>

        {/* Search Input */}
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.card, borderColor: colors.border },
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
                    backgroundColor: active ? colors.primary : colors.card,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? "#fff" : colors.foreground },
                  ]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  adjustsFontSizeToFit={false}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Batches List (Active or All History) */}
        {selectedTab !== "audit" && (
          <>
            {groupedProducts.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Feather name="box" size={34} color={colors.mutedForeground} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                  {batches.length === 0 ? "No Stock Batches Yet" : "No Matching Batches"}
                </Text>
                <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
                  {batches.length === 0
                    ? "Mark products received in Delivery Check to auto-create stock batches."
                    : "Try clearing the search filter or switching to All Batches."}
                </Text>
              </View>
            ) : (
              groupedProducts.map((group) => (
                <View
                  key={group.productCode}
                  style={[
                    styles.productGroup,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.groupHeader, { borderBottomColor: colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.groupTitle, { color: colors.foreground }]}>
                        {group.productName}
                      </Text>
                      <Text style={[styles.groupCode, { color: colors.mutedForeground }]}>
                        #{group.productCode} · {group.batches.length}{" "}
                        {group.batches.length === 1 ? "batch" : "batches"} (FIFO order)
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.totalBadge,
                        {
                          backgroundColor:
                            group.totalRemaining > 0
                              ? `${colors.success}1C`
                              : colors.secondary,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.totalBadgeText,
                          {
                            color:
                              group.totalRemaining > 0
                                ? colors.success
                                : colors.mutedForeground,
                          },
                        ]}
                      >
                        {group.totalRemaining} ctns
                      </Text>
                    </View>
                  </View>

                  <View style={styles.batchList}>
                    {group.batches.map((batch, idx) => {
                      const isDepleted = batch.quantityRemaining <= 0;
                      const expiryInfo = getExpiryStatusInfo(batch.expiryDate);
                      return (
                        <TouchableOpacity
                          key={batch.id}
                          onPress={() => handleOpenEditExpiry(batch)}
                          style={[
                            styles.batchCard,
                            {
                              backgroundColor: colors.background,
                              borderColor: colors.border,
                              opacity: isDepleted ? 0.65 : 1,
                            },
                          ]}
                          activeOpacity={0.78}
                        >
                          <View style={styles.batchTopRow}>
                            <View style={styles.batchIdWrap}>
                              <View
                                style={[
                                  styles.batchNoPill,
                                  { backgroundColor: `${colors.primary}18` },
                                ]}
                              >
                                <Text
                                  style={[styles.batchNoText, { color: colors.primary }]}
                                >
                                  {batch.batchNo}
                                </Text>
                              </View>
                              {idx === 0 && !isDepleted && (
                                <View
                                  style={[
                                    styles.fifoPill,
                                    { backgroundColor: `${colors.success}20` },
                                  ]}
                                >
                                  <Text
                                    style={[styles.fifoPillText, { color: colors.success }]}
                                  >
                                    Next FIFO
                                  </Text>
                                </View>
                              )}
                            </View>

                            {isDepleted ? (
                              <View
                                style={[
                                  styles.statusBadge,
                                  { backgroundColor: colors.secondary },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    { color: colors.mutedForeground },
                                  ]}
                                >
                                  Depleted (0)
                                </Text>
                              </View>
                            ) : (
                              <View
                                style={[
                                  styles.statusBadge,
                                  { backgroundColor: expiryInfo.bgColor },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    { color: expiryInfo.color },
                                  ]}
                                >
                                  {expiryInfo.label}
                                </Text>
                              </View>
                            )}
                          </View>

                          <Text style={[styles.batchProductLine, { color: colors.foreground }]}>
                            {batch.productName}
                          </Text>

                          <View style={styles.batchMetaRow}>
                            <Text style={[styles.batchMeta, { color: colors.mutedForeground }]}>
                              Received: {formatStockDate(batch.deliveryDate)}
                            </Text>
                            <Text style={[styles.batchQty, { color: colors.foreground }]}>
                              {batch.quantityRemaining} / {batch.quantityReceived} ctns
                            </Text>
                          </View>

                          <View style={styles.batchBottomRow}>
                            <Text
                              style={[
                                styles.batchExpiry,
                                {
                                  color: batch.expiryDate
                                    ? expiryInfo.color
                                    : colors.mutedForeground,
                                },
                              ]}
                            >
                              Expiry:{" "}
                              {batch.expiryDate
                                ? formatStockDate(batch.expiryDate)
                                : "Expiry Not Entered"}
                            </Text>
                            <View style={styles.editHint}>
                              <Feather name="edit-2" size={11} color={colors.primary} />
                              <Text style={[styles.editHintText, { color: colors.primary }]}>
                                Edit Expiry
                              </Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))
            )}
          </>
        )}

        {/* Audit Log Tab */}
        {selectedTab === "audit" && (
          <>
            {filteredAdjustments.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Feather name="clipboard" size={34} color={colors.mutedForeground} />
                <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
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
                    style={[
                      styles.auditCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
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
                        {isAdd ? `+${adj.quantityChange}` : adj.quantityChange} ctns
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
        onRequestClose={() => setEditingBatch(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setEditingBatch(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Edit Batch &amp; Expiry
            </Text>
            {editingBatch && (
              <Text style={[styles.modalSub, { color: colors.mutedForeground }]}>
                {editingBatch.productName} (#{editingBatch.productCode})
              </Text>
            )}

            <View style={styles.modalField}>
              <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
                Batch No
              </Text>
              <TextInput
                value={editBatchNo}
                onChangeText={setEditBatchNo}
                placeholder="e.g. LOT-8842"
                placeholderTextColor={colors.mutedForeground}
                autoCapitalize="characters"
                style={[
                  styles.modalInput,
                  {
                    color: colors.foreground,
                    borderColor: colors.border,
                    backgroundColor: colors.background,
                  },
                ]}
              />
            </View>

            <View style={styles.modalField}>
              <Text style={[styles.modalLabel, { color: colors.mutedForeground }]}>
                Expiry Date
              </Text>
              <View style={styles.modalExpiryRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setExpiryCalendarVisible(true);
                  }}
                  style={[
                    styles.modalExpiryBtn,
                    {
                      borderColor: editExpiryDate ? colors.primary : colors.border,
                      backgroundColor: colors.background,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather
                    name="calendar"
                    size={15}
                    color={editExpiryDate ? colors.primary : colors.mutedForeground}
                  />
                  <Text
                    style={[
                      styles.modalExpiryText,
                      {
                        color: editExpiryDate
                          ? colors.foreground
                          : colors.mutedForeground,
                      },
                    ]}
                  >
                    {editExpiryDate
                      ? formatStockDate(editExpiryDate)
                      : "Expiry Not Entered"}
                  </Text>
                </TouchableOpacity>
                {editExpiryDate && (
                  <TouchableOpacity
                    onPress={() => setEditExpiryDate(null)}
                    style={[
                      styles.modalClearBtn,
                      { backgroundColor: colors.secondary, borderColor: colors.border },
                    ]}
                  >
                    <Feather name="x" size={15} color={colors.mutedForeground} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                onPress={() => setEditingBatch(null)}
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.modalCancelText, { color: colors.foreground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveBatchEdits}
                style={[styles.modalSaveBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <CalendarPickerModal
        visible={expiryCalendarVisible}
        title="Select Expiry Date"
        value={editExpiryDate}
        allowClear
        clearLabel="Clear (Expiry Not Entered)"
        onSelect={(ymd) => {
          setEditExpiryDate(ymd);
          setExpiryCalendarVisible(false);
        }}
        onClose={() => setExpiryCalendarVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  scrollContent: { padding: 14, gap: 12 },
  actionsRow: { flexDirection: "row", gap: 10 },
  actionBtn: {
    flex: 1,
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionBtnText: { fontSize: 11.5, fontFamily: "Inter_700Bold", flexShrink: 1 },
  searchBox: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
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
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  tabText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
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
  productGroup: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  groupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderBottomWidth: 1,
  },
  groupTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  groupCode: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 2 },
  totalBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 100 },
  totalBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  batchList: { padding: 10, gap: 8 },
  batchCard: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 6 },
  batchTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  batchIdWrap: { flexDirection: "row", alignItems: "center", gap: 6 },
  batchNoPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  batchNoText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  fifoPill: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  fifoPillText: { fontSize: 10, fontFamily: "Inter_700Bold" },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  batchProductLine: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  batchMetaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  batchMeta: { fontSize: 11, fontFamily: "Inter_500Medium" },
  batchQty: { fontSize: 13, fontFamily: "Inter_700Bold" },
  batchBottomRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  batchExpiry: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  editHint: { flexDirection: "row", alignItems: "center", gap: 4 },
  editHintText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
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
    maxWidth: 370,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: -6 },
  modalField: { gap: 5 },
  modalLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  modalInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  modalExpiryRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  modalExpiryBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalExpiryText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  modalClearBtn: {
    width: 40,
    height: 40,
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
