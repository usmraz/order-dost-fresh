import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { buildScopedStockSnapshot } from "@/utils/activityLog";
import { confirmAction } from "@/utils/confirm";
import {
  codesMatch,
  getProductAppStock,
  getTodayYMDLocal,
  normalizeStockCode,
  parseFourDigitBoxQty,
  parsePhotoSheetText,
  PhotoSheetParsedRow,
  previewFifoStockChange,
} from "@/utils/stock";
import {
  downloadSetFormatSheetPdf,
  getStockSheetProducts,
} from "@/utils/stockSheetPdf";
import { Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useEffect,
 useMemo,
 useRef,
 useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface ReviewRow {
  rowKey: string;
  productCode: string;
  productName: string;
  qtyText: string; // "" = No Change (NOT 0)
  needsCheck: boolean;
  errorNote?: string;
  isUnknownProduct?: boolean;
}

type ReviewFilter = "all" | "changed" | "needs_check";

export default function PhotoStockSheetScreen() {
  const { colors, isDark } = useTheme();
  const { data } = useAppData();
  const { batches, adjustments, nextBatchSequence, applyPhotoSheetUpdates } = useStock();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const [step, setStep] = useState<"capture" | "review">("capture");
  const [includeZeroStock, setIncludeZeroStock] = useState(false);
  const [downloadingSheet, setDownloadingSheet] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoZoomVisible, setPhotoZoomVisible] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [reviewSearch, setReviewSearch] = useState("");
  const [savedVisible, setSavedVisible] = useState(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
    };
  }, []);

  const sheetProductsCount = useMemo(
    () => getStockSheetProducts(data.products, batches, includeZeroStock).length,
    [data.products, batches, includeZeroStock]
  );

  const handleDownloadSheet = async () => {
    if (downloadingSheet) return;
    Haptics.selectionAsync();
    setDownloadingSheet(true);
    try {
      await downloadSetFormatSheetPdf(data.products, batches, includeZeroStock);
    } catch (err: any) {
      confirmAction(
        "Sheet Export Failed",
        err?.message || "Could not generate Set-Format Sheet.",
        () => {},
        "OK"
      );
    } finally {
      setDownloadingSheet(false);
    }
  };

  const handleTakeOrPickPhoto = async () => {
    Haptics.selectionAsync();
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.setAttribute("capture", "environment");
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setPhotoUri(reader.result);
          }
        };
        reader.readAsDataURL(file);
      };
      input.click();
      return;
    }

    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["image/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        setPhotoUri(res.assets[0].uri);
      }
    } catch (err: any) {
      confirmAction(
        "Photo Error",
        err?.message || "Could not open camera or image picker.",
        () => {},
        "OK"
      );
    }
  };

  const buildReviewRows = (): ReviewRow[] => {
    const parsedRows: PhotoSheetParsedRow[] = ocrText.trim()
      ? parsePhotoSheetText(ocrText, data.products)
      : [];

    const parsedByCode = new Map<string, PhotoSheetParsedRow>();
    const unknownRows: ReviewRow[] = [];

    for (const pr of parsedRows) {
      const matched = data.products.find((p) => codesMatch(p.code, pr.productCode));
      if (!matched) {
        unknownRows.push({
          rowKey: pr.rowKey,
          productCode: pr.productCode,
          productName: pr.productName,
          qtyText: pr.rawQtyText,
          needsCheck: true,
          errorNote: pr.errorNote || "Unknown product code",
          isUnknownProduct: true,
        });
      } else {
        parsedByCode.set(normalizeStockCode(matched.code), pr);
      }
    }

    const activeProducts = data.products
      .filter((p) => !p.archived)
      .sort((a, b) => a.name.localeCompare(b.name));

    const productReviewRows: ReviewRow[] = activeProducts.map((p) => {
      const parsed = parsedByCode.get(normalizeStockCode(p.code));
      if (!parsed) {
        return {
          rowKey: p.code,
          productCode: p.code,
          productName: p.name,
          qtyText: "",
          needsCheck: false,
        };
      }
      if (parsed.status === "needs_check") {
        return {
          rowKey: p.code,
          productCode: p.code,
          productName: p.name,
          qtyText: parsed.rawQtyText,
          needsCheck: true,
          errorNote: parsed.errorNote || "Needs Check",
        };
      }
      return {
        rowKey: p.code,
        productCode: p.code,
        productName: p.name,
        qtyText: parsed.sheetQty !== null ? String(parsed.sheetQty) : "",
        needsCheck: false,
      };
    });

    return [...unknownRows, ...productReviewRows];
  };

  const handleOpenReview = () => {
    if (!photoUri && !ocrText.trim()) {
      confirmAction(
        "Photo or Sheet Text Needed",
        "Take/upload a photo of your filled Set-Format Sheet or paste scanned sheet text before reviewing.",
        () => {},
        "OK"
      );
      return;
    }
    Haptics.selectionAsync();
    const rows = buildReviewRows();
    setReviewRows(rows);
    const hasNeedsCheck = rows.some((r) => r.needsCheck);
    setReviewFilter(hasNeedsCheck ? "needs_check" : "all");
    setReviewSearch("");
    setStep("review");
  };

  const handleRowQtyChange = (rowKey: string, text: string) => {
    const parsedBox = parseFourDigitBoxQty(text);
    const isValid = parsedBox.status === "empty" || parsedBox.status === "valid";
    setReviewRows((prev) =>
      prev.map((r) => {
        if (r.rowKey !== rowKey) return r;
        if (r.isUnknownProduct) {
          return { ...r, qtyText: text };
        }
        return {
          ...r,
          qtyText: text,
          needsCheck: !isValid,
          errorNote: isValid ? undefined : `Invalid quantity "${text.trim()}"`,
        };
      })
    );
  };

  const handleMarkRowNoChange = (rowKey: string) => {
    Haptics.selectionAsync();
    setReviewRows((prev) =>
      prev
        .filter((r) => !(r.rowKey === rowKey && r.isUnknownProduct))
        .map((r) =>
          r.rowKey === rowKey
            ? { ...r, qtyText: "", needsCheck: false, errorNote: undefined }
            : r
        )
    );
  };

  const needsCheckCount = useMemo(
    () => reviewRows.filter((r) => r.needsCheck).length,
    [reviewRows]
  );

  const changedRows = useMemo(() => {
    const out: {
      row: ReviewRow;
      appStock: number;
      sheetQty: number;
      difference: number;
      batchLabels: string[];
    }[] = [];

    for (const row of reviewRows) {
      if (row.needsCheck || row.isUnknownProduct) continue;
      const parsedQty = parseFourDigitBoxQty(row.qtyText);
      if (parsedQty.status !== "valid") continue; // Empty row = No Change, NOT 0

      const sheetQty = parsedQty.value;
      const preview = previewFifoStockChange(
        batches,
        row.productCode,
        sheetQty,
        nextBatchSequence
      );
      if (preview.difference !== 0 && preview.batchChanges.length > 0) {
        out.push({
          row,
          appStock: preview.appStock,
          sheetQty,
          difference: preview.difference,
          batchLabels: preview.batchChanges.map((b) => b.label),
        });
      }
    }
    return out;
  }, [reviewRows, batches, nextBatchSequence]);

  const visibleReviewRows = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return reviewRows.filter((r) => {
      if (
        q &&
        !r.productName.toLowerCase().includes(q) &&
        !r.productCode.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (reviewFilter === "needs_check") return r.needsCheck;
      if (reviewFilter === "changed") {
        if (r.needsCheck || r.isUnknownProduct) return false;
        const parsedQty = parseFourDigitBoxQty(r.qtyText);
        if (parsedQty.status !== "valid") return false;
        const appStock = getProductAppStock(batches, r.productCode);
        return parsedQty.value !== appStock;
      }
      return true;
    });
  }, [reviewRows, reviewFilter, reviewSearch, batches]);

  const handleConfirmUpdate = () => {
    if (savedVisible) return;
    if (needsCheckCount > 0) {
      confirmAction(
        "Needs Check Rows Remaining",
        `${needsCheckCount} ${
          needsCheckCount === 1 ? "row needs" : "rows need"
        } to be checked or marked No Change before confirming.`,
        () => {},
        "OK"
      );
      return;
    }
    if (changedRows.length === 0) {
      confirmAction(
        "No Stock Changes",
        "All rows match App Stock or are blank (No Change).",
        () => {},
        "OK"
      );
      return;
    }

    const first = changedRows[0];
    const targetSummary =
      changedRows.length === 1
        ? first.row.productName
        : `${first.row.productName} (+${changedRows.length - 1} more)`;
    const totalNewQty = changedRows.reduce((s, c) => s + c.sheetQty, 0);

    confirmAction(
      "Confirm Photo Stock Update",
      `Update stock from Photo Sheet for ${targetSummary} (${totalNewQty} packs total)?`,
      () => {
        const codes = changedRows.map((c) => c.row.productCode);
        const totalOldQty = changedRows.reduce(
          (s, c) => s + getProductAppStock(batches, c.row.productCode),
          0
        );
        const revertPayload = buildScopedStockSnapshot(
          codes,
          batches,
          adjustments,
          nextBatchSequence
        );

        applyPhotoSheetUpdates(
          getTodayYMDLocal(),
          changedRows.map((c) => ({
            productCode: c.row.productCode,
            productName: c.row.productName,
            newQty: c.sheetQty,
            reason: "Photo Stock Sheet",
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
        title={step === "capture" ? "Photo Stock Sheet" : "Review Stock Sheet"}
        subtitle={
          step === "capture"
            ? "B&W Format: PRODUCT NAME | QTY IN HAND (PACKS)"
            : `${changedRows.length} changes · ${needsCheckCount} needs check`
        }
        showBack
        onBack={() => {
          if (step === "review") {
            setStep("capture");
          } else {
            router.back();
          }
        }}
      />

      {step === "capture" ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Step 1: Download Set-Format Sheet */}
          <View style={[getCardStyle(isDark, 18), styles.stepCard]}>
            <Text style={[styles.stepBadge, { color: colors.primary }]}>
              STEP 1 · PRINTABLE B&amp;W SHEET
            </Text>
            <Text style={[styles.stepTitle, { color: colors.foreground }]}>
              Download Set-Format Sheet
            </Text>
            <Text style={[styles.stepDesc, { color: colors.mutedForeground }]}>
              Black &amp; White adaptive sheet · Columns: PRODUCT NAME | QTY IN HAND (PACKS) (4 boxes, 7mm × 7mm, no CODE). Includes {sheetProductsCount}{" "}
              {includeZeroStock ? "total" : "in-stock"} products + 5 blank rows.
            </Text>
            <View
              style={[
                styles.toggleRow,
                { backgroundColor: colors.background, borderColor: colors.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.toggleLabel, { color: colors.foreground }]}>
                  Include Zero Stock Products
                </Text>
                <Text style={[styles.toggleSub, { color: colors.mutedForeground }]}>
                  OFF = only in-stock products (A–Z)
                </Text>
              </View>
              <Switch
                value={includeZeroStock}
                onValueChange={(val) => {
                  Haptics.selectionAsync();
                  setIncludeZeroStock(val);
                }}
                trackColor={{ false: colors.border, true: "#4f7942" }}
                thumbColor={includeZeroStock ? "#F9E219" : "#f4f3f4"}
              />
            </View>
            <TouchableOpacity
              onPress={handleDownloadSheet}
              disabled={downloadingSheet}
              style={[
                styles.primaryActionBtn,
                { backgroundColor: colors.primary },
              ]}
              activeOpacity={0.85}
            >
              {downloadingSheet ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Feather name="download" size={16} color="#fff" />
              )}
              <Text style={styles.primaryActionBtnText}>
                {downloadingSheet ? "Preparing Sheet..." : "Download Set-Format Sheet"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Step 2: Take / Upload Photo */}
          <View
            style={[
              styles.stepCard,
              { backgroundColor: colors.inputBg, borderColor: colors.input },
            ]}
          >
            <Text style={[styles.stepBadge, { color: colors.success }]}>
              STEP 2 · CAPTURE PHOTO
            </Text>
            <Text style={[styles.stepTitle, { color: colors.foreground }]}>
              Take Photo of Filled Sheet
            </Text>
            <Text style={[styles.stepDesc, { color: colors.mutedForeground }]}>
              Photo NEVER auto-updates stock. Review every row before confirming.
            </Text>

            <TouchableOpacity
              onPress={handleTakeOrPickPhoto}
              style={[
                styles.secondaryActionBtn,
                { backgroundColor: `${colors.success}18`, borderColor: colors.success },
              ]}
              activeOpacity={0.85}
            >
              <Feather name="camera" size={17} color={colors.success} />
              <Text style={[styles.secondaryActionText, { color: colors.success }]}>
                {photoUri ? "Retake / Replace Photo" : "Take / Upload Photo"}
              </Text>
            </TouchableOpacity>

            {photoUri && (
              <TouchableOpacity
                onPress={() => setPhotoZoomVisible(true)}
                style={[styles.photoPreviewBox, { borderColor: colors.border }]}
                activeOpacity={0.85}
              >
                <Image
                  source={{ uri: photoUri }}
                  style={styles.photoPreviewImg}
                  resizeMode="cover"
                />
                <View style={styles.photoOverlayTag}>
                  <Feather name="maximize-2" size={12} color="#fff" />
                  <Text style={styles.photoOverlayText}>Tap to zoom</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>

          {/* Optional OCR / Scanned Sheet Text Paste */}
          <View
            style={[
              styles.stepCard,
              { backgroundColor: colors.inputBg, borderColor: colors.input },
            ]}
          >
            <Text style={[styles.stepBadge, { color: colors.mutedForeground }]}>
              OPTIONAL · SHEET TEXT / OCR PASTE
            </Text>
            <Text style={[styles.stepDesc, { color: colors.mutedForeground }]}>
              Paste copied sheet text (e.g. PRODUCT NAME | 0 0 1 5). 4 boxes combine to 1 number; blank = No Change. Unrecognized products stay Not Found (Skip).
            </Text>
            <TextInput
              value={ocrText}
              onChangeText={setOcrText}
              multiline
              numberOfLines={4}
              placeholder={"Actara WG 24gm | 0 0 1 5\nAlly Max 28.6% SG 14 gm |   |   |   |  "}
              placeholderTextColor={colors.mutedForeground}
              textAlignVertical="top"
              style={[
                styles.ocrInput,
                {
                  color: colors.foreground,
                  borderColor: colors.border,
                  backgroundColor: colors.background,
                },
              ]}
            />
          </View>

          <PrimaryCtaButton
            label="Review Stock Sheet →"
            onPress={handleOpenReview}
          />
        </ScrollView>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {photoUri && (
            <TouchableOpacity
              onPress={() => setPhotoZoomVisible(true)}
              style={[
                styles.reviewPhotoBanner,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
              activeOpacity={0.85}
            >
              <Image
                source={{ uri: photoUri }}
                style={styles.reviewPhotoThumb}
                resizeMode="cover"
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.reviewPhotoTitle, { color: colors.foreground }]}>
                  Attached Sheet Photo
                </Text>
                <Text style={[styles.reviewPhotoSub, { color: colors.mutedForeground }]}>
                  Tap to zoom while checking QTY IN HAND · Blank = No Change
                </Text>
              </View>
              <Feather name="maximize-2" size={16} color={colors.primary} />
            </TouchableOpacity>
          )}

          {/* Filter Tabs */}
          <View style={styles.tabRow}>
            {(
              [
                { key: "all", label: `All (${reviewRows.length})` },
                { key: "changed", label: `Changes (${changedRows.length})` },
                { key: "needs_check", label: `Needs Check (${needsCheckCount})` },
              ] as { key: ReviewFilter; label: string }[]
            ).map((tab) => {
              const active = reviewFilter === tab.key;
              const isAlert = tab.key === "needs_check" && needsCheckCount > 0;
              return (
                <TouchableOpacity
                  key={tab.key}
                  onPress={() => setReviewFilter(tab.key)}
                  style={[
                    styles.tabPill,
                    {
                      backgroundColor: active
                        ? isAlert
                          ? colors.destructive
                          : colors.primary
                        : colors.card,
                      borderColor: active
                        ? isAlert
                          ? colors.destructive
                          : colors.primary
                        : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabText,
                      {
                        color: active
                          ? colors.primaryForeground
                          : isAlert
                            ? colors.destructive
                            : colors.foreground,
                      },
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

          {/* Search */}
          <View
            style={[
              styles.searchBox,
              { backgroundColor: colors.inputBg, borderColor: colors.input },
            ]}
          >
            <Feather name="search" size={16} color={colors.mutedForeground} />
            <TextInput
              value={reviewSearch}
              onChangeText={setReviewSearch}
              placeholder="Search review rows..."
              placeholderTextColor={colors.mutedForeground}
              numberOfLines={1}
              multiline={false}
              style={[styles.searchInput, { color: colors.foreground }]}
            />
            {reviewSearch.length > 0 && (
              <TouchableOpacity onPress={() => setReviewSearch("")}>
                <Feather name="x-circle" size={16} color={colors.mutedForeground} />
              </TouchableOpacity>
            )}
          </View>

          {visibleReviewRows.map((row) => {
            const parsedBox = parseFourDigitBoxQty(row.qtyText);
            const isEmpty = parsedBox.status === "empty";
            const appStock = row.isUnknownProduct
              ? 0
              : getProductAppStock(batches, row.productCode);
            const sheetQty =
              !row.isUnknownProduct && parsedBox.status === "valid"
                ? parsedBox.value
                : null;
            const preview =
              sheetQty !== null
                ? previewFifoStockChange(
                    batches,
                    row.productCode,
                    sheetQty,
                    nextBatchSequence
                  )
                : null;
            const diff = preview ? preview.difference : 0;
            const isNewStock = Boolean(preview?.isNewStock);

            return (
              <View
                key={row.rowKey}
                style={[
                  styles.reviewCard,
                  {
                    backgroundColor: colors.card,
                    borderColor: row.needsCheck
                      ? colors.destructive
                      : isNewStock
                        ? colors.success
                        : diff !== 0
                          ? colors.primary
                          : colors.border,
                    borderWidth: row.needsCheck || diff !== 0 ? 1.8 : 1,
                  },
                ]}
              >
                <View style={styles.reviewRowTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.codeBadgeRow}>
                      <Text style={[styles.codeText, { color: colors.mutedForeground }]}>
                        #{row.productCode}
                      </Text>
                      {row.isUnknownProduct ? (
                        <View
                          style={[
                            styles.needsCheckBadge,
                            { backgroundColor: `${colors.destructive}1A` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.needsCheckText,
                              { color: colors.destructive },
                            ]}
                          >
                            Not Found · Skip
                          </Text>
                        </View>
                      ) : row.needsCheck ? (
                        <View
                          style={[
                            styles.needsCheckBadge,
                            { backgroundColor: `${colors.destructive}1A` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.needsCheckText,
                              { color: colors.destructive },
                            ]}
                          >
                            Needs Check
                          </Text>
                        </View>
                      ) : isNewStock ? (
                        <View
                          style={[
                            styles.needsCheckBadge,
                            { backgroundColor: `${colors.success}20` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.needsCheckText,
                              { color: colors.success },
                            ]}
                          >
                            New Stock
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.nameText, { color: colors.foreground }]}>
                      {row.productName}
                    </Text>
                    {row.errorNote && (
                      <Text style={[styles.errorNote, { color: colors.destructive }]}>
                        {row.errorNote}
                      </Text>
                    )}
                  </View>

                  <View style={styles.sheetQtyCol}>
                    <Text style={[styles.sheetQtyLabel, { color: colors.mutedForeground }]}>
                      Sheet (packs)
                    </Text>
                    <TextInput
                      value={row.qtyText}
                      onChangeText={(txt) => handleRowQtyChange(row.rowKey, txt)}
                      placeholder="No Chg"
                      placeholderTextColor={colors.mutedForeground}
                      keyboardType="numeric"
                      editable={!row.isUnknownProduct}
                      style={[
                        styles.sheetQtyInput,
                        {
                          color: row.needsCheck
                            ? colors.destructive
                            : colors.foreground,
                          borderColor: row.needsCheck
                            ? colors.destructive
                            : diff !== 0
                              ? colors.primary
                              : colors.input,
                          backgroundColor: colors.inputBg,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={[styles.reviewMetrics, { borderTopColor: colors.border }]}>
                  {row.needsCheck ? (
                    <View style={styles.needsCheckActions}>
                      <Text style={[styles.metricLine, { color: colors.destructive, flex: 1 }]}>
                        {row.isUnknownProduct
                          ? "Not in Product Master — will not auto-create"
                          : "Parsing failed — fix Sheet QTY or skip"}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleMarkRowNoChange(row.rowKey)}
                        style={[
                          styles.skipRowBtn,
                          { backgroundColor: colors.secondary, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.skipRowBtnText, { color: colors.foreground }]}>
                          {row.isUnknownProduct ? "Skip" : "Set No Change"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : isEmpty ? (
                    <Text style={[styles.metricLine, { color: colors.mutedForeground }]}>
                      App Stock: {appStock} packs → Sheet QTY: Blank (No Change)
                    </Text>
                  ) : preview ? (
                    <>
                      <Text style={[styles.metricLine, { color: colors.foreground }]}>
                        App {appStock} packs → Sheet {sheetQty} packs |{" "}
                        <Text
                          style={{
                            color:
                              diff < 0
                                ? colors.destructive
                                : diff > 0
                                  ? colors.success
                                  : colors.mutedForeground,
                          }}
                        >
                          {diff === 0
                            ? "0"
                            : diff > 0
                              ? `+${diff}`
                              : `${diff}`}
                        </Text>
                        {preview.batchChanges.length > 0
                          ? ` | ${preview.batchChanges.map((b) => b.label).join(", ")}`
                          : ""}
                      </Text>
                    </>
                  ) : null}
                </View>
              </View>
            );
          })}

          {savedVisible && (
            <View style={[styles.savedToast, { backgroundColor: colors.success }]}>
              <Feather name="check-circle" size={15} color="#fff" />
              <Text style={styles.savedToastText}>Photo Sheet Applied</Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleConfirmUpdate}
            disabled={savedVisible}
            style={[
              styles.confirmBtn,
              needsCheckCount > 0
                ? { backgroundColor: colors.destructive }
                : getPrimaryCtaStyle(false, 52, isDark),
              { opacity: savedVisible ? 0.65 : 1 },
            ]}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.confirmBtnText,
                { color: needsCheckCount > 0 ? "#fff" : colors.primaryCtaText },
              ]}
            >
              {needsCheckCount > 0
                ? `Resolve ${needsCheckCount} Needs Check First`
                : `Confirm & Apply (${changedRows.length} ${
                    changedRows.length === 1 ? "change" : "changes"
                  })`}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Zoom Photo Modal */}
      <Modal
        visible={photoZoomVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoZoomVisible(false)}
      >
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            onPress={() => setPhotoZoomVisible(false)}
            style={styles.zoomCloseBtn}
          >
            <Feather name="x" size={24} color="#fff" />
          </TouchableOpacity>
          {photoUri && (
            <Image
              source={{ uri: photoUri }}
              style={styles.zoomImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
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
  scrollContent: { padding: 14, gap: 12 },
  stepCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 8 },
  stepBadge: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.8 },
  stepTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  stepDesc: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18 },
  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 2,
  },
  toggleLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  toggleSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
  primaryActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 4,
  },
  primaryActionBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  secondaryActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  secondaryActionText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  photoPreviewBox: {
    marginTop: 6,
    borderRadius: 10,
    borderWidth: 1,
    overflow: "hidden",
    height: 170,
  },
  photoPreviewImg: { width: "100%", height: "100%" },
  photoOverlayTag: {
    position: "absolute",
    right: 8,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  photoOverlayText: { color: "#fff", fontSize: 11, fontFamily: "Inter_600SemiBold" },
  ocrInput: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    minHeight: 88,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  reviewPhotoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  reviewPhotoThumb: { width: 52, height: 52, borderRadius: 8 },
  reviewPhotoTitle: { fontSize: 13, fontFamily: "Inter_700Bold" },
  reviewPhotoSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  tabRow: { flexDirection: "row", gap: 8 },
  tabPill: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  tabText: { fontSize: 14, fontFamily: "Inter_700Bold" },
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
  reviewCard: { borderRadius: 12, padding: 12, gap: 8 },
  reviewRowTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  codeBadgeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  codeText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  needsCheckBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  needsCheckText: { fontSize: 10, fontFamily: "Inter_700Bold" },
  nameText: { fontSize: 14, fontFamily: "Inter_700Bold", marginTop: 2 },
  errorNote: { fontSize: 11, fontFamily: "Inter_600SemiBold", marginTop: 2 },
  sheetQtyCol: { alignItems: "center", gap: 3 },
  sheetQtyLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  sheetQtyInput: {
    width: 72,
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
  reviewMetrics: { borderTopWidth: 1, paddingTop: 8, gap: 3 },
  metricLine: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  batchPreviewLine: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  needsCheckActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  skipRowBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  skipRowBtnText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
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
  zoomOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  zoomCloseBtn: {
    position: "absolute",
    top: 40,
    right: 20,
    zIndex: 10,
    padding: 8,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderRadius: 20,
  },
  zoomImage: { width: "100%", height: "80%" },
});
