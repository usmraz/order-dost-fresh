import {
  ScreenBackground,
  ScreenHeader,
} from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { CATEGORIES, Category } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import { Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Store draft as strings so decimal input works correctly
interface DraftRates {
  Cash: string;
  BG: string;
  Credit: string;
}

export default function CategoryManagerScreen() {
  const { colors, isDark } = useTheme();
  const { data, updateCategory } = useAppData();
  const insets = useSafeAreaInsets();
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [draftRates, setDraftRates] = useState<DraftRates>({ Cash: "0", BG: "0", Credit: "0" });
  const [saved, setSaved] = useState<Category | null>(null);
  const [validationError, setValidationError] = useState("");

  const startEdit = (cat: Category) => {
    const rates = data.categoryDiscounts[cat];
    setDraftRates({
      Cash: rates.Cash.toString(),
      BG: rates.BG.toString(),
      Credit: rates.Credit.toString(),
    });
    setValidationError("");
    setEditingCat(cat);
  };

  const handleSave = (cat: Category) => {
    const cashVal = parseFloat(draftRates.Cash);
    const bgVal = parseFloat(draftRates.BG);
    const creditVal = parseFloat(draftRates.Credit);

    if (isNaN(cashVal) || isNaN(bgVal) || isNaN(creditVal)) {
      setValidationError("All values must be valid numbers (e.g. 9.25)");
      return;
    }
    if (cashVal < 0 || bgVal < 0 || creditVal < 0 || cashVal > 100 || bgVal > 100 || creditVal > 100) {
      setValidationError("Values must be between 0 and 100");
      return;
    }

    updateCategory(cat, { Cash: cashVal, BG: bgVal, Credit: creditVal });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSaved(cat);
    setTimeout(() => setSaved(null), 2000);
    setEditingCat(null);
    setValidationError("");
  };

  const updateDraft = (mode: keyof DraftRates, value: string) => {
    // Allow digits, single decimal point, and empty string
    const cleaned = value.replace(/[^0-9.]/g, "");
    // Prevent multiple decimal points
    const parts = cleaned.split(".");
    const sanitized = parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : cleaned;
    setDraftRates({ ...draftRates, [mode]: sanitized });
    setValidationError("");
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Category Manager"
        subtitle="Edit discount rates"
        showBack
      />

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Column headers */}
        <View style={[getCardStyle(isDark, 14), styles.tableHeaderRow]}>
          <Text style={[styles.thCategory, { color: colors.sectionHeading }]}>CATEGORY</Text>
          <Text style={[styles.thRate, { color: colors.sectionHeading }]}>CASH %</Text>
          <Text style={[styles.thRate, { color: colors.sectionHeading }]}>BG %</Text>
          <Text style={[styles.thRate, { color: colors.sectionHeading }]}>CREDIT %</Text>
          <View style={styles.thAction} />
        </View>

        {CATEGORIES.map((cat) => {
          const rates = data.categoryDiscounts[cat];
          const isEditing = editingCat === cat;
          const isSaved = saved === cat;

          return (
            <View
              key={cat}
              style={[
                getCardStyle(isDark, 18),
                styles.categoryCard,
                isEditing && {
                  borderColor: colors.primary,
                  borderWidth: 2,
                },
              ]}
            >
              <Text style={[styles.catName, { color: colors.titleText }]}>{cat}</Text>

              {isEditing ? (
                <View style={styles.editSection}>
                  <View style={styles.editRow}>
                    {(["Cash", "BG", "Credit"] as const).map((mode) => (
                      <View key={mode} style={styles.editField}>
                        <Text style={[styles.editLabel, { color: colors.mutedForeground }]}>{mode}</Text>
                        <View style={[styles.inputWrapper, { borderColor: colors.primary, backgroundColor: colors.inputBg }]}>
                          <TextInput
                            value={draftRates[mode]}
                            onChangeText={(v) => updateDraft(mode, v)}
                            keyboardType="decimal-pad"
                            style={[styles.rateInput, { color: colors.foreground }]}
                            selectTextOnFocus
                            placeholder="0.00"
                            placeholderTextColor={colors.mutedForeground}
                          />
                          <Text style={[styles.pctSign, { color: colors.primaryText }]}>%</Text>
                        </View>
                      </View>
                    ))}
                  </View>

                  {validationError !== "" && (
                    <View style={[styles.errorRow, { backgroundColor: colors.destructiveTintBg }]}>
                      <Feather name="alert-circle" size={13} color={colors.destructive} />
                      <Text style={[styles.errorText, { color: colors.destructive }]}>{validationError}</Text>
                    </View>
                  )}

                  <View style={styles.editActions}>
                    <TouchableOpacity
                      onPress={() => { setEditingCat(null); setValidationError(""); }}
                      style={[styles.cancelBtn, { backgroundColor: colors.pillBg, borderColor: colors.divider }]}
                      activeOpacity={0.8}
                    >
                      <Feather name="x" size={16} color={colors.pillText} />
                      <Text style={[styles.cancelBtnText, { color: colors.pillText }]}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleSave(cat)}
                      style={[styles.saveBtn, getPrimaryCtaStyle(false, 46, isDark)]}
                      activeOpacity={0.8}
                    >
                      <Feather name="check" size={16} color={colors.primaryCtaText} />
                      <Text style={[styles.saveBtnText, { color: colors.primaryCtaText }]}>Save</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={styles.ratesRow}>
                  <View style={styles.rateItem}>
                    <Text style={[styles.rateVal, { color: colors.foreground }]}>{rates.Cash}%</Text>
                    <Text style={[styles.rateMode, { color: colors.mutedForeground }]}>Cash</Text>
                  </View>
                  <View style={[styles.rateDivider, { backgroundColor: colors.divider }]} />
                  <View style={styles.rateItem}>
                    <Text style={[styles.rateVal, { color: colors.foreground }]}>{rates.BG}%</Text>
                    <Text style={[styles.rateMode, { color: colors.mutedForeground }]}>BG</Text>
                  </View>
                  <View style={[styles.rateDivider, { backgroundColor: colors.divider }]} />
                  <View style={styles.rateItem}>
                    <Text style={[styles.rateVal, { color: colors.foreground }]}>{rates.Credit}%</Text>
                    <Text style={[styles.rateMode, { color: colors.mutedForeground }]}>Credit</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => startEdit(cat)}
                    style={[styles.editBtn, { backgroundColor: colors.pillBg }]}
                    activeOpacity={0.8}
                  >
                    {isSaved ? (
                      <Feather name="check" size={16} color={colors.success} />
                    ) : (
                      <Feather name="edit-2" size={16} color={colors.pillText} />
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}

        <View style={[getCardStyle(isDark, 16), styles.noteCard]}>
          <Feather name="info" size={16} color={colors.mutedForeground} />
          <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
            ABS extra discount is set per policy in ABS Manager and is added on top of the Cash rate.
            Changes apply to new orders only — archived orders retain their original rates.
          </Text>
        </View>
      </KeyboardAwareScrollViewCompat>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1 },
  headerTitleText: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  scroll: { padding: 14, gap: 10 },
  tableHeaderRow: { flexDirection: "row", alignItems: "center", borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  thCategory: { flex: 2, fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.8 },
  thRate: { flex: 1, fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.8, textAlign: "center" },
  thAction: { width: 40 },
  categoryCard: { borderRadius: 14, padding: 14, gap: 12 },
  catName: { fontSize: 15, fontFamily: "Inter_700Bold" },
  ratesRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  rateItem: { flex: 1, alignItems: "center", gap: 2 },
  rateVal: { fontSize: 17, fontFamily: "Inter_700Bold" },
  rateMode: { fontSize: 11, fontFamily: "Inter_400Regular" },
  rateDivider: { width: 1, height: 30 },
  editBtn: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", marginLeft: 4 },
  editSection: { gap: 12 },
  editRow: { gap: 10 },
  editField: { gap: 6 },
  editLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  rateInput: {
    flex: 1,
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    padding: 0,
    margin: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  pctSign: { fontSize: 20, fontFamily: "Inter_700Bold" },
  errorRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10 },
  errorText: { fontSize: 13, fontFamily: "Inter_500Medium", flex: 1 },
  editActions: { flexDirection: "row", gap: 10 },
  cancelBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12, borderWidth: 1 },
  cancelBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  saveBtn: { flex: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11, borderRadius: 12 },
  saveBtnText: { color: "#0B1120", fontSize: 14, fontFamily: "Inter_700Bold" },
  noteCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderRadius: 12, borderWidth: 1, padding: 14, marginTop: 4 },
  noteText: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
});
