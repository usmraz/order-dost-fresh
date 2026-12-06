import { ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { Text } from "@/components/ScaledText";
import { SortToggleButton } from "@/components/SortToggleButton";
import { getCardStyle } from "@/constants/colors";
import { useActivityLog } from "@/context/ActivityLogContext";
import { useTheme } from "@/context/ThemeContext";
import { ActivityLogEntry } from "@/utils/activityLog";
import { confirmAction } from "@/utils/confirm";
import { formatDateTime } from "@/utils/orderReport";
import { sortByDate, useSortOrder } from "@/utils/sortPreferences";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useMemo } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function ActivityLogScreen() {
  const { colors, isDark } = useTheme();
  const { logs, revertLogEntry } = useActivityLog();
  const insets = useSafeAreaInsets();
  const [sortOrder, toggleSortOrder] = useSortOrder("activity_log", "desc");

  const sortedLogs = useMemo(
    () => sortByDate(logs, (entry) => entry.timestamp, sortOrder),
    [logs, sortOrder]
  );

  const handleRevertPress = (entry: ActivityLogEntry) => {
    if (entry.revertedAt || entry.revertPayload.kind === "none") return;
    Haptics.selectionAsync();
    confirmAction(
      "Revert Action",
      `Revert "${entry.action}" for ${entry.targetLabel}${
        entry.amountText && entry.amountText !== "—" ? ` (${entry.amountText})` : ""
      } back to "${entry.previousValue}"?`,
      () => {
        revertLogEntry(entry.id);
      },
      "Yes, Revert"
    );
  };

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Activity Log"
        subtitle={`${logs.length} ${logs.length === 1 ? "entry" : "entries"} saved`}
        showBack
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.toolbarRow}>
          <Text style={[styles.countHint, { color: colors.mutedForeground }]}>
            Permanent history · Tap Revert to restore previous value
          </Text>
          <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
        </View>

        {sortedLogs.length === 0 ? (
          <View style={[getCardStyle(isDark, 24), styles.emptyCard]}>
            <Feather name="activity" size={38} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.titleText }]}>
              No Activity Recorded Yet
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground }]}>
              Payments, deliveries, order changes, and stock updates are permanently logged here with 1-tap Revert.
            </Text>
          </View>
        ) : (
          sortedLogs.map((entry) => {
            const isRevertedEntry = entry.action === "Reverted";
            const alreadyReverted = Boolean(entry.revertedAt);
            const canRevert =
              !alreadyReverted && entry.revertPayload.kind !== "none";

            const badgeBg = isRevertedEntry
              ? `${colors.info}20`
              : alreadyReverted
                ? colors.surfaceInner
                : isDark
                  ? "#2B384E"
                  : colors.pillBg;
            const badgeText = isRevertedEntry
              ? colors.info
              : alreadyReverted
                ? colors.mutedForeground
                : isDark
                  ? "#FFB800"
                  : colors.pillText;

            return (
              <View
                key={entry.id}
                style={[
                  getCardStyle(isDark, 16),
                  styles.entryCard,
                  alreadyReverted && { opacity: 0.78 },
                ]}
              >
                <View style={styles.topRow}>
                  <View style={[styles.actionBadge, { backgroundColor: badgeBg }]}>
                    <Text style={[styles.actionBadgeText, { color: badgeText }]}>
                      {entry.action}
                    </Text>
                  </View>
                  <Text style={[styles.timestampText, { color: colors.mutedForeground }]}>
                    {formatDateTime(entry.timestamp)}
                  </Text>
                </View>

                <View style={styles.targetRow}>
                  <Text style={[styles.targetText, { color: colors.titleText }]}>
                    {entry.targetLabel}
                  </Text>
                  {entry.amountText && entry.amountText !== "—" && (
                    <Text style={[styles.amountText, { color: colors.primaryText }]}>
                      {entry.amountText}
                    </Text>
                  )}
                </View>

                <View
                  style={[
                    styles.changeBox,
                    {
                      backgroundColor: colors.surfaceInner,
                      borderColor: colors.divider,
                    },
                  ]}
                >
                  <Text style={[styles.changeLabel, { color: colors.mutedForeground }]}>
                    Previous → New:
                  </Text>
                  <Text style={[styles.changeValues, { color: colors.foreground }]}>
                    {entry.previousValue} → {entry.newValue}
                  </Text>
                </View>

                <View style={styles.footerRow}>
                  {alreadyReverted ? (
                    <View
                      style={[
                        styles.revertedPill,
                        { backgroundColor: `${colors.success}18` },
                      ]}
                    >
                      <Feather name="check" size={12} color={colors.success} />
                      <Text style={[styles.revertedPillText, { color: colors.success }]}>
                        Reverted on {formatDateTime(entry.revertedAt!)}
                      </Text>
                    </View>
                  ) : isRevertedEntry ? (
                    <Text style={[styles.auditNote, { color: colors.mutedForeground }]}>
                      Revert event logged permanently
                    </Text>
                  ) : canRevert ? (
                    <Pressable
                      onPress={() => handleRevertPress(entry)}
                      style={({ pressed }) => [
                        styles.revertBtn,
                        {
                          backgroundColor: isDark ? "#2B384E" : colors.pillBg,
                          borderColor: isDark
                            ? "rgba(255, 184, 0, 0.35)"
                            : colors.border,
                          transform: [{ scale: pressed ? 0.98 : 1 }],
                        },
                      ]}
                    >
                      <Feather
                        name="rotate-ccw"
                        size={13}
                        color={isDark ? "#FFB800" : colors.pillText}
                      />
                      <Text
                        style={[
                          styles.revertBtnText,
                          { color: isDark ? "#FFB800" : colors.pillText },
                        ]}
                      >
                        Revert
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: 14, gap: 12 },
  toolbarRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  countHint: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  emptyCard: {
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  emptySub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 19,
  },
  entryCard: { gap: 10 },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionBadge: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  actionBadgeText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  timestampText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
  },
  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  targetText: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  amountText: {
    fontSize: 13.5,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
  },
  changeBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  changeLabel: {
    fontSize: 10.5,
    fontFamily: "Inter_600SemiBold",
  },
  changeValues: {
    fontSize: 12.5,
    fontFamily: "Inter_600SemiBold",
    lineHeight: 18,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  revertedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  revertedPillText: {
    fontSize: 11.5,
    fontFamily: "Inter_600SemiBold",
  },
  auditNote: {
    fontSize: 11.5,
    fontFamily: "Inter_500Medium",
  },
  revertBtn: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  revertBtnText: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
});
