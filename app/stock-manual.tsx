import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getCardStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { buildScopedStockSnapshot } from "@/utils/activityLog";
import { confirmAction } from "@/utils/confirm";
import {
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

export default function ManualStockUpdateScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const { batches, adjustments, nextBatchSequence, applyManualUpdates } = useStock();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState("");
  const [actualTextMap, setActualTextMap] = useState<Record<string, string>>({});
  const [savedVisible, setSavedVisible] = useState(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  const productRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: { code: string; name: string; appStock: number }[] = [];
    const seen = new Set<string>();

    for (const p of data.products) {
      if (p.archived) continue;
      seen.add(normalizeStockCode(p.code));
      const appStock = getProductAppStock(batches, p.code);
      if (
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      ) {
        list.push({ code: p.code, name: p.name, appStock });
      }
    }

    for (const b of batches) {
      const norm = normalizeStockCode(b.productCode);
      if (seen.has(norm)) continue;
      seen.add(norm);
      const appStock = getProductAppStock(batches, b.productCode);
      if (
        !q ||
        b.productName.toLowerCase().includes(q) ||
        b.productCode.toLowerCase().includes(q)
      ) {
        list.push({ code: b.productCode, name: b.productName, appStock });
      }
    }

    // Show stocked items first, then alphabetical
    return list.sort((a, b) => {
      if ((a.appStock > 0) !== (b.appStock > 0)) {
        return a.appStock > 0 ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
  }, [data.products, batches, search]);

  const pendingUpdates = useMemo(() => {
    const updates: {
      productCode: string;
      productName: string;
      newQty: number;
      difference: number;
    }[] = [];
    for (const row of productRows) {
      const raw = (actualTextMap[row.code] ?? "").trim();
      if (raw === "") continue;
      const actual = parseInt(raw, 10);
      if (isNaN(actual) || actual < 0) continue;
      const preview = previewFifoStockChange(
        batches,
        row.code,
        actual,
        nextBatchSequence
      );
      if (preview.difference !== 0 && preview.batchChanges.length > 0) {
        updates.push({
          productCode: row.code,
          productName: row.name,
          newQty: actual,
          difference: preview.difference,
        });
      }
    }
    return updates;
  }, [productRows, actualTextMap, batches, nextBatchSequence]);

  const handleConfirm = () => {
    if (savedVisible) return;
    if (pendingUpdates.length === 0) {
      confirmAction(
        "No Changes",
        "Enter Actual Stock In Hand for at least one product with a difference from App Stock.",
        () => {},
        "OK"
      );
      return;
    }

    const first = pendingUpdates[0];
    const targetSummary =
      pendingUpdates.length === 1
        ? first.productName
        : `${first.productName} (+${pendingUpdates.length - 1} more)`;
    const totalNewQty = pendingUpdates.reduce((s, u) => s + u.newQty, 0);

    confirmAction(
      "Confirm Manual Stock Update",
      `Update stock for ${targetSummary} to ${totalNewQty} packs total?`,
      () => {
        const codes = pendingUpdates.map((u) => u.productCode);
        const totalOldQty = pendingUpdates.reduce(
          (s, u) => s + getProductAppStock(batches, u.productCode),
          0
        );
        const revertPayload = buildScopedStockSnapshot(
          codes,
          batches,
          adjustments,
          nextBatchSequence
        );

        applyManualUpdates(
          getTodayYMDLocal(),
          pendingUpdates.map((u) => ({
            productCode: u.productCode,
            productName: u.productName,
            newQty: u.newQty,
            reason: "Manual Stock Update",
          }))
        );

        recordActivity({
          action: "Update Stock",
          amountText: `${totalNewQty} packs`,
          targetLabel: targetSummary,
          previousValue: `${totalOldQty} packs in stock`,
          newValue: `${totalNewQty} packs in stock`,
          revertPayload,
        });

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setSavedVisible(true);
        navTimerRef.current = setTimeout(() => {
          router.back();
        }, 650);
      },
      "Confirm"
    );
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Manual Stock Update"
        subtitle="Leave blank for no change · Difference applies FIFO or newest batch"
        showBack
      />

      <View
        style={[
          styles.topActionBar,
          { borderBottomColor: colors.divider },
        ]}
      >
        <PrimaryCtaButton
          label={`Confirm (changes ${pendingUpdates.length})`}
          iconName="check"
          onPress={handleConfirm}
          disabled={savedVisible || pendingUpdates.length === 0}
        />

        {savedVisible && (
          <View style={[styles.savedToast, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={15} color="#fff" />
            <Text style={styles.savedToastText}>Stock Updated</Text>
          </View>
        )}
      </View>

      <KeyboardAwareScrollViewCompat
        headerHeight={64}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.inputBg, borderColor: colors.input },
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

        {productRows.map((row) => {
          const raw = (actualTextMap[row.code] ?? "").trim();
          const hasInput = raw !== "";
          const parsedActual = hasInput ? parseInt(raw, 10) : null;
          const preview =
            parsedActual !== null && !isNaN(parsedActual)
              ? previewFifoStockChange(
                  batches,
                  row.code,
                  parsedActual,
                  nextBatchSequence
                )
              : null;

          const diff = preview ? preview.difference : 0;
          const isNewStock = Boolean(preview?.isNewStock);
          const diffColor =
            diff < 0
              ? colors.destructive
              : diff > 0
                ? colors.success
                : colors.mutedForeground;

          return (
            <View
              key={row.code}
              style={[
                getCardStyle(isDark, 16),
                styles.card,
                {
                  borderColor: isNewStock
                    ? colors.success
                    : diff !== 0
                      ? colors.primary
                      : colors.cardBorder,
                  borderWidth: diff !== 0 ? 1.8 : colors.cardBorderWidth,
                },
              ]}
            >
              <View style={styles.rowMain}>
                <View style={{ flex: 1 }}>
                  <View style={styles.codeBadgeRow}>
                    <Text style={[styles.codeText, { color: colors.mutedForeground }]}>
                      #{row.code}
                    </Text>
                    {isNewStock && (
                      <View
                        style={[
                          styles.newStockBadge,
                          { backgroundColor: `${colors.success}20` },
                        ]}
                      >
                        <Text style={[styles.newStockText, { color: colors.success }]}>
                          New Stock
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.nameText, { color: colors.foreground }]}>
                    {row.name}
                  </Text>
                  <Text style={[styles.appStockText, { color: colors.mutedForeground }]}>
                    App Stock: {row.appStock} packs
                  </Text>
                </View>

                <View style={styles.inputCol}>
                  <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>
                    Actual (packs)
                  </Text>
                  <TextInput
                    value={actualTextMap[row.code] ?? ""}
                    onChangeText={(txt) => {
                      const clean = txt.replace(/[^0-9]/g, "");
                      setActualTextMap((prev) => ({ ...prev, [row.code]: clean }));
                    }}
                    placeholder="-"
                    placeholderTextColor={colors.mutedForeground}
                    keyboardType="numeric"
                    style={[
                      styles.actualInput,
                      {
                        color: colors.foreground,
                        borderColor: diff !== 0 ? colors.primary : colors.border,
                        backgroundColor: colors.background,
                      },
                    ]}
                  />
                </View>
              </View>

              {hasInput && preview && (
                <View style={[styles.previewRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.diffText, { color: diffColor }]}>
                    {diff === 0
                      ? `App ${row.appStock} → Actual ${parsedActual} | 0 (No Change)`
                      : `App ${row.appStock} → Actual ${parsedActual} | ${
                          diff > 0 ? `+${diff}` : diff
                        }${
                          preview.batchChanges.length > 0
                            ? ` | ${preview.batchChanges.map((b) => b.label).join(", ")}`
                            : ""
                        }`}
                  </Text>
                </View>
              )}
            </View>
          );
        })}
      </KeyboardAwareScrollViewCompat>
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
  scrollContent: { padding: 14, gap: 10 },
  topActionBar: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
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
  card: { borderRadius: 12, padding: 12, gap: 8 },
  rowMain: { flexDirection: "row", alignItems: "center", gap: 12 },
  codeBadgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  codeText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  newStockBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  newStockText: { fontSize: 10, fontFamily: "Inter_700Bold" },
  nameText: { fontSize: 14, fontFamily: "Inter_700Bold", marginTop: 1 },
  appStockText: { fontSize: 12, fontFamily: "Inter_600SemiBold", marginTop: 3 },
  inputCol: { alignItems: "center", gap: 3 },
  inputLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  actualInput: {
    width: 68,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    paddingVertical: 0,
  },
  previewRow: { borderTopWidth: 1, paddingTop: 8, gap: 3 },
  diffText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  batchPreview: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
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
    marginTop: 4,
  },
  confirmBtnText: { color: "#222222", fontSize: 15, fontFamily: "Inter_700Bold" },
});
