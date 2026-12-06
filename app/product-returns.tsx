import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useProductReturns } from "@/context/ProductReturnsContext";
import { useTheme } from "@/context/ThemeContext";
import {
  getReturnStatusCounts,
  getReturnTotalPacks,
  ProductReturnRecord,
  ProductReturnStatus,
} from "@/utils/productReturns";
import { formatStockDate } from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { Href, router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type ReturnFilter = "All" | "Draft" | "Dispatched" | "Completed";

function getStatusBadgeStyle(status: ProductReturnStatus, isDark: boolean) {
  if (status === "Draft") {
    return {
      bg: isDark ? "rgba(148,163,184,0.18)" : "#F1F5F9",
      border: isDark ? "#475569" : "#CBD5E1",
      text: isDark ? "#CBD5E1" : "#475569",
      label: "Draft",
    };
  }
  if (status === "Dispatched – Awaiting Credit") {
    return {
      bg: isDark ? "rgba(245,158,11,0.18)" : "#FEF3C7",
      border: isDark ? "#D97706" : "#F59E0B",
      text: isDark ? "#FBBF24" : "#B45309",
      label: "Dispatched – Awaiting Credit",
    };
  }
  return {
    bg: isDark ? "rgba(16,185,129,0.18)" : "#DCFCE7",
    border: isDark ? "#10B981" : "#22C55E",
    text: isDark ? "#34D399" : "#15803D",
    label: "Completed",
  };
}

export default function ProductReturnsRegisterScreen() {
  const { colors, isDark } = useTheme();
  const { records } = useProductReturns();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReturnFilter>("All");

  const counts = useMemo(() => getReturnStatusCounts(records), [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((rec) => {
      if (filter === "Draft" && rec.status !== "Draft") return false;
      if (
        filter === "Dispatched" &&
        rec.status !== "Dispatched – Awaiting Credit"
      ) {
        return false;
      }
      if (filter === "Completed" && rec.status !== "Completed") return false;

      if (!q) return true;
      if (rec.referenceNo.toLowerCase().includes(q)) return true;
      return rec.items.some(
        (item) =>
          item.productName.toLowerCase().includes(q) ||
          item.productCode.toLowerCase().includes(q)
      );
    });
  }, [records, filter, search]);

  const handleOpenDetail = (rec: ProductReturnRecord) => {
    Haptics.selectionAsync();
    router.push({
      pathname: "/product-return-detail",
      params: { returnId: rec.id },
    });
  };

  const handleNewReturn = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push("/product-return-form" as Href);
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Product Returns"
        subtitle={`${counts.total} ${counts.total === 1 ? "return" : "returns"} · ${counts.dispatched} awaiting credit`}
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
        <PrimaryCtaButton
          label="New Product Return"
          iconName="add"
          onPress={handleNewReturn}
        />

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
            placeholder="Search reference (PR-001) or product..."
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

        {/* Status Filter Pills */}
        <View style={styles.filterRow}>
          {(
            [
              { key: "All", label: `All (${counts.total})` },
              { key: "Draft", label: `Draft (${counts.draft})` },
              { key: "Dispatched", label: `Dispatched (${counts.dispatched})` },
              { key: "Completed", label: `Completed (${counts.completed})` },
            ] as { key: ReturnFilter; label: string }[]
          ).map((pill) => {
            const active = filter === pill.key;
            return (
              <TouchableOpacity
                key={pill.key}
                onPress={() => {
                  Haptics.selectionAsync();
                  setFilter(pill.key);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? colors.primary : colors.pillBg,
                    borderColor: active ? colors.primary : colors.divider,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: active ? colors.primaryForeground : colors.pillText },
                  ]}
                >
                  {pill.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Register List */}
        {filteredRecords.length === 0 ? (
          <View
            style={[
              getCardStyle(isDark, 0),
              styles.emptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Feather
              name="corner-up-left"
              size={34}
              color={colors.mutedForeground}
            />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              {records.length === 0
                ? "No Product Returns Yet"
                : "No Matching Returns"}
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              {records.length === 0
                ? "Tap New Product Return to create a return draft from your active stock batches."
                : "Try a different filter or search term."}
            </Text>
          </View>
        ) : (
          filteredRecords.map((rec) => {
            const totalPacks = getReturnTotalPacks(rec);
            const productCount = rec.items.length;
            const badge = getStatusBadgeStyle(rec.status, isDark);

            return (
              <TouchableOpacity
                key={rec.id}
                onPress={() => handleOpenDetail(rec)}
                style={[
                  getCardStyle(isDark, 0),
                  styles.returnCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
                activeOpacity={0.82}
              >
                <View style={styles.cardTopRow}>
                  <Text style={[styles.refNo, { color: colors.foreground }]}>
                    {rec.referenceNo}
                  </Text>
                  <View
                    style={[
                      styles.statusBadge,
                      {
                        backgroundColor: badge.bg,
                        borderColor: badge.border,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.statusBadgeText, { color: badge.text }]}
                      numberOfLines={1}
                    >
                      {badge.label}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardMetaRow}>
                  <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                    Date: {formatStockDate(rec.returnDate)}
                  </Text>
                  <Text style={[styles.metaText, { color: colors.mutedForeground }]}>
                    {productCount} {productCount === 1 ? "product" : "products"} ·{" "}
                    <Text style={{ color: colors.foreground, fontFamily: "Inter_700Bold" }}>
                      {totalPacks} {totalPacks === 1 ? "pack" : "packs"}
                    </Text>
                  </Text>
                </View>

                {rec.reason ? (
                  <Text
                    style={[styles.reasonText, { color: colors.mutedForeground }]}
                    numberOfLines={1}
                  >
                    Reason: {rec.reason}
                  </Text>
                ) : null}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 100,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 8,
    marginTop: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    marginTop: 4,
  },
  emptySub: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    lineHeight: 19,
  },
  returnCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  refNo: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  statusBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  cardMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  reasonText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
});
