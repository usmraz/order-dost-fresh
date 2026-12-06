import {
 CATEGORIES,
 Category,
 Product } from "@/constants/defaultData";
import { getPrimaryCtaStyle } from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";
import {
  applyPriceListUpdates,
  ApplyPriceUpdatesResult,
  DuplicateInPdfChoice,
  DuplicateResolution,
  normalizeCode,
  PriceListComparison,
} from "@/utils/priceListPdf";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React,
 { useEffect,
 useMemo,
 useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface PriceListUpdateModalProps {
  visible: boolean;
  fileName: string;
  comparison: PriceListComparison | null;
  currentProducts: Product[];
  onBackupBeforeApply: (products: Product[]) => Promise<{ fileName: string; location: string }>;
  onApplyProducts: (nextProducts: Product[]) => void;
  onClose: () => void;
}

function fmtRs(n: number): string {
  return `₨ ${n.toLocaleString("en-PK")}`;
}

function formatOrderDateShort(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function PriceListUpdateModal({
  visible,
  fileName,
  comparison,
  currentProducts,
  onBackupBeforeApply,
  onApplyProducts,
  onClose,
}: PriceListUpdateModalProps) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [confirmedPriceCodes, setConfirmedPriceCodes] = useState<Set<string>>(new Set());
  const [selectedNewProducts, setSelectedNewProducts] = useState<Map<string, Category>>(new Map());
  const [confirmedCodeChangedIds, setConfirmedCodeChangedIds] = useState<Set<string>>(new Set());
  const [duplicateInSamePdfChoices, setDuplicateInSamePdfChoices] = useState<
    Map<string, DuplicateInPdfChoice>
  >(new Map());
  const [duplicateResolutions, setDuplicateResolutions] = useState<Map<string, DuplicateResolution>>(
    new Map()
  );
  const [confirmedPacksizeDiffCodes, setConfirmedPacksizeDiffCodes] = useState<Set<string>>(
    new Set()
  );
  const [discontinuedCodes, setDiscontinuedCodes] = useState<Set<string>>(new Set());

  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [applyResult, setApplyResult] = useState<{
    stats: ApplyPriceUpdatesResult;
    backupInfo: string;
  } | null>(null);

  // Reset selections whenever a new comparison is loaded
  useEffect(() => {
    if (!comparison) return;
    setConfirmedPriceCodes(
      new Set(comparison.priceChanged.map((item) => normalizeCode(item.existingProduct.code)))
    );
    setSelectedNewProducts(new Map());
    setConfirmedCodeChangedIds(new Set());
    setDuplicateInSamePdfChoices(new Map());
    const dupMap = new Map<string, DuplicateResolution>();
    for (const d of comparison.duplicateCodes) {
      dupMap.set(d.normalizedCode, {
        selectedRowId: null,
        category: d.existingProduct?.category ?? "Core",
      });
    }
    setDuplicateResolutions(dupMap);
    setConfirmedPacksizeDiffCodes(new Set());
    setDiscontinuedCodes(new Set());
    setApplying(false);
    setApplyError("");
    setApplyResult(null);
  }, [comparison]);

  const unresolvedSamePdfCount = useMemo(() => {
    if (!comparison) return 0;
    return comparison.duplicateInSamePdf.filter((g) => !duplicateInSamePdfChoices.has(g.id)).length;
  }, [comparison, duplicateInSamePdfChoices]);

  const pendingActionCount = useMemo(() => {
    if (!comparison) return 0;
    let dupSelected = 0;
    for (const res of duplicateResolutions.values()) {
      if (res.selectedRowId) dupSelected++;
    }
    return (
      confirmedPriceCodes.size +
      selectedNewProducts.size +
      confirmedCodeChangedIds.size +
      duplicateInSamePdfChoices.size +
      dupSelected +
      confirmedPacksizeDiffCodes.size +
      discontinuedCodes.size
    );
  }, [
    comparison,
    confirmedPriceCodes,
    selectedNewProducts,
    confirmedCodeChangedIds,
    duplicateInSamePdfChoices,
    duplicateResolutions,
    confirmedPacksizeDiffCodes,
    discontinuedCodes,
  ]);

  const togglePriceChanged = (code: string) => {
    Haptics.selectionAsync();
    const key = normalizeCode(code);
    setConfirmedPriceCodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllPriceChanged = () => {
    if (!comparison) return;
    Haptics.selectionAsync();
    if (confirmedPriceCodes.size === comparison.priceChanged.length) {
      setConfirmedPriceCodes(new Set());
    } else {
      setConfirmedPriceCodes(
        new Set(comparison.priceChanged.map((i) => normalizeCode(i.existingProduct.code)))
      );
    }
  };

  const toggleNewProduct = (code: string) => {
    Haptics.selectionAsync();
    const key = normalizeCode(code);
    setSelectedNewProducts((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, "Core");
      return next;
    });
  };

  const setNewProductCategory = (code: string, category: Category) => {
    Haptics.selectionAsync();
    const key = normalizeCode(code);
    setSelectedNewProducts((prev) => {
      const next = new Map(prev);
      next.set(key, category);
      return next;
    });
  };

  const toggleAllNewProducts = () => {
    if (!comparison) return;
    Haptics.selectionAsync();
    if (selectedNewProducts.size === comparison.newProducts.length) {
      setSelectedNewProducts(new Map());
    } else {
      const next = new Map<string, Category>();
      for (const item of comparison.newProducts) {
        const key = normalizeCode(item.pdfRow.code);
        next.set(key, selectedNewProducts.get(key) ?? "Core");
      }
      setSelectedNewProducts(next);
    }
  };

  const toggleCodeChanged = (id: string) => {
    Haptics.selectionAsync();
    setConfirmedCodeChangedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectDuplicateRow = (normCode: string, rowId: string | null) => {
    Haptics.selectionAsync();
    setDuplicateResolutions((prev) => {
      const next = new Map(prev);
      const curr = next.get(normCode) ?? { selectedRowId: null, category: "Core" };
      next.set(normCode, { ...curr, selectedRowId: rowId });
      return next;
    });
  };

  const setDuplicateCategory = (normCode: string, category: Category) => {
    Haptics.selectionAsync();
    setDuplicateResolutions((prev) => {
      const next = new Map(prev);
      const curr = next.get(normCode) ?? { selectedRowId: null, category: "Core" };
      next.set(normCode, { ...curr, category });
      return next;
    });
  };

  const togglePacksizeDiff = (code: string) => {
    Haptics.selectionAsync();
    const key = normalizeCode(code);
    setConfirmedPacksizeDiffCodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const setSamePdfDuplicateChoice = (
    groupId: string,
    mode: "keep_both" | "keep_one",
    keepCode?: string,
    defaultCategories: Record<string, Category> = {}
  ) => {
    Haptics.selectionAsync();
    setDuplicateInSamePdfChoices((prev) => {
      const next = new Map(prev);
      const curr = next.get(groupId);
      next.set(groupId, {
        mode,
        keepCode,
        categories: curr?.categories ?? defaultCategories,
      });
      return next;
    });
  };

  const setSamePdfDuplicateCategory = (
    groupId: string,
    codeKey: string,
    category: Category
  ) => {
    Haptics.selectionAsync();
    setDuplicateInSamePdfChoices((prev) => {
      const next = new Map(prev);
      const curr = next.get(groupId);
      if (!curr) return prev;
      next.set(groupId, {
        ...curr,
        categories: { ...curr.categories, [codeKey]: category },
      });
      return next;
    });
  };

  const setDiscontinuedChoice = (code: string, markInactive: boolean) => {
    Haptics.selectionAsync();
    const key = normalizeCode(code);
    setDiscontinuedCodes((prev) => {
      const next = new Set(prev);
      if (markInactive) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const handleApply = async () => {
    if (!comparison || applying || unresolvedSamePdfCount > 0) return;
    setApplying(true);
    setApplyError("");
    try {
      const backup = await onBackupBeforeApply(currentProducts);
      const result = applyPriceListUpdates({
        currentProducts,
        comparison,
        confirmedPriceChangedCodes: confirmedPriceCodes,
        selectedNewProducts,
        confirmedCodeChangedIds,
        duplicateInSamePdfChoices,
        duplicateResolutions,
        confirmedPacksizeDiffCodes,
        discontinuedCodes,
      });

      onApplyProducts(result.nextProducts);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setApplyResult({
        stats: result,
        backupInfo: `${backup.fileName} (${backup.location})`,
      });
    } catch (err: any) {
      setApplyError(err?.message ?? "Failed to backup or apply price updates.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setApplying(false);
    }
  };

  if (!comparison) return null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.primary,
              paddingTop: Platform.OS === "web" ? 16 : Math.max(insets.top, 12),
            },
          ]}
        >
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} disabled={applying}>
            <Feather name="x" size={22} color="#fff" />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={styles.headerTitle}>Price List Review</Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {fileName}
            </Text>
          </View>
        </View>

        {applyResult ? (
          <View style={styles.resultContainer}>
            <View
              style={[
                styles.resultCard,
                { backgroundColor: colors.card, borderColor: colors.success },
              ]}
            >
              <View style={[styles.resultIconWrap, { backgroundColor: `${colors.success}18` }]}>
                <Feather name="check-circle" size={38} color={colors.success} />
              </View>
              <Text style={[styles.resultTitle, { color: colors.foreground }]}>
                Price Updates Applied
              </Text>
              <Text style={[styles.resultMainLine, { color: colors.primaryText }]}>
                Prices Updated: {applyResult.stats.pricesUpdated}, New Added:{" "}
                {applyResult.stats.newAdded}, Inactivated: {applyResult.stats.inactivated}
              </Text>
              {applyResult.stats.linkedExisting > 0 && (
                <Text style={[styles.resultSubLine, { color: colors.mutedForeground }]}>
                  Linked unit size on {applyResult.stats.linkedExisting} existing product(s)
                </Text>
              )}
              <View
                style={[
                  styles.backupSavedBox,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
              >
                <Feather name="shield" size={15} color={colors.success} />
                <Text style={[styles.backupSavedText, { color: colors.mutedForeground }]}>
                  Auto-backup saved: {applyResult.backupInfo}
                </Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                style={[styles.doneBtn, getPrimaryCtaStyle(false, 50, isDark)]}
                activeOpacity={0.85}
              >
                <Text style={[styles.doneBtnText, { color: colors.primaryCtaText }]}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <ScrollView
              contentContainerStyle={[
                styles.scrollContent,
                { paddingBottom: Math.max(insets.bottom, 16) + 96 },
              ]}
              showsVerticalScrollIndicator={false}
            >
              {/* Summary Screen Card */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: colors.primary }]}>
                  PARSED SUMMARY (PREVIEW ONLY)
                </Text>

                <View style={styles.summaryList}>
                  <SummaryLine
                    label="Total Products in PDF"
                    value={comparison.totalInPdf}
                    color={colors.foreground}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Matched - Price Same"
                    value={comparison.priceSame.length}
                    color={colors.success}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Matched - Price Changed"
                    value={comparison.priceChanged.length}
                    color={colors.amberText}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="New - In PDF, Not in App"
                    value={comparison.newProducts.length}
                    color={colors.primary}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Not in PDF - Kept As Is"
                    value={comparison.notInPdf.length}
                    color={colors.mutedForeground}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Code Changed - Same BaseName + Packsize, Different CODE"
                    value={comparison.codeChanged.length}
                    color={colors.amberText}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Duplicate in Same PDF"
                    value={comparison.duplicateInSamePdf.length}
                    color={
                      comparison.duplicateInSamePdf.length > 0
                        ? colors.destructive
                        : colors.success
                    }
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Duplicate CODE in PDF"
                    value={comparison.duplicateCodes.length}
                    color={colors.destructive}
                    borderColor={colors.border}
                  />
                  <SummaryLine
                    label="Review Needed"
                    value={comparison.reviewNeededCount}
                    color={comparison.reviewNeededCount > 0 ? colors.destructive : colors.success}
                    borderColor="transparent"
                    bold
                  />
                </View>
              </View>

              {/* LIST 1: Price Changed */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.listHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listTitle, { color: colors.foreground }]}>
                      1. Price Changed ({comparison.priceChanged.length})
                    </Text>
                    <Text style={[styles.listSub, { color: colors.mutedForeground }]}>
                      Category and product name stay unchanged
                    </Text>
                  </View>
                  {comparison.priceChanged.length > 0 && (
                    <TouchableOpacity
                      onPress={toggleAllPriceChanged}
                      style={[
                        styles.selectAllBtn,
                        { backgroundColor: colors.secondary, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.selectAllText, { color: colors.primary }]}>
                        {confirmedPriceCodes.size === comparison.priceChanged.length
                          ? "Uncheck All"
                          : "Confirm All"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {comparison.priceChanged.length === 0 ? (
                  <Text style={[styles.emptyMsg, { color: colors.mutedForeground }]}>
                    No price changes detected.
                  </Text>
                ) : (
                  comparison.priceChanged.map((item) => {
                    const key = normalizeCode(item.existingProduct.code);
                    const checked = confirmedPriceCodes.has(key);
                    const diff = item.newPrice - item.oldPrice;
                    return (
                      <TouchableOpacity
                        key={key}
                        onPress={() => togglePriceChanged(key)}
                        style={[
                          styles.itemCard,
                          {
                            backgroundColor: colors.background,
                            borderColor: checked ? colors.primary : colors.border,
                          },
                        ]}
                        activeOpacity={0.8}
                      >
                        <View style={styles.itemRowTop}>
                          <Checkbox checked={checked} primary={colors.primary} border={colors.border} />
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>
                              #{item.existingProduct.code}
                              {item.pdfRow.unitSize ? ` · ${item.pdfRow.unitSize}` : ""}
                            </Text>
                            <Text style={[styles.itemName, { color: colors.foreground }]}>
                              {item.existingProduct.name}
                            </Text>
                            <View style={styles.priceChangeRow}>
                              <Text style={[styles.oldPriceText, { color: colors.mutedForeground }]}>
                                {fmtRs(item.oldPrice)}
                              </Text>
                              <Feather name="arrow-right" size={13} color={colors.mutedForeground} />
                              <Text style={[styles.newPriceText, { color: colors.primary }]}>
                                {fmtRs(item.newPrice)}
                              </Text>
                              <View
                                style={[
                                  styles.deltaBadge,
                                  {
                                    backgroundColor:
                                      diff > 0 ? `${colors.destructive}18` : `${colors.success}18`,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.deltaText,
                                    { color: diff > 0 ? colors.destructive : colors.success },
                                  ]}
                                >
                                  {diff > 0 ? `+${fmtRs(diff)}` : fmtRs(diff)}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>

              {/* LIST 2: New Products */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.listHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listTitle, { color: colors.foreground }]}>
                      2. New Products ({comparison.newProducts.length})
                    </Text>
                    <Text style={[styles.listSub, { color: colors.mutedForeground }]}>
                      Tick Add to include (unticked = Skip). Pick category for discount rules.
                    </Text>
                  </View>
                  {comparison.newProducts.length > 0 && (
                    <TouchableOpacity
                      onPress={toggleAllNewProducts}
                      style={[
                        styles.selectAllBtn,
                        { backgroundColor: colors.secondary, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.selectAllText, { color: colors.primary }]}>
                        {selectedNewProducts.size === comparison.newProducts.length
                          ? "Skip All"
                          : "Add All"}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {comparison.newProducts.length === 0 ? (
                  <Text style={[styles.emptyMsg, { color: colors.mutedForeground }]}>
                    No new products in PDF.
                  </Text>
                ) : (
                  comparison.newProducts.map((candidate) => {
                    const key = normalizeCode(candidate.pdfRow.code);
                    const chosenCat = selectedNewProducts.get(key);
                    const isChecked = chosenCat !== undefined;

                    return (
                      <View
                        key={key}
                        style={[
                          styles.itemCard,
                          {
                            backgroundColor: colors.background,
                            borderColor: isChecked ? colors.success : colors.border,
                          },
                        ]}
                      >
                        <TouchableOpacity
                          onPress={() => toggleNewProduct(key)}
                          style={styles.itemRowTop}
                          activeOpacity={0.8}
                        >
                          <Checkbox
                            checked={isChecked}
                            primary={colors.success}
                            border={colors.border}
                          />
                          <View style={{ flex: 1, gap: 3 }}>
                            <View style={styles.codeBadgeRow}>
                              <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>
                                #{candidate.pdfRow.code}
                              </Text>
                              <View
                                style={[
                                  styles.actionTag,
                                  {
                                    backgroundColor: isChecked
                                      ? `${colors.success}18`
                                      : colors.muted,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.actionTagText,
                                    {
                                      color: isChecked
                                        ? colors.success
                                        : colors.mutedForeground,
                                    },
                                  ]}
                                >
                                  {isChecked ? "Add" : "Skip"}
                                </Text>
                              </View>
                            </View>
                            <Text style={[styles.itemName, { color: colors.foreground }]}>
                              {candidate.suggestedName}
                            </Text>
                            <Text style={[styles.metaLine, { color: colors.mutedForeground }]}>
                              Packsize: {candidate.pdfRow.unitSize || "—"} · Carton:{" "}
                              {candidate.pdfRow.packSize} packs · {fmtRs(candidate.pdfRow.pricePerPack)}
                            </Text>
                          </View>
                        </TouchableOpacity>

                        {isChecked && (
                          <View style={[styles.catPickerWrap, { borderTopColor: colors.border }]}>
                            <Text style={[styles.catPickerLabel, { color: colors.mutedForeground }]}>
                              Category:
                            </Text>
                            <View style={styles.catChipWrap}>
                              {CATEGORIES.map((cat) => {
                                const active = chosenCat === cat;
                                return (
                                  <TouchableOpacity
                                    key={cat}
                                    onPress={() => setNewProductCategory(key, cat)}
                                    style={[
                                      styles.catChip,
                                      {
                                        backgroundColor: active ? colors.primary : colors.card,
                                        borderColor: active ? colors.primary : colors.border,
                                      },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.catChipText,
                                        { color: active ? "#fff" : colors.foreground },
                                      ]}
                                    >
                                      {cat}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        )}
                      </View>
                    );
                  })
                )}
              </View>

              {/* LIST 3: Review Manually */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.listHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listTitle, { color: colors.foreground }]}>
                      3. Review Manually ({comparison.reviewNeededCount})
                    </Text>
                    <Text style={[styles.listSub, { color: colors.mutedForeground }]}>
                      Duplicate in Same PDF, Code Changed, Duplicate CODE, and Packsize Different
                    </Text>
                  </View>
                </View>

                {comparison.reviewNeededCount === 0 ? (
                  <Text style={[styles.emptyMsg, { color: colors.mutedForeground }]}>
                    No manual review items needed.
                  </Text>
                ) : (
                  <View style={{ gap: 12 }}>
                    {/* Sub-list 0: Duplicate in Same PDF (Same BaseName + Packsize, 2+ codes) */}
                    {comparison.duplicateInSamePdf.length > 0 && (
                      <View style={{ gap: 10 }}>
                        <Text style={[styles.subGroupTitle, { color: colors.destructive }]}>
                          Duplicate in Same PDF ({comparison.duplicateInSamePdf.length})
                        </Text>
                        {comparison.duplicateInSamePdf.map((group) => {
                          const choice = duplicateInSamePdfChoices.get(group.id);
                          const fallbackCat: Category =
                            group.entries.find((e) => e.existingProduct)?.existingProduct
                              ?.category ?? "Core";
                          const defaultCats: Record<string, Category> = {};
                          for (const e of group.entries) {
                            defaultCats[e.normalizedCode] =
                              e.existingProduct?.category ?? fallbackCat;
                          }

                          const uniquePrices = Array.from(
                            new Set(group.entries.map((e) => e.newPrice))
                          );
                          const priceHeading = uniquePrices.map((p) => fmtRs(p)).join(" / ");
                          const isResolved = Boolean(choice);

                          // Determine if any brand-new code (not in App) will be kept active
                          const activeNewEntries = choice
                            ? group.entries.filter((e) => {
                                if (e.existingProduct) return false;
                                return (
                                  choice.mode === "keep_both" ||
                                  (choice.mode === "keep_one" &&
                                    choice.keepCode === e.normalizedCode)
                                );
                              })
                            : [];

                          return (
                            <View
                              key={group.id}
                              style={[
                                styles.itemCard,
                                {
                                  backgroundColor: colors.background,
                                  borderColor: isResolved ? colors.primary : colors.destructive,
                                  borderWidth: isResolved ? 1.5 : 1.5,
                                },
                              ]}
                            >
                              <View style={styles.dupHeaderRow}>
                                <Text style={[styles.itemName, { color: colors.foreground, flex: 1 }]}>
                                  {group.baseName} - {group.unitSize || "—"} - {priceHeading}
                                </Text>
                                <View
                                  style={[
                                    styles.actionTag,
                                    {
                                      backgroundColor: isResolved
                                        ? `${colors.success}18`
                                        : `${colors.destructive}18`,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.actionTagText,
                                      {
                                        color: isResolved
                                          ? colors.success
                                          : colors.destructive,
                                      },
                                    ]}
                                  >
                                    {isResolved ? "Selected" : "Action Required"}
                                  </Text>
                                </View>
                              </View>

                              {/* Entry rows */}
                              <View style={{ gap: 6 }}>
                                {group.entries.map((entry) => {
                                  const isKeptActive =
                                    choice &&
                                    (choice.mode === "keep_both" ||
                                      (choice.mode === "keep_one" &&
                                        choice.keepCode === entry.normalizedCode));
                                  const isInactivated =
                                    choice &&
                                    choice.mode === "keep_one" &&
                                    choice.keepCode !== entry.normalizedCode;

                                  return (
                                    <View
                                      key={entry.normalizedCode}
                                      style={[
                                        styles.dupEntryBox,
                                        {
                                          backgroundColor: colors.card,
                                          borderColor: isKeptActive
                                            ? colors.success
                                            : isInactivated
                                              ? colors.border
                                              : colors.border,
                                          opacity: isInactivated ? 0.72 : 1,
                                        },
                                      ]}
                                    >
                                      <View style={styles.dupEntryTop}>
                                        <View
                                          style={[
                                            styles.checkbox,
                                            {
                                              backgroundColor: isKeptActive
                                                ? colors.success
                                                : isInactivated
                                                  ? colors.muted
                                                  : "transparent",
                                              borderColor: isKeptActive
                                                ? colors.success
                                                : colors.border,
                                            },
                                          ]}
                                        >
                                          {isKeptActive && (
                                            <Feather name="check" size={12} color="#fff" />
                                          )}
                                          {isInactivated && (
                                            <Feather
                                              name="slash"
                                              size={11}
                                              color={colors.mutedForeground}
                                            />
                                          )}
                                        </View>
                                        <View style={{ flex: 1, gap: 2 }}>
                                          <Text
                                            style={[
                                              styles.dupCodeTitle,
                                              { color: colors.foreground },
                                            ]}
                                          >
                                            #{entry.pdfRow.code} —{" "}
                                            {entry.existingProduct
                                              ? "Was in App before"
                                              : "New in PDF"}
                                          </Text>
                                          <Text
                                            style={[
                                              styles.metaLine,
                                              { color: colors.mutedForeground },
                                            ]}
                                          >
                                            {entry.lastOrderDate
                                              ? `Last Ordered: ${formatOrderDateShort(
                                                  entry.lastOrderDate
                                                )} · Total Ordered: ${entry.totalOrderedQty} ${
                                                  entry.totalOrderedQty === 1 ? "ctn" : "ctns"
                                                }`
                                              : "Never ordered yet"}
                                          </Text>
                                          {entry.priceChanged && entry.oldPrice !== null ? (
                                            <Text
                                              style={[styles.metaLine, { color: colors.amberText }]}
                                            >
                                              Price Changed: {fmtRs(entry.oldPrice)} →{" "}
                                              {fmtRs(entry.newPrice)}
                                            </Text>
                                          ) : (
                                            <Text
                                              style={[
                                                styles.metaLine,
                                                { color: colors.mutedForeground },
                                              ]}
                                            >
                                              Price: {fmtRs(entry.newPrice)}
                                            </Text>
                                          )}
                                        </View>
                                      </View>
                                    </View>
                                  );
                                })}
                              </View>

                              {/* Choice Buttons */}
                              <View style={styles.dupActionsCol}>
                                <TouchableOpacity
                                  onPress={() =>
                                    setSamePdfDuplicateChoice(
                                      group.id,
                                      "keep_both",
                                      undefined,
                                      defaultCats
                                    )
                                  }
                                  style={[
                                    styles.dupChoiceBtn,
                                    {
                                      backgroundColor:
                                        choice?.mode === "keep_both"
                                          ? colors.primary
                                          : colors.card,
                                      borderColor:
                                        choice?.mode === "keep_both"
                                          ? colors.primary
                                          : colors.border,
                                    },
                                  ]}
                                  activeOpacity={0.8}
                                >
                                  <Text
                                    style={[
                                      styles.dupChoiceBtnText,
                                      {
                                        color:
                                          choice?.mode === "keep_both" ? "#fff" : colors.foreground,
                                      },
                                    ]}
                                  >
                                    {group.entries.length === 2
                                      ? "Keep Both Active"
                                      : "Keep All Active"}
                                  </Text>
                                </TouchableOpacity>

                                {group.entries.map((entry, idx) => {
                                  const selected =
                                    choice?.mode === "keep_one" &&
                                    choice.keepCode === entry.normalizedCode;
                                  const hasMixedOldNew =
                                    group.entries.length === 2 &&
                                    group.entries.some((e) => Boolean(e.existingProduct)) &&
                                    group.entries.some((e) => !e.existingProduct);
                                  let btnLabel: string;
                                  if (hasMixedOldNew) {
                                    btnLabel = entry.existingProduct
                                      ? "Keep Old - Inactivate New Code"
                                      : "Keep New - Inactivate Old";
                                  } else if (group.entries.length === 2) {
                                    btnLabel =
                                      idx === 0
                                        ? "Keep Old - Inactivate New Code"
                                        : "Keep New - Inactivate Old";
                                  } else {
                                    const tag = entry.existingProduct ? "Old" : "New";
                                    btnLabel = `Keep ${tag} (#${entry.pdfRow.code}) Only - Inactivate Others`;
                                  }
                                  return (
                                    <TouchableOpacity
                                      key={`keep-${entry.normalizedCode}`}
                                      onPress={() =>
                                        setSamePdfDuplicateChoice(
                                          group.id,
                                          "keep_one",
                                          entry.normalizedCode,
                                          defaultCats
                                        )
                                      }
                                      style={[
                                        styles.dupChoiceBtn,
                                        {
                                          backgroundColor: selected ? colors.success : colors.card,
                                          borderColor: selected ? colors.success : colors.border,
                                        },
                                      ]}
                                      activeOpacity={0.8}
                                    >
                                      <Text
                                        style={[
                                          styles.dupChoiceBtnText,
                                          { color: selected ? "#fff" : colors.foreground },
                                        ]}
                                      >
                                        {btnLabel}
                                      </Text>
                                    </TouchableOpacity>
                                  );
                                })}
                              </View>

                              {/* Category selector for newly added active code(s) */}
                              {activeNewEntries.map((newEntry) => {
                                const chosenCat =
                                  choice?.categories[newEntry.normalizedCode] ?? fallbackCat;
                                return (
                                  <View
                                    key={`cat-${newEntry.normalizedCode}`}
                                    style={[
                                      styles.catPickerWrap,
                                      { borderTopColor: colors.border },
                                    ]}
                                  >
                                    <Text
                                      style={[
                                        styles.catPickerLabel,
                                        { color: colors.mutedForeground },
                                      ]}
                                    >
                                      Category for #{newEntry.pdfRow.code}:
                                    </Text>
                                    <View style={styles.catChipWrap}>
                                      {CATEGORIES.map((cat) => {
                                        const active = chosenCat === cat;
                                        return (
                                          <TouchableOpacity
                                            key={cat}
                                            onPress={() =>
                                              setSamePdfDuplicateCategory(
                                                group.id,
                                                newEntry.normalizedCode,
                                                cat
                                              )
                                            }
                                            style={[
                                              styles.catChip,
                                              {
                                                backgroundColor: active
                                                  ? colors.primary
                                                  : colors.card,
                                                borderColor: active
                                                  ? colors.primary
                                                  : colors.border,
                                              },
                                            ]}
                                          >
                                            <Text
                                              style={[
                                                styles.catChipText,
                                                { color: active ? "#fff" : colors.foreground },
                                              ]}
                                            >
                                              {cat}
                                            </Text>
                                          </TouchableOpacity>
                                        );
                                      })}
                                    </View>
                                  </View>
                                );
                              })}
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {/* Sub-list A: Code Changed */}
                    {comparison.codeChanged.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.subGroupTitle, { color: colors.amberText }]}>
                          Code Changed ({comparison.codeChanged.length})
                        </Text>
                        {comparison.codeChanged.map((item) => {
                          const checked = confirmedCodeChangedIds.has(item.id);
                          return (
                            <TouchableOpacity
                              key={item.id}
                              onPress={() => toggleCodeChanged(item.id)}
                              style={[
                                styles.itemCard,
                                {
                                  backgroundColor: colors.background,
                                  borderColor: checked ? colors.amberText : colors.border,
                                },
                              ]}
                              activeOpacity={0.8}
                            >
                              <View style={styles.itemRowTop}>
                                <Checkbox
                                  checked={checked}
                                  primary={colors.amberText}
                                  border={colors.border}
                                />
                                <View style={{ flex: 1, gap: 4 }}>
                                  <Text style={[styles.itemName, { color: colors.foreground }]}>
                                    {item.newPdfRow.baseName} · {item.newPdfRow.unitSize}
                                  </Text>
                                  <Text style={[styles.metaLine, { color: colors.destructive }]}>
                                    Old: #{item.oldProduct.code} ({item.oldProduct.name}) ·{" "}
                                    {fmtRs(item.oldProduct.pricePerPack)} → Will mark Inactive
                                  </Text>
                                  <Text style={[styles.metaLine, { color: colors.success }]}>
                                    New: #{item.newPdfRow.code} · {fmtRs(item.newPdfRow.pricePerPack)}{" "}
                                    · Keeps category ({item.oldProduct.category})
                                  </Text>
                                </View>
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    {/* Sub-list B: Duplicate CODE in PDF */}
                    {comparison.duplicateCodes.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.subGroupTitle, { color: colors.destructive }]}>
                          Duplicate CODE in PDF ({comparison.duplicateCodes.length})
                        </Text>
                        {comparison.duplicateCodes.map((dup) => {
                          const res = duplicateResolutions.get(dup.normalizedCode) ?? {
                            selectedRowId: null,
                            category: dup.existingProduct?.category ?? "Core",
                          };
                          return (
                            <View
                              key={dup.normalizedCode}
                              style={[
                                styles.itemCard,
                                { backgroundColor: colors.background, borderColor: colors.border },
                              ]}
                            >
                              <Text style={[styles.itemName, { color: colors.foreground }]}>
                                Code #{dup.code} appears {dup.rows.length} times in PDF
                              </Text>
                              {dup.existingProduct && (
                                <Text style={[styles.metaLine, { color: colors.mutedForeground }]}>
                                  In App: {dup.existingProduct.name} (
                                  {fmtRs(dup.existingProduct.pricePerPack)})
                                </Text>
                              )}

                              <TouchableOpacity
                                onPress={() => selectDuplicateRow(dup.normalizedCode, null)}
                                style={[
                                  styles.radioRow,
                                  {
                                    borderColor:
                                      res.selectedRowId === null ? colors.primary : colors.border,
                                    backgroundColor: colors.card,
                                  },
                                ]}
                              >
                                <RadioDot selected={res.selectedRowId === null} color={colors.primary} />
                                <Text style={[styles.radioLabel, { color: colors.foreground }]}>
                                  Skip (Keep App As Is)
                                </Text>
                              </TouchableOpacity>

                              {dup.rows.map((row, idx) => {
                                const selected = res.selectedRowId === row.id;
                                return (
                                  <TouchableOpacity
                                    key={row.id}
                                    onPress={() => selectDuplicateRow(dup.normalizedCode, row.id)}
                                    style={[
                                      styles.radioRow,
                                      {
                                        borderColor: selected ? colors.primary : colors.border,
                                        backgroundColor: colors.card,
                                      },
                                    ]}
                                  >
                                    <RadioDot selected={selected} color={colors.primary} />
                                    <View style={{ flex: 1 }}>
                                      <Text style={[styles.radioLabel, { color: colors.foreground }]}>
                                        Option {idx + 1}: {row.baseName} · {row.unitSize || "—"}
                                      </Text>
                                      <Text
                                        style={[styles.metaLine, { color: colors.mutedForeground }]}
                                      >
                                        Packing: {row.packingRaw || row.packSize} ({row.packSize}{" "}
                                        /ctn) · {fmtRs(row.pricePerPack)}
                                      </Text>
                                    </View>
                                  </TouchableOpacity>
                                );
                              })}

                              {res.selectedRowId !== null && !dup.existingProduct && (
                                <View
                                  style={[styles.catPickerWrap, { borderTopColor: colors.border }]}
                                >
                                  <Text
                                    style={[
                                      styles.catPickerLabel,
                                      { color: colors.mutedForeground },
                                    ]}
                                  >
                                    Category for New Product:
                                  </Text>
                                  <View style={styles.catChipWrap}>
                                    {CATEGORIES.map((cat) => {
                                      const active = res.category === cat;
                                      return (
                                        <TouchableOpacity
                                          key={cat}
                                          onPress={() => setDuplicateCategory(dup.normalizedCode, cat)}
                                          style={[
                                            styles.catChip,
                                            {
                                              backgroundColor: active
                                                ? colors.primary
                                                : colors.card,
                                              borderColor: active ? colors.primary : colors.border,
                                            },
                                          ]}
                                        >
                                          <Text
                                            style={[
                                              styles.catChipText,
                                              { color: active ? "#fff" : colors.foreground },
                                            ]}
                                          >
                                            {cat}
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })}
                                  </View>
                                </View>
                              )}
                            </View>
                          );
                        })}
                      </View>
                    )}

                    {/* Sub-list C: Packsize Different */}
                    {comparison.packsizeDifferent.length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.subGroupTitle, { color: colors.destructive }]}>
                          Packsize Different ({comparison.packsizeDifferent.length})
                        </Text>
                        {comparison.packsizeDifferent.map((item) => {
                          const key = normalizeCode(item.existingProduct.code);
                          const checked = confirmedPacksizeDiffCodes.has(key);
                          return (
                            <TouchableOpacity
                              key={key}
                              onPress={() => togglePacksizeDiff(key)}
                              style={[
                                styles.itemCard,
                                {
                                  backgroundColor: colors.background,
                                  borderColor: checked ? colors.destructive : colors.border,
                                },
                              ]}
                              activeOpacity={0.8}
                            >
                              <View style={styles.itemRowTop}>
                                <Checkbox
                                  checked={checked}
                                  primary={colors.destructive}
                                  border={colors.border}
                                />
                                <View style={{ flex: 1, gap: 3 }}>
                                  <Text style={[styles.itemName, { color: colors.foreground }]}>
                                    #{item.existingProduct.code} · {item.existingProduct.name}
                                  </Text>
                                  <Text style={[styles.metaLine, { color: colors.mutedForeground }]}>
                                    App: {item.existingProduct.unitSize || "—"} ·{" "}
                                    {fmtRs(item.existingProduct.pricePerPack)}
                                  </Text>
                                  <Text style={[styles.metaLine, { color: colors.destructive }]}>
                                    PDF: {item.pdfRow.unitSize || "—"} ·{" "}
                                    {fmtRs(item.pdfRow.pricePerPack)} (Tick to overwrite anyway)
                                  </Text>
                                </View>
                              </View>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}
              </View>

              {/* LIST 4: Not in PDF - Check if Discontinued */}
              <View
                style={[
                  styles.sectionCard,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.listHeaderRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listTitle, { color: colors.foreground }]}>
                      Not in PDF - Check if Discontinued ({comparison.notInPdfItems.length})
                    </Text>
                    <Text style={[styles.listSub, { color: colors.mutedForeground }]}>
                      All products stay active unless you mark them Inactive
                    </Text>
                  </View>
                </View>

                {comparison.notInPdfItems.length === 0 ? (
                  <Text style={[styles.emptyMsg, { color: colors.mutedForeground }]}>
                    All active products were found in the PDF.
                  </Text>
                ) : (
                  comparison.notInPdfItems.map((item) => {
                    const key = normalizeCode(item.product.code);
                    const isMarkedInactive = discontinuedCodes.has(key);
                    return (
                      <View
                        key={key}
                        style={[
                          styles.itemCard,
                          {
                            backgroundColor: colors.background,
                            borderColor: isMarkedInactive ? colors.destructive : colors.border,
                          },
                        ]}
                      >
                        <View style={{ gap: 3 }}>
                          <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>
                            #{item.product.code}
                          </Text>
                          <Text style={[styles.itemName, { color: colors.foreground }]}>
                            {item.product.name}
                          </Text>
                          <Text style={[styles.metaLine, { color: colors.mutedForeground }]}>
                            {item.lastOrderDate
                              ? `Last Ordered: ${formatOrderDateShort(item.lastOrderDate)}`
                              : "Last Ordered: Never ordered yet"}{" "}
                            · Price: {fmtRs(item.product.pricePerPack)}
                          </Text>
                        </View>

                        <View style={styles.discontinuedBtnRow}>
                          <TouchableOpacity
                            onPress={() => setDiscontinuedChoice(key, false)}
                            style={[
                              styles.discontinuedBtn,
                              {
                                backgroundColor: !isMarkedInactive
                                  ? colors.success
                                  : colors.card,
                                borderColor: !isMarkedInactive
                                  ? colors.success
                                  : colors.border,
                              },
                            ]}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.discontinuedBtnText,
                                { color: !isMarkedInactive ? "#fff" : colors.foreground },
                              ]}
                            >
                              Keep Active
                            </Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            onPress={() => setDiscontinuedChoice(key, true)}
                            style={[
                              styles.discontinuedBtn,
                              {
                                backgroundColor: isMarkedInactive
                                  ? colors.destructive
                                  : colors.card,
                                borderColor: isMarkedInactive
                                  ? colors.destructive
                                  : colors.border,
                              },
                            ]}
                            activeOpacity={0.8}
                          >
                            <Text
                              style={[
                                styles.discontinuedBtnText,
                                { color: isMarkedInactive ? "#fff" : colors.foreground },
                              ]}
                            >
                              Mark Inactive - Discontinued
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                )}
              </View>

              {applyError !== "" && (
                <View
                  style={[
                    styles.errorBox,
                    {
                      backgroundColor: `${colors.destructive}15`,
                      borderColor: colors.destructive,
                    },
                  ]}
                >
                  <Feather name="alert-circle" size={15} color={colors.destructive} />
                  <Text style={[styles.errorText, { color: colors.destructive }]}>
                    {applyError}
                  </Text>
                </View>
              )}
            </ScrollView>

            {/* Bottom Apply Bar */}
            <View
              style={[
                styles.bottomBar,
                {
                  backgroundColor: colors.card,
                  borderTopColor: colors.border,
                  paddingBottom: Math.max(insets.bottom, 12),
                },
              ]}
            >
              {unresolvedSamePdfCount > 0 ? (
                <Text style={[styles.backupHint, { color: colors.destructive }]}>
                  Choose an option for {unresolvedSamePdfCount} Duplicate in Same PDF{" "}
                  {unresolvedSamePdfCount === 1 ? "group" : "groups"} before applying
                </Text>
              ) : (
                <Text style={[styles.backupHint, { color: colors.mutedForeground }]}>
                  Auto-backup of current products will be saved before applying
                </Text>
              )}
              <TouchableOpacity
                onPress={handleApply}
                disabled={applying || unresolvedSamePdfCount > 0}
                style={[
                  styles.applyBtn,
                  getPrimaryCtaStyle(false, 52, isDark),
                  {
                    opacity: applying || unresolvedSamePdfCount > 0 ? 0.55 : 1,
                  },
                ]}
                activeOpacity={0.85}
              >
                {applying ? (
                  <ActivityIndicator size="small" color={colors.primaryCtaText} />
                ) : (
                  <Feather name="check-square" size={17} color={colors.primaryCtaText} />
                )}
                <Text style={[styles.applyBtnText, { color: colors.primaryCtaText }]}>
                  {applying
                    ? "Backing up & Applying..."
                    : `Apply Price Updates (${pendingActionCount})`}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

function SummaryLine({
  label,
  value,
  color,
  borderColor,
  bold,
}: {
  label: string;
  value: number | string;
  color: string;
  borderColor: string;
  bold?: boolean;
}) {
  return (
    <View style={[styles.summaryRow, { borderBottomColor: borderColor }]}>
      <Text style={[styles.summaryLabel, { color }, bold && { fontFamily: "Inter_700Bold" }]}>
        {label}
      </Text>
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
    </View>
  );
}

function Checkbox({
  checked,
  primary,
  border,
}: {
  checked: boolean;
  primary: string;
  border: string;
}) {
  return (
    <View
      style={[
        styles.checkbox,
        {
          backgroundColor: checked ? primary : "transparent",
          borderColor: checked ? primary : border,
        },
      ]}
    >
      {checked && <Feather name="check" size={13} color="#fff" />}
    </View>
  );
}

function RadioDot({ selected, color }: { selected: boolean; color: string }) {
  return (
    <View style={[styles.radioOuter, { borderColor: selected ? color : "#9ca3af" }]}>
      {selected && <View style={[styles.radioInner, { backgroundColor: color }]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 12,
  },
  closeBtn: { padding: 4 },
  headerTextWrap: { flex: 1 },
  headerTitle: { fontSize: 19, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", color: "#FFFFFFBB" },
  scrollContent: { padding: 14, gap: 14 },

  sectionCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_700Bold", letterSpacing: 0.8 },
  summaryList: { gap: 2 },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 7,
    borderBottomWidth: 1,
    gap: 10,
  },
  summaryLabel: {
    flex: 1,
    flexShrink: 1,
    paddingRight: 10,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  summaryValue: {
    minWidth: 36,
    textAlign: "right",
    flexShrink: 0,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },

  listHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  listTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  listSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  selectAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  selectAllText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  emptyMsg: { fontSize: 13, fontFamily: "Inter_400Regular", paddingVertical: 6 },

  itemCard: { borderRadius: 12, borderWidth: 1, padding: 11, gap: 8 },
  itemRowTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  itemCode: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  itemName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  priceChangeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 },
  oldPriceText: { fontSize: 12, fontFamily: "Inter_500Medium", textDecorationLine: "line-through" },
  newPriceText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  deltaBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 100 },
  deltaText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  codeBadgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  actionTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 100 },
  actionTagText: { fontSize: 10, fontFamily: "Inter_700Bold" },
  metaLine: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },

  catPickerWrap: { borderTopWidth: 1, paddingTop: 8, gap: 6 },
  catPickerLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  catChipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  catChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, borderWidth: 1 },
  catChipText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  subGroupTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  dupHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dupEntryBox: { borderRadius: 10, borderWidth: 1, padding: 9 },
  dupEntryTop: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  dupCodeTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  dupActionsCol: { gap: 6, marginTop: 2 },
  dupChoiceBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 11,
    alignItems: "center",
  },
  dupChoiceBtnText: { fontSize: 12, fontFamily: "Inter_700Bold", textAlign: "center" },
  discontinuedBtnRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  discontinuedBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  discontinuedBtnText: { fontSize: 11, fontFamily: "Inter_700Bold", textAlign: "center" },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioInner: { width: 9, height: 9, borderRadius: 4.5 },
  radioLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },

  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },

  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 6,
  },
  backupHint: { fontSize: 11, fontFamily: "Inter_500Medium", textAlign: "center" },
  applyBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  applyBtnText: { fontSize: 15, fontFamily: "Inter_700Bold", color: "#0B1120" },

  resultContainer: { flex: 1, justifyContent: "center", padding: 20 },
  resultCard: {
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 22,
    alignItems: "center",
    gap: 12,
  },
  resultIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  resultTitle: { fontSize: 19, fontFamily: "Inter_700Bold" },
  resultMainLine: { fontSize: 15, fontFamily: "Inter_700Bold", textAlign: "center" },
  resultSubLine: { fontSize: 12, fontFamily: "Inter_500Medium", textAlign: "center" },
  backupSavedBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    width: "100%",
  },
  backupSavedText: { flex: 1, fontSize: 11, fontFamily: "Inter_500Medium" },
  doneBtn: {
    width: "100%",
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 6,
  },
  doneBtnText: { color: "#0B1120", fontSize: 15, fontFamily: "Inter_700Bold" },
});
