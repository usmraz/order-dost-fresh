import { CategoryBadge } from "@/components/CategoryBadge";
import { ScreenBackground, SectionHeader } from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { CATEGORIES, Category, Product } from "@/constants/defaultData";
import { isProductCoveredByPolicy, useAppData } from "@/context/AppDataContext";
import {
  buildDraftOrder,
  calculateItemTotal,
  calculateOrderTotal,
  getItemDiscountRate,
  OrderItem,
  PaymentMode,
  useOrder,
} from "@/context/OrderContext";
import { useTaxRates } from "@/context/TaxRatesContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  calculateTaxBreakdown,
  DEFAULT_FURTHER_TAX_RATE,
  DEFAULT_SALES_TAX_RATE,
  formatTaxRateValue,
  getProductTaxType,
  round2,
} from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { ScaledTextInputRef, Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PAYMENT_MODES = ["Cash", "BG", "Credit"] as const;

function formatPkNum(n: number): string {
  const clean = round2(n);
  const isWhole = Math.abs(clean - Math.round(clean)) < 0.005;
  return clean.toLocaleString("en-PK", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function fmt(n: number) {
  return `₨ ${formatPkNum(n)}`;
}

function fmtRs(n: number) {
  return `Rs ${formatPkNum(n)}`;
}

// ── Inline Add/Edit Card ──────────────────────────────────────────────────────
interface AddItemCardProps {
  product: Product;
  initialQty: number;
  isEdit: boolean;
  onConfirm: (qty: number, absPolicyId: string | null) => void;
  onCancel: () => void;
}

function AddItemCard({ product, initialQty, isEdit, onConfirm, onCancel }: AddItemCardProps) {
  const { colors, isDark } = useTheme();
  const { state } = useOrder();
  const { data, getActivePolicies } = useAppData();

  const packSize = Number(product.packSize) || 0;
  const [qtyText, setQtyText] = useState(initialQty.toString());
  const [packsText, setPacksText] = useState(
    packSize > 0 ? String(initialQty * packSize) : ""
  );
  const [packsError, setPacksError] = useState("");

  // ABS detection — computed before selectedPolicyId so we can use it as default
  const activePolicies = useMemo(() => getActivePolicies(), [getActivePolicies]);
  const eligiblePolicies = useMemo(() =>
    state.paymentMode === "Cash"
      ? activePolicies.filter((p) => isProductCoveredByPolicy(product.code, p))
      : [],
    [activePolicies, product.code, state.paymentMode]
  );

  // Init policy: preserve existing item's policy if editing, else auto-select highest extraDiscountPercent
  const existingItem = state.items.find((i) => i.product.code === product.code);
  const bestEligiblePolicy = useMemo(() => {
    if (eligiblePolicies.length === 0) return null;
    return eligiblePolicies.reduce((max, p) =>
      p.extraDiscountPercent > max.extraDiscountPercent ? p : max
    );
  }, [eligiblePolicies]);
  const defaultPolicyId = existingItem
    ? existingItem.absPolicyId
    : (bestEligiblePolicy?.id ?? null);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(defaultPolicyId);

  useEffect(() => {
    setQtyText(initialQty.toString());
    setPacksText(packSize > 0 ? String(initialQty * packSize) : "");
    setPacksError("");
    setSelectedPolicyId(defaultPolicyId);
  }, [product.code, initialQty, packSize, defaultPolicyId]);

  const qty = Math.max(1, parseInt(qtyText, 10) || 1);

  // When cartons change → sync packs display
  const handleCtnsChange = (v: string) => {
    setQtyText(v);
    const ctns = parseInt(v, 10);
    if (!isNaN(ctns) && ctns > 0 && packSize > 0) {
      setPacksText(String(ctns * packSize));
      setPacksError("");
    }
  };

  // When packs change → only update cartons if evenly divisible
  const handlePacksChange = (v: string) => {
    setPacksText(v);
    const packs = parseInt(v, 10);
    if (v === "" || isNaN(packs)) {
      setPacksError("");
      return;
    }
    if (packSize > 0 && packs % packSize !== 0) {
      setPacksError(`Must be a multiple of ${packSize} (= whole cartons)`);
    } else if (packs > 0 && packSize > 0) {
      setPacksError("");
      setQtyText(String(packs / packSize));
    } else {
      setPacksError("");
    }
  };

  const cartonListPrice = product.pricePerPack * (packSize || 1);

  const hasEligiblePolicies = eligiblePolicies.length > 0;
  const effectivePolicyId = selectedPolicyId;

  // Discount calculation
  const baseRates = data.categoryDiscounts[product.category] ?? { Cash: 0, BG: 0, Credit: 0 };
  const baseRate = baseRates[state.paymentMode === "Cash" ? "Cash" : state.paymentMode];

  let absRate = 0;
  if (state.paymentMode === "Cash" && effectivePolicyId) {
    const pol = eligiblePolicies.find((p) => p.id === effectivePolicyId);
    if (pol) absRate = pol.extraDiscountPercent;
  }

  const totalDiscountRate = baseRate + absRate;
  const grossValue = cartonListPrice * qty;
  const baseDiscountVal = (grossValue * baseRate) / 100;
  const absDiscountVal = (grossValue * absRate) / 100;
  const netValue = grossValue - baseDiscountVal - absDiscountVal;
  const { rates: activeTaxRates } = useTaxRates();
  const productTaxType = getProductTaxType(product);
  const stRate = state.salesTaxRate ?? activeTaxRates.salesTaxRate;
  const ftRate = state.furtherTaxRate ?? activeTaxRates.furtherTaxRate;
  const itemTax = calculateTaxBreakdown(netValue, productTaxType, {
    whtRate: state.whtRate,
    salesTaxRate: stRate,
    furtherTaxRate: ftRate,
  });
  const salesTaxAmount = itemTax.salesTaxAmount;
  const furtherTaxAmount = itemTax.furtherTaxAmount;
  const whtAmount = itemTax.whtAmount;
  const finalValue = itemTax.finalAmount;

  const handleConfirm = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onConfirm(qty, effectivePolicyId);
  };

  return (
    <View style={[styles.addCard, { backgroundColor: colors.card, borderColor: colors.primary }]}>

      {/* Product info */}
      <View style={styles.addCardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.addCardName, { color: colors.foreground }]} numberOfLines={2}>
            {product.name}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
            <CategoryBadge category={product.category} />
            <Text style={[styles.addCardCode, { color: colors.mutedForeground }]}>#{product.code}</Text>
          </View>
        </View>
        <View style={styles.addCardHeaderActions}>
          <TouchableOpacity
            onPress={handleConfirm}
            disabled={packsError !== ""}
            style={[
              styles.addQuickBtn,
              { backgroundColor: colors.primary, opacity: packsError ? 0.5 : 1 },
            ]}
            activeOpacity={0.85}
          >
            <Feather name={isEdit ? "check" : "plus"} size={14} color="#fff" />
            <Text style={styles.addQuickBtnText}>{isEdit ? "Update" : "Add"}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onCancel} style={styles.addCardClose}>
            <Feather name="x" size={18} color={colors.mutedForeground} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Price / discount info */}
      <View style={[styles.addCardRow, { borderTopColor: colors.border }]}>
        <View style={styles.addCardInfoCol}>
          <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>List / Pack</Text>
          <Text style={[styles.addCardInfoVal, { color: colors.foreground }]}>{fmt(product.pricePerPack)}</Text>
        </View>
        <View style={styles.addCardInfoCol}>
          <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>Base Disc</Text>
          <Text style={[styles.addCardInfoVal, { color: colors.primaryText }]}>{baseRate}%</Text>
        </View>
        {absRate > 0 && (
          <View style={styles.addCardInfoCol}>
            <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>ABS Extra</Text>
            <Text style={[styles.addCardInfoVal, { color: colors.amberText }]}>+{absRate}%</Text>
          </View>
        )}
        <View style={styles.addCardInfoCol}>
          <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>Total Disc</Text>
          <Text style={[styles.addCardInfoVal, { color: colors.successText }]}>{totalDiscountRate}%</Text>
        </View>
      </View>

      {/* Policy selector — shown whenever product has eligible ABS policies */}
      {hasEligiblePolicies && (
        <View style={styles.policyPickerSection}>
          <Text style={[styles.policyPickerLabel, { color: colors.mutedForeground }]}>
            ABS Policy
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <TouchableOpacity
              onPress={() => { Haptics.selectionAsync(); setSelectedPolicyId(null); }}
              style={[styles.policyChip, {
                backgroundColor: !selectedPolicyId ? colors.primary : colors.secondary,
                borderColor: !selectedPolicyId ? colors.primary : colors.border,
              }]}
            >
              <Text style={[styles.policyChipText, { color: !selectedPolicyId ? "#fff" : colors.foreground }]}>
                None
              </Text>
            </TouchableOpacity>
            {eligiblePolicies.map((p) => (
              <TouchableOpacity
                key={p.id}
                onPress={() => { Haptics.selectionAsync(); setSelectedPolicyId(p.id); }}
                style={[styles.policyChip, {
                  backgroundColor: selectedPolicyId === p.id ? colors.primary : colors.secondary,
                  borderColor: selectedPolicyId === p.id ? colors.primary : colors.border,
                }]}
              >
                <Text style={[styles.policyChipText, { color: selectedPolicyId === p.id ? "#fff" : colors.foreground }]}>
                  {p.name} (+{p.extraDiscountPercent}%)
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Quantity — Cartons */}
      <View style={styles.qtyRow}>
        <Text style={[styles.qtyLabel, { color: colors.mutedForeground }]}>Quantity (ctns)</Text>
        <View style={styles.qtyStepper}>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              const next = Math.max(1, qty - 1);
              setQtyText(String(next));
              if (packSize > 0) { setPacksText(String(next * packSize)); setPacksError(""); }
            }}
            style={[styles.qtyBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
          >
            <Feather name="minus" size={16} color={colors.foreground} />
          </TouchableOpacity>
          <TextInput
            value={qtyText}
            onChangeText={handleCtnsChange}
            keyboardType="numeric"
            placeholderTextColor={colors.mutedForeground}
            selectTextOnFocus
            style={[
              styles.qtyInput,
              {
                color: colors.foreground,
                backgroundColor: colors.inputBg,
                borderColor: colors.input,
              },
            ]}
          />
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              const next = qty + 1;
              setQtyText(String(next));
              if (packSize > 0) { setPacksText(String(next * packSize)); setPacksError(""); }
            }}
            style={[styles.qtyBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
          >
            <Feather name="plus" size={16} color={colors.foreground} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Quantity — Packs (linked, with validation) */}
      {packSize > 0 && (
        <View style={{ gap: 4 }}>
          <View style={styles.qtyRow}>
            <Text style={[styles.qtyLabel, { color: colors.mutedForeground }]}>
              Qty in Packs{" "}
              <Text style={{ fontSize: 10 }}>(1 ctn = {product.packSize} packs)</Text>
            </Text>
            <TextInput
              value={packsText}
              onChangeText={handlePacksChange}
              keyboardType="numeric"
              placeholderTextColor={colors.mutedForeground}
              selectTextOnFocus
              style={[
                styles.qtyInput,
                {
                  color: colors.foreground,
                  backgroundColor: colors.inputBg,
                  borderColor: packsError ? colors.destructive : colors.input,
                },
              ]}
            />
          </View>
          {packsError !== "" && (
            <Text style={[styles.packsError, { color: colors.destructive }]}>
              ⚠ {packsError}
            </Text>
          )}
        </View>
      )}

      {/* Totals preview */}
      <View style={[styles.addCardTotals, { backgroundColor: colors.background, borderColor: colors.border }]}>
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>Subtotal</Text>
          <Text style={[styles.addCardTotalVal, { color: colors.foreground }]}>{fmt(grossValue)}</Text>
        </View>
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>Discount ({baseRate}%)</Text>
          <Text style={[styles.addCardTotalVal, { color: colors.success }]}>-{fmt(baseDiscountVal)}</Text>
        </View>
        {absDiscountVal > 0 && (
          <View style={styles.addCardTotalRow}>
            <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>ABS ({absRate}%)</Text>
            <Text style={[styles.addCardTotalVal, { color: colors.amberText }]}>-{fmt(absDiscountVal)}</Text>
          </View>
        )}
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>After Discount</Text>
          <Text style={[styles.addCardTotalVal, { color: colors.foreground }]}>{fmt(netValue)}</Text>
        </View>
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>
            {productTaxType === "Taxable"
              ? `Sales Tax (${formatTaxRateValue(stRate)}%)`
              : "Sales Tax (Exempt)"}
          </Text>
          <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>
            {productTaxType === "Taxable" ? `+${fmt(salesTaxAmount)}` : "₨ 0"}
          </Text>
        </View>
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>
            {productTaxType === "Taxable"
              ? `Further Tax (${formatTaxRateValue(ftRate)}%)`
              : "Further Tax (Exempt)"}
          </Text>
          <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>
            {productTaxType === "Taxable" ? `+${fmt(furtherTaxAmount)}` : "₨ 0"}
          </Text>
        </View>
        <View style={styles.addCardTotalRow}>
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
          <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
        </View>
        <View style={[styles.addCardTotalRow, { marginTop: 2 }]}>
          <Text style={[styles.addCardFinalLabel, { color: colors.foreground }]}>Final</Text>
          <Text style={[styles.addCardFinalVal, { color: colors.primary }]}>{fmt(finalValue)}</Text>
        </View>
      </View>

    </View>
  );
}

// ── Order Item Card ───────────────────────────────────────────────────────────
interface OrderItemCardProps {
  item: OrderItem;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onQuantityChange: (qty: number) => void;
  onRequestPriceUpdate: (newPrice: number) => void;
  onRequestCategoryUpdate: (newCategory: Category) => void;
  onPolicyChange: (policyId: string | null) => void;
  onPaymentModeChange: (mode: PaymentMode) => void;
  onAdditionalDiscountChange: (discount: number) => void;
  onDelete: () => void;
}

function OrderItemCard({
  item,
  isExpanded,
  onToggleExpand,
  onQuantityChange,
  onRequestPriceUpdate,
  onRequestCategoryUpdate,
  onPolicyChange,
  onPaymentModeChange,
  onAdditionalDiscountChange,
  onDelete,
}: OrderItemCardProps) {
  const { colors, isDark } = useTheme();
  const { state } = useOrder();
  const { data, getActivePolicies, getEffectiveABSDiscount } = useAppData();
  const [qtyText, setQtyText] = useState(String(item.quantity));
  const [isEditingPrice, setIsEditingPrice] = useState(false);
  const [priceText, setPriceText] = useState(String(item.product.pricePerPack));
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [absDropdownOpen, setAbsDropdownOpen] = useState(false);
  const [isEditingAddDisc, setIsEditingAddDisc] = useState(false);
  const [addDiscText, setAddDiscText] = useState(String(item.additionalDiscount ?? 0));
  const priceInputRef = useRef<ScaledTextInputRef>(null);
  const priceConfirmingRef = useRef(false);

  useEffect(() => {
    setQtyText(String(item.quantity));
  }, [item.quantity]);

  useEffect(() => {
    if (!isEditingPrice) {
      setPriceText(String(item.product.pricePerPack));
    }
  }, [item.product.pricePerPack, isEditingPrice]);

  useEffect(() => {
    if (!isEditingAddDisc) {
      setAddDiscText(String(item.additionalDiscount ?? 0));
    }
  }, [item.additionalDiscount, isEditingAddDisc]);

  useEffect(() => {
    if (!isExpanded) {
      setIsEditingPrice(false);
      setCategoryDropdownOpen(false);
      setAbsDropdownOpen(false);
      setIsEditingAddDisc(false);
    }
  }, [isExpanded]);

  const effectiveMode = item.paymentMode ?? state.paymentMode;

  const activePolicies = useMemo(() => getActivePolicies(), [getActivePolicies]);
  const eligiblePolicies = useMemo(
    () =>
      effectiveMode === "Cash"
        ? activePolicies.filter((p) => isProductCoveredByPolicy(item.product.code, p))
        : [],
    [activePolicies, item.product.code, effectiveMode]
  );

  const {
    grossValue,
    baseDiscount,
    absDiscount,
    discountRate,
    netValue,
    taxType,
    salesTaxAmount,
    furtherTaxAmount,
    whtAmount,
    finalValue,
  } = calculateItemTotal(
    item, state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount
  );
  const stRate = state.salesTaxRate ?? DEFAULT_SALES_TAX_RATE;
  const ftRate = state.furtherTaxRate ?? DEFAULT_FURTHER_TAX_RATE;

  const selectedPolicy = item.absPolicyId
    ? eligiblePolicies.find((p) => p.id === item.absPolicyId) ?? null
    : null;
  const policyName = selectedPolicy?.name ?? null;
  const orderTypeLabel =
    effectiveMode === "Cash" && policyName
      ? `ABS - ${policyName}`
      : effectiveMode.toUpperCase();
  const isUnavailable = !data.products.some(
    (p) => p.code === item.product.code && !p.archived
  );

  const handleQtyTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    setQtyText(cleaned);
    const num = parseInt(cleaned, 10);
    if (!isNaN(num) && num > 0) {
      onQuantityChange(num);
    }
  };

  const handleQtyBlur = () => {
    const num = parseInt(qtyText, 10);
    if (isNaN(num) || num <= 0) {
      setQtyText(String(item.quantity));
    }
  };

  const handleStartPriceEdit = () => {
    Haptics.selectionAsync();
    priceConfirmingRef.current = false;
    setPriceText(String(item.product.pricePerPack));
    setIsEditingPrice(true);
    setTimeout(() => priceInputRef.current?.focus(), 20);
  };

  const handlePriceTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
    setPriceText(normalized);
  };

  const handleCancelPriceEdit = () => {
    priceConfirmingRef.current = true;
    setPriceText(String(item.product.pricePerPack));
    setIsEditingPrice(false);
  };

  const handleConfirmPriceEdit = () => {
    if (priceConfirmingRef.current) return;
    priceConfirmingRef.current = true;
    const parsed = parseFloat(priceText);
    setIsEditingPrice(false);
    if (!isNaN(parsed) && parsed > 0 && Math.abs(parsed - item.product.pricePerPack) > 0.0001) {
      setPriceText(String(item.product.pricePerPack));
      onRequestPriceUpdate(parsed);
    } else {
      setPriceText(String(item.product.pricePerPack));
    }
  };

  const handleAddDiscTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
    if (normalized === "" || normalized === ".") {
      setAddDiscText(normalized);
      onAdditionalDiscountChange(0);
      return;
    }
    const parsed = parseFloat(normalized);
    if (isNaN(parsed)) {
      setAddDiscText("");
      onAdditionalDiscountChange(0);
      return;
    }
    const clamped = Math.min(100, Math.max(0, parsed));
    setAddDiscText(parsed > 100 ? "100" : normalized);
    onAdditionalDiscountChange(clamped);
  };

  const handleAddDiscBlur = () => {
    setIsEditingAddDisc(false);
    const parsed = parseFloat(addDiscText);
    const valid = !isNaN(parsed) && parsed >= 0 ? Math.min(100, parsed) : 0;
    onAdditionalDiscountChange(valid);
    setAddDiscText(String(valid));
  };

  const absDropdownLabel = selectedPolicy
    ? `${selectedPolicy.name} (+${selectedPolicy.extraDiscountPercent}%)`
    : eligiblePolicies.length === 1
      ? `Select ABS - ${eligiblePolicies[0].name}`
      : `Select ABS (${eligiblePolicies.length})`;

  return (
    <View
      style={[
        styles.orderCard,
        {
          backgroundColor: colors.card,
          borderColor: isUnavailable
            ? colors.destructive
            : isExpanded
              ? colors.primary
              : colors.border,
        },
      ]}
    >
      {/* Top Compact Section */}
      <View style={styles.orderCardTopRow}>
        {/* Left: Delete button (28x28, vertically centered) */}
        <TouchableOpacity
          onPress={onDelete}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          style={[styles.orderCardDeleteBtn, { backgroundColor: `${colors.destructive}15` }]}
          activeOpacity={0.75}
        >
          <Feather name="trash-2" size={14} color={colors.destructive} />
        </TouchableOpacity>

        {/* Right Content: 2 compact rows */}
        <View style={styles.orderCardBody}>
          {/* Row 1: Name + Amount on same baseline (tap to expand/collapse) */}
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              onToggleExpand();
            }}
            style={styles.orderCardRow1}
            activeOpacity={0.75}
          >
            <Text
              style={[
                styles.orderCardName,
                { color: isUnavailable ? colors.destructive : colors.foreground },
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {item.product.name}
            </Text>
            <Text
              style={[
                styles.orderCardAmount,
                { color: colors.titleText },
              ]}
              numberOfLines={1}
            >
              {fmtRs(finalValue)}
            </Text>
          </TouchableOpacity>

          {/* Row 2: 2 Pills (tappable to expand/collapse) + Horizontal Stepper */}
          <View style={styles.orderCardRow2}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                onToggleExpand();
              }}
              style={styles.orderCardPills}
              activeOpacity={0.75}
            >
              <View style={[styles.discountPill, { backgroundColor: colors.success }]}>
                <Text style={styles.pillTextWhite} numberOfLines={1}>
                  {discountRate}%
                </Text>
              </View>
              <View style={[styles.typePill, { backgroundColor: colors.primary }]}>
                <Text style={styles.pillTextWhite} numberOfLines={1}>
                  {orderTypeLabel}
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.hStepper}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  onQuantityChange(Math.max(1, item.quantity - 1));
                }}
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 2 }}
                style={[styles.hStepBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.8}
              >
                <Feather name="minus" size={14} color="#FFFFFF" />
              </TouchableOpacity>
              <TextInput
                value={qtyText}
                onChangeText={handleQtyTextChange}
                onBlur={handleQtyBlur}
                keyboardType="numeric"
                selectTextOnFocus
                style={[
                  styles.hStepInput,
                  {
                    backgroundColor: colors.inputBg,
                    color: colors.foreground,
                    borderColor: colors.input,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  onQuantityChange(item.quantity + 1);
                }}
                hitSlop={{ top: 6, bottom: 6, left: 2, right: 4 }}
                style={[styles.hStepBtn, { backgroundColor: colors.primary }]}
                activeOpacity={0.8}
              >
                <Feather name="plus" size={14} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>

      {/* Expanded Big Card Section */}
      {isExpanded && (
        <View style={[styles.expandedSection, { borderTopColor: colors.border }]}>
          {/* Price (Editable) */}
          <View style={styles.expandedRow}>
            <Text style={[styles.expandedLabel, { color: colors.mutedForeground }]}>Price:</Text>
            {isEditingPrice ? (
              <View style={styles.expandedPriceEditBox}>
                <TextInput
                  ref={priceInputRef}
                  value={priceText}
                  onChangeText={handlePriceTextChange}
                  onBlur={handleConfirmPriceEdit}
                  onSubmitEditing={handleConfirmPriceEdit}
                  returnKeyType="done"
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  style={[
                    styles.expandedPriceInput,
                    {
                      color: colors.foreground,
                      borderColor: colors.primary,
                      backgroundColor: colors.background,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleConfirmPriceEdit}
                  style={[styles.expandedEditBtn, { backgroundColor: colors.primary }]}
                  activeOpacity={0.8}
                >
                  <Feather name="check" size={11} color="#FFFFFF" />
                  <Text style={[styles.expandedEditBtnText, { color: "#FFFFFF" }]}>Done</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleCancelPriceEdit}
                  style={[styles.expandedEditBtn, { backgroundColor: colors.secondary }]}
                  activeOpacity={0.8}
                >
                  <Feather name="x" size={12} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.expandedPriceDisplay}>
                <Text style={[styles.expandedPriceVal, { color: colors.foreground }]}>
                  {fmtRs(item.product.pricePerPack)}
                </Text>
                <TouchableOpacity
                  onPress={handleStartPriceEdit}
                  style={[styles.expandedEditBtn, { backgroundColor: colors.secondary }]}
                  activeOpacity={0.8}
                >
                  <Feather name="edit-2" size={11} color={colors.primary} />
                  <Text style={[styles.expandedEditBtnText, { color: colors.primary }]}>Edit</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Category Dropdown */}
          <View style={styles.expandedAbsContainer}>
            <View style={styles.expandedRow}>
              <Text style={[styles.expandedLabel, { color: colors.mutedForeground }]}>Category:</Text>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setAbsDropdownOpen(false);
                  setCategoryDropdownOpen((open) => !open);
                }}
                style={[
                  styles.expandedDropdownBtn,
                  {
                    backgroundColor: colors.background,
                    borderColor: categoryDropdownOpen ? colors.primary : colors.border,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Text
                  style={[styles.expandedDropdownText, { color: colors.foreground }]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {item.product.category}
                </Text>
                <Feather
                  name={categoryDropdownOpen ? "chevron-up" : "chevron-down"}
                  size={14}
                  color={colors.mutedForeground}
                />
              </TouchableOpacity>
            </View>

            {categoryDropdownOpen && (
              <View
                style={[
                  styles.expandedDropdownList,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
              >
                {CATEGORIES.map((cat, idx) => {
                  const active = item.product.category === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setCategoryDropdownOpen(false);
                        if (cat !== item.product.category) {
                          onRequestCategoryUpdate(cat);
                        }
                      }}
                      style={[
                        styles.expandedDropdownOption,
                        { borderBottomColor: colors.border },
                        idx === CATEGORIES.length - 1 && { borderBottomWidth: 0 },
                        active && { backgroundColor: `${colors.primary}15` },
                      ]}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          styles.expandedDropdownOptionText,
                          { color: active ? colors.primary : colors.foreground },
                        ]}
                        numberOfLines={1}
                      >
                        {cat}
                      </Text>
                      {active && <Feather name="check" size={14} color={colors.primary} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Additional Discount (%) */}
          <View style={styles.expandedRow}>
            <Text style={[styles.expandedLabel, { color: colors.mutedForeground, flex: 1 }]}>
              Additional Discount (%)
            </Text>
            <TextInput
              value={addDiscText}
              onFocus={() => setIsEditingAddDisc(true)}
              onChangeText={handleAddDiscTextChange}
              onBlur={handleAddDiscBlur}
              keyboardType="decimal-pad"
              selectTextOnFocus
              placeholder="0"
              placeholderTextColor={colors.mutedForeground}
              style={[
                styles.expandedAddDiscInput,
                {
                  color: colors.foreground,
                  backgroundColor: colors.background,
                  borderColor: isEditingAddDisc ? colors.primary : colors.border,
                },
              ]}
            />
          </View>

          {/* ABS Policy Dropdown (Cash mode + eligible ABS available only) */}
          {effectiveMode === "Cash" && eligiblePolicies.length > 0 && (
            <View style={styles.expandedAbsContainer}>
              <View style={styles.expandedRow}>
                <Text style={[styles.expandedLabel, { color: colors.mutedForeground }]}>ABS Policy:</Text>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setCategoryDropdownOpen(false);
                    setAbsDropdownOpen((open) => !open);
                  }}
                  style={[
                    styles.expandedDropdownBtn,
                    {
                      backgroundColor: colors.background,
                      borderColor: absDropdownOpen ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.expandedDropdownText,
                      { color: selectedPolicy ? colors.foreground : colors.mutedForeground },
                    ]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {absDropdownLabel}
                  </Text>
                  <Feather
                    name={absDropdownOpen ? "chevron-up" : "chevron-down"}
                    size={14}
                    color={colors.mutedForeground}
                  />
                </TouchableOpacity>
              </View>

              {absDropdownOpen && (
                <View
                  style={[
                    styles.expandedDropdownList,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                >
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.selectionAsync();
                      onPolicyChange(null);
                      setAbsDropdownOpen(false);
                    }}
                    style={[
                      styles.expandedDropdownOption,
                      { borderBottomColor: colors.border },
                      !item.absPolicyId && { backgroundColor: `${colors.primary}15` },
                    ]}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.expandedDropdownOptionText,
                        { color: !item.absPolicyId ? colors.primary : colors.foreground },
                      ]}
                    >
                      None (Regular Cash)
                    </Text>
                    {!item.absPolicyId && <Feather name="check" size={14} color={colors.primary} />}
                  </TouchableOpacity>
                  {eligiblePolicies.map((pol, idx) => {
                    const active = item.absPolicyId === pol.id;
                    return (
                      <TouchableOpacity
                        key={pol.id}
                        onPress={() => {
                          Haptics.selectionAsync();
                          onPolicyChange(pol.id);
                          setAbsDropdownOpen(false);
                        }}
                        style={[
                          styles.expandedDropdownOption,
                          { borderBottomColor: colors.border },
                          idx === eligiblePolicies.length - 1 && { borderBottomWidth: 0 },
                          active && { backgroundColor: `${colors.primary}15` },
                        ]}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.expandedDropdownOptionText,
                            { color: active ? colors.primary : colors.foreground },
                          ]}
                          numberOfLines={1}
                        >
                          {pol.name} (+{pol.extraDiscountPercent}%)
                        </Text>
                        {active && <Feather name="check" size={14} color={colors.primary} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* Type: [Cash] [BG] [Credit] */}
          <View style={styles.expandedRow}>
            <Text style={[styles.expandedLabel, { color: colors.mutedForeground }]}>Type:</Text>
            <View style={styles.expandedTypeGroup}>
              {PAYMENT_MODES.map((mode) => {
                const isSelected = effectiveMode === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setAbsDropdownOpen(false);
                      onPaymentModeChange(mode);
                    }}
                      style={[
                        styles.expandedTypeChip,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.pillBg,
                          borderColor: isSelected ? colors.primary : colors.divider,
                        },
                      ]}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.expandedTypeChipText,
                          { color: isSelected ? "#FFFFFF" : colors.pillText },
                        ]}
                      >
                      {mode}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Tax Breakdown */}
          <View style={[styles.addCardTotals, { backgroundColor: colors.background, borderColor: colors.border }]}>
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>Subtotal</Text>
              <Text style={[styles.addCardTotalVal, { color: colors.foreground }]}>{fmt(grossValue)}</Text>
            </View>
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>Discount</Text>
              <Text style={[styles.addCardTotalVal, { color: colors.success }]}>-{fmt(baseDiscount)}</Text>
            </View>
            {absDiscount > 0 && (
              <View style={styles.addCardTotalRow}>
                <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>ABS</Text>
                <Text style={[styles.addCardTotalVal, { color: colors.amberText }]}>-{fmt(absDiscount)}</Text>
              </View>
            )}
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>After Discount</Text>
              <Text style={[styles.addCardTotalVal, { color: colors.foreground }]}>{fmt(netValue)}</Text>
            </View>
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>
                {taxType === "Taxable"
                  ? `Sales Tax (${formatTaxRateValue(stRate)}%)`
                  : "Sales Tax (Exempt)"}
              </Text>
              <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>
                {taxType === "Taxable" ? `+${fmt(salesTaxAmount)}` : "₨ 0"}
              </Text>
            </View>
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>
                {taxType === "Taxable"
                  ? `Further Tax (${formatTaxRateValue(ftRate)}%)`
                  : "Further Tax (Exempt)"}
              </Text>
              <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>
                {taxType === "Taxable" ? `+${fmt(furtherTaxAmount)}` : "₨ 0"}
              </Text>
            </View>
            <View style={styles.addCardTotalRow}>
              <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>
                WHT ({state.whtRate}%)
              </Text>
              <Text style={[styles.addCardTotalVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
            </View>
            <View style={[styles.addCardTotalRow, { marginTop: 2 }]}>
              <Text style={[styles.addCardFinalLabel, { color: colors.foreground }]}>Final</Text>
              <Text style={[styles.addCardFinalVal, { color: colors.primary }]}>{fmt(finalValue)}</Text>
            </View>
          </View>

          {/* Collapse */}
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              onToggleExpand();
            }}
            style={[styles.expandedCollapseBtn, { backgroundColor: `${colors.primary}12` }]}
            activeOpacity={0.75}
          >
            <Text style={[styles.expandedCollapseText, { color: colors.primary }]}>Collapse</Text>
            <Feather name="chevron-up" size={14} color={colors.primary} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

// ── Search Result Card (compact 2-row layout) ─────────────────────────────────
interface SearchResultCardProps {
  product: Product;
  quantity: number;
  absPolicyId: string | null;
  absOptOut?: boolean;
  paymentMode?: PaymentMode;
  additionalDiscount?: number;
  onSelect: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  onSetQuantity: (qty: number) => void;
}

function SearchResultCard({
  product,
  quantity,
  absPolicyId,
  absOptOut,
  paymentMode,
  additionalDiscount,
  onSelect,
  onIncrement,
  onDecrement,
  onSetQuantity,
}: SearchResultCardProps) {
  const { colors, isDark } = useTheme();
  const { state } = useOrder();
  const { data, getActivePolicies, getEffectiveABSDiscount } = useAppData();
  const [qtyText, setQtyText] = useState(String(quantity));

  useEffect(() => {
    setQtyText(String(quantity));
  }, [quantity]);

  const effectiveMode = paymentMode ?? state.paymentMode;

  const discountRate = getItemDiscountRate(
    { product, quantity: quantity || 1, absPolicyId, absOptOut, paymentMode, additionalDiscount },
    state,
    data.categoryDiscounts,
    data.absPolicies,
    getEffectiveABSDiscount
  );

  const activePolicies = useMemo(() => getActivePolicies(), [getActivePolicies]);
  const policyName =
    effectiveMode === "Cash" && absPolicyId
      ? activePolicies.find((p) => p.id === absPolicyId)?.name ?? null
      : null;
  const orderTypeLabel =
    effectiveMode === "Cash" && policyName
      ? `ABS - ${policyName}`
      : effectiveMode.toUpperCase();

  const handleQtyTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    if (cleaned === "") {
      setQtyText("");
      return;
    }
    const num = parseInt(cleaned, 10);
    if (isNaN(num)) {
      setQtyText("");
      return;
    }
    setQtyText(String(num));
    onSetQuantity(num);
  };

  const handleQtyBlur = () => {
    const num = parseInt(qtyText, 10);
    if (qtyText === "" || isNaN(num)) {
      setQtyText(String(quantity));
    }
  };

  return (
    <View
      style={[
        styles.searchCard,
        {
          backgroundColor: colors.card,
          borderColor: quantity > 0 ? colors.primary : colors.border,
        },
      ]}
    >
      {/* Row 1: Product Name (Left) + Price per pack (Right) */}
      <View style={styles.orderCardRow1}>
        <TouchableOpacity onPress={onSelect} style={{ flex: 1 }} activeOpacity={0.7}>
          <Text
            style={[styles.orderCardName, { color: colors.foreground }]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {product.name}
          </Text>
        </TouchableOpacity>
        <Text
          style={[
            styles.searchCardPrice,
            { color: colors.titleText },
          ]}
          numberOfLines={1}
        >
          {`${fmtRs(product.pricePerPack)} / pack`}
        </Text>
      </View>

      {/* Row 2: Small Pills (Left) + Horizontal Stepper (Right) */}
      <View style={styles.orderCardRow2}>
        <View style={styles.orderCardPills}>
          <View style={[styles.discountPill, { backgroundColor: colors.success }]}>
            <Text style={styles.pillTextWhite} numberOfLines={1}>
              {discountRate}%
            </Text>
          </View>
          <View style={[styles.typePill, { backgroundColor: colors.primary }]}>
            <Text style={styles.pillTextWhite} numberOfLines={1}>
              {orderTypeLabel}
            </Text>
          </View>
        </View>

        <View style={styles.hStepper}>
          <TouchableOpacity
            onPress={onDecrement}
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 2 }}
            style={[styles.hStepBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            <Feather name="minus" size={14} color="#FFFFFF" />
          </TouchableOpacity>
          <TextInput
            value={qtyText}
            onChangeText={handleQtyTextChange}
            onBlur={handleQtyBlur}
            keyboardType="numeric"
            selectTextOnFocus
            style={[
              styles.hStepInput,
              {
                backgroundColor: colors.inputBg,
                color: colors.foreground,
                borderColor: colors.input,
              },
            ]}
          />
          <TouchableOpacity
            onPress={onIncrement}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 4 }}
            style={[styles.hStepBtn, { backgroundColor: colors.primary }]}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={14} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
type PendingMasterUpdate =
  | { kind: "price"; code: string; value: number }
  | { kind: "category"; code: string; value: Category };

export default function NewOrderScreen() {
  const { colors, isDark } = useTheme();
  const {
    state,
    addItem,
    removeItem,
    setQuantity,
    setItemPolicy,
    setItemPrice,
    setItemCategory,
    setItemPaymentMode,
    setItemAdditionalDiscount,
    setQuantityAndPolicy,
    setPaymentMode,
    setWhtRate,
    markCartSavedAsDraft,
    clearOrder,
  } = useOrder();
  const { data, saveDraft, updateProduct, getEffectiveABSDiscount } = useAppData();
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const bottomNavOffset = Math.max(Platform.OS === "web" ? 16 : insets.bottom, 16);
  const footerBottomPad = Math.max(tabBarHeight, 66) + bottomNavOffset + 12;
  const headerTopPad = Platform.OS === "web" ? 16 : 10;

  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [pendingMasterUpdate, setPendingMasterUpdate] = useState<PendingMasterUpdate | null>(null);
  const [whtInput, setWhtInput] = useState(state.whtRate.toString());
  const [draftSavedVisible, setDraftSavedVisible] = useState(false);
  const searchRef = useRef<ScaledTextInputRef>(null);
  const draftToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (draftToastTimerRef.current) clearTimeout(draftToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setWhtInput(state.whtRate.toString());
  }, [state.whtRate]);

  const searchResults = useMemo(() => {
    if (search.trim().length === 0) return [];
    return data.products.filter((p) =>
      !p.archived &&
      (p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.includes(search))
    ).slice(0, 20);
  }, [data.products, search]);

  const showSearchResults = search.trim().length > 0 && selectedProduct === null;

  const {
    grossTotal,
    baseDiscount,
    absDiscount,
    totalDiscount,
    netTotal,
    taxableNetTotal,
    salesTaxRate,
    furtherTaxRate,
    salesTaxAmount,
    furtherTaxAmount,
    whtAmount,
    finalAmount,
  } = useMemo(() =>
    calculateOrderTotal(state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount),
    [state, data]
  );

  const handleSelectProduct = (product: Product) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedProduct(product);
    setSearch(product.name);
  };

  const handleSearchIncrement = (product: Product) => {
    Haptics.selectionAsync();
    const existing = state.items.find((i) => i.product.code === product.code);
    if (existing) {
      setQuantity(product.code, existing.quantity + 1);
    } else {
      const effectiveAbs =
        state.paymentMode === "Cash" ? getEffectiveABSDiscount(product.code) : null;
      addItem(product, effectiveAbs?.policyId ?? null);
    }
  };

  const handleSearchDecrement = (product: Product) => {
    const existing = state.items.find((i) => i.product.code === product.code);
    if (!existing) return;
    Haptics.selectionAsync();
    if (existing.quantity <= 1) {
      removeItem(product.code);
    } else {
      setQuantity(product.code, existing.quantity - 1);
    }
  };

  const handleSearchSetQty = (product: Product, qty: number) => {
    const existing = state.items.find((i) => i.product.code === product.code);
    if (qty <= 0) {
      if (existing) removeItem(product.code);
      return;
    }
    if (existing) {
      setQuantity(product.code, qty);
    } else {
      const effectiveAbs =
        state.paymentMode === "Cash" ? getEffectiveABSDiscount(product.code) : null;
      addItem(product, effectiveAbs?.policyId ?? null);
      if (qty > 1) {
        setQuantity(product.code, qty);
      }
    }
  };

  const handleAddItem = (qty: number, policyId: string | null) => {
    if (!selectedProduct) return;
    const existing = state.items.find((i) => i.product.code === selectedProduct.code);
    if (existing) {
      setQuantityAndPolicy(selectedProduct.code, qty, policyId);
    } else {
      addItem(selectedProduct, policyId);
      setQuantityAndPolicy(selectedProduct.code, qty, policyId);
    }
    setSelectedProduct(null);
    setSearch("");
    searchRef.current?.blur();
  };

  const handleDeleteItem = (code: string) => {
    confirmAction(
      "Remove Item",
      "Remove this item from the order?",
      () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setExpandedCode((prev) => (prev === code ? null : prev));
        removeItem(code);
      },
      "Remove"
    );
  };

  const handleClearOrder = () => {
    if (state.items.length === 0) return;
    confirmAction(
      "Clear Order",
      "Clear this order?",
      () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setExpandedCode(null);
        clearOrder();
      },
      "Clear"
    );
  };

  const handleSaveDraft = () => {
    if (state.items.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const draft = buildDraftOrder(state, data.absPolicies, { grossTotal, totalDiscount, netTotal });
    saveDraft(draft);
    markCartSavedAsDraft(draft.id);
    setDraftSavedVisible(true);
    if (draftToastTimerRef.current) clearTimeout(draftToastTimerRef.current);
    draftToastTimerRef.current = setTimeout(() => setDraftSavedVisible(false), 2500);
  };

  const handleWhtBlur = () => {
    const parsed = parseFloat(whtInput);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
      setWhtRate(parsed);
    } else {
      setWhtInput(state.whtRate.toString());
    }
  };

  const handleConfirmMasterUpdatePermanent = () => {
    if (!pendingMasterUpdate) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const masterProduct = data.products.find((p) => p.code === pendingMasterUpdate.code);
    if (pendingMasterUpdate.kind === "price") {
      if (masterProduct) {
        updateProduct({ ...masterProduct, pricePerPack: pendingMasterUpdate.value });
      }
      setItemPrice(pendingMasterUpdate.code, pendingMasterUpdate.value);
    } else {
      if (masterProduct) {
        updateProduct({ ...masterProduct, category: pendingMasterUpdate.value });
      }
      setItemCategory(pendingMasterUpdate.code, pendingMasterUpdate.value);
    }
    setPendingMasterUpdate(null);
  };

  const handleConfirmMasterUpdateOrderOnly = () => {
    if (!pendingMasterUpdate) return;
    Haptics.selectionAsync();
    if (pendingMasterUpdate.kind === "price") {
      setItemPrice(pendingMasterUpdate.code, pendingMasterUpdate.value);
    } else {
      setItemCategory(pendingMasterUpdate.code, pendingMasterUpdate.value);
    }
    setPendingMasterUpdate(null);
  };

  const handleCancelMasterUpdate = () => {
    setPendingMasterUpdate(null);
  };

  return (
    <ScreenBackground>

      {/* ── Header ── */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: "transparent",
            borderBottomWidth: 1,
            borderBottomColor: colors.divider,
            paddingTop: headerTopPad,
          },
        ]}
      >

        {/* Row 1: Title + Final Amount + Clear */}
        <View style={styles.headerTop}>
          <View>
            <Text style={[styles.appName, { color: colors.titleText }]}>Order Dost</Text>
            <Text style={[styles.brandName, { color: colors.mutedForeground }]}>Naya Sawera</Text>
          </View>
          <View style={styles.headerTopRight}>
            {state.items.length > 0 && (
              <View style={styles.finalAmountBlock}>
                <Text style={[styles.finalAmountLabel, { color: colors.mutedForeground }]}>Final Amount</Text>
                <Text style={[styles.finalAmountValue, { color: colors.primaryText }]}>{fmt(finalAmount)}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Row 2: Payment modes + WHT */}
        <View style={styles.paymentWhtRow}>
          <View style={styles.paymentModes}>
            {PAYMENT_MODES.map((paymentOption) => {
              const isActive = state.paymentMode === paymentOption;
              return (
                <TouchableOpacity
                  key={paymentOption}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setPaymentMode(paymentOption);
                    if (paymentOption === "Cash") {
                      for (const item of state.items) {
                        const effectiveAbs = getEffectiveABSDiscount(item.product.code);
                        if (effectiveAbs) {
                          setItemPolicy(item.product.code, effectiveAbs.policyId);
                        }
                      }
                    }
                  }}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: isActive ? colors.primary : colors.pillBg,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modePillText, { color: isActive ? "#FFFFFF" : colors.pillText }]}>
                    {paymentOption}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={[styles.whtBox, { backgroundColor: colors.inputBg, borderColor: colors.input }]}>
            <Text style={[styles.whtLabel, { color: colors.mutedForeground }]}>WHT</Text>
            <TextInput
              value={whtInput}
              onChangeText={setWhtInput}
              onBlur={handleWhtBlur}
              keyboardType="decimal-pad"
              selectTextOnFocus
              style={[styles.whtInput, { color: colors.foreground }]}
            />
            <Text style={[styles.whtPct, { color: colors.mutedForeground }]}>%</Text>
          </View>
        </View>

        {/* Row 3: Search */}
        <View style={[styles.searchBox, { backgroundColor: colors.inputBg, borderWidth: 1, borderColor: colors.input }]}>
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <TextInput
            ref={searchRef}
            placeholder="Search product or code..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={(t) => { setSearch(t); setSelectedProduct(null); }}
            numberOfLines={1}
            multiline={false}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(""); setSelectedProduct(null); }}>
              <Feather name="x" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <KeyboardAwareScrollViewCompat
        headerHeight={140}
        style={styles.scrollView}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 24 }]}
      >
        {draftSavedVisible && (
          <View style={[styles.draftToast, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={15} color="#fff" />
            <Text style={styles.draftToastText}>Draft Saved</Text>
          </View>
        )}
        {/* ── Search Results ── */}
        {showSearchResults && (
          searchResults.length === 0 ? (
            <View style={[styles.searchResultsBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.noResults}>
                <Feather name="package" size={22} color={colors.mutedForeground} />
                <Text style={[styles.noResultsText, { color: colors.mutedForeground }]}>No products found</Text>
              </View>
            </View>
          ) : (
            <View style={styles.searchResultsList}>
              {searchResults.map((product) => {
                const orderItem = state.items.find((i) => i.product.code === product.code);
                const syncedProduct = orderItem
                  ? {
                      ...product,
                      pricePerPack: orderItem.product.pricePerPack,
                      category: orderItem.product.category,
                    }
                  : product;
                const previewPolicyId =
                  !orderItem && state.paymentMode === "Cash"
                    ? getEffectiveABSDiscount(product.code)?.policyId ?? null
                    : null;
                return (
                  <SearchResultCard
                    key={product.code}
                    product={syncedProduct}
                    quantity={orderItem?.quantity ?? 0}
                    absPolicyId={orderItem ? orderItem.absPolicyId : previewPolicyId}
                    absOptOut={orderItem?.absOptOut}
                    paymentMode={orderItem?.paymentMode}
                    additionalDiscount={orderItem?.additionalDiscount}
                    onSelect={() => handleSelectProduct(product)}
                    onIncrement={() => handleSearchIncrement(product)}
                    onDecrement={() => handleSearchDecrement(product)}
                    onSetQuantity={(qty) => handleSearchSetQty(product, qty)}
                  />
                );
              })}
            </View>
          )
        )}

        {/* ── Add Item Card ── */}
        {selectedProduct && (
          <View style={styles.section}>
            <AddItemCard
              key={selectedProduct.code}
              product={selectedProduct}
              initialQty={state.items.find((i) => i.product.code === selectedProduct.code)?.quantity ?? 1}
              isEdit={state.items.some((i) => i.product.code === selectedProduct.code)}
              onConfirm={handleAddItem}
              onCancel={() => { setSelectedProduct(null); setSearch(""); }}
            />
          </View>
        )}

        {/* ── Revising Order Banner ── */}
        {state.revisedFrom && (
          <View style={[styles.revisingBanner, { backgroundColor: "#F9E21922", borderColor: colors.amberText }]}>
            <Feather name="repeat" size={14} color={colors.amberText} />
            <Text style={[styles.revisingBannerText, { color: colors.amberText }]}>
              Revising order from{" "}
              {new Date(state.revisedFrom.fromOrderDate).toLocaleDateString("en-PK", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}{" "}
              — edit items below
            </Text>
          </View>
        )}

        {/* ── Order Items ── */}
        {state.items.length > 0 && (
          <View style={styles.section}>
            <View style={styles.orderItemsHeaderRow}>
              <SectionHeader style={{ flex: 1 }}>
                Order Items - {state.items.length} product{state.items.length > 1 ? "s" : ""}
              </SectionHeader>
              <View style={styles.orderItemsActions}>
                <TouchableOpacity
                  onPress={handleSaveDraft}
                  style={[
                    styles.inlineActionBtn,
                    { backgroundColor: colors.accent, borderColor: colors.accent },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="save" size={13} color="#222222" />
                  <Text style={[styles.inlineActionBtnText, { color: "#222222" }]}>Save</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleClearOrder}
                  style={[
                    styles.inlineActionBtn,
                    { backgroundColor: `${colors.destructive}15`, borderColor: colors.destructive },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="trash-2" size={13} color={colors.destructive} />
                  <Text style={[styles.inlineActionBtnText, { color: colors.destructive }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>
            {state.items.map((item) => (
              <OrderItemCard
                key={item.product.code}
                item={item}
                isExpanded={expandedCode === item.product.code}
                onToggleExpand={() =>
                  setExpandedCode((prev) =>
                    prev === item.product.code ? null : item.product.code
                  )
                }
                onQuantityChange={(qty) => setQuantity(item.product.code, qty)}
                onRequestPriceUpdate={(newPrice) =>
                  setPendingMasterUpdate({
                    kind: "price",
                    code: item.product.code,
                    value: newPrice,
                  })
                }
                onRequestCategoryUpdate={(newCategory) =>
                  setPendingMasterUpdate({
                    kind: "category",
                    code: item.product.code,
                    value: newCategory,
                  })
                }
                onPolicyChange={(policyId) => setItemPolicy(item.product.code, policyId)}
                onPaymentModeChange={(nextPaymentMode) => {
                  setItemPaymentMode(item.product.code, nextPaymentMode);
                  if (nextPaymentMode === "Cash" && !item.absOptOut) {
                    const effectiveAbs = getEffectiveABSDiscount(item.product.code);
                    if (effectiveAbs) {
                      setItemPolicy(item.product.code, effectiveAbs.policyId);
                    }
                  }
                }}
                onAdditionalDiscountChange={(discount) =>
                  setItemAdditionalDiscount(item.product.code, discount)
                }
                onDelete={() => handleDeleteItem(item.product.code)}
              />
            ))}

            {/* Order summary */}
            <View style={[getCardStyle(isDark, 18), styles.summaryBox]}>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Subtotal</Text>
                <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Discount</Text>
                <Text style={[styles.summaryVal, { color: colors.success }]}>-{fmt(baseDiscount)}</Text>
              </View>
              {absDiscount > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>ABS</Text>
                  <Text style={[styles.summaryVal, { color: colors.amberText }]}>-{fmt(absDiscount)}</Text>
                </View>
              )}
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>After Discount</Text>
                <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(netTotal)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  {taxableNetTotal > 0
                    ? `Sales Tax (${formatTaxRateValue(salesTaxRate)}%)`
                    : "Sales Tax (Exempt)"}
                </Text>
                <Text style={[styles.summaryVal, { color: colors.mutedForeground }]}>
                  {salesTaxAmount > 0 ? `+${fmt(salesTaxAmount)}` : "₨ 0"}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>
                  {taxableNetTotal > 0
                    ? `Further Tax (${formatTaxRateValue(furtherTaxRate)}%)`
                    : "Further Tax (Exempt)"}
                </Text>
                <Text style={[styles.summaryVal, { color: colors.mutedForeground }]}>
                  {furtherTaxAmount > 0 ? `+${fmt(furtherTaxAmount)}` : "₨ 0"}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
                <Text style={[styles.summaryVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
              </View>
              <View style={[styles.summaryFinalRow, { borderTopColor: colors.divider }]}>
                <Text style={[styles.summaryFinalLabel, { color: colors.titleText }]}>Final Amount</Text>
                <Text style={[styles.summaryFinalVal, { color: colors.primaryText }]}>{fmt(finalAmount)}</Text>
              </View>
            </View>
          </View>
        )}

        {/* ── Empty state ── */}
        {state.items.length === 0 && search.trim().length === 0 && (
          <View style={styles.emptyState}>
            <Feather name="shopping-cart" size={44} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.titleText }]}>No items yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              Search for a product above to start building your order
            </Text>
          </View>
        )}
      </KeyboardAwareScrollViewCompat>

      {/* ── Sticky Bottom Footer (above bottom tab bar) ── */}
      <View
        style={[
          styles.stickyFooter,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.divider,
            paddingBottom: footerBottomPad,
          },
        ]}
      >
        <Text
          style={[styles.footerTotalsText, { color: colors.mutedForeground }]}
          numberOfLines={1}
        >
          Net: {fmtRs(netTotal)} | Final: {fmtRs(finalAmount)}
        </Text>
        <View style={styles.footerButtonsRow}>
          <Pressable
            onPress={handleSaveDraft}
            disabled={state.items.length === 0}
            style={({ pressed }) => [
              styles.footerSaveDraftBtn,
              {
                backgroundColor: colors.pillBg,
                borderColor: colors.divider,
                transform: [{ scale: pressed && state.items.length > 0 ? 0.97 : 1 }],
              },
              state.items.length === 0 && { opacity: 0.5 },
            ]}
          >
            <Text
              style={[styles.footerSaveDraftBtnText, { color: colors.pillText }]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Save Draft
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/(tabs)/sms");
            }}
            style={({ pressed }) => [
              getPrimaryCtaStyle(pressed, 48, isDark),
              { flex: 1, paddingHorizontal: 10 },
            ]}
          >
            <Text
              style={[styles.footerSmsBtnText, { color: colors.primaryCtaText }]}
              numberOfLines={1}
              ellipsizeMode="tail"
              adjustsFontSizeToFit={false}
            >
              Preview SMS &amp; Send
            </Text>
          </Pressable>
        </View>
      </View>

      {/* ── Permanent vs Transient Update Confirmation Modal ── */}
      <Modal
        visible={pendingMasterUpdate !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCancelMasterUpdate}
      >
        <View style={styles.confirmModalBackdrop}>
          <View
            style={[
              getCardStyle(isDark, 18),
              styles.confirmModalCard,
            ]}
          >
            <Text style={[styles.confirmModalTitle, { color: colors.titleText }]}>
              {pendingMasterUpdate?.kind === "price"
                ? "Confirm Price Update"
                : "Confirm Category Update"}
            </Text>
            <Text style={[styles.confirmModalMsg, { color: colors.mutedForeground }]}>
              {pendingMasterUpdate?.kind === "price"
                ? `Apply the revised price of Rs ${pendingMasterUpdate.value.toLocaleString("en-PK")} as a permanent update to the product master, or for this order only?`
                : pendingMasterUpdate
                  ? `Apply the revised category ${pendingMasterUpdate.value} as a permanent update to the product master, or for this order only?`
                  : ""}
            </Text>
            <View style={styles.confirmModalActions}>
              <TouchableOpacity
                onPress={handleConfirmMasterUpdatePermanent}
                style={[styles.confirmModalBtnPrimary, getPrimaryCtaStyle(false, 44, isDark)]}
                activeOpacity={0.85}
              >
                <Text style={[styles.confirmModalBtnPrimaryText, { color: colors.primaryCtaText }]}>Update Product Master</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmMasterUpdateOrderOnly}
                style={[
                  styles.confirmModalBtnSecondary,
                  { backgroundColor: colors.pillBg, borderColor: colors.divider },
                ]}
                activeOpacity={0.85}
              >
                <Text style={[styles.confirmModalBtnSecondaryText, { color: colors.pillText }]}>
                  This Order Only
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCancelMasterUpdate}
                style={[
                  styles.confirmModalBtnCancel,
                  { borderColor: colors.divider },
                ]}
                activeOpacity={0.8}
              >
                <Text style={[styles.confirmModalBtnCancelText, { color: colors.mutedForeground }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Header
  header: { paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  headerTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  appName: { fontSize: 22, fontFamily: "Inter_700Bold", letterSpacing: -0.4 },
  brandName: { fontSize: 12, fontFamily: "Inter_500Medium" },
  headerTopRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  finalAmountBlock: { alignItems: "flex-end" },
  finalAmountLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  finalAmountValue: { fontSize: 20, fontFamily: "Inter_700Bold" },
  draftToast: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  draftToastText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },

  // Payment + WHT
  paymentWhtRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  paymentModes: { flex: 1, flexDirection: "row", gap: 6 },
  modePill: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 16 },
  modePillText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  whtBox: {
    flexDirection: "row", alignItems: "center", gap: 3,
    borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6,
  },
  whtLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  whtInput: { fontSize: 13, fontFamily: "Inter_700Bold", minWidth: 32, textAlign: "center", padding: 0 },
  whtPct: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  // Search bar
  searchBox: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 16,
    paddingHorizontal: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    paddingVertical: 0,
    includeFontPadding: false,
  },

  // Scroll / layout
  scrollView: { flex: 1 },
  scrollContent: { padding: 14, gap: 14, paddingBottom: 18 },
  stickyFooter: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  footerTotalsText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
  footerButtonsRow: {
    flexDirection: "row",
    gap: 10,
  },
  footerSaveDraftBtn: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  footerSaveDraftBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  footerSmsBtn: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  footerSmsBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: "#0B1120",
    textAlign: "center",
  },
  section: { gap: 10 },
  orderItemsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: { fontSize: 12, fontFamily: "Inter_600SemiBold", flex: 1 },
  orderItemsActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  inlineActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  inlineActionBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Search results
  searchResultsBox: { borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  searchResultsList: { gap: 8 },
  searchCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 6,
  },
  searchCardPrice: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    flexShrink: 0,
    textAlign: "right",
  },
  noResults: { alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 8 },
  noResultsText: { fontSize: 14, fontFamily: "Inter_500Medium" },

  // Add item card
  addCard: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 12 },
  addCardHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  addCardName: { fontSize: 15, fontFamily: "Inter_700Bold", lineHeight: 20 },
  addCardCode: { fontSize: 11, fontFamily: "Inter_400Regular" },
  addCardClose: { padding: 4 },
  addCardRow: { flexDirection: "row", borderTopWidth: 1, paddingTop: 10, gap: 4 },
  addCardInfoCol: { flex: 1, alignItems: "center", gap: 2 },
  addCardInfoLabel: { fontSize: 10, fontFamily: "Inter_400Regular" },
  addCardInfoVal: { fontSize: 14, fontFamily: "Inter_700Bold" },

  // Policy picker
  policyPickerSection: { gap: 8 },
  policyPickerLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  policyChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 100, borderWidth: 1 },
  policyChipText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Qty
  qtyRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  qtyLabel: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1, paddingRight: 8 },
  qtyStepper: { flexDirection: "row", alignItems: "center", gap: 8 },
  qtyBtn: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  qtyInput: {
    width: 72,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    paddingVertical: 0,
    paddingHorizontal: 4,
  },
  packsError: { fontSize: 11, fontFamily: "Inter_500Medium", paddingHorizontal: 4 },

  // Add card totals
  addCardTotals: { borderRadius: 10, borderWidth: 1, padding: 10, gap: 4 },
  addCardTotalRow: { flexDirection: "row", justifyContent: "space-between" },
  addCardTotalLabel: { fontSize: 12, fontFamily: "Inter_400Regular" },
  addCardTotalVal: { fontSize: 12, fontFamily: "Inter_500Medium" },
  addCardFinalLabel: { fontSize: 14, fontFamily: "Inter_700Bold" },
  addCardFinalVal: { fontSize: 16, fontFamily: "Inter_700Bold" },
  addCardHeaderActions: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  addQuickBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  addQuickBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },

  // Order item card (compact 2-row layout + expandable details)
  orderCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
  },
  orderCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  expandedSection: {
    borderTopWidth: 1,
    marginTop: 8,
    paddingTop: 8,
    gap: 8,
  },
  expandedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  expandedLabel: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    flexShrink: 0,
  },
  expandedPriceWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  expandedPriceDisplay: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  expandedPriceVal: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  expandedPriceEditBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  expandedPriceInput: {
    minWidth: 68,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 0,
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  expandedEditBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  expandedEditBtnText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  expandedAbsContainer: {
    gap: 6,
  },
  expandedDropdownBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  expandedDropdownText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  expandedDropdownList: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  expandedDropdownOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  expandedDropdownOptionText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  expandedTypeGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  expandedTypeChip: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 5,
    borderRadius: 7,
    borderWidth: 1,
  },
  expandedTypeChipText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  expandedAddDiscInput: {
    minWidth: 64,
    height: 30,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 0,
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  confirmModalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  confirmModalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  confirmModalTitle: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  confirmModalMsg: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    lineHeight: 19,
  },
  confirmModalActions: {
    gap: 8,
    marginTop: 4,
  },
  confirmModalBtnPrimary: {
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmModalBtnPrimaryText: {
    color: "#0B1120",
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  confirmModalBtnSecondary: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmModalBtnSecondaryText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  confirmModalBtnCancel: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmModalBtnCancelText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  expandedCollapseBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 6,
    borderRadius: 8,
  },
  expandedCollapseText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  orderCardDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  orderCardBody: {
    flex: 1,
    gap: 6,
  },
  orderCardRow1: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  orderCardName: {
    flex: 1,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  orderCardAmount: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    flexShrink: 0,
    textAlign: "right",
  },
  orderCardRow2: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  orderCardPills: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  discountPill: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    flexShrink: 0,
  },
  typePill: {
    backgroundColor: "#2554F5",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    flexShrink: 1,
  },
  pillTextWhite: {
    fontSize: 9.5,
    fontFamily: "Inter_600SemiBold",
    color: "#FFFFFF",
  },
  hStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  hStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: "#2554F5",
    alignItems: "center",
    justifyContent: "center",
  },
  hStepInput: {
    minWidth: 34,
    height: 28,
    borderRadius: 7,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    color: "#111111",
    paddingVertical: 0,
    paddingHorizontal: 4,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },

  // Summary
  revisingBanner: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10 },
  revisingBannerText: { flex: 1, fontSize: 12, fontFamily: "Inter_700Bold", color: "#b8860b" },
  summaryBox: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 6, marginTop: 4 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between" },
  summaryLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  summaryVal: { fontSize: 13, fontFamily: "Inter_500Medium" },
  summaryFinalRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 8, marginTop: 2 },
  summaryFinalLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  summaryFinalVal: { fontSize: 20, fontFamily: "Inter_700Bold" },

  // Empty state
  emptyState: { alignItems: "center", justifyContent: "center", paddingTop: 80, gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  emptySubtitle: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
});