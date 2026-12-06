import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { getCardStyle } from "@/constants/colors";
import {
  ArchivedOrder,
  computeCreditDueDateYMD,
  useAppData,
} from "@/context/AppDataContext";
import {
  buildDraftOrder,
  calculateItemTotal,
  calculateOrderTotal,
  generateSMSGroups,
  SMSGroup,
  useOrder,
} from "@/context/OrderContext";
import { useTaxRates } from "@/context/TaxRatesContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  advanceSmsProgress,
  getNextSmsButtonLabel,
  isFinalSmsOpened,
  resolveSmsWorkflowState,
} from "@/utils/smsWorkflow";
import { formatTaxRateValue, round2 } from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";

function fmt(n: number) {
  const clean = round2(n);
  const isWhole = Math.abs(clean - Math.round(clean)) < 0.005;
  return `₨ ${clean.toLocaleString("en-PK", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatRevisedDate(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Single SMS Group Card ─────────────────────────────────────────────────────
interface SMSCardProps {
  group: SMSGroup;
  index: number;
  total: number;
  phone: string;
  onSendSMS: (text: string) => void;

  onShare: (text: string) => void;
}

function SMSGroupCard({ group, index, total, phone, onSendSMS, onShare }: SMSCardProps) {
  const { colors, isDark } = useTheme();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(group.smsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isABS = group.policyId !== null;
  const badgeColor = isABS ? colors.amberText : group.label.startsWith("BG") ? "#1976D2" :
    group.label.startsWith("Credit") ? "#C2185B" : colors.primary;

  const smsHighlightBg = isDark ? "#C9A700" : "#FFF9C4";
  const smsHighlightBorder = isDark ? "#A68900" : "#F0E080";

  return (
    <View
      style={[
        getCardStyle(isDark, 18),
        styles.middleCard,
        {
          borderColor: colors.primaryGlow,
          borderWidth: 1.5,
          shadowColor: colors.primaryGlow,
          shadowOpacity: isDark ? 0.25 : 0.14,
        },
      ]}
    >
      {/* Prominent top label */}
      <SectionHeader>YOUR SMS - CHECK BEFORE SENDING</SectionHeader>

      {/* Card header */}
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <View style={[styles.groupBadge, { backgroundColor: `${badgeColor}18` }]}>
            <Text style={[styles.groupBadgeText, { color: badgeColor }]}>{group.label}</Text>
          </View>
          {total > 1 && (
            <Text style={[styles.groupCount, { color: colors.mutedForeground }]}>
              SMS {index + 1} of {total}
            </Text>
          )}
        </View>
      </View>

      {/* SMS code highlight box + Copy button on same row */}
      <View
        style={[
          styles.smsHighlightBox,
          { backgroundColor: smsHighlightBg, borderColor: smsHighlightBorder },
        ]}
      >
        <View style={styles.smsHighlightRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.smsTextScroll}
            contentContainerStyle={styles.smsTextScrollContent}
          >
            <Text style={styles.smsHighlightText} selectable numberOfLines={1}>
              {group.smsText}
            </Text>
          </ScrollView>
          <TouchableOpacity
            onPress={handleCopy}
            style={[
              styles.copyBtn,
              {
                backgroundColor: copied ? colors.success : colors.secondary,
                borderColor: copied ? colors.success : colors.border,
                borderWidth: 1,
              },
            ]}
            activeOpacity={0.8}
          >
            <Feather
              name={copied ? "check" : "copy"}
              size={14}
              color={copied ? "#fff" : isDark ? "#FFFFFF" : "#222222"}
            />
            <Text
              style={[
                styles.copyBtnText,
                { color: copied ? "#fff" : isDark ? "#FFFFFF" : "#222222" },
              ]}
            >
              {copied ? "Copied!" : "Copy"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Items in this group — subtle secondary list */}
      <View style={styles.groupItems}>
        {group.items.map((item) => (
          <View key={item.product.code} style={[styles.itemRow, { borderBottomColor: colors.border }]}>
            <Text style={[styles.itemName, { color: colors.mutedForeground }]} numberOfLines={1}>
              {item.product.name}
            </Text>
            <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>{item.quantity} ctn</Text>
            <Text style={[styles.itemCode, { color: colors.mutedForeground }]}>#{item.product.code}</Text>
          </View>
        ))}
      </View>

      {/* Send buttons */}
      <View style={styles.actions}>
        <PrimaryCtaButton
          label="Send SMS"
          iconName="send"
          onPress={() => onSendSMS(group.smsText)}
          height={56}
          style={{ flex: 1 }}
        />

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            onShare(group.smsText);
          }}
          style={({ pressed }) => [
            styles.actionBtn,
            {
              backgroundColor: colors.pillBg,
              borderWidth: 1,
              borderColor: colors.divider,
              height: 56,
              borderRadius: 16,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            },
          ]}
        >
          <Feather name="share" size={16} color={colors.pillText} />
          <Text style={[styles.actionText, { color: colors.pillText }]} numberOfLines={1}>Share</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ── Main Screen ───────────────────────────────────────────────────────────────
export default function SMSScreen() {
  const { colors, isDark } = useTheme();
  const { state, setActiveDraftId, setSmsProgress, markCartSavedAsDraft, clearOrder } = useOrder();
  const { rates: activeTaxRates } = useTaxRates();
  const { data, getEffectiveABSDiscount, archiveOrder, saveDraft, deleteDraft, getActivePolicies } = useAppData();
  const tabBarHeight = useBottomTabBarHeight();
  const [phone, setPhone] = useState("8670");
  const [showClearOrderModal, setShowClearOrderModal] = useState(false);
  const [savedNoticeVisible, setSavedNoticeVisible] = useState(false);
  const awaitingFinalReturnRef = useRef(false);
  const activeDraftIdRef = useRef<string | null>(state.activeDraftId);
  activeDraftIdRef.current = state.activeDraftId;

  const effectiveSalesTaxRate = state.salesTaxRate ?? activeTaxRates.salesTaxRate;
  const effectiveFurtherTaxRate = state.furtherTaxRate ?? activeTaxRates.furtherTaxRate;

  // Generate SMS groups
  const smsGroups = useMemo(() =>
    generateSMSGroups(state, data.absPolicies, getActivePolicies, getEffectiveABSDiscount),
    [state, data.absPolicies, getActivePolicies, getEffectiveABSDiscount]
  );

  const workflowState = useMemo(
    () => resolveSmsWorkflowState(state.smsProgress, smsGroups),
    [state.smsProgress, smsGroups]
  );
  const isMultiSms = smsGroups.length > 1 && workflowState !== null;
  const showProgressPanel =
    isMultiSms &&
    workflowState.openedCount > 0 &&
    workflowState.openedCount < workflowState.totalCount;

  useEffect(() => {
    if (Platform.OS === "web") return;
    const sub = AppState.addEventListener("change", (nextAppState) => {
      if (nextAppState === "active" && awaitingFinalReturnRef.current) {
        awaitingFinalReturnRef.current = false;
        const draftId = activeDraftIdRef.current;
        if (draftId) {
          deleteDraft(draftId);
          setActiveDraftId(null);
        }
        setShowClearOrderModal(true);
      }
    });
    return () => sub.remove();
  }, [deleteDraft, setActiveDraftId]);

  const revisedFromDateFormatted = state.revisedFrom
    ? formatRevisedDate(state.revisedFrom.fromOrderDate)
    : null;

  // Combined SMS text for archiving (all groups joined)
  const combinedSmsText = smsGroups.map((g) => g.smsText).join("\n\n");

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
  } = useMemo(
    () =>
      calculateOrderTotal(state, data.categoryDiscounts, data.absPolicies, getEffectiveABSDiscount, {
        salesTaxRate: effectiveSalesTaxRate,
        furtherTaxRate: effectiveFurtherTaxRate,
      }),
    [state, data, effectiveSalesTaxRate, effectiveFurtherTaxRate]
  );

  const headerLabel = state.paymentMode === "BG" ? "BG Order" :
    state.paymentMode === "Credit" ? "Credit Order" :
    smsGroups.length > 1 ? `Cash Order · ${smsGroups.length} SMS groups` : "Cash Order";

  const doArchive = () => {
    const resolvedItems = state.items.map((i) => {
      const selectedPaymentMode = i.paymentMode ?? state.paymentMode;
      const baseRates = data.categoryDiscounts[i.product.category] ?? { Cash: 0, BG: 0, Credit: 0 };
      const categoryDiscountPercent = baseRates[selectedPaymentMode];

      let resolvedAbs: { rate: number; policyName: string; policyId: string } | null = null;
      if (selectedPaymentMode === "Cash") {
        if (i.absPolicyId) {
          const policy = data.absPolicies.find((p) => p.id === i.absPolicyId);
          resolvedAbs = policy ? getEffectiveABSDiscount(i.product.code, [policy]) : null;
        } else if (!i.absOptOut) {
          resolvedAbs = getEffectiveABSDiscount(i.product.code);
        }
      }

      const resolvedAbsPolicyId = resolvedAbs?.policyId ?? null;
      const absPolicyName = resolvedAbs?.policyName ?? null;
      const absDiscountPercent = resolvedAbs?.rate ?? 0;

      const itemHasAbs = selectedPaymentMode === "Cash" && Boolean(resolvedAbsPolicyId);
      const itemCashType: "Regular" | "ABS" = itemHasAbs ? "ABS" : "Regular";
      const itemPaymentMode: "Cash" | "BG" | "Credit" | "ABS" =
        selectedPaymentMode === "BG"
          ? "BG"
          : selectedPaymentMode === "Credit"
            ? "Credit"
            : itemHasAbs
              ? "ABS"
              : "Cash";

      const itemBreakdown = calculateItemTotal(
        i,
        state,
        data.categoryDiscounts,
        data.absPolicies,
        getEffectiveABSDiscount,
        {
          salesTaxRate: effectiveSalesTaxRate,
          furtherTaxRate: effectiveFurtherTaxRate,
        }
      );

      return {
        productCode: i.product.code,
        productName: i.product.name,
        quantity: i.quantity,
        packSize: i.product.packSize,
        pricePerPack: i.product.pricePerPack,
        categoryDiscountPercent,
        absPolicyId: resolvedAbsPolicyId,
        absPolicyName,
        absDiscountPercent,
        baseDiscount: itemBreakdown.baseDiscount,
        absDiscount: itemBreakdown.absDiscount,
        netValue: itemBreakdown.netValue,
        taxType: itemBreakdown.taxType,
        salesTaxAmount: itemBreakdown.salesTaxAmount,
        furtherTaxAmount: itemBreakdown.furtherTaxAmount,
        whtAmount: itemBreakdown.whtAmount,
        finalValue: itemBreakdown.finalValue,
        paymentMode: itemPaymentMode,
        cashType: itemCashType,
        category: i.product.category,
      };
    });

    const hasAbsItem =
      state.paymentMode === "Cash" &&
      resolvedItems.some((item) => Boolean(item.absPolicyId));

    const archivedPaymentMode: ArchivedOrder["paymentMode"] =
      state.paymentMode === "BG"
        ? "BG"
        : state.paymentMode === "Credit"
          ? "Credit"
          : hasAbsItem
            ? "ABS"
            : "Cash";

    const usedAbsPolicyNames = Array.from(
      new Set(
        resolvedItems
          .map((item) => item.absPolicyName)
          .filter((name): name is string => Boolean(name))
      )
    );
    const absGroup = smsGroups.find((g) => g.policyId);
    const firstAbsItem = resolvedItems.find((item) => Boolean(item.absPolicyId));

    const orderDateIso = new Date().toISOString();
    const newOrderId = Date.now().toString() + Math.random().toString(36).substr(2, 6);

    archiveOrder({
      id: newOrderId,
      date: orderDateIso,
      paymentMode: archivedPaymentMode,
      cashType: hasAbsItem || absGroup ? "ABS" : state.cashType,
      absPolicyId: firstAbsItem?.absPolicyId ?? absGroup?.policyId ?? state.selectedAbsPolicyId ?? undefined,
      absPolicyName:
        usedAbsPolicyNames.length > 0
          ? usedAbsPolicyNames.join(", ")
          : absGroup?.policyName ?? undefined,
      absPolicyNames: usedAbsPolicyNames.length > 0 ? usedAbsPolicyNames : undefined,
      whtRate: state.whtRate,
      whtAmount,
      salesTaxRate,
      furtherTaxRate,
      salesTaxAmount,
      furtherTaxAmount,
      finalAmount,
      ...(archivedPaymentMode === "Credit"
        ? {
            creditTotal: finalAmount,
            creditStatus: "Unpaid" as const,
            creditDueDate: computeCreditDueDateYMD(orderDateIso),
            creditPaidAmount: 0,
          }
        : {}),
      items: resolvedItems,
      grossTotal,
      totalDiscount,
      netTotal,
      smsText: combinedSmsText,
      revisedFromOrderId: state.revisedFrom?.fromOrderId,
      revisedFromDate: state.revisedFrom?.fromOrderDate,
    });
    return newOrderId;
  };

  const checkPhone = (): boolean => {
    if (!phone.trim()) {
      confirmAction(
        "Phone Number Required",
        "Please enter the supplier phone number before sending.",
        () => {},
        "OK"
      );
      return false;
    }
    return true;
  };

  const launchSequentialSms = (textToOpen: string) => {
    if (!workflowState) return;
    const archivedId = workflowState.archivedOrderId ?? doArchive();
    const nextProgress = advanceSmsProgress(workflowState, archivedId);
    const isFinal = isFinalSmsOpened(nextProgress);
    setSmsProgress(nextProgress);
    setSavedNoticeVisible(false);

    const encoded = encodeURIComponent(textToOpen);
    const url =
      Platform.OS === "ios"
        ? `sms:${phone}&body=${encoded}`
        : `sms:${phone}?body=${encoded}`;

    if (isFinal && Platform.OS !== "web") {
      awaitingFinalReturnRef.current = true;
    }

    Linking.openURL(url)
      .then(() => {
        if (isFinal && Platform.OS === "web") {
          const draftIdToDelete = state.activeDraftId;
          if (draftIdToDelete) {
            deleteDraft(draftIdToDelete);
            setActiveDraftId(null);
          }
          setShowClearOrderModal(true);
        }
      })
      .catch(() => {
        awaitingFinalReturnRef.current = false;
        confirmAction("Error", "Could not open SMS app.", () => {}, "OK");
      });
  };

  const handleSendSMS = (text: string) => {
    if (!checkPhone()) return;
    if (isMultiSms && workflowState) {
      const targetText =
        workflowState.openedCount === 0
          ? text
          : workflowState.preparedTexts[workflowState.openedCount] ?? text;
      launchSequentialSms(targetText);
      return;
    }

    // Single SMS order: preserve existing workflow completely
    const draftIdToDelete = state.activeDraftId;
    doArchive();
    const encoded = encodeURIComponent(text);
    const url = Platform.OS === "ios" ? `sms:${phone}&body=${encoded}` : `sms:${phone}?body=${encoded}`;
    Linking.openURL(url)
      .then(() => {
        if (draftIdToDelete) {
          deleteDraft(draftIdToDelete);
          setActiveDraftId(null);
        }
        setShowClearOrderModal(true);
      })
      .catch(() =>
        confirmAction("Error", "Could not open SMS app.", () => {}, "OK")
      );
  };

  const handleSendNextSequentialSms = () => {
    if (!checkPhone() || !workflowState) return;
    const nextText = workflowState.preparedTexts[workflowState.openedCount];
    if (!nextText) return;
    launchSequentialSms(nextText);
  };

  const handleSaveMultiSmsForLater = () => {
    if (!workflowState) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const draft = buildDraftOrder(state, data.absPolicies, {
      grossTotal,
      totalDiscount,
      netTotal,
    });
    saveDraft({
      ...draft,
      smsProgress: workflowState,
    });
    markCartSavedAsDraft(draft.id);
    setSavedNoticeVisible(true);
  };

  const handleChangeOrderFromSms = () => {
    Haptics.selectionAsync();
    router.push("/(tabs)");
  };

  const handleExitMultiSms = () => {
    Haptics.selectionAsync();
    router.replace("/(tabs)/welcome");
  };

  

  const handleShare = async (text: string) => {
    const draftIdToDelete = state.activeDraftId;
    doArchive();
    try {
      const result = await Share.share({ message: text });
      if (result.action !== Share.dismissedAction) {
        if (draftIdToDelete) {
          deleteDraft(draftIdToDelete);
          setActiveDraftId(null);
        }
        setShowClearOrderModal(true);
      }
    } catch {}
  };

  const handleCopyAll = async () => {
    await Clipboard.setStringAsync(combinedSmsText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (state.items.length === 0) {
    return (
      <ScreenBackground>
        <ScreenHeader title="Send SMS" />
        <View style={styles.empty}>
          <Feather name="message-circle" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.titleText }]}>No order to send</Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Build your order first</Text>
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Send SMS"
        subtitle={`${headerLabel} · ${state.items.length} products`}
        rightSlot={
          smsGroups.length > 1 ? (
            <TouchableOpacity
              onPress={handleCopyAll}
              style={[styles.copyAllBtn, { backgroundColor: colors.pillBg }]}
              activeOpacity={0.8}
            >
              <Feather name="copy" size={14} color={colors.pillText} />
              <Text style={[styles.copyAllText, { color: colors.pillText }]}>Copy All</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarHeight + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {state.revisedFrom && revisedFromDateFormatted && (
          <View style={[styles.revisedCard, { backgroundColor: colors.warningTintBg, borderColor: colors.warning }]}>
            <View style={styles.revisedCardTop}>
              <Feather name="repeat" size={15} color={colors.amberText} />
              <Text style={[styles.revisedBannerTitle, { color: colors.amberText }]}>
                REVISED ORDER - Replaces Previous Order
              </Text>
            </View>
            <Text style={[styles.revisedDateField, { color: colors.foreground }]}>
              Revised From Order Date: {revisedFromDateFormatted}
            </Text>
          </View>
        )}

        {/* Sequential Multi-SMS Progress Panel */}
        {showProgressPanel && workflowState && (
          <View
            style={[
              getCardStyle(isDark, 18),
              styles.progressPanelCard,
              {
                borderColor: colors.primaryGlow,
                borderWidth: 1.5,
              },
            ]}
          >
            <View style={styles.progressPanelHeader}>
              <SectionHeader>MULTIPLE SMS PROGRESS</SectionHeader>
              <Text style={[styles.progressCountText, { color: colors.primaryText }]}>
                {workflowState.openedCount} of {workflowState.totalCount} opened
              </Text>
            </View>

            <Text style={[styles.progressHintText, { color: colors.mutedForeground }]}>
              Continue sending the remaining prepared SMS messages, or save this order to finish later.
            </Text>

            {savedNoticeVisible && (
              <View style={[styles.savedNoticeBox, { backgroundColor: `${colors.success}18`, borderColor: colors.success }]}>
                <Feather name="check-circle" size={14} color={colors.success} />
                <Text style={[styles.savedNoticeText, { color: colors.success }]}>
                  Saved order and {workflowState.totalCount} SMS messages to Drafts
                </Text>
              </View>
            )}

            <PrimaryCtaButton
              label={getNextSmsButtonLabel(workflowState)}
              iconName="send"
              onPress={handleSendNextSequentialSms}
              height={52}
            />

            <TouchableOpacity
              onPress={handleSaveMultiSmsForLater}
              style={[
                styles.progressSecondaryBtn,
                { backgroundColor: colors.pillBg, borderColor: colors.divider },
              ]}
              activeOpacity={0.8}
            >
              <Feather name="bookmark" size={15} color={colors.pillText} />
              <Text style={[styles.progressSecondaryBtnText, { color: colors.pillText }]}>
                Save these {workflowState.totalCount} SMS
              </Text>
            </TouchableOpacity>

            <View style={styles.progressRowBtns}>
              <TouchableOpacity
                onPress={handleChangeOrderFromSms}
                style={[
                  styles.progressHalfBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="edit-2" size={14} color={colors.foreground} />
                <Text style={[styles.progressHalfBtnText, { color: colors.foreground }]}>
                  Change Order
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleExitMultiSms}
                style={[
                  styles.progressHalfBtn,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="log-out" size={14} color={colors.mutedForeground} />
                <Text style={[styles.progressHalfBtnText, { color: colors.mutedForeground }]}>
                  Exit
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Phone input — always at top */}
        <View style={[getCardStyle(isDark, 18), styles.phoneCard]}>
          <SectionHeader>SUPPLIER PHONE</SectionHeader>
          <View style={[styles.phoneRow, { backgroundColor: colors.inputBg, borderColor: colors.input }]}>
            <Feather name="phone" size={15} color={colors.mutedForeground} />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="03XX-XXXXXXX"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="phone-pad"
              style={[styles.phoneInput, { color: colors.foreground }]}
            />
          </View>
          <Text style={[styles.archiveNote, { color: colors.mutedForeground }]}>
            Sending any SMS will save this order to Archive
          </Text>
        </View>

        {/* One card per SMS group */}
        {smsGroups.map((group, idx) => (
          <SMSGroupCard
            key={group.policyId ?? "cash-" + idx}
            group={group}
            index={idx}
            total={smsGroups.length}
            phone={phone}
            onSendSMS={handleSendSMS}
            onShare={handleShare}
          />
        ))}

        {/* Combined order summary — one for the whole order */}
        <View style={[getCardStyle(isDark, 18), styles.card]}>
          <SectionHeader>ORDER SUMMARY</SectionHeader>
          
          <View style={[styles.totals, { borderTopColor: colors.divider }]}>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Subtotal</Text>
              <Text style={[styles.totalsVal, { color: colors.foreground }]}>{fmt(grossTotal)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>Discount</Text>
              <Text style={[styles.totalsVal, { color: colors.success }]}>-{fmt(baseDiscount)}</Text>
            </View>
            {absDiscount > 0 && (
              <View style={styles.totalsRow}>
                <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>ABS</Text>
                <Text style={[styles.totalsVal, { color: colors.amberText }]}>-{fmt(absDiscount)}</Text>
              </View>
            )}
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>After Discount</Text>
              <Text style={[styles.totalsVal, { color: colors.foreground }]}>{fmt(netTotal)}</Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>
                {taxableNetTotal > 0
                  ? `Sales Tax (${formatTaxRateValue(salesTaxRate)}%)`
                  : "Sales Tax (Exempt)"}
              </Text>
              <Text style={[styles.totalsVal, { color: colors.mutedForeground }]}>
                {salesTaxAmount > 0 ? `+${fmt(salesTaxAmount)}` : "₨ 0"}
              </Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>
                {taxableNetTotal > 0
                  ? `Further Tax (${formatTaxRateValue(furtherTaxRate)}%)`
                  : "Further Tax (Exempt)"}
              </Text>
              <Text style={[styles.totalsVal, { color: colors.mutedForeground }]}>
                {furtherTaxAmount > 0 ? `+${fmt(furtherTaxAmount)}` : "₨ 0"}
              </Text>
            </View>
            <View style={styles.totalsRow}>
              <Text style={[styles.totalsLabel, { color: colors.mutedForeground }]}>WHT ({state.whtRate}%)</Text>
              <Text style={[styles.totalsVal, { color: colors.mutedForeground }]}>+{fmt(whtAmount)}</Text>
            </View>
            <View style={[styles.finalRow, { borderTopColor: colors.divider }]}>
              <Text style={[styles.finalLabel, { color: colors.titleText }]}>Final Amount</Text>
              <Text style={[styles.finalVal, { color: colors.primaryText }]}>{fmt(finalAmount)}</Text>
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={showClearOrderModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowClearOrderModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[getCardStyle(isDark, 20), styles.modalCard]}>
            <Text style={[styles.modalTitle, { color: colors.titleText }]}>Order Sent</Text>
            <Text style={[styles.modalMessage, { color: colors.mutedForeground }]}>
              Order sent. Clear current order?
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync();
                  setShowClearOrderModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: colors.pillBg, borderColor: colors.divider }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnText, { color: colors.pillText }]}>Keep Order</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  setShowClearOrderModal(false);
                  clearOrder();
                }}
                style={[styles.modalBtn, { backgroundColor: colors.destructive, borderColor: colors.destructive }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.modalBtnText, { color: "#fff" }]}>Clear Order</Text>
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
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  copyAllBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  copyAllText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: "#fff" },
  scroll: { padding: 14, gap: 14 },

  // Phone card
  revisedCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 6 },
  revisedCardTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  revisedBannerTitle: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#b8860b", flex: 1 },
  revisedDateField: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  phoneCard: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 10 },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  phoneRow: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 10 },
  phoneInput: { flex: 1, fontSize: 15, fontFamily: "Inter_400Regular", paddingVertical: 0, textAlignVertical: "center", includeFontPadding: false },
  archiveNote: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },

  // SMS group card (prominent middle card)
  card: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  middleCard: {
    borderRadius: 16,
    borderWidth: 2,
    padding: 20,
    gap: 14,
    shadowColor: "#3B5BFF",
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 6,
  },
  middleTopLabel: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  groupBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 100 },
  groupBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  groupCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    flexShrink: 0,
  },
  copyBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  smsHighlightBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  smsHighlightRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  smsTextScroll: {
    flex: 1,
  },
  smsTextScrollContent: {
    alignItems: "center",
    paddingRight: 4,
  },
  smsHighlightText: {
    fontSize: 22,
    fontFamily: "Inter_700Bold",
    lineHeight: 30,
    color: "#111111",
    flexShrink: 0,
  },
  groupItems: { gap: 0 },
  itemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, borderBottomWidth: 1, gap: 6 },
  itemName: { flex: 1, fontSize: 11, fontFamily: "Inter_400Regular" },
  itemQty: { fontSize: 11, fontFamily: "Inter_400Regular", minWidth: 46, textAlign: "right" },
  itemCode: { fontSize: 10, fontFamily: "Inter_400Regular", minWidth: 50, textAlign: "right" },
  actions: { flexDirection: "row", gap: 10 },
  actionBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13, borderRadius: 12 },
  actionText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },

  // Summary
  totals: { borderTopWidth: 1, paddingTop: 12, gap: 6 },
  totalsRow: { flexDirection: "row", justifyContent: "space-between" },
  totalsLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  totalsVal: { fontSize: 13, fontFamily: "Inter_500Medium" },
  finalRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, paddingTop: 10, marginTop: 2 },
  finalLabel: { fontSize: 16, fontFamily: "Inter_700Bold" },
  finalVal: { fontSize: 20, fontFamily: "Inter_700Bold" },

  // Empty
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular" },

  // Clear order modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20 },
  modalActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  modalBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  modalBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },

  // Sequential multi-SMS progress panel
  progressPanelCard: { padding: 16, gap: 10 },
  progressPanelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  progressCountText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  progressHintText: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17 },
  savedNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  savedNoticeText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  progressSecondaryBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  progressSecondaryBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  progressRowBtns: { flexDirection: "row", gap: 10 },
  progressHalfBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  progressHalfBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});