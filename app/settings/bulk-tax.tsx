import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { Product } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { getProductTaxType, TaxType } from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type TaxFilter = "all" | "Exempt" | "Taxable";

export default function BulkTaxListScreen() {
  const { colors, isDark } = useTheme();
  const { data, setProducts } = useAppData();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<TaxFilter>("all");
  const [draftMap, setDraftMap] = useState<Record<string, TaxType>>(() => {
    const initial: Record<string, TaxType> = {};
    for (const p of data.products) {
      initial[p.code] = getProductTaxType(p);
    }
    return initial;
  });
  const [selectedCodes, setSelectedCodes] = useState<Record<string, boolean>>({});

  const getDraftTaxType = useCallback(
    (p: Product): TaxType => draftMap[p.code] ?? getProductTaxType(p),
    [draftMap]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      const t = getDraftTaxType(p);
      if (filter !== "all" && t !== filter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [data.products, getDraftTaxType, filter, search]);

  const counts = useMemo(() => {
    let taxable = 0;
    let exempt = 0;
    for (const p of data.products) {
      if (getDraftTaxType(p) === "Taxable") taxable += 1;
      else exempt += 1;
    }
    return { all: data.products.length, taxable, exempt };
  }, [data.products, getDraftTaxType]);

  const changedCount = useMemo(() => {
    let count = 0;
    for (const p of data.products) {
      if (getDraftTaxType(p) !== getProductTaxType(p)) count += 1;
    }
    return count;
  }, [data.products, getDraftTaxType]);

  const tickedList = useMemo(
    () => Object.keys(selectedCodes).filter((code) => selectedCodes[code]),
    [selectedCodes]
  );

  const toggleSelectCode = (code: string) => {
    Haptics.selectionAsync();
    setSelectedCodes((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  const setProductTax = (code: string, taxType: TaxType) => {
    Haptics.selectionAsync();
    setDraftMap((prev) => ({
      ...prev,
      [code]: taxType,
    }));
  };

  const handleBulkApplySelected = (taxType: TaxType) => {
    if (tickedList.length === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDraftMap((prev) => {
      const next = { ...prev };
      for (const code of tickedList) {
        next[code] = taxType;
      }
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    Haptics.selectionAsync();
    const allVisibleSelected =
      filtered.length > 0 && filtered.every((p) => selectedCodes[p.code]);
    if (allVisibleSelected) {
      setSelectedCodes((prev) => {
        const next = { ...prev };
        for (const p of filtered) delete next[p.code];
        return next;
      });
    } else {
      setSelectedCodes((prev) => {
        const next = { ...prev };
        for (const p of filtered) next[p.code] = true;
        return next;
      });
    }
  };

  const handleSaveAll = () => {
    const updatedProducts = data.products.map((p) => ({
      ...p,
      taxType: getDraftTaxType(p),
    }));
    setProducts(updatedProducts);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    confirmAction(
      "Saved",
      `Tax types saved for ${data.products.length} products (${changedCount} updated).`,
      () => router.back(),
      "OK"
    );
  };

  const footerPad = Math.max(Platform.OS === "web" ? 20 : insets.bottom + 12, 16);

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Bulk Tax List"
        subtitle={`${counts.taxable} Taxable · ${counts.exempt} Exempt`}
        showBack
      />

      {/* Search Bar */}
      <View style={[styles.searchRow, { borderBottomColor: colors.divider }]}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.inputBg, borderColor: colors.input },
          ]}
        >
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search product name or code..."
            placeholderTextColor={colors.mutedForeground}
            numberOfLines={1}
            multiline={false}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {search !== "" && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Filter Pills + Select Visible */}
      <View style={[styles.filterRow, { borderBottomColor: colors.divider }]}>
        {(
          [
            { key: "all", label: `All (${counts.all})` },
            { key: "Exempt", label: `Exempt (${counts.exempt})` },
            { key: "Taxable", label: `Taxable (${counts.taxable})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => {
                Haptics.selectionAsync();
                setFilter(tab.key);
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
                  { color: active ? "#FFFFFF" : colors.pillText },
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          onPress={handleSelectAllVisible}
          style={[
            styles.selectAllBtn,
            {
              backgroundColor: colors.pillBg,
              borderColor: colors.divider,
            },
          ]}
          activeOpacity={0.8}
        >
          <Feather name="check-square" size={13} color={colors.primaryText} />
          <Text style={[styles.selectAllText, { color: colors.primaryText }]}>
            {filtered.length > 0 && filtered.every((p) => selectedCodes[p.code])
              ? "Unselect"
              : "Tick All"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Bulk action bar when 1+ ticked */}
      {tickedList.length > 0 && (
        <View
          style={[
            styles.bulkBar,
            {
              backgroundColor: isDark ? "rgba(255,184,0,0.14)" : colors.heroTintBg,
              borderBottomColor: colors.divider,
            },
          ]}
        >
          <Text style={[styles.bulkBarLabel, { color: colors.foreground }]}>
            {tickedList.length} selected:
          </Text>
          <TouchableOpacity
            onPress={() => handleBulkApplySelected("Taxable")}
            style={[styles.bulkBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.85}
          >
            <Text style={styles.bulkBtnText}>Set Taxable</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleBulkApplySelected("Exempt")}
            style={[styles.bulkBtn, { backgroundColor: "#64748B" }]}
            activeOpacity={0.85}
          >
            <Text style={styles.bulkBtnText}>Set Exempt</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(p) => p.code}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const taxType = getDraftTaxType(item);
          const isTaxable = taxType === "Taxable";
          const isChecked = Boolean(selectedCodes[item.code]);

          return (
            <View style={[getCardStyle(isDark, 14), styles.rowCard]}>
              <Pressable
                onPress={() => toggleSelectCode(item.code)}
                style={styles.checkboxHit}
                hitSlop={6}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: isChecked ? colors.primary : "transparent",
                      borderColor: isChecked ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {isChecked && <Feather name="check" size={13} color="#FFFFFF" />}
                </View>
              </Pressable>

              <Pressable
                onPress={() => toggleSelectCode(item.code)}
                style={styles.rowInfo}
              >
                <Text
                  style={[styles.rowName, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
                <Text
                  style={[styles.rowSub, { color: colors.mutedForeground }]}
                  numberOfLines={1}
                >
                  #{item.code} · {item.category}
                </Text>
              </Pressable>

              <View
                style={[
                  styles.segmentedWrap,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <TouchableOpacity
                  onPress={() => setProductTax(item.code, "Exempt")}
                  style={[
                    styles.segOption,
                    !isTaxable && { backgroundColor: "#64748B" },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: !isTaxable ? "#FFFFFF" : colors.mutedForeground },
                    ]}
                  >
                    Exempt
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setProductTax(item.code, "Taxable")}
                  style={[
                    styles.segOption,
                    isTaxable && { backgroundColor: colors.primary },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: isTaxable ? "#FFFFFF" : colors.mutedForeground },
                    ]}
                  >
                    Taxable
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Feather name="inbox" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              No matching products
            </Text>
          </View>
        }
      />

      <View
        style={[
          styles.footer,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.divider,
            paddingBottom: footerPad,
          },
        ]}
      >
        <PrimaryCtaButton
          label={changedCount > 0 ? `Save Changes (${changedCount})` : "Save Tax List"}
          iconName="check"
          onPress={handleSaveAll}
        />
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  selectAllBtn: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  selectAllText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  bulkBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  bulkBarLabel: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  bulkBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bulkBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  listContent: {
    padding: 14,
    gap: 8,
    paddingBottom: 24,
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    gap: 10,
  },
  checkboxHit: {
    padding: 2,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  rowSub: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  segmentedWrap: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  segOption: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
  },
  segText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  emptyBox: {
    alignItems: "center",
    paddingTop: 48,
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  footer: {
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
});
