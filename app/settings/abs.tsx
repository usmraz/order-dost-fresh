import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
} from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { SortToggleButton } from "@/components/SortToggleButton";
import { sortByDate, useSortOrder } from "@/utils/sortPreferences";
import { getCardStyle } from "@/constants/colors";
import { ABSPolicy, useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import {
  checkAndSyncAbsNotifications,
  requestAbsNotificationPermissionOnce,
} from "@/utils/absNotifications";
import { computeAbsConsumptionMap } from "@/utils/absSnapshot";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardProvider } from "react-native-keyboard-controller";
import {
  FlatList,
  Modal,
  Platform,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function genId() {
  return Date.now().toString() + Math.random().toString(36).substr(2, 8);
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toYMD(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function getTodayYMD(): string {
  const now = new Date();
  return toYMD(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseYMD(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

function formatDate(iso: string) {
  if (!iso) return "";
  const parsed = parseYMD(iso);
  const d = parsed ? new Date(parsed.year, parsed.month, parsed.day) : new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fmtRs(n: number): string {
  return `Rs ${Math.round(n).toLocaleString("en-PK")}`;
}

function isPolicyExpired(policy: ABSPolicy): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parsed = parseYMD(policy.endDate);
  const end = parsed
    ? new Date(parsed.year, parsed.month, parsed.day, 23, 59, 59, 999)
    : new Date(policy.endDate);
  if (!parsed) end.setHours(23, 59, 59, 999);
  return today > end;
}

function isPolicyActive(policy: ABSPolicy): boolean {
  if (!policy.active) return false;
  if (isPolicyExpired(policy)) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const parsed = parseYMD(policy.startDate);
  const start = parsed
    ? new Date(parsed.year, parsed.month, parsed.day, 0, 0, 0, 0)
    : new Date(policy.startDate);
  if (!parsed) start.setHours(0, 0, 0, 0);
  return today >= start;
}

const BLANK: ABSPolicy = {
  id: "",
  name: "",
  startDate: getTodayYMD(),
  endDate: "",
  active: true,
  extraDiscountPercent: 5,
  absAmount: 0,
  productCodes: [],
};

export default function ABSManagerScreen() {
  const { focusPolicyId } = useLocalSearchParams<{ focusPolicyId?: string }>();
  const { colors, isDark } = useTheme();
  const { data, addABSPolicy, updateABSPolicy, deleteABSPolicy } = useAppData();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ABSPolicy>>(null);

  const [editPolicy, setEditPolicy] = useState<ABSPolicy | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<ABSPolicy>({ ...BLANK });
  // Draft string for decimal input — avoids parseFloat cutting off "5." mid-typing
  const [discountDraft, setDiscountDraft] = useState("5");
  const [absAmountDraft, setAbsAmountDraft] = useState("0");
  const [productSearch, setProductSearch] = useState("");
  const [saveError, setSaveError] = useState("");

  // Calendar Date Picker Modal state
  const [datePickerTarget, setDatePickerTarget] = useState<"startDate" | "endDate" | null>(
    null
  );
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth());

  const policiesRef = useRef(data.absPolicies);
  policiesRef.current = data.absPolicies;

  // Ask notification permission once on first ABS screen open
  useEffect(() => {
    requestAbsNotificationPermissionOnce().then((granted) => {
      if (granted) {
        checkAndSyncAbsNotifications(policiesRef.current);
      }
    });
  }, []);

  // Keep ABS end-date notifications synced when policies change
  const [sortOrder, toggleSortOrder] = useSortOrder("abs_manager", "desc");
  const sortedPolicies = useMemo(
    () =>
      sortByDate(
        data.absPolicies,
        (p) => p.startDate || p.endDate || "",
        sortOrder
      ),
    [data.absPolicies, sortOrder]
  );

  useEffect(() => {
    checkAndSyncAbsNotifications(data.absPolicies);
  }, [data.absPolicies]);

  useEffect(() => {
    if (!focusPolicyId || sortedPolicies.length === 0) return;
    const idx = sortedPolicies.findIndex((p) => p.id === focusPolicyId);
    if (idx < 0) return;
    const t = setTimeout(() => {
      listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.2 });
    }, 150);
    return () => clearTimeout(t);
  }, [focusPolicyId, sortedPolicies]);

  const openNew = () => {
    setForm({ ...BLANK, id: genId(), startDate: getTodayYMD() });
    setDiscountDraft(BLANK.extraDiscountPercent.toString());
    setAbsAmountDraft("0");
    setSaveError("");
    setIsNew(true);
    setEditPolicy({} as ABSPolicy);
    setProductSearch("");
  };

  const openEdit = (p: ABSPolicy) => {
    const safeAmount = typeof p.absAmount === "number" && !isNaN(p.absAmount) ? p.absAmount : 0;
    setForm({ ...p, absAmount: safeAmount });
    setDiscountDraft(p.extraDiscountPercent.toString());
    setAbsAmountDraft(String(safeAmount));
    setSaveError("");
    setIsNew(false);
    setEditPolicy(p);
    setProductSearch("");
  };

  const openDatePicker = (target: "startDate" | "endDate") => {
    Haptics.selectionAsync();
    const currentVal = target === "startDate" ? form.startDate : form.endDate;
    const parsed = parseYMD(currentVal) ?? parseYMD(form.startDate);
    if (parsed) {
      setCalendarYear(parsed.year);
      setCalendarMonth(parsed.month);
    } else {
      const now = new Date();
      setCalendarYear(now.getFullYear());
      setCalendarMonth(now.getMonth());
    }
    setDatePickerTarget(target);
  };

  const changeCalendarMonth = (delta: number) => {
    Haptics.selectionAsync();
    let nextMonth = calendarMonth + delta;
    let nextYear = calendarYear;
    if (nextMonth < 0) {
      nextMonth = 11;
      nextYear -= 1;
    } else if (nextMonth > 11) {
      nextMonth = 0;
      nextYear += 1;
    }
    setCalendarMonth(nextMonth);
    setCalendarYear(nextYear);
  };

  const selectCalendarDay = (day: number) => {
    if (!datePickerTarget) return;
    Haptics.selectionAsync();
    const ymd = toYMD(calendarYear, calendarMonth, day);
    setForm((prev) => ({ ...prev, [datePickerTarget]: ymd }));
    setSaveError("");
    setDatePickerTarget(null);
  };

  const calendarCells = useMemo(() => {
    const firstDayWeekday = new Date(calendarYear, calendarMonth, 1).getDay();
    const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [calendarYear, calendarMonth]);

  const handleDiscountChange = (v: string) => {
    const cleaned = v.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const sanitized = parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : cleaned;
    setDiscountDraft(sanitized);
    const parsed = parseFloat(sanitized);
    if (!isNaN(parsed)) {
      setForm((f) => ({ ...f, extraDiscountPercent: parsed }));
    }
  };

  const handleAbsAmountChange = (v: string) => {
    const cleaned = v.replace(/[^0-9.-]/g, "");
    setAbsAmountDraft(cleaned);
    const parsed = Number(cleaned);
    if (cleaned !== "" && !isNaN(parsed) && parsed >= 0) {
      setForm((f) => ({ ...f, absAmount: parsed }));
    }
  };

  const handleSave = () => {
    if (!form.name.trim()) {
      setSaveError("Policy name is required.");
      return;
    }
    if (!parseYMD(form.startDate) || !parseYMD(form.endDate)) {
      setSaveError("Please select both Start Date and End Date.");
      return;
    }
    if (form.endDate < form.startDate) {
      setSaveError("End Date cannot be before Start Date.");
      return;
    }
    const disc = parseFloat(discountDraft);
    if (isNaN(disc) || disc <= 0) {
      setSaveError("Extra discount must be a number greater than 0.");
      return;
    }
    const rawAmount = absAmountDraft.trim();
    const parsedAmount = rawAmount === "" ? 0 : Number(rawAmount);
    if (isNaN(parsedAmount) || parsedAmount < 0) {
      setSaveError("ABS Amount must be 0 or greater.");
      return;
    }
    setSaveError("");
    const finalForm: ABSPolicy = {
      ...form,
      extraDiscountPercent: disc,
      absAmount: parsedAmount,
    };
    if (isNew) {
      addABSPolicy(finalForm);
    } else {
      updateABSPolicy(finalForm);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditPolicy(null);
  };

  const purchasedAmountByPolicyId = useMemo(
    () => computeAbsConsumptionMap(data.absPolicies, data.orders),
    [data.absPolicies, data.orders]
  );

  const handleDelete = (p: ABSPolicy) => {
    confirmAction(
      "Delete Policy",
      `Remove "${p.name}"? This cannot be undone.`,
      () => {
        deleteABSPolicy(p.id);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      },
      "Delete"
    );
  };

  const toggleToggle = (p: ABSPolicy) => {
    Haptics.selectionAsync();
    updateABSPolicy({ ...p, active: !p.active });
  };

  const toggleProduct = (code: string) => {
    Haptics.selectionAsync();
    const codes = form.productCodes.includes(code)
      ? form.productCodes.filter((c) => c !== code)
      : [...form.productCodes, code];
    setForm({ ...form, productCodes: codes });
  };

  const filteredProducts = data.products.filter(
    (p) =>
      productSearch === "" ||
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.code.includes(productSearch)
  );

  const allShownSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => form.productCodes.includes(p.code));

  const toggleSelectAllShown = () => {
    Haptics.selectionAsync();
    const shownCodes = filteredProducts.map((p) => p.code);
    if (allShownSelected) {
      const shownSet = new Set(shownCodes);
      setForm((prev) => ({
        ...prev,
        productCodes: prev.productCodes.filter((c) => !shownSet.has(c)),
      }));
    } else {
      const merged = new Set([...form.productCodes, ...shownCodes]);
      setForm((prev) => ({
        ...prev,
        productCodes: Array.from(merged),
      }));
    }
  };

  const todayYMD = getTodayYMD();
  const activePickerValue =
    datePickerTarget === "startDate"
      ? form.startDate
      : datePickerTarget === "endDate"
      ? form.endDate
      : "";

  return (
    <ScreenBackground>
      <ScreenHeader
        title="ABS Manager"
        subtitle="Advance Booking Scheme policies"
        showBack
        rightSlot={
          <TouchableOpacity
            onPress={openNew}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Feather name="plus" size={20} color="#fff" />
          </TouchableOpacity>
        }
      />

      {data.absPolicies.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="star" size={52} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.titleText }]}>
            No ABS policies yet
          </Text>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            Create policies for advance booking schemes
          </Text>
          <PrimaryCtaButton
            label="Create Policy"
            iconName="add"
            onPress={openNew}
            style={{ minWidth: 200 }}
          />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={sortedPolicies}
          keyExtractor={(p) => p.id}
          onScrollToIndexFailed={() => {}}
          ListHeaderComponent={
            <View style={styles.listToolbarRow}>
              <Text style={[styles.listCountLabel, { color: colors.mutedForeground }]}>
                {sortedPolicies.length}{" "}
                {sortedPolicies.length === 1 ? "policy" : "policies"}
              </Text>
              <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
            </View>
          }
          renderItem={({ item }) => {
            const expired = isPolicyExpired(item);
            const active = isPolicyActive(item);
            const statusLabel = expired
              ? "Expired"
              : active
              ? "Active"
              : item.active
              ? "Not started"
              : "Inactive";
            const statusColor = expired
              ? colors.destructive
              : active
              ? colors.success
              : colors.mutedForeground;

            const absAmount =
              typeof item.absAmount === "number" && !isNaN(item.absAmount) ? item.absAmount : 0;
            const purchasedAmount = purchasedAmountByPolicyId[item.id] ?? 0;
            const remainingAmount = absAmount - purchasedAmount;
            const isLimitReached = remainingAmount <= 0;
            const usedRatio =
              absAmount > 0
                ? Math.min(1, Math.max(0, purchasedAmount / absAmount))
                : purchasedAmount > 0
                  ? 1
                  : 0;
            const progressRatioText = `${fmtRs(purchasedAmount)} / ${fmtRs(absAmount)}`;
            const remainingColor = remainingAmount > 0 ? "#4f7942" : "#ef4444";

            const isFocused = focusPolicyId === item.id;
            return (
              <View
                style={[
                  getCardStyle(isDark, 18),
                  styles.policyCard,
                  {
                    borderColor: isFocused
                      ? colors.primary
                      : active
                        ? colors.accent
                        : colors.cardBorder,
                    borderWidth: isFocused || active ? 2 : colors.cardBorderWidth,
                  },
                ]}
              >
                <View style={styles.policyTop}>
                  <View style={styles.policyInfo}>
                    <Text style={[styles.policyName, { color: colors.foreground }]}>
                      {item.name}
                    </Text>
                    <View style={styles.statusRow}>
                      <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                      <Text style={[styles.statusText, { color: statusColor }]}>
                        {statusLabel}
                      </Text>
                      {expired && (
                        <Text style={[styles.expiredNote, { color: colors.destructive }]}>
                          {" "}
                          · Auto-deactivated
                        </Text>
                      )}
                    </View>
                  </View>
                  <View style={styles.policyTopRight}>
                    <Switch
                      value={item.active && !expired}
                      onValueChange={() => {
                        if (!expired) toggleToggle(item);
                      }}
                      disabled={expired}
                      trackColor={{ false: colors.border, true: colors.primary }}
                      thumbColor="#fff"
                    />
                  </View>
                </View>

                {/* Advance Payment & Utilization Tracking */}
                <View
                  style={[
                    styles.advanceBox,
                    {
                      backgroundColor: colors.background,
                      borderColor: isLimitReached ? "#ef4444" : colors.border,
                    },
                  ]}
                >
                  <View style={styles.advanceRow}>
                    <Text style={[styles.advanceLabel, { color: colors.mutedForeground }]}>
                      ABS Amount:
                    </Text>
                    <Text style={[styles.advanceValue, { color: colors.foreground }]}>
                      {fmtRs(absAmount)}
                    </Text>
                  </View>

                  <View style={styles.advanceRow}>
                    <Text style={[styles.advanceLabel, { color: colors.mutedForeground }]}>
                      Used:
                    </Text>
                    <Text style={[styles.advanceValue, { color: colors.foreground }]}>
                      {fmtRs(purchasedAmount)}
                    </Text>
                  </View>

                  <View style={styles.progressWrap}>
                    <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            backgroundColor: isLimitReached ? colors.destructive : colors.primary,
                            width: `${usedRatio * 100}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.progressCaption, { color: colors.mutedForeground }]}>
                      {progressRatioText}
                    </Text>
                  </View>

                  <View style={styles.advanceRow}>
                    <Text style={[styles.advanceLabel, { color: colors.mutedForeground }]}>
                      Remaining:
                    </Text>
                    <Text style={[styles.remainingValue, { color: remainingColor }]}>
                      {fmtRs(remainingAmount)}
                    </Text>
                  </View>

                  {isLimitReached && (
                    <View
                      style={[
                        styles.limitBanner,
                        { backgroundColor: "#ef444418", borderColor: "#ef444455" },
                      ]}
                    >
                      <Feather name="alert-triangle" size={13} color="#ef4444" />
                      <Text style={styles.limitBannerText}>ABS Limit Reached</Text>
                    </View>
                  )}
                </View>

                <View style={styles.policyDetails}>
                  <Text style={[styles.dateRange, { color: colors.mutedForeground }]}>
                    Valid: {formatDate(item.startDate)} to {formatDate(item.endDate)} | Discount:{" "}
                    <Text style={{ color: colors.amberText, fontFamily: "Inter_700Bold" }}>
                      {item.extraDiscountPercent}%
                    </Text>
                  </Text>
                </View>

                <Text style={[styles.productCount, { color: colors.mutedForeground }]}>
                  {item.productCodes.length > 0
                    ? `${item.productCodes.length} products in policy`
                    : "No specific products — applies to all"}
                </Text>

                <View style={styles.policyActions}>
                  <TouchableOpacity
                    onPress={() => openEdit(item)}
                    style={[styles.actionBtn, { backgroundColor: `${colors.primary}18` }]}
                  >
                    <Feather name="edit-2" size={15} color={colors.primary} />
                    <Text style={[styles.actionBtnText, { color: colors.primary }]}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    style={[styles.actionBtn, { backgroundColor: `${colors.destructive}18` }]}
                  >
                    <Feather name="trash-2" size={15} color={colors.destructive} />
                    <Text style={[styles.actionBtnText, { color: colors.destructive }]}>
                      Delete
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
          ]}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Edit / New Modal */}
      <Modal visible={editPolicy !== null} animationType="slide" presentationStyle="pageSheet">
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { backgroundColor: colors.primary }]}>
            <TouchableOpacity
              onPress={() => setEditPolicy(null)}
              style={styles.modalHeaderBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{isNew ? "New Policy" : "Edit Policy"}</Text>
            <TouchableOpacity
              onPress={handleSave}
              style={[styles.modalHeaderBtn, styles.modalHeaderBtnRight]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.modalSaveText}>Save</Text>
            </TouchableOpacity>
          </View>

          <KeyboardAwareScrollViewCompat
            contentContainerStyle={styles.modalContent}
            showsVerticalScrollIndicator={false}
          >
            {saveError !== "" && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: `${colors.destructive}15`,
                    borderColor: colors.destructive,
                  },
                ]}
              >
                <Feather name="alert-circle" size={14} color={colors.destructive} />
                <Text style={[styles.errorText, { color: colors.destructive }]}>
                  {saveError}
                </Text>
              </View>
            )}

            <View
              style={[
                styles.formGroup,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Policy Name *
                </Text>
                <TextInput
                  value={form.name}
                  onChangeText={(v) => setForm({ ...form, name: v })}
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.input, backgroundColor: colors.inputBg },
                  ]}
                  placeholder="e.g. Kharif Season 2026"
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Extra Discount %
                </Text>
                <TextInput
                  value={discountDraft}
                  onChangeText={handleDiscountChange}
                  keyboardType="decimal-pad"
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.input, backgroundColor: colors.inputBg },
                  ]}
                  placeholder="e.g. 5.25"
                  placeholderTextColor={colors.mutedForeground}
                  selectTextOnFocus
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  ABS Amount (Advance Payment)
                </Text>
                <TextInput
                  value={absAmountDraft}
                  onChangeText={handleAbsAmountChange}
                  keyboardType="decimal-pad"
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.input, backgroundColor: colors.inputBg },
                  ]}
                  placeholder="e.g. 500000"
                  placeholderTextColor={colors.mutedForeground}
                  selectTextOnFocus
                />
              </View>
              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              {/* Start Date Calendar Picker Trigger */}
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Start Date *
                </Text>
                <TouchableOpacity
                  onPress={() => openDatePicker("startDate")}
                  style={[
                    styles.datePickerField,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  activeOpacity={0.75}
                >
                  <Feather name="calendar" size={16} color={colors.primary} />
                  <Text
                    style={[
                      styles.datePickerText,
                      {
                        color: form.startDate
                          ? colors.foreground
                          : colors.mutedForeground,
                      },
                    ]}
                  >
                    {form.startDate
                      ? `${formatDate(form.startDate)} (${form.startDate})`
                      : "Tap to pick start date"}
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />

              {/* End Date Calendar Picker Trigger */}
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  End Date *
                </Text>
                <TouchableOpacity
                  onPress={() => openDatePicker("endDate")}
                  style={[
                    styles.datePickerField,
                    { backgroundColor: colors.background, borderColor: colors.border },
                  ]}
                  activeOpacity={0.75}
                >
                  <Feather name="calendar" size={16} color={colors.primary} />
                  <Text
                    style={[
                      styles.datePickerText,
                      {
                        color: form.endDate ? colors.foreground : colors.mutedForeground,
                      },
                    ]}
                  >
                    {form.endDate
                      ? `${formatDate(form.endDate)} (${form.endDate})`
                      : "Tap to pick end date"}
                  </Text>
                  <Feather name="chevron-down" size={16} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <View style={styles.switchRow}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
                  Active
                </Text>
                <Switch
                  value={form.active}
                  onValueChange={(v) => setForm({ ...form, active: v })}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor="#fff"
                />
              </View>
            </View>

            <View
              style={[
                styles.formGroup,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                PRODUCTS IN POLICY ({form.productCodes.length} selected)
              </Text>
              <Text style={[styles.helpText, { color: colors.mutedForeground }]}>
                Leave empty to apply to ALL products. Select specific products to limit the
                policy.
              </Text>
              <View
                style={[
                  styles.searchBox,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
              >
                <Feather name="search" size={14} color={colors.mutedForeground} />
                <TextInput
                  placeholder="Search products..."
                  placeholderTextColor={colors.mutedForeground}
                  value={productSearch}
                  onChangeText={setProductSearch}
                  numberOfLines={1}
                  multiline={false}
                  style={[styles.searchInput, { color: colors.foreground }]}
                />
                {productSearch.length > 0 && (
                  <TouchableOpacity onPress={() => setProductSearch("")}>
                    <Feather name="x" size={14} color={colors.mutedForeground} />
                  </TouchableOpacity>
                )}
              </View>

              {productSearch.trim().length > 0 && filteredProducts.length > 1 && (
                <TouchableOpacity
                  onPress={toggleSelectAllShown}
                  style={[
                    styles.selectAllBtn,
                    {
                      backgroundColor: allShownSelected
                        ? colors.secondary
                        : `${colors.primary}15`,
                      borderColor: colors.primary,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather
                    name={allShownSelected ? "minus-square" : "check-square"}
                    size={14}
                    color={colors.primary}
                  />
                  <Text style={[styles.selectAllBtnText, { color: colors.primary }]}>
                    {allShownSelected
                      ? `Unselect All (${filteredProducts.length})`
                      : `Select All Matching (${filteredProducts.length})`}
                  </Text>
                </TouchableOpacity>
              )}

              {filteredProducts.slice(0, 40).map((product) => {
                const isSelected = form.productCodes.includes(product.code);
                return (
                  <TouchableOpacity
                    key={product.code}
                    onPress={() => toggleProduct(product.code)}
                    style={[
                      styles.productOption,
                      {
                        backgroundColor: isSelected
                          ? `${colors.primary}15`
                          : "transparent",
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.productCheckbox,
                        {
                          backgroundColor: isSelected ? colors.primary : "transparent",
                          borderColor: isSelected
                            ? colors.primary
                            : colors.mutedForeground,
                        },
                      ]}
                    >
                      {isSelected && <Feather name="check" size={12} color="#fff" />}
                    </View>
                    <View style={styles.productOptionInfo}>
                      <Text
                        style={[styles.productOptionName, { color: colors.foreground }]}
                        numberOfLines={1}
                      >
                        {product.name}
                      </Text>
                      <Text
                        style={[
                          styles.productOptionCode,
                          { color: colors.mutedForeground },
                        ]}
                      >
                        #{product.code} · {product.category}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
              {filteredProducts.length > 40 && (
                <Text style={[styles.moreText, { color: colors.mutedForeground }]}>
                  Showing 40 of {filteredProducts.length} — refine search to see more
                </Text>
              )}
            </View>
          </KeyboardAwareScrollViewCompat>
        </View>
        </KeyboardProvider>

        {/* Calendar Date Picker Modal */}
        <Modal
          visible={datePickerTarget !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setDatePickerTarget(null)}
        >
          <View style={styles.calendarOverlay}>
            <View
              style={[
                styles.calendarCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.calendarTopRow}>
                <Text style={[styles.calendarTitle, { color: colors.foreground }]}>
                  {datePickerTarget === "startDate" ? "Select Start Date" : "Select End Date"}
                </Text>
                <TouchableOpacity onPress={() => setDatePickerTarget(null)}>
                  <Feather name="x" size={20} color={colors.mutedForeground} />
                </TouchableOpacity>
              </View>

              <View style={styles.calendarMonthNav}>
                <TouchableOpacity
                  onPress={() => changeCalendarMonth(-1)}
                  style={[styles.calNavBtn, { backgroundColor: colors.secondary }]}
                >
                  <Feather name="chevron-left" size={18} color={colors.foreground} />
                </TouchableOpacity>
                <Text style={[styles.calendarMonthLabel, { color: colors.foreground }]}>
                  {MONTH_NAMES[calendarMonth]} {calendarYear}
                </Text>
                <TouchableOpacity
                  onPress={() => changeCalendarMonth(1)}
                  style={[styles.calNavBtn, { backgroundColor: colors.secondary }]}
                >
                  <Feather name="chevron-right" size={18} color={colors.foreground} />
                </TouchableOpacity>
              </View>

              <View style={styles.weekRow}>
                {WEEKDAYS.map((wd) => (
                  <Text
                    key={wd}
                    style={[styles.weekdayText, { color: colors.mutedForeground }]}
                  >
                    {wd}
                  </Text>
                ))}
              </View>

              <View style={styles.daysGrid}>
                {calendarCells.map((day, idx) => {
                  if (day === null) {
                    return <View key={`empty-${idx}`} style={styles.dayCell} />;
                  }
                  const cellYMD = toYMD(calendarYear, calendarMonth, day);
                  const isSelected = activePickerValue === cellYMD;
                  const isToday = todayYMD === cellYMD;

                  return (
                    <TouchableOpacity
                      key={cellYMD}
                      onPress={() => selectCalendarDay(day)}
                      style={[
                        styles.dayCell,
                        isSelected && { backgroundColor: colors.primary },
                        !isSelected &&
                          isToday && {
                            borderWidth: 1.5,
                            borderColor: colors.primary,
                          },
                      ]}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          {
                            color: isSelected
                              ? "#fff"
                              : isToday
                              ? colors.primary
                              : colors.foreground,
                          },
                        ]}
                      >
                        {day}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.calendarFooter}>
                <TouchableOpacity
                  onPress={() => {
                    const now = new Date();
                    setCalendarYear(now.getFullYear());
                    setCalendarMonth(now.getMonth());
                    if (datePickerTarget) {
                      setForm((prev) => ({
                        ...prev,
                        [datePickerTarget]: toYMD(
                          now.getFullYear(),
                          now.getMonth(),
                          now.getDate()
                        ),
                      }));
                      setDatePickerTarget(null);
                    }
                  }}
                  style={[styles.calFooterBtn, { backgroundColor: colors.secondary }]}
                >
                  <Text style={[styles.calFooterBtnText, { color: colors.foreground }]}>
                    Today
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setDatePickerTarget(null)}
                  style={[
                    styles.calFooterBtn,
                    {
                      backgroundColor: colors.background,
                      borderWidth: 1,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.calFooterBtnText, { color: colors.foreground }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 10,
  },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1 },
  headerTitleText: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { padding: 14 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  emptyTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  emptyText: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 6,
  },
  createBtnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_600SemiBold" },
  policyCard: { borderRadius: 16, padding: 16, gap: 10 },
  policyTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  policyInfo: { flex: 1, gap: 4 },
  policyName: { fontSize: 16, fontFamily: "Inter_700Bold" },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  expiredNote: { fontSize: 12, fontFamily: "Inter_400Regular" },
  policyTopRight: {},
  policyDetails: { flexDirection: "row", alignItems: "center", gap: 10 },
  advanceBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 7,
  },
  advanceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  advanceLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  advanceValue: { fontSize: 13, fontFamily: "Inter_700Bold" },
  remainingValue: { fontSize: 14, fontFamily: "Inter_700Bold" },
  progressWrap: { gap: 4 },
  progressTrack: {
    height: 7,
    borderRadius: 100,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 100,
  },
  progressCaption: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textAlign: "right",
  },
  limitBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  limitBannerText: {
    color: "#ef4444",
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  dateRange: { fontSize: 12, fontFamily: "Inter_500Medium", flex: 1 },
  productCount: { fontSize: 12, fontFamily: "Inter_400Regular" },
  policyActions: { flexDirection: "row", gap: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  actionBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 16,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold", color: "#fff" },
  modalHeaderBtn: {
    minWidth: 56,
    paddingHorizontal: 6,
    paddingVertical: 8,
    justifyContent: "center",
  },
  modalHeaderBtnRight: { alignItems: "flex-end" },
  modalCancelText: { color: "#FFFFFFBB", fontSize: 15, fontFamily: "Inter_500Medium" },
  modalSaveText: { color: "#F9E219", fontSize: 15, fontFamily: "Inter_700Bold" },
  modalContent: { padding: 16, gap: 14, paddingBottom: 40 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },
  formGroup: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 12 },
  formField: { gap: 6 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", letterSpacing: 0.5 },
  helpText: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18 },
  fieldInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  datePickerField: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  datePickerText: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  divider: { height: 1 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  searchBox: {
    width: "100%",
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
  },
  selectAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
  },
  selectAllBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  productOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  productCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  productOptionInfo: { flex: 1 },
  productOptionName: { fontSize: 13, fontFamily: "Inter_500Medium" },
  productOptionCode: { fontSize: 11, fontFamily: "Inter_400Regular" },
  moreText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingVertical: 8,
  },

  // Calendar Date Picker Modal
  calendarOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  calendarCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  calendarTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  calendarTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  calendarMonthNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  calendarMonthLabel: { fontSize: 15, fontFamily: "Inter_700Bold" },
  weekRow: { flexDirection: "row" },
  weekdayText: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCell: {
    width: "14.2857%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  dayText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  calendarFooter: { flexDirection: "row", gap: 10, marginTop: 4 },
  calFooterBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 10,
  },
  calFooterBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  listToolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  listCountLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
});
