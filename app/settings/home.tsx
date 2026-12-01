import {
 useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  getDefaultHomeSectionPreferences,
  HOME_SECTION_MAP,
  HOME_SECTIONS,
  HomeSectionId,
  HomeSectionPreferences,
  isHomeSectionPreferencesDefault,
  loadHomeSectionPreferences,
  moveHomeSectionStep,
  reorderHomeSectionToIndex,
  resetHomeSectionPreferences,
  saveHomeSectionPreferences,
} from "@/utils/homeSections";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React,
 { useCallback,
 useEffect,
 useMemo,
 useRef,
 useState } from "react";
import {
  Animated,
  PanResponder,
  PanResponderInstance,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface RowLayout {
  y: number;
  height: number;
}

interface ActiveDragState {
  active: boolean;
  fromIndex: number;
  hoverIndex: number;
  currentDy: number;
  draggedHeight: number;
  longPressTimer: ReturnType<typeof setTimeout> | null;
}

export default function HomeScreenSettings() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 8;

  const [preferences, setPreferences] = useState<HomeSectionPreferences>(
    getDefaultHomeSectionPreferences
  );
  const [loaded, setLoaded] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const preferencesRef = useRef<HomeSectionPreferences>(preferences);
  preferencesRef.current = preferences;

  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;

  const rowLayoutsRef = useRef<Record<number, RowLayout>>({});
  const dragRef = useRef<ActiveDragState | null>(null);
  const rowAnimYRef = useRef<Animated.Value[]>(
    HOME_SECTIONS.map(() => new Animated.Value(0))
  );

  useEffect(() => {
    let active = true;
    loadHomeSectionPreferences().then((saved) => {
      if (active) {
        setPreferences(saved);
        setLoaded(true);
      }
    });
    return () => {
      active = false;
      if (dragRef.current?.longPressTimer) {
        clearTimeout(dragRef.current.longPressTimer);
      }
    };
  }, []);

  const commitPreferences = useCallback((next: HomeSectionPreferences) => {
    setPreferences(next);
    saveHomeSectionPreferences(next);
  }, []);

  const handleToggle = useCallback(
    (id: HomeSectionId, value: boolean) => {
      Haptics.selectionAsync();
      const prev = preferencesRef.current;
      const next: HomeSectionPreferences = {
        order: prev.order,
        visibility: { ...prev.visibility, [id]: value },
        hasCustomOrder: prev.hasCustomOrder,
      };
      commitPreferences(next);
    },
    [commitPreferences]
  );

  const handleMoveStep = useCallback(
    (id: HomeSectionId, direction: "up" | "down") => {
      const prev = preferencesRef.current;
      const nextOrder = moveHomeSectionStep(prev.order, id, direction);
      if (
        nextOrder.every((sectionId, idx) => sectionId === prev.order[idx])
      ) {
        return;
      }
      Haptics.selectionAsync();
      commitPreferences({
        order: nextOrder,
        visibility: prev.visibility,
        hasCustomOrder: true,
      });
    },
    [commitPreferences]
  );

  const handleResetToDefault = useCallback(() => {
    confirmAction(
      "Reset to Default",
      "Reset order and turn all sections ON?",
      async () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const defaults = await resetHomeSectionPreferences();
        setPreferences(defaults);
      },
      "Reset"
    );
  }, []);

  const resetAllRowAnimations = useCallback(() => {
    for (const animVal of rowAnimYRef.current) {
      animVal.stopAnimation();
      animVal.setValue(0);
    }
  }, []);

  const updateSiblingShifts = useCallback(
    (fromIdx: number, hoverIdx: number, draggedHeight: number) => {
      const count = preferencesRef.current.order.length;
      for (let j = 0; j < count; j++) {
        if (j === fromIdx) continue;
        let targetY = 0;
        if (fromIdx < hoverIdx && j > fromIdx && j <= hoverIdx) {
          targetY = -draggedHeight;
        } else if (fromIdx > hoverIdx && j >= hoverIdx && j < fromIdx) {
          targetY = draggedHeight;
        }
        Animated.timing(rowAnimYRef.current[j], {
          toValue: targetY,
          duration: 130,
          useNativeDriver: true,
        }).start();
      }
    },
    []
  );

  const findTargetHoverIndex = useCallback(
    (fromIdx: number, dy: number): number => {
      const count = preferencesRef.current.order.length;
      const fromLayout = rowLayoutsRef.current[fromIdx];
      if (!fromLayout) return fromIdx;

      const dragCenterY = fromLayout.y + fromLayout.height / 2 + dy;
      let bestIndex = fromIdx;
      let smallestDistance = Number.POSITIVE_INFINITY;

      for (let j = 0; j < count; j++) {
        const layout = rowLayoutsRef.current[j];
        if (!layout) continue;
        const centerY = layout.y + layout.height / 2;
        const distance = Math.abs(dragCenterY - centerY);
        if (distance < smallestDistance) {
          smallestDistance = distance;
          bestIndex = j;
        }
      }
      return bestIndex;
    },
    []
  );

  const activateDrag = useCallback(() => {
    const state = dragRef.current;
    if (!state || state.active) return;
    state.active = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDraggingIndex(state.fromIndex);
    rowAnimYRef.current[state.fromIndex]?.setValue(state.currentDy);
  }, []);

  const finishDrag = useCallback(() => {
    const state = dragRef.current;
    if (!state) return;
    if (state.longPressTimer) {
      clearTimeout(state.longPressTimer);
    }
    const { active, fromIndex, hoverIndex } = state;
    dragRef.current = null;
    setDraggingIndex(null);
    resetAllRowAnimations();

    if (active && fromIndex !== hoverIndex) {
      const prev = preferencesRef.current;
      const nextOrder = reorderHomeSectionToIndex(
        prev.order,
        fromIndex,
        hoverIndex
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      commitPreferences({
        order: nextOrder,
        visibility: prev.visibility,
        hasCustomOrder: true,
      });
    }
  }, [commitPreferences, resetAllRowAnimations]);

  const handleResponders = useMemo<PanResponderInstance[]>(() => {
    return HOME_SECTIONS.map((_, slotIndex) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => loadedRef.current,
        onStartShouldSetPanResponderCapture: () => loadedRef.current,
        onMoveShouldSetPanResponder: () => loadedRef.current,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          if (!loadedRef.current) return;
          if (dragRef.current?.longPressTimer) {
            clearTimeout(dragRef.current.longPressTimer);
          }
          resetAllRowAnimations();
          const rowHeight = rowLayoutsRef.current[slotIndex]?.height ?? 68;
          const timer = setTimeout(() => {
            activateDrag();
          }, 140);
          dragRef.current = {
            active: false,
            fromIndex: slotIndex,
            hoverIndex: slotIndex,
            currentDy: 0,
            draggedHeight: rowHeight,
            longPressTimer: timer,
          };
        },
        onPanResponderMove: (_, gestureState) => {
          const state = dragRef.current;
          if (!state) return;
          state.currentDy = gestureState.dy;

          if (!state.active) {
            if (Math.abs(gestureState.dy) >= 4) {
              if (state.longPressTimer) {
                clearTimeout(state.longPressTimer);
                state.longPressTimer = null;
              }
              activateDrag();
            } else {
              return;
            }
          }

          rowAnimYRef.current[state.fromIndex]?.setValue(gestureState.dy);

          const nextHover = findTargetHoverIndex(
            state.fromIndex,
            gestureState.dy
          );
          if (nextHover !== state.hoverIndex) {
            state.hoverIndex = nextHover;
            Haptics.selectionAsync();
            updateSiblingShifts(
              state.fromIndex,
              nextHover,
              state.draggedHeight
            );
          }
        },
        onPanResponderRelease: () => {
          finishDrag();
        },
        onPanResponderTerminate: () => {
          finishDrag();
        },
      })
    );
  }, [
    activateDrag,
    findTargetHoverIndex,
    finishDrag,
    resetAllRowAnimations,
    updateSiblingShifts,
  ]);

  const enabledCount = preferences.order.filter(
    (id) => preferences.visibility[id]
  ).length;
  const isDefault = isHomeSectionPreferencesDefault(preferences);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: colors.headerBg, paddingTop: headerTopPad },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Text style={styles.headerTitleText}>Home Screen Settings</Text>
          <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
            {enabledCount} of {HOME_SECTIONS.length} sections visible · Drag or use arrows
          </Text>
        </View>
      </View>

      <ScrollView
        scrollEnabled={draggingIndex === null}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.cardHeader}>
            <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
              HOME SECTIONS ({preferences.order.length})
            </Text>
            <View
              style={[
                styles.countBadge,
                { backgroundColor: `${colors.primaryText}20` },
              ]}
            >
              <Text style={[styles.countBadgeText, { color: colors.primaryText }]}>
                {enabledCount}/{HOME_SECTIONS.length} ON
              </Text>
            </View>
          </View>

          <View style={styles.rowsContainer}>
            {preferences.order.map((sectionId, index) => {
              const section = HOME_SECTION_MAP[sectionId];
              const isEnabled = preferences.visibility[sectionId];
              const isFirst = index === 0;
              const isLast = index === preferences.order.length - 1;
              const isDragged = draggingIndex === index;
              const draggedBg = isDark ? "#331D38" : "#F5EAF7";

              return (
                <Animated.View
                  key={section.id}
                  onLayout={(e) => {
                    rowLayoutsRef.current[index] = {
                      y: e.nativeEvent.layout.y,
                      height: e.nativeEvent.layout.height,
                    };
                  }}
                  style={[
                    styles.row,
                    !isDragged && !isLast && {
                      borderBottomWidth: 1,
                      borderBottomColor: colors.border,
                    },
                    !isEnabled && !isDragged && {
                      backgroundColor: isDark ? "#FFFFFF08" : "#00000005",
                    },
                    isDragged && [
                      styles.rowDragging,
                      {
                        backgroundColor: draggedBg,
                        borderColor: "#7A2B83",
                      },
                    ],
                    {
                      transform: [
                        {
                          translateY:
                            rowAnimYRef.current[index] ??
                            new Animated.Value(0),
                        },
                      ],
                    },
                  ]}
                >
                  {/* Left Drag Handle (≡) */}
                  <View
                    {...handleResponders[index].panHandlers}
                    style={styles.dragHandle}
                    accessibilityLabel={`Drag to reorder ${section.label}`}
                  >
                    <Feather name="menu" size={19} color="#888888" />
                  </View>

                  {/* Section Name + Description (greyed out when OFF) */}
                  <View style={[styles.rowText, !isEnabled && styles.rowTextMuted]}>
                    <View style={styles.rowTitleLine}>
                      <Text
                        style={[
                          styles.rowLabel,
                          {
                            color: isEnabled
                              ? colors.foreground
                              : colors.mutedForeground,
                          },
                        ]}
                      >
                        {index + 1}. {section.label}
                      </Text>
                      {!isEnabled && (
                        <View
                          style={[
                            styles.offBadge,
                            { backgroundColor: `${colors.mutedForeground}22` },
                          ]}
                        >
                          <Text
                            style={[
                              styles.offBadgeText,
                              { color: colors.mutedForeground },
                            ]}
                          >
                            OFF
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text
                      style={[
                        styles.rowDesc,
                        { color: colors.mutedForeground },
                      ]}
                      numberOfLines={2}
                    >
                      {section.description}
                    </Text>
                  </View>

                  {/* Right Side: Up / Down Arrows + ON/OFF Switch */}
                  <View style={styles.controlsWrap}>
                    <TouchableOpacity
                      onPress={() => handleMoveStep(section.id, "up")}
                      disabled={!loaded || isFirst || draggingIndex !== null}
                      activeOpacity={0.7}
                      accessibilityLabel={`Move ${section.label} up`}
                      style={[
                        styles.arrowBtn,
                        {
                          borderColor: isFirst ? colors.border : `${colors.primaryText}50`,
                          backgroundColor: isFirst
                            ? "transparent"
                            : `${colors.primaryText}1A`,
                          opacity: isFirst ? 0.38 : 1,
                        },
                      ]}
                    >
                      <Feather
                        name="chevron-up"
                        size={18}
                        color={isFirst ? colors.mutedForeground : colors.primaryText}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => handleMoveStep(section.id, "down")}
                      disabled={!loaded || isLast || draggingIndex !== null}
                      activeOpacity={0.7}
                      accessibilityLabel={`Move ${section.label} down`}
                      style={[
                        styles.arrowBtn,
                        {
                          borderColor: isLast ? colors.border : `${colors.primaryText}50`,
                          backgroundColor: isLast
                            ? "transparent"
                            : `${colors.primaryText}1A`,
                          opacity: isLast ? 0.38 : 1,
                        },
                      ]}
                    >
                      <Feather
                        name="chevron-down"
                        size={18}
                        color={isLast ? colors.mutedForeground : colors.primaryText}
                      />
                    </TouchableOpacity>

                    <Switch
                      value={isEnabled}
                      disabled={!loaded || draggingIndex !== null}
                      onValueChange={(val) => handleToggle(section.id, val)}
                      trackColor={{ false: colors.border, true: "#4f7942" }}
                      thumbColor={isEnabled ? "#F9E219" : "#f4f3f4"}
                    />
                  </View>
                </Animated.View>
              );
            })}
          </View>
        </View>

        <TouchableOpacity
          onPress={handleResetToDefault}
          disabled={!loaded || isDefault}
          activeOpacity={0.8}
          style={[
            styles.resetBtn,
            {
              backgroundColor: isDefault ? colors.secondary : colors.primary,
              borderColor: isDefault ? colors.border : colors.primary,
              opacity: !loaded || isDefault ? 0.65 : 1,
            },
          ]}
        >
          <Feather
            name="rotate-ccw"
            size={16}
            color={isDefault ? colors.mutedForeground : "#fff"}
          />
          <Text
            style={[
              styles.resetBtnText,
              { color: isDefault ? colors.mutedForeground : "#fff" },
            ]}
          >
            Reset to Default
          </Text>
        </TouchableOpacity>

        <View
          style={[
            styles.noteCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Feather name="info" size={16} color={colors.mutedForeground} />
          <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
            Long-press and drag the ≡ handle or tap Up / Down arrows to reorder
            Home sections. Hidden sections stay greyed out in their saved
            positions and return there when turned back ON.
          </Text>
        </View>
      </ScrollView>
    </View>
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
  headerTitleText: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  scroll: { padding: 14, gap: 12 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 10,
    gap: 4,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  countBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  rowsContainer: {
    position: "relative",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 4,
    gap: 8,
    borderRadius: 10,
  },
  rowDragging: {
    borderWidth: 2,
    borderRadius: 12,
    zIndex: 100,
    shadowColor: "#7A2B83",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  dragHandle: {
    minWidth: 32,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: { flex: 1, gap: 2 },
  rowTextMuted: { opacity: 0.55 },
  rowTitleLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  rowLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  offBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  offBadgeText: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
  },
  rowDesc: { fontSize: 11, fontFamily: "Inter_400Regular", lineHeight: 15 },
  controlsWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  arrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
  },
  resetBtnText: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  noteCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    lineHeight: 18,
  },
});
