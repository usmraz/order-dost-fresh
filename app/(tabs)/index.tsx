import { CategoryBadge } from "@/components/CategoryBadge";
import { Product } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import {
  buildDraftOrder,
  calculateItemTotal,
  calculateOrderTotal,
  OrderItem,
  useOrder,
} from "@/context/OrderContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const PAYMENT_MODES = ["Cash", "BG", "Credit"] as const;

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function fmtRs(n: number) {
  return `Rs ${Math.round(n).toLocaleString("en-PK")}`;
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
  const { colors } = useTheme();
  const { state } = useOrder();
  const { data, getActivePolicies } = useAppData();

  const packSize = Number(product.packSize) || 0;
  const [qtyText, setQtyText] = useState(initialQty.toString());
  const [packsText, setPacksText] = useState(
    packSize > 0 ? String(initialQty * packSize) : ""
  );
  const [packsError, setPacksError] = useState("");

  // ABS detection — computed before selectedPolicyId so we can use it as default
  const activePolicies = useMemo(() => getActivePolicies(), [data.absPolicies]);
  const eligiblePolicies = useMemo(() =>
    state.paymentMode === "Cash"
      ? activePolicies.filter((p) => p.productCodes.length === 0 || p.productCodes.includes(product.code))
      : [],
    [activePolicies, product.code, state.paymentMode]
  );

  // Init policy: use existing item's policy if editing, auto-select if only 1 eligible, else null
  const existingItem = state.items.find((i) => i.product.code === product.code);
  const defaultPolicyId = existingItem?.absPolicyId ?? (eligiblePolicies.length === 1 ? eligiblePolicies[0].id : null);
  const [selectedPolicyId, setSelectedPolicyId] = useState<string | null>(defaultPolicyId);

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
  const netValue = grossValue * (1 - totalDiscountRate / 100);
  const whtAmount = (netValue * state.whtRate) / 100;
  const finalValue = netValue + whtAmount;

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
          <Text style={[styles.addCardInfoVal, { color: colors.primary }]}>{baseRate}%</Text>
        </View>
        {absRate > 0 && (
          <View style={styles.addCardInfoCol}>
            <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>ABS Extra</Text>
            <Text style={[styles.addCardInfoVal, { color: "#b8860b" }]}>+{absRate}%</Text>
          </View>
        )}
        <View style={styles.addCardInfoCol}>
          <Text style={[styles.addCardInfoLabel, { color: colors.mutedForeground }]}>Total Disc</Text>
          <Text style={[styles.addCardInfoVal, { color: colors.success }]}>{totalDiscountRate}%</Text>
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
            selectTextOnFocus
            style={[styles.qtyInput, { color: colors.foreground, borderColor: colors.border }]}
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
              selectTextOnFocus
              style={[
                styles.qtyInput,
                {
                  color: colors.foreground,
                  borderColor: packsError ? colors.destructive : colors.border,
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
          <Text style={[styles.addCardTotalLabel, { color: colors.mutedForeground }]}>Net Value</Text>
          <Text style={[styles.addCardTotalVal, { color: colors.foreground }]}>{fmt(netValue)}</Text>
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
  onQuantityChange: (qty: number) => void;
  onDelete: () => void;
}

function OrderItemCard({
  item,
  onQuantityChange,
  onDelete,
}: OrderItemCardProps) {
  const { colors, isDark } = useTheme();
  const { state } = useOrder();
  const { data, getEffectiveABSDiscount } = useAppData();
  const [qtyText, setQtyText] = useState(String(item.quantity));

  useEffect(() => {
    setQtyText(String(item.quantity));
  }, [item.quantity]);

  const { discountRate, netValue } = calculateItemTotal(
    item, state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount
  );
  const whtAmount = (netValue * state.whtRate) / 100;
  const finalValue = netValue + whtAmount;

  const policyName = item.absPolicyId
    ? data.absPolicies.find((p) => p.id === item.absPolicyId)?.name
    : null;
  const orderTypeLabel =
    state.paymentMode === "Cash" && policyName
      ? `ABS - ${policyName}`
      : state.paymentMode.toUpperCase();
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

  return (
    <View
      style={[
        styles.orderCard,
        {
          backgroundColor: colors.card,
          borderColor: isUnavailable ? colors.destructive : colors.border,
        },
      ]}
    >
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
        {/* Row 1: Name + Amount on same baseline */}
        <View style={styles.orderCardRow1}>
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
              { color: isDark ? "#FFFFFF" : "#111111" },
            ]}
            numberOfLines={1}
          >
            {fmtRs(finalValue)}
          </Text>
        </View>

        {/* Row 2: 2 Pills (Discount + Order Type) + Horizontal Stepper */}
        <View style={styles.orderCardRow2}>
          <View style={styles.orderCardPills}>
            <View style={[styles.discountPill, { backgroundColor: colors.success }]}>
              <Text style={styles.pillTextWhite} numberOfLines={1}>
                {discountRate}%
              </Text>
            </View>
            <View style={styles.typePill}>
              <Text style={styles.pillTextWhite}>
                {orderTypeLabel}
              </Text>
            </View>
          </View>

          <View style={styles.hStepper}>
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                onQuantityChange(Math.max(1, item.quantity - 1));
              }}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 2 }}
              style={styles.hStepBtn}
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
                { borderColor: isDark ? "#4A4A52" : colors.border },
              ]}
            />
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                onQuantityChange(item.quantity + 1);
              }}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 4 }}
              style={styles.hStepBtn}
              activeOpacity={0.8}
            >
              <Feather name="plus" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function NewOrderScreen() {
  const { colors } = useTheme();
  const {
    state,
    addItem,
    removeItem,
    setQuantity,
    setQuantityAndPolicy,
    setPaymentMode,
    setWhtRate,
    markCartSavedAsDraft,
    clearOrder,
  } = useOrder();
  const { data, saveDraft, getEffectiveABSDiscount } = useAppData();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [whtInput, setWhtInput] = useState(state.whtRate.toString());
  const [draftSavedVisible, setDraftSavedVisible] = useState(false);
  const searchRef = useRef<TextInput>(null);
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

  const { grossTotal, totalDiscount, netTotal, whtAmount, finalAmount } = useMemo(() =>
    calculateOrderTotal(state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount),
    [state, data]
  );

  const handleSelectProduct = (product: Product) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedProduct(product);
    setSearch(product.name);
  };

  const handleAddItem = (qty: number, policyId: string | null) => {
    if (!selectedProduct) return;
    const existing = state.items.find((i) => i.product.code === selectedProduct.code);
    if (existing) {
      setQuantityAndPolicy(selectedProduct.code, qty, policyId);
    } else {
      addItem(selectedProduct);
      setTimeout(() => setQuantityAndPolicy(selectedProduct.code, qty, policyId), 0);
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

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>

      {/* ── Header ── */}
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 10 }]}>

        {/* Row 1: Title + Final Amount + Clear */}
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.appName}>Order Dost</Text>
            <Text style={styles.brandName}>Naya Sawera</Text>
          </View>
          <View style={styles.headerTopRight}>
            {state.items.length > 0 && (
              <View style={styles.finalAmountBlock}>
                <Text style={styles.finalAmountLabel}>Final Amount</Text>
                <Text style={styles.finalAmountValue}>{fmt(finalAmount)}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Row 2: Payment modes + WHT */}
        <View style={styles.paymentWhtRow}>
          <View style={styles.paymentModes}>
            {PAYMENT_MODES.map((mode) => {
              const isActive = state.paymentMode === mode;
              return (
                <TouchableOpacity
                  key={mode}
                  onPress={() => { Haptics.selectionAsync(); setPaymentMode(mode); }}
                  style={[styles.modePill, { backgroundColor: isActive ? "#FFFFFF" : "#FFFFFF22" }]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modePillText, { color: isActive ? colors.primary : "#FFFFFF" }]}>{mode}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={[styles.whtBox, { backgroundColor: "#FFFFFF18", borderColor: "#FFFFFF33" }]}>
            <Text style={styles.whtLabel}>WHT</Text>
            <TextInput
              value={whtInput}
              onChangeText={setWhtInput}
              onBlur={handleWhtBlur}
              keyboardType="decimal-pad"
              selectTextOnFocus
              style={styles.whtInput}
            />
            <Text style={styles.whtPct}>%</Text>
          </View>
        </View>

        {/* Row 3: Search */}
        <View style={[styles.searchBox, { backgroundColor: "#FFFFFF22" }]}>
          <Feather name="search" size={15} color="#FFFFFF99" />
          <TextInput
            ref={searchRef}
            placeholder="Type product name or code..."
            placeholderTextColor="#FFFFFF66"
            value={search}
            onChangeText={(t) => { setSearch(t); setSelectedProduct(null); }}
            style={styles.searchInput}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(""); setSelectedProduct(null); }}>
              <Feather name="x" size={15} color="#FFFFFF99" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {draftSavedVisible && (
          <View style={[styles.draftToast, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={15} color="#fff" />
            <Text style={styles.draftToastText}>Draft Saved</Text>
          </View>
        )}
        {/* ── Search Results ── */}
        {showSearchResults && (
          <View style={[styles.searchResultsBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {searchResults.length === 0 ? (
              <View style={styles.noResults}>
                <Feather name="package" size={22} color={colors.mutedForeground} />
                <Text style={[styles.noResultsText, { color: colors.mutedForeground }]}>No products found</Text>
              </View>
            ) : (
              searchResults.map((product, idx) => {
                const inOrder = state.items.some((i) => i.product.code === product.code);
                return (
                  <TouchableOpacity
                    key={product.code}
                    onPress={() => handleSelectProduct(product)}
                    style={[
                      styles.searchResultRow,
                      { borderBottomColor: colors.border },
                      idx === searchResults.length - 1 && { borderBottomWidth: 0 },
                    ]}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.searchResultName, { color: colors.foreground }]} numberOfLines={1}>
                        {product.name}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 }}>
                        <CategoryBadge category={product.category} />
                        <Text style={[styles.searchResultCode, { color: colors.mutedForeground }]}>#{product.code}</Text>
                      </View>
                    </View>
                    {inOrder && (
                      <View style={[styles.inOrderBadge, { backgroundColor: `${colors.success}20` }]}>
                        <Feather name="check" size={12} color={colors.success} />
                        <Text style={[styles.inOrderText, { color: colors.success }]}>Added</Text>
                      </View>
                    )}
                    <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}

        {/* ── Add Item Card ── */}
        {selectedProduct && (
          <View style={styles.section}>
            <AddItemCard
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
          <View style={[styles.revisingBanner, { backgroundColor: "#F9E21922", borderColor: "#b8860b" }]}>
            <Feather name="repeat" size={14} color="#b8860b" />
            <Text style={styles.revisingBannerText}>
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
              <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]} numberOfLines={1}>
                Order Items - {state.items.length} product{state.items.length > 1 ? "s" : ""}
              </Text>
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
                onQuantityChange={(qty) => setQuantity(item.product.code, qty)}
                onDelete={() => handleDeleteItem(item.product.code)}
              />
            ))}

            {/* Order summary */}
            <View style={[styles.summaryBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Gross Total</Text>
                <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Discount</Text>
                <Text style={[styles.summaryVal, { color: colors.success }]}>-{fmt(totalDiscount)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>Net Total</Text>
                <Text style={[styles.summaryVal, { color: colors.foreground }]}>{fmt(netTotal)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
                <Text style={[styles.summaryVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
              </View>
              <View style={[styles.summaryFinalRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.summaryFinalLabel, { color: colors.foreground }]}>Final Amount</Text>
                <Text style={[styles.summaryFinalVal, { color: colors.primary }]}>{fmt(finalAmount)}</Text>
              </View>
            </View>
          </View>
        )}

        {/* ── Empty state ── */}
        {state.items.length === 0 && search.trim().length === 0 && (
          <View style={styles.emptyState}>
            <Feather name="shopping-cart" size={44} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No items yet</Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              Search for a product above to start building your order
            </Text>
          </View>
        )}
      </ScrollView>

      {/* ── Sticky Bottom Footer (above bottom tab bar) ── */}
      <View
        style={[
          styles.stickyFooter,
          {
            backgroundColor: colors.card,
            borderTopColor: colors.border,
            marginBottom: tabBarHeight,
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
          <TouchableOpacity
            onPress={handleSaveDraft}
            disabled={state.items.length === 0}
            style={[
              styles.footerSaveDraftBtn,
              state.items.length === 0 && { opacity: 0.5 },
            ]}
            activeOpacity={0.85}
          >
            <Text
              style={styles.footerSaveDraftBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              Save Draft
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              router.push("/(tabs)/sms");
            }}
            style={styles.footerSmsBtn}
            activeOpacity={0.85}
          >
            <Text
              style={styles.footerSmsBtnText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              Preview SMS & Send
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Header
  header: { paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  headerTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  appName: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  brandName: { fontSize: 11, fontFamily: "Inter_500Medium", color: "#FFFFFFBB" },
  headerTopRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  finalAmountBlock: { alignItems: "flex-end" },
  finalAmountLabel: { fontSize: 10, fontFamily: "Inter_500Medium", color: "#FFFFFFBB" },
  finalAmountValue: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#F9E219" },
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
  modePill: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10 },
  modePillText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  whtBox: {
    flexDirection: "row", alignItems: "center", gap: 3,
    borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6,
  },
  whtLabel: { fontSize: 10, fontFamily: "Inter_600SemiBold", color: "#FFFFFFBB" },
  whtInput: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff", minWidth: 32, textAlign: "center", padding: 0 },
  whtPct: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: "#FFFFFFBB" },

  // Search bar
  searchBox: { flexDirection: "row", alignItems: "center", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", color: "#fff" },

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
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#7A2B83",
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  footerSaveDraftBtnText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: "#7A2B83",
    textAlign: "center",
  },
  footerSmsBtn: {
    flex: 1,
    backgroundColor: "#7A2B83",
    borderWidth: 1.5,
    borderColor: "#7A2B83",
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  footerSmsBtnText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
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
  searchResultRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1,
  },
  searchResultName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  searchResultCode: { fontSize: 11, fontFamily: "Inter_400Regular" },
  inOrderBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  inOrderText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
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
  qtyInput: { width: 72, minHeight: 44, borderRadius: 10, borderWidth: 1, textAlign: "center", fontSize: 18, fontFamily: "Inter_700Bold", paddingVertical: 10, paddingHorizontal: 4 },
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

  // Order item card (compact 2-row layout)
  orderCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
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
    backgroundColor: "#7A2B83",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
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
    borderRadius: 7,
    backgroundColor: "#7A2B83",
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