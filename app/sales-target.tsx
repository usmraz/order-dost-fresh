import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { CATEGORIES } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useSalesTargets } from "@/context/SalesTargetContext";
import { useTheme } from "@/context/ThemeContext";
import { fmtRs } from "@/utils/orderReport";
import {
  createYearlyTarget,
  getYearlyTotalTarget,
  MONTH_LABELS,
  splitAnnualTargetEqually,
  TargetInputMode,
} from "@/utils/salesTarget";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const FULL_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function cleanDigits(text: string): string {
  return text.replace(/[^0-9]/g, "");
}

export default function SalesTargetScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const { targetsByYear, saveYearlyTarget } = useSalesTargets();
  const insets = useSafeAreaInsets();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [inputMode, setInputMode] = useState<TargetInputMode>("monthly");
  const [annualText, setAnnualText] = useState<string>("");
  const [monthTexts, setMonthTexts] = useState<string[]>(() => Array(12).fill(""));
  const [productTargets, setProductTargets] = useState<Record<string, string>>({});
  const [categoryTargets, setCategoryTargets] = useState<Record<string, string>>({});
  const [showOptionalSection, setShowOptionalSection] = useState(false);
  const [optionalTab, setOptionalTab] = useState<"category" | "product">("category");
  const [productSearch, setProductSearch] = useState("");
  const [savedToast, setSavedToast] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const existingYearTarget = targetsByYear[String(selectedYear)];

  // Hydrate form whenever selectedYear or saved target for that year changes
  useEffect(() => {
    const rec = targetsByYear[String(selectedYear)];
    if (rec) {
      setInputMode(rec.inputMode);
      const total = getYearlyTotalTarget(rec);
      setAnnualText(rec.annualInputTotal > 0 ? String(rec.annualInputTotal) : total > 0 ? String(total) : "");
      setMonthTexts(rec.monthlyTargets.map((v) => (v > 0 ? String(v) : "")));
      const nextProd: Record<string, string> = {};
      for (const [k, v] of Object.entries(rec.productTargets)) {
        if (v > 0) nextProd[k] = String(v);
      }
      setProductTargets(nextProd);
      const nextCat: Record<string, string> = {};
      for (const [k, v] of Object.entries(rec.categoryTargets)) {
        if (v > 0) nextCat[k] = String(v);
      }
      setCategoryTargets(nextCat);
    } else {
      setInputMode("monthly");
      setAnnualText("");
      setMonthTexts(Array(12).fill(""));
      setProductTargets({});
      setCategoryTargets({});
    }
  }, [selectedYear, targetsByYear]);

  const yearChoices = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1, selectedYear]);
    for (const k of Object.keys(targetsByYear)) {
      const y = Number(k);
      if (Number.isInteger(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [currentYear, selectedYear, targetsByYear]);

  const monthlyNumbers = useMemo(
    () => monthTexts.map((t) => Number(cleanDigits(t)) || 0),
    [monthTexts]
  );

  const totalMonthTarget = useMemo(
    () => monthlyNumbers.reduce((sum, n) => sum + n, 0),
    [monthlyNumbers]
  );

  const configuredMonthsCount = useMemo(
    () => monthlyNumbers.filter((n) => n > 0).length,
    [monthlyNumbers]
  );

  const optionalSummary = useMemo(() => {
    let catCount = 0;
    let catSum = 0;
    for (const val of Object.values(categoryTargets)) {
      const n = Number(cleanDigits(val)) || 0;
      if (n > 0) {
        catCount += 1;
        catSum += n;
      }
    }
    let prodCount = 0;
    let prodSum = 0;
    for (const val of Object.values(productTargets)) {
      const n = Number(cleanDigits(val)) || 0;
      if (n > 0) {
        prodCount += 1;
        prodSum += n;
      }
    }
    return { catCount, catSum, prodCount, prodSum };
  }, [categoryTargets, productTargets]);

  const activeProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return data.products
      .filter((p) => !p.archived)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
  }, [data.products, productSearch]);

  const handleAnnualInputChange = (text: string) => {
    const cleaned = cleanDigits(text);
    setAnnualText(cleaned);
    const total = Number(cleaned) || 0;
    const split = splitAnnualTargetEqually(total);
    setMonthTexts(split.map((n) => (n > 0 ? String(n) : "")));
  };

  const handleMonthChange = (monthIndex: number, text: string) => {
    const cleaned = cleanDigits(text);
    setMonthTexts((prev) => {
      const next = [...prev];
      next[monthIndex] = cleaned;
      return next;
    });
  };

  const handleSave = async () => {
    const numericProductTargets: Record<string, number> = {};
    for (const [code, raw] of Object.entries(productTargets)) {
      const val = Number(cleanDigits(raw)) || 0;
      if (val > 0) numericProductTargets[code] = val;
    }

    const numericCategoryTargets: Record<string, number> = {};
    for (const [cat, raw] of Object.entries(categoryTargets)) {
      const val = Number(cleanDigits(raw)) || 0;
      if (val > 0) numericCategoryTargets[cat] = val;
    }

    const yearlyRecord = createYearlyTarget({
      year: selectedYear,
      inputMode,
      annualInputTotal:
        inputMode === "annual_split" ? Number(cleanDigits(annualText)) || 0 : totalMonthTarget,
      monthlyTargets: monthlyNumbers,
      productTargets: numericProductTargets,
      categoryTargets: numericCategoryTargets,
    });

    await saveYearlyTarget(yearlyRecord);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSavedToast(true);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setSavedToast(false), 2200);
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Sales Target"
        subtitle={`Target Sheet · ${selectedYear}`}
        showBack
      />

      <KeyboardAwareScrollViewCompat
        headerHeight={64}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {savedToast && (
          <View style={[styles.savedBanner, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={16} color="#FFFFFF" />
            <Text style={styles.savedBannerText}>
              Saved Sales Target for {selectedYear}
            </Text>
          </View>
        )}

        {/* Year Selector */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <View style={styles.cardHeaderRow}>
            <SectionHeader>SELECT YEAR</SectionHeader>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: existingYearTarget
                    ? colors.successTintBg
                    : colors.pillBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color: existingYearTarget ? colors.success : colors.pillText,
                  },
                ]}
              >
                {existingYearTarget ? `Saved (${selectedYear})` : "Not Set Yet"}
              </Text>
            </View>
          </View>

          <View style={styles.yearChipsRow}>
            {yearChoices.map((yr) => {
              const active = yr === selectedYear;
              const hasSaved = Boolean(targetsByYear[String(yr)]);
              return (
                <TouchableOpacity
                  key={yr}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setSelectedYear(yr);
                  }}
                  style={[
                    styles.yearChip,
                    {
                      backgroundColor: active ? colors.primary : colors.pillBg,
                      borderColor: active ? colors.primary : colors.divider,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.yearChipText,
                      { color: active ? "#FFFFFF" : colors.pillText },
                    ]}
                  >
                    {yr}
                    {hasSaved ? " ✓" : ""}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Target Details Summary */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <SectionHeader>TARGET DETAILS ({selectedYear})</SectionHeader>
          <View style={styles.summaryGrid}>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                Total Target for Year
              </Text>
              <Text selectable style={[styles.summaryVal, { color: colors.titleText }]}>
                {fmtRs(totalMonthTarget)}
              </Text>
            </View>
            <View
              style={[
                styles.summaryBox,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                Month-wise Set
              </Text>
              <Text style={[styles.summaryVal, { color: colors.primaryText }]}>
                {configuredMonthsCount} / 12 Months
              </Text>
            </View>
          </View>

          <Text style={[styles.summaryFootnote, { color: colors.mutedForeground }]}>
            {optionalSummary.catCount === 0 && optionalSummary.prodCount === 0
              ? "Product & Category Targets: None set (using Total Target only)"
              : `Optional Targets: ${optionalSummary.catCount} categories (${fmtRs(
                  optionalSummary.catSum
                )}) · ${optionalSummary.prodCount} products (${fmtRs(
                  optionalSummary.prodSum
                )})`}
          </Text>
        </View>

        {/* Input Option Selector: Option A (Month-wise) vs Option B (Total for Year) */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <SectionHeader>TARGET INPUT METHOD</SectionHeader>

          <View style={styles.optionRow}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setInputMode("monthly");
              }}
              style={[
                styles.optionBtn,
                {
                  backgroundColor:
                    inputMode === "monthly" ? colors.primary : colors.pillBg,
                  borderColor:
                    inputMode === "monthly" ? colors.primary : colors.divider,
                },
              ]}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.optionBtnTitle,
                  { color: inputMode === "monthly" ? "#FFFFFF" : colors.pillText },
                ]}
              >
                Option A: Month-wise
              </Text>
              <Text
                style={[
                  styles.optionBtnSub,
                  {
                    color:
                      inputMode === "monthly"
                        ? "rgba(255,255,255,0.88)"
                        : colors.mutedForeground,
                  },
                ]}
              >
                Enter each month (Jan–Dec)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                setInputMode("annual_split");
                if (!annualText && totalMonthTarget > 0) {
                  setAnnualText(String(totalMonthTarget));
                }
              }}
              style={[
                styles.optionBtn,
                {
                  backgroundColor:
                    inputMode === "annual_split" ? colors.primary : colors.pillBg,
                  borderColor:
                    inputMode === "annual_split" ? colors.primary : colors.divider,
                },
              ]}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.optionBtnTitle,
                  {
                    color:
                      inputMode === "annual_split" ? "#FFFFFF" : colors.pillText,
                  },
                ]}
              >
                Option B: Total for Year
              </Text>
              <Text
                style={[
                  styles.optionBtnSub,
                  {
                    color:
                      inputMode === "annual_split"
                        ? "rgba(255,255,255,0.88)"
                        : colors.mutedForeground,
                  },
                ]}
              >
                Auto-split equally to 12 months
              </Text>
            </TouchableOpacity>
          </View>

          {inputMode === "annual_split" && (
            <View
              style={[
                styles.annualInputCard,
                { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
              ]}
            >
              <Text style={[styles.inputFieldLabel, { color: colors.titleText }]}>
                Total Annual Target for {selectedYear} (Rs)
              </Text>
              <View
                style={[
                  styles.rsInputRow,
                  { backgroundColor: colors.inputBg, borderColor: colors.input },
                ]}
              >
                <Text style={[styles.rsPrefix, { color: colors.mutedForeground }]}>Rs</Text>
                <TextInput
                  value={annualText}
                  onChangeText={handleAnnualInputChange}
                  keyboardType="number-pad"
                  placeholder="Enter total annual amount..."
                  placeholderTextColor={colors.mutedForeground}
                  style={[styles.numericInput, { color: colors.foreground }]}
                />
              </View>
              <Text style={[styles.helperText, { color: colors.mutedForeground }]}>
                Automatically divides equally across Jan–Dec below. You can still edit any individual month afterward.
              </Text>
            </View>
          )}
        </View>

        {/* Month-wise Targets (Jan to Dec) */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <View style={styles.cardHeaderRow}>
            <SectionHeader>MONTH-WISE TARGETS ({selectedYear})</SectionHeader>
            <Text style={[styles.totalInlineText, { color: colors.primaryText }]}>
              {fmtRs(totalMonthTarget)}
            </Text>
          </View>

          <View style={styles.monthsGrid}>
            {MONTH_LABELS.map((shortLabel, idx) => (
              <View
                key={shortLabel}
                style={[
                  styles.monthInputBox,
                  { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
                ]}
              >
                <Text style={[styles.monthNameLabel, { color: colors.titleText }]}>
                  {FULL_MONTH_NAMES[idx]}
                </Text>
                <View
                  style={[
                    styles.rsInputRowCompact,
                    { backgroundColor: colors.inputBg, borderColor: colors.input },
                  ]}
                >
                  <Text style={[styles.rsPrefixCompact, { color: colors.mutedForeground }]}>
                    Rs
                  </Text>
                  <TextInput
                    value={monthTexts[idx]}
                    onChangeText={(txt) => handleMonthChange(idx, txt)}
                    keyboardType="number-pad"
                    placeholder="0"
                    placeholderTextColor={colors.mutedForeground}
                    style={[styles.numericInputCompact, { color: colors.foreground }]}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>

        {/* Optional Product-wise / Category-wise Targets */}
        <View style={[getCardStyle(isDark, 16), styles.card]}>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              setShowOptionalSection((v) => !v);
            }}
            style={styles.cardHeaderRow}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <SectionHeader>PRODUCT &amp; CATEGORY TARGETS (OPTIONAL)</SectionHeader>
              <Text style={[styles.helperText, { color: colors.mutedForeground }]}>
                Leave blank to use Total Target only.
              </Text>
            </View>
            <Feather
              name={showOptionalSection ? "chevron-up" : "chevron-down"}
              size={20}
              color={colors.titleText}
            />
          </TouchableOpacity>

          {showOptionalSection && (
            <View style={{ gap: 12 }}>
              <View style={styles.optionalTabsRow}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setOptionalTab("category");
                  }}
                  style={[
                    styles.optionalTabBtn,
                    {
                      backgroundColor:
                        optionalTab === "category" ? colors.primary : colors.pillBg,
                      borderColor:
                        optionalTab === "category" ? colors.primary : colors.divider,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionalTabText,
                      {
                        color:
                          optionalTab === "category" ? "#FFFFFF" : colors.pillText,
                      },
                    ]}
                  >
                    By Category ({CATEGORIES.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setOptionalTab("product");
                  }}
                  style={[
                    styles.optionalTabBtn,
                    {
                      backgroundColor:
                        optionalTab === "product" ? colors.primary : colors.pillBg,
                      borderColor:
                        optionalTab === "product" ? colors.primary : colors.divider,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionalTabText,
                      {
                        color:
                          optionalTab === "product" ? "#FFFFFF" : colors.pillText,
                      },
                    ]}
                  >
                    By Product ({data.products.filter((p) => !p.archived).length})
                  </Text>
                </TouchableOpacity>
              </View>

              {optionalTab === "category" ? (
                <View style={{ gap: 8 }}>
                  {CATEGORIES.map((category) => (
                    <View
                      key={category}
                      style={[
                        styles.optionalRow,
                        {
                          backgroundColor: colors.surfaceInner,
                          borderColor: colors.divider,
                        },
                      ]}
                    >
                      <Text style={[styles.optionalRowTitle, { color: colors.foreground }]}>
                        {category}
                      </Text>
                      <View
                        style={[
                          styles.optionalRsInput,
                          { backgroundColor: colors.inputBg, borderColor: colors.input },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rsPrefixCompact,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          Rs
                        </Text>
                        <TextInput
                          value={categoryTargets[category] ?? ""}
                          onChangeText={(txt) =>
                            setCategoryTargets((prev) => ({
                              ...prev,
                              [category]: cleanDigits(txt),
                            }))
                          }
                          keyboardType="number-pad"
                          placeholder="0"
                          placeholderTextColor={colors.mutedForeground}
                          style={[
                            styles.numericInputCompact,
                            { color: colors.foreground, textAlign: "right" },
                          ]}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: colors.inputBg, borderColor: colors.input },
                    ]}
                  >
                    <Feather name="search" size={15} color={colors.mutedForeground} />
                    <TextInput
                      value={productSearch}
                      onChangeText={setProductSearch}
                      placeholder="Search product name or code..."
                      placeholderTextColor={colors.mutedForeground}
                      style={[styles.searchInput, { color: colors.foreground }]}
                    />
                  </View>

                  {activeProducts.map((product) => (
                    <View
                      key={product.code}
                      style={[
                        styles.optionalRow,
                        {
                          backgroundColor: colors.surfaceInner,
                          borderColor: colors.divider,
                        },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text
                          style={[styles.optionalRowTitle, { color: colors.foreground }]}
                        >
                          {product.name}
                        </Text>
                        <Text
                          style={[
                            styles.optionalRowSub,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          #{product.code} · {product.category}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.optionalRsInput,
                          { backgroundColor: colors.inputBg, borderColor: colors.input },
                        ]}
                      >
                        <Text
                          style={[
                            styles.rsPrefixCompact,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          Rs
                        </Text>
                        <TextInput
                          value={productTargets[product.code] ?? ""}
                          onChangeText={(txt) =>
                            setProductTargets((prev) => ({
                              ...prev,
                              [product.code]: cleanDigits(txt),
                            }))
                          }
                          keyboardType="number-pad"
                          placeholder="0"
                          placeholderTextColor={colors.mutedForeground}
                          style={[
                            styles.numericInputCompact,
                            { color: colors.foreground, textAlign: "right" },
                          ]}
                        />
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>

        {/* Tactile Primary Save CTA */}
        <PrimaryCtaButton
          label={`Save ${selectedYear} Target`}
          iconName="check"
          onPress={handleSave}
        />
      </KeyboardAwareScrollViewCompat>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  card: { gap: 12 },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  savedBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  savedBannerText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusBadgeText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  yearChipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  yearChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  yearChipText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },

  summaryGrid: { flexDirection: "row", gap: 8 },
  summaryBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  summaryLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  summaryVal: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
  summaryFootnote: { fontSize: 12, fontFamily: "Inter_500Medium", lineHeight: 17 },

  optionRow: { flexDirection: "row", gap: 8 },
  optionBtn: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  optionBtnTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  optionBtnSub: { fontSize: 11, fontFamily: "Inter_500Medium", lineHeight: 15 },

  annualInputCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  inputFieldLabel: { fontSize: 13, fontFamily: "Inter_700Bold" },
  rsInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
  },
  rsPrefix: { fontSize: 13, fontFamily: "Inter_700Bold" },
  numericInput: {
    flex: 1,
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  helperText: { fontSize: 12, fontFamily: "Inter_500Medium", lineHeight: 17 },

  totalInlineText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
  monthsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  monthInputBox: {
    width: "48.5%",
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  monthNameLabel: { fontSize: 12, fontFamily: "Inter_700Bold" },
  rsInputRowCompact: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    height: 38,
    gap: 5,
  },
  rsPrefixCompact: { fontSize: 11, fontFamily: "Inter_700Bold" },
  numericInputCompact: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
  },

  optionalTabsRow: { flexDirection: "row", gap: 8 },
  optionalTabBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  optionalTabText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  optionalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  optionalRowTitle: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  optionalRowSub: { fontSize: 11, fontFamily: "Inter_500Medium" },
  optionalRsInput: {
    width: 126,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    height: 38,
    gap: 4,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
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
});
