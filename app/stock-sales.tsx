import {
 CalendarPickerModal } from "@/components/CalendarPickerModal";
import { useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  formatStockDate,
  getProductAppStock,
  getTodayYMDLocal,
  normalizeStockCode,
  previewFifoStockChange,
} from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useEffect,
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
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function StockSalesEntryScreen() {
  const { colors } = useTheme();
  const { data } = useAppData();
  const { batches, applySalesEntries } = useStock();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const [saleDate, setSaleDate] = useState(getTodayYMDLocal());
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [search, setSearch] = useState("");
  const [saleQtyMap, setSaleQtyMap] = useState<Record<string, number>>({});
  const [savedVisible, setSavedVisible] = useState(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  const stockedProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: {
      code: string;
      name: string;
      appStock: number;
    }[] = [];

    const seenCodes = new Set<string>();
    for (const p of data.products) {
      if (p.archived) continue;
      const appStock = getProductAppStock(batches, p.code);
      if (appStock <= 0) continue;
      seenCodes.add(normalizeStockCode(p.code));
      if (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      ) {
        list.push({ code: p.code, name: p.name, appStock });
      }
    }

    // Also include batches whose product code isn't in catalog anymore
    for (const b of batches) {
      const norm = normalizeStockCode(b.productCode);
      if (seenCodes.has(norm)) continue;
      const appStock = getProductAppStock(batches, b.productCode);
      if (appStock <= 0) continue;
      seenCodes.add(norm);
      if (
        !q ||
        b.productName.toLowerCase().includes(q) ||
        b.productCode.toLowerCase().includes(q)
      ) {
        list.push({ code: b.productCode, name: b.productName, appStock });
      }
    }

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [data.products, batches, search]);

  const setSaleQty = (code: string, appStock: number, nextQty: number) => {
    Haptics.selectionAsync();
    const clamped = Math.max(0, Math.min(appStock, Math.round(nextQty)));
    setSaleQtyMap((prev) => ({ ...prev, [code]: clamped }));
  };

  const pendingEntries = useMemo(() => {
    return stockedProducts
      .map((item) => ({
        productCode: item.code,
        productName: item.name,
        appStock: item.appStock,
        quantitySold: saleQtyMap[item.code] ?? 0,
      }))
      .filter((e) => e.quantitySold > 0);
  }, [stockedProducts, saleQtyMap]);

  const totalSoldUnits = useMemo(
    () => pendingEntries.reduce((sum, e) => sum + e.quantitySold, 0),
    [pendingEntries]
  );

  const handleConfirm = () => {
    if (savedVisible) return;
    if (pendingEntries.length === 0) {
      confirmAction(
        "No Sales Entered",
        "Enter sold quantity for at least one product using the + stepper.",
        () => {},
        "OK"
      );
      return;
    }

    applySalesEntries(
      saleDate,
      pendingEntries.map((e) => ({
        productCode: e.productCode,
        productName: e.productName,
        quantitySold: e.quantitySold,
      }))
    );

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSavedVisible(true);
    navTimerRef.current = setTimeout(() => {
      router.back();
    }, 650);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
            <Feather name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Sales Entry (Stock Out)</Text>
            <Text style={[styles.headerSub, { color: "#FFFFFFCC" }]}>
              FIFO deduction per product · {totalSoldUnits} ctns selected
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
        {/* Date Picker Card */}
        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            setDatePickerVisible(true);
          }}
          style={[
            styles.dateCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          activeOpacity={0.8}
        >
          <View style={[styles.dateIcon, { backgroundColor: `${colors.primary}18` }]}>
            <Feather name="calendar" size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>
              Sale Date
            </Text>
            <Text style={[styles.dateValue, { color: colors.foreground }]}>
              {formatStockDate(saleDate)}
            </Text>
          </View>
          <Text style={[styles.changeLink, { color: colors.primary }]}>Change</Text>
        </TouchableOpacity>

        {/* Search */}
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
            placeholder="Search product name or code..."
            placeholderTextColor={colors.mutedForeground}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x-circle" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        {stockedProducts.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Feather name="package" size={34} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No Products In Stock
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              Mark deliveries as received in Delivery Check to build stock first.
            </Text>
          </View>
        ) : (
          stockedProducts.map((item) => {
            const sold = saleQtyMap[item.code] ?? 0;
            const preview =
              sold > 0
                ? previewFifoStockChange(
                    batches,
                    item.code,
                    Math.max(0, item.appStock - sold)
                  )
                : null;

            return (
              <View
                key={item.code}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.card,
                    borderColor: sold > 0 ? colors.primary : colors.border,
                    borderWidth: sold > 0 ? 1.8 : 1,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.codeText, { color: colors.mutedForeground }]}>
                      #{item.code}
                    </Text>
                    <Text style={[styles.nameText, { color: colors.foreground }]}>
                      {item.name}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.stockPill,
                      { backgroundColor: `${colors.success}18` },
                    ]}
                  >
                    <Text style={[styles.stockPillText, { color: colors.success }]}>
                      Stock: {item.appStock}
                    </Text>
                  </View>
                </View>

                {/* Stepper Row (like order card) */}
                <View style={[styles.stepperRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.stepperLabel, { color: colors.mutedForeground }]}>
                    Sold Qty:
                  </Text>
                  <View style={styles.stepperControls}>
                    <TouchableOpacity
                      onPress={() => setSaleQty(item.code, item.appStock, sold - 1)}
                      disabled={sold <= 0}
                      style={[
                        styles.stepBtn,
                        {
                          backgroundColor: colors.secondary,
                          opacity: sold <= 0 ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Feather name="minus" size={16} color={colors.foreground} />
                    </TouchableOpacity>
                    <TextInput
                      value={String(sold)}
                      onChangeText={(txt) => {
                        const clean = txt.replace(/[^0-9]/g, "");
                        const num = clean === "" ? 0 : parseInt(clean, 10);
                        setSaleQty(item.code, item.appStock, num);
                      }}
                      keyboardType="numeric"
                      selectTextOnFocus
                      style={[
                        styles.stepInput,
                        {
                          color: sold > 0 ? colors.primary : colors.foreground,
                          borderColor: colors.border,
                          backgroundColor: colors.background,
                        },
                      ]}
                    />
                    <TouchableOpacity
                      onPress={() => setSaleQty(item.code, item.appStock, sold + 1)}
                      disabled={sold >= item.appStock}
                      style={[
                        styles.stepBtn,
                        {
                          backgroundColor: colors.secondary,
                          opacity: sold >= item.appStock ? 0.45 : 1,
                        },
                      ]}
                    >
                      <Feather name="plus" size={16} color={colors.foreground} />
                    </TouchableOpacity>
                  </View>
                </View>

                {preview && preview.batchChanges.length > 0 && (
                  <View
                    style={[
                      styles.fifoPreviewBox,
                      { backgroundColor: `${colors.primary}10` },
                    ]}
                  >
                    <Text style={[styles.fifoPreviewText, { color: colors.primary }]}>
                      FIFO: {preview.batchChanges.map((b) => b.label).join(", ")}
                    </Text>
                  </View>
                )}
              </View>
            );
          })
        )}

        {savedVisible && (
          <View style={[styles.savedToast, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={15} color="#fff" />
            <Text style={styles.savedToastText}>Sales Deducted via FIFO</Text>
          </View>
        )}

        <TouchableOpacity
          onPress={handleConfirm}
          disabled={savedVisible || stockedProducts.length === 0}
          style={[
            styles.confirmBtn,
            {
              backgroundColor: colors.accent,
              opacity: savedVisible || stockedProducts.length === 0 ? 0.6 : 1,
            },
          ]}
          activeOpacity={0.85}
        >
          <Text style={styles.confirmBtnText}>
            Confirm Sales Entry ({pendingEntries.length}{" "}
            {pendingEntries.length === 1 ? "product" : "products"})
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <CalendarPickerModal
        visible={datePickerVisible}
        title="Select Sales Date"
        value={saleDate}
        onSelect={(ymd) => {
          if (ymd) setSaleDate(ymd);
          setDatePickerVisible(false);
        }}
        onClose={() => setDatePickerVisible(false)}
      />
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
  dateCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  dateIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dateLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  dateValue: { fontSize: 15, fontFamily: "Inter_700Bold" },
  changeLink: { fontSize: 13, fontFamily: "Inter_700Bold" },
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
  card: { borderRadius: 12, padding: 12, gap: 10 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  codeText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  nameText: { fontSize: 14, fontFamily: "Inter_700Bold", marginTop: 2 },
  stockPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 100 },
  stockPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  stepperRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepperLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  stepperControls: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  stepInput: {
    width: 58,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    textAlign: "center",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    paddingVertical: 0,
  },
  fifoPreviewBox: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  fifoPreviewText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  savedToast: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
  },
  savedToastText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },
  confirmBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
    borderRadius: 12,
  },
  confirmBtnText: { color: "#222222", fontSize: 15, fontFamily: "Inter_700Bold" },
});
