import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useTaxRates } from "@/context/TaxRatesContext";
import { useTheme } from "@/context/ThemeContext";
import { formatDateTime } from "@/utils/orderReport";
import {
  DEFAULT_FURTHER_TAX_RATE,
  DEFAULT_SALES_TAX_RATE,
  DEFAULT_WHT_RATE,
  formatTaxRateValue,
  formatTaxRatesSummary,
  parseTaxRateInput,
  TaxRatesInput,
} from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function sanitizeDecimalInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, "");
  const dotIdx = cleaned.indexOf(".");
  if (dotIdx === -1) return cleaned;
  const intPart = cleaned.slice(0, dotIdx);
  const decPart = cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 2);
  return `${intPart}.${decPart}`;
}

export default function TaxRatesSetupScreen() {
  const { colors, isDark } = useTheme();
  const { rates, loaded, updateRates } = useTaxRates();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const [whtText, setWhtText] = useState(formatTaxRateValue(rates.whtRate));
  const [stText, setStText] = useState(formatTaxRateValue(rates.salesTaxRate));
  const [ftText, setFtText] = useState(formatTaxRateValue(rates.furtherTaxRate));
  const [errorMsg, setErrorMsg] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [pendingRates, setPendingRates] = useState<TaxRatesInput | null>(null);

  useEffect(() => {
    if (!loaded) return;
    setWhtText(formatTaxRateValue(rates.whtRate));
    setStText(formatTaxRateValue(rates.salesTaxRate));
    setFtText(formatTaxRateValue(rates.furtherTaxRate));
  }, [loaded, rates.whtRate, rates.salesTaxRate, rates.furtherTaxRate]);

  const handleRequestSave = () => {
    setSavedNotice("");
    const whtParsed = parseTaxRateInput(whtText, "Withholding Tax (WHT) %");
    if (!whtParsed.valid || whtParsed.value === null) {
      setErrorMsg(whtParsed.error ?? "Invalid WHT rate.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    const stParsed = parseTaxRateInput(stText, "Sales Tax (ST) %");
    if (!stParsed.valid || stParsed.value === null) {
      setErrorMsg(stParsed.error ?? "Invalid Sales Tax rate.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    const ftParsed = parseTaxRateInput(ftText, "Further Tax (FT) %");
    if (!ftParsed.valid || ftParsed.value === null) {
      setErrorMsg(ftParsed.error ?? "Invalid Further Tax rate.");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }

    setErrorMsg("");
    Haptics.selectionAsync();
    setPendingRates({
      whtRate: whtParsed.value,
      salesTaxRate: stParsed.value,
      furtherTaxRate: ftParsed.value,
    });
  };

  const handleConfirmSave = async () => {
    if (!pendingRates) return;
    const prevSummary = formatTaxRatesSummary(rates);
    const saved = await updateRates(pendingRates);
    const nextSummary = formatTaxRatesSummary(saved);

    recordActivity({
      action: "Tax Rates Updated",
      amountText: nextSummary,
      targetLabel: "Tax Rates Setup",
      previousValue: prevSummary,
      newValue: nextSummary,
      revertPayload: { kind: "none" },
    });

    setPendingRates(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSavedNotice("Tax rates updated. New orders will use these rates.");
  };

  const handleResetDefaults = () => {
    Haptics.selectionAsync();
    setErrorMsg("");
    setSavedNotice("");
    setWhtText(formatTaxRateValue(DEFAULT_WHT_RATE));
    setStText(formatTaxRateValue(DEFAULT_SALES_TAX_RATE));
    setFtText(formatTaxRateValue(DEFAULT_FURTHER_TAX_RATE));
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Tax Rates Setup"
        subtitle="Configure WHT, Sales Tax & Further Tax"
        showBack
      />

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[getCardStyle(isDark, 18), styles.card]}>
          <View style={styles.cardTopRow}>
            <SectionHeader style={styles.sectionHeader}>
              TAX PERCENTAGES (0 – 100%)
            </SectionHeader>
            <TouchableOpacity
              onPress={handleResetDefaults}
              style={[
                styles.resetPill,
                { backgroundColor: colors.pillBg, borderColor: colors.divider },
              ]}
              activeOpacity={0.8}
            >
              <Text style={[styles.resetPillText, { color: colors.pillText }]}>
                Defaults
              </Text>
            </TouchableOpacity>
          </View>

          {errorMsg !== "" && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: `${colors.destructive}15`,
                  borderColor: colors.destructive,
                },
              ]}
            >
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.feedbackText, { color: colors.destructive }]}>
                {errorMsg}
              </Text>
            </View>
          )}

          {savedNotice !== "" && (
            <View
              style={[
                styles.feedbackBox,
                {
                  backgroundColor: `${colors.success}15`,
                  borderColor: colors.success,
                },
              ]}
            >
              <Feather name="check-circle" size={15} color={colors.successText} />
              <Text style={[styles.feedbackText, { color: colors.successText }]}>
                {savedNotice}
              </Text>
            </View>
          )}

          {/* WHT */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
              Withholding Tax (WHT) %
            </Text>
            <Text style={[styles.fieldHint, { color: colors.mutedForeground }]}>
              Added to invoice total · Default: 0.50%
            </Text>
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
            >
              <TextInput
                value={whtText}
                onChangeText={(t) => {
                  setErrorMsg("");
                  setSavedNotice("");
                  setWhtText(sanitizeDecimalInput(t));
                }}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="0.50"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, { color: colors.foreground }]}
              />
              <Text style={[styles.pctSuffix, { color: colors.mutedForeground }]}>%</Text>
            </View>
          </View>

          {/* Sales Tax */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
              Sales Tax (ST) %
            </Text>
            <Text style={[styles.fieldHint, { color: colors.mutedForeground }]}>
              Applies to Taxable products only · Default: 18%
            </Text>
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
            >
              <TextInput
                value={stText}
                onChangeText={(t) => {
                  setErrorMsg("");
                  setSavedNotice("");
                  setStText(sanitizeDecimalInput(t));
                }}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="18"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, { color: colors.foreground }]}
              />
              <Text style={[styles.pctSuffix, { color: colors.mutedForeground }]}>%</Text>
            </View>
          </View>

          {/* Further Tax */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
              Further Tax (FT) %
            </Text>
            <Text style={[styles.fieldHint, { color: colors.mutedForeground }]}>
              Applies to Taxable products only · Default: 4%
            </Text>
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.inputBg, borderColor: colors.input },
              ]}
            >
              <TextInput
                value={ftText}
                onChangeText={(t) => {
                  setErrorMsg("");
                  setSavedNotice("");
                  setFtText(sanitizeDecimalInput(t));
                }}
                keyboardType="decimal-pad"
                selectTextOnFocus
                placeholder="4"
                placeholderTextColor={colors.mutedForeground}
                style={[styles.input, { color: colors.foreground }]}
              />
              <Text style={[styles.pctSuffix, { color: colors.mutedForeground }]}>%</Text>
            </View>
          </View>

          <PrimaryCtaButton
            label="Save Tax Rates"
            iconName="check"
            onPress={handleRequestSave}
          />
        </View>

        <View style={[getCardStyle(isDark, 16), styles.infoCard]}>
          <View style={styles.infoRow}>
            <Feather name="clock" size={15} color={colors.primaryText} />
            <Text style={[styles.infoTitle, { color: colors.foreground }]}>
              Last changed:{" "}
              <Text style={{ fontFamily: "Inter_700Bold", color: colors.primaryText }}>
                {rates.lastChangedAt
                  ? formatDateTime(rates.lastChangedAt)
                  : "Using defaults"}
              </Text>
            </Text>
          </View>
          <Text style={[styles.infoDesc, { color: colors.mutedForeground }]}>
            Changes apply to NEW orders only. Old orders in Archive keep their saved rates and totals unchanged.
          </Text>
        </View>
      </KeyboardAwareScrollViewCompat>

      {/* Confirmation Modal */}
      <Modal
        visible={pendingRates !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingRates(null)}
      >
        {pendingRates && (
          <View style={styles.modalOverlay}>
            <View
              style={[
                getCardStyle(isDark, 20),
                styles.modalCard,
                { borderColor: colors.border },
              ]}
            >
              <View style={styles.modalHeader}>
                <Feather name="percent" size={20} color={colors.primaryText} />
                <Text style={[styles.modalTitle, { color: colors.titleText }]}>
                  Change Tax Rates?
                </Text>
              </View>
              <Text style={[styles.modalMsg, { color: colors.foreground }]}>
                Change Tax Rates? New orders will use new rates. Old orders will NOT change.
              </Text>
              <View
                style={[
                  styles.summaryBox,
                  { backgroundColor: colors.secondary, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.summaryLine, { color: colors.foreground }]}>
                  WHT: {formatTaxRateValue(pendingRates.whtRate)}% · ST:{" "}
                  {formatTaxRateValue(pendingRates.salesTaxRate)}% · FT:{" "}
                  {formatTaxRateValue(pendingRates.furtherTaxRate)}%
                </Text>
              </View>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  onPress={() => {
                    Haptics.selectionAsync();
                    setPendingRates(null);
                  }}
                  style={[
                    styles.modalBtn,
                    {
                      backgroundColor: colors.pillBg,
                      borderColor: colors.divider,
                      borderWidth: 1,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalBtnText, { color: colors.pillText }]}>
                    No
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleConfirmSave}
                  style={[styles.modalBtn, { backgroundColor: colors.primary }]}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.modalBtnText, { color: "#FFFFFF" }]}>
                    Yes
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  card: {
    borderRadius: 18,
    padding: 16,
    gap: 14,
  },
  cardTopRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  sectionHeader: {
    flex: 1,
    flexShrink: 1,
    minWidth: 150,
  },
  resetPill: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  resetPillText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  feedbackBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  feedbackText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  fieldGroup: {
    gap: 5,
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  fieldHint: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  pctSuffix: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  infoCard: {
    borderRadius: 16,
    padding: 14,
    gap: 6,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  infoTitle: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  infoDesc: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  modalMsg: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
    lineHeight: 20,
  },
  summaryBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  summaryLine: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
  },
  modalBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
});
