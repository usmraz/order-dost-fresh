import { AdminContactCard } from "@/components/AdminContactCard";
import {
  PrimaryCtaButton,
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { useLicenseInfo } from "@/context/LicenseContext";
import { useTheme } from "@/context/ThemeContext";
import {
  forceRecheck,
  getCachedLicense,
  getDeviceId,
  LicenseStatus,
} from "@/utils/license";
import { formatDateTime, formatShortDate } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const TRIAL_ANCHOR_KEY = "orderdost_trial_anchor_v2";

function formatDateField(ymd?: string, ms?: number): string {
  if (ymd && ymd.trim()) {
    return formatShortDate(ymd.trim()) || ymd.trim();
  }
  if (typeof ms === "number" && Number.isFinite(ms)) {
    return formatShortDate(new Date(ms).toISOString());
  }
  return "—";
}

function getDisplayStatusBadge(status: LicenseStatus | null): {
  label: "ACTIVE" | "TRIAL" | "EXPIRED";
  color: string;
  bg: string;
  border: string;
  icon: "check-circle" | "clock" | "alert-circle";
} {
  if (!status || status.status === "denied") {
    return {
      label: "EXPIRED",
      color: "#DC2626",
      bg: "#FEE2E2",
      border: "rgba(220, 38, 38, 0.35)",
      icon: "alert-circle",
    };
  }
  if (status.type === "active") {
    return {
      label: "ACTIVE",
      color: "#16A34A",
      bg: "#DCFCE7",
      border: "rgba(22, 163, 74, 0.35)",
      icon: "check-circle",
    };
  }
  return {
    label: "TRIAL",
    color: "#C2410C",
    bg: "#FFF1E5",
    border: "rgba(255, 122, 0, 0.38)",
    icon: "clock",
  };
}

function DetailRow({
  label,
  value,
  isDark,
  accentColor,
  isLast = false,
}: {
  label: string;
  value: string;
  isDark: boolean;
  accentColor?: string;
  isLast?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.detailRow,
        !isLast && { borderBottomWidth: 1, borderBottomColor: colors.divider },
      ]}
    >
      <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
      <Text
        selectable
        style={[
          styles.detailValue,
          { color: accentColor ?? (isDark ? "#FFFFFF" : "#141B2D") },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export default function ActivationStatusScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const {
    deviceId: ctxDeviceId,
    licenseStatus: ctxStatus,
    checkAgain: ctxCheckAgain,
  } = useLicenseInfo();

  const [fallbackDeviceId, setFallbackDeviceId] = useState("");
  const [fallbackStatus, setFallbackStatus] = useState<LicenseStatus | null>(null);
  const [anchorFirstLaunchMs, setAnchorFirstLaunchMs] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState("");

  const deviceId = ctxDeviceId || fallbackDeviceId;
  const licenseStatus = ctxStatus ?? fallbackStatus;

  useEffect(() => {
    let mounted = true;
    async function loadReadOnlyInfo() {
      try {
        const [id, cached, rawAnchor] = await Promise.all([
          ctxDeviceId ? Promise.resolve(ctxDeviceId) : getDeviceId(),
          ctxStatus ? Promise.resolve(ctxStatus) : getCachedLicense(),
          AsyncStorage.getItem(TRIAL_ANCHOR_KEY).catch(() => null),
        ]);
        if (!mounted) return;
        if (!ctxDeviceId && id) setFallbackDeviceId(id);
        if (!ctxStatus && cached) setFallbackStatus(cached);
        if (rawAnchor) {
          try {
            const parsed = JSON.parse(rawAnchor);
            if (typeof parsed?.firstLaunchAtMs === "number") {
              setAnchorFirstLaunchMs(parsed.firstLaunchAtMs);
            }
          } catch {}
        }
      } catch {}
    }
    loadReadOnlyInfo();
    return () => {
      mounted = false;
    };
  }, [ctxDeviceId, ctxStatus]);

  const statusMeta = getDisplayStatusBadge(licenseStatus);
  const statusColor = isDark
    ? statusMeta.label === "ACTIVE"
      ? "#10B981"
      : statusMeta.label === "TRIAL"
        ? "#FFB800"
        : "#F87171"
    : statusMeta.color;
  const statusBg = isDark
    ? statusMeta.label === "ACTIVE"
      ? "#0D2B26"
      : statusMeta.label === "TRIAL"
        ? "#2B2110"
        : "#2C1418"
    : statusMeta.bg;

  const handleCopyDeviceId = async () => {
    if (!deviceId) return;
    Haptics.selectionAsync();
    await Clipboard.setStringAsync(deviceId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleCheckAgain = async () => {
    if (checking) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setChecking(true);
    setCheckFeedback("");
    try {
      const nextStatus = ctxCheckAgain ? await ctxCheckAgain() : await forceRecheck();
      if (nextStatus && !ctxStatus) {
        setFallbackStatus(nextStatus);
      }
      if (nextStatus?.errorDetail) {
        setCheckFeedback(nextStatus.errorDetail);
      } else if (nextStatus) {
        setCheckFeedback("License status updated.");
      } else {
        setCheckFeedback("Check already in progress. Please wait.");
      }
    } catch {
      setCheckFeedback("Could not check license status.");
    } finally {
      setChecking(false);
    }
  };

  const firstLaunchDisplay = licenseStatus?.activatedDate
    ? formatDateField(licenseStatus.activatedDate)
    : anchorFirstLaunchMs !== null
      ? formatDateField(undefined, anchorFirstLaunchMs)
      : "—";

  const lastVerifiedDisplay =
    typeof licenseStatus?.verifiedAtMs === "number"
      ? formatDateTime(new Date(licenseStatus.verifiedAtMs).toISOString())
      : "Not verified online yet";

  const expiresDisplay =
    licenseStatus?.expiryDate || typeof licenseStatus?.expiresAtMs === "number"
      ? formatDateField(licenseStatus.expiryDate, licenseStatus.expiresAtMs)
      : "—";

  const offlineGraceDisplay =
    licenseStatus?.inOfflineGrace && typeof licenseStatus.graceDaysLeft === "number"
      ? `${licenseStatus.graceDaysLeft} day${licenseStatus.graceDaysLeft === 1 ? "" : "s"} remaining`
      : typeof licenseStatus?.graceDaysLeft === "number" && licenseStatus.type === "active"
        ? `${licenseStatus.graceDaysLeft} day${licenseStatus.graceDaysLeft === 1 ? "" : "s"} offline grace window`
        : licenseStatus?.code === "grace_exhausted"
          ? "0 days remaining (Expired)"
          : null;

  const reasonDisplay =
    licenseStatus?.reason && licenseStatus.reason.trim().length > 0
      ? licenseStatus.reason
      : "—";

  const licenseTypeDisplay = licenseStatus?.type ?? "—";
  const tileBg = isDark ? "#252D3F" : "#FFFFFF";
  const tileBorder = isDark ? "rgba(255,255,255,0.14)" : "#E6D7C3";

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Activation & Status"
        subtitle="License details & admin support"
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Status Summary Card */}
        <View style={[getCardStyle(isDark, 18), styles.card]}>
          <View style={styles.statusHeaderRow}>
            <SectionHeader>LICENSE STATUS</SectionHeader>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: statusBg, borderColor: statusMeta.border },
              ]}
            >
              <Feather name={statusMeta.icon} size={13} color={statusColor} />
              <Text style={[styles.statusBadgeText, { color: statusColor }]} numberOfLines={1}>
                {statusMeta.label}
              </Text>
            </View>
          </View>

          {licenseStatus?.type === "trial" && typeof licenseStatus.daysLeft === "number" ? (
            <Text style={[styles.daysHeadline, { color: colors.titleText }]}>
              {licenseStatus.daysLeft} day{licenseStatus.daysLeft === 1 ? "" : "s"} left in trial
            </Text>
          ) : null}

          <View
            style={[
              styles.detailsBox,
              { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
            ]}
          >
            <DetailRow label="Status" value={statusMeta.label} isDark={isDark} accentColor={statusColor} />
            <DetailRow label="License Type" value={licenseTypeDisplay} isDark={isDark} />
            <DetailRow label="Reason" value={reasonDisplay} isDark={isDark} />
            <DetailRow label="First Launch" value={firstLaunchDisplay} isDark={isDark} />
            <DetailRow label="Last Verified Online" value={lastVerifiedDisplay} isDark={isDark} />
            {offlineGraceDisplay !== null ? (
              <DetailRow
                label="Offline Grace"
                value={offlineGraceDisplay}
                isDark={isDark}
                accentColor={isDark ? "#FFB800" : "#C2410C"}
              />
            ) : null}
            <DetailRow
              label="Expires"
              value={expiresDisplay}
              isDark={isDark}
              isLast
            />
          </View>

          {/* Device ID Card Block */}
          <View
            style={[
              styles.deviceBox,
              { backgroundColor: colors.surfaceInner, borderColor: colors.divider },
            ]}
          >
            <Text style={[styles.deviceLabel, { color: colors.mutedForeground }]}>
              DEVICE ID
            </Text>
            <Text selectable style={[styles.deviceValue, { color: colors.titleText }]}>
              {deviceId || "Loading..."}
            </Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionsWrap}>
            <PrimaryCtaButton
              label={checking ? "Checking License..." : "Check Again"}
              iconName={checking ? undefined : "refresh"}
              disabled={checking}
              height={52}
              onPress={handleCheckAgain}
            />
            {checking ? (
              <View style={styles.checkingIndicatorRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.feedbackText, { color: colors.mutedForeground }]}>
                  Verifying with license server...
                </Text>
              </View>
            ) : checkFeedback ? (
              <Text style={[styles.feedbackText, { color: colors.mutedForeground }]}>
                {checkFeedback}
              </Text>
            ) : null}

            <Pressable
              onPress={handleCopyDeviceId}
              disabled={!deviceId}
              accessibilityRole="button"
              accessibilityLabel="Copy Device ID"
              style={({ pressed }) => [
                styles.secondaryActionBtn,
                {
                  backgroundColor: tileBg,
                  borderColor: tileBorder,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Feather
                name={copiedId ? "check" : "copy"}
                size={16}
                color={
                  copiedId
                    ? isDark
                      ? "#10B981"
                      : "#16A34A"
                    : colors.titleText
                }
              />
              <Text
                style={[
                  styles.secondaryActionText,
                  {
                    color: copiedId
                      ? isDark
                        ? "#10B981"
                        : "#16A34A"
                      : colors.titleText,
                  },
                ]}
              >
                {copiedId ? "Device ID Copied!" : "Copy Device ID"}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Admin Contact Card */}
        <AdminContactCard deviceId={deviceId} isDark={isDark} />
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 14,
    gap: 14,
  },
  card: {
    gap: 12,
  },
  statusHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.4,
  },
  daysHeadline: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  detailsBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingVertical: 10,
    gap: 12,
  },
  detailLabel: {
    fontSize: 12.5,
    fontFamily: "Inter_600SemiBold",
    flexShrink: 0,
  },
  detailValue: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
    textAlign: "right",
    flex: 1,
    fontVariant: ["tabular-nums"],
  },
  deviceBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  deviceLabel: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
  },
  deviceValue: {
    fontSize: 13.5,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
  actionsWrap: {
    gap: 10,
  },
  checkingIndicatorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  feedbackText: {
    fontSize: 12.5,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
  },
  secondaryActionBtn: {
    height: 46,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  secondaryActionText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
});
