import { getCardStyle } from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";
import { parseYMD,
 REPORT_MONTH_NAMES,
 REPORT_WEEKDAYS,
 toYMD } from "@/utils/orderReport";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React,
 { useEffect,
 useMemo,
 useState } from "react";
import { Modal,
 StyleSheet,
 TouchableOpacity,
 View ,
} from "react-native";
import { Text } from "@/components/ScaledText";

interface CalendarPickerModalProps {
  visible: boolean;
  title: string;
  value: string | null;
  allowClear?: boolean;
  clearLabel?: string;
  onSelect: (ymd: string | null) => void;
  onClose: () => void;
}

export function CalendarPickerModal({
  visible,
  title,
  value,
  allowClear = false,
  clearLabel = "Clear (Expiry Not Entered)",
  onSelect,
  onClose,
}: CalendarPickerModalProps) {
  const { colors, isDark } = useTheme();
  const [calendarYear, setCalendarYear] = useState(new Date().getFullYear());
  const [calendarMonth, setCalendarMonth] = useState(new Date().getMonth());

  useEffect(() => {
    if (!visible) return;
    const parsed = value ? parseYMD(value) : null;
    if (parsed) {
      setCalendarYear(parsed.year);
      setCalendarMonth(parsed.month);
    } else {
      const now = new Date();
      setCalendarYear(now.getFullYear());
      setCalendarMonth(now.getMonth());
    }
  }, [visible, value]);

  const changeMonth = (delta: number) => {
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

  const changeYear = (delta: number) => {
    Haptics.selectionAsync();
    setCalendarYear((y) => y + delta);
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

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => {}}
          style={[getCardStyle(isDark, 18), styles.card]}
        >
          <View style={styles.topRow}>
            <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={18} color={colors.mutedForeground} />
            </TouchableOpacity>
          </View>

          <View style={styles.navRow}>
            <TouchableOpacity
              onPress={() => changeYear(-1)}
              style={[styles.navBtn, { backgroundColor: colors.secondary }]}
            >
              <Feather name="chevrons-left" size={16} color={colors.foreground} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => changeMonth(-1)}
              style={[styles.navBtn, { backgroundColor: colors.secondary }]}
            >
              <Feather name="chevron-left" size={16} color={colors.foreground} />
            </TouchableOpacity>
            <Text style={[styles.monthLabel, { color: colors.foreground }]}>
              {REPORT_MONTH_NAMES[calendarMonth]} {calendarYear}
            </Text>
            <TouchableOpacity
              onPress={() => changeMonth(1)}
              style={[styles.navBtn, { backgroundColor: colors.secondary }]}
            >
              <Feather name="chevron-right" size={16} color={colors.foreground} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => changeYear(1)}
              style={[styles.navBtn, { backgroundColor: colors.secondary }]}
            >
              <Feather name="chevrons-right" size={16} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekRow}>
            {REPORT_WEEKDAYS.map((wd) => (
              <Text key={wd} style={[styles.weekCell, { color: colors.mutedForeground }]}>
                {wd}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {calendarCells.map((day, idx) => {
              if (day === null) {
                return <View key={`empty_${idx}`} style={styles.dayCell} />;
              }
              const ymd = toYMD(calendarYear, calendarMonth, day);
              const isSelected = value === ymd;
              return (
                <TouchableOpacity
                  key={ymd}
                  onPress={() => {
                    Haptics.selectionAsync();
                    onSelect(ymd);
                  }}
                  style={[
                    styles.dayCell,
                    isSelected && { backgroundColor: colors.primary, borderRadius: 8 },
                  ]}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.dayText,
                      { color: isSelected ? colors.primaryForeground : colors.foreground },
                    ]}
                  >
                    {day}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {allowClear && (
            <TouchableOpacity
              onPress={() => {
                Haptics.selectionAsync();
                onSelect(null);
              }}
              style={[
                styles.clearBtn,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
              activeOpacity={0.8}
            >
              <Text style={[styles.clearBtnText, { color: colors.foreground }]}>{clearLabel}</Text>
            </TouchableOpacity>
          )}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 16, fontFamily: "Inter_700Bold" },
  closeBtn: { padding: 4 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  monthLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  weekRow: { flexDirection: "row" },
  weekCell: {
    flex: 1,
    textAlign: "center",
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  dayCell: {
    width: "14.2857%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dayText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  clearBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  clearBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
});
