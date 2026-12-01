import {
 useTheme } from "@/context/ThemeContext";
import { REPORT_MONTH_NAMES } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { StyleSheet,
 TouchableOpacity,
 View ,
} from "react-native";
import { Text } from "@/components/ScaledText";

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

interface MonthYearFilterCardProps {
  selectedMonth: number;
  selectedYear: number;
  onSelectMonth: (monthIndex: number) => void;
  onSelectYear: (year: number) => void;
}

export function MonthYearFilterCard({
  selectedMonth,
  selectedYear,
  onSelectMonth,
  onSelectYear,
}: MonthYearFilterCardProps) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {/* Year Selector */}
      <View style={styles.yearHeaderRow}>
        <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>YEAR</Text>
        <View style={styles.yearStepper}>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              onSelectYear(selectedYear - 1);
            }}
            style={[styles.yearBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            activeOpacity={0.75}
          >
            <Feather name="chevron-left" size={16} color={colors.primary} />
          </TouchableOpacity>
          <Text style={[styles.yearValue, { color: colors.foreground }]}>{selectedYear}</Text>
          <TouchableOpacity
            onPress={() => {
              Haptics.selectionAsync();
              onSelectYear(selectedYear + 1);
            }}
            style={[styles.yearBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            activeOpacity={0.75}
          >
            <Feather name="chevron-right" size={16} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Month Grid (12 months) */}
      <Text style={[styles.filterLabel, { color: colors.mutedForeground }]}>
        MONTH · {REPORT_MONTH_NAMES[selectedMonth].toUpperCase()}
      </Text>
      <View style={styles.monthGrid}>
        {SHORT_MONTHS.map((label, idx) => {
          const isSelected = idx === selectedMonth;
          return (
            <TouchableOpacity
              key={label}
              onPress={() => {
                Haptics.selectionAsync();
                onSelectMonth(idx);
              }}
              style={[
                styles.monthPill,
                {
                  backgroundColor: isSelected ? "#7A2B83" : colors.secondary,
                  borderColor: isSelected ? "#7A2B83" : colors.border,
                },
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.monthPillText,
                  { color: isSelected ? "#FFFFFF" : colors.foreground },
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  yearHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterLabel: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
  },
  yearStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  yearBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  yearValue: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    minWidth: 46,
    textAlign: "center",
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  monthPill: {
    width: "15%",
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
  },
  monthPillText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
});
