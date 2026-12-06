const colors = {
  light: {
    text: "#2D163E",
    tint: "#4A1D6E",

    background: "#FAF5EB",
    backgroundEnd: "#F5EDE0",
    foreground: "#2D163E",
    titleText: "#2D163E",

    card: "#FFFDF8",
    cardForeground: "#2D163E",
    cardBorder: "#E6DDD0",
    cardBorderWidth: 1,

    primary: "#4A1D6E",
    primaryGradientEnd: "#652B94",
    primaryGlow: "#4A1D6E",
    primaryCtaStart: "#4A1D6E",
    primaryCtaEnd: "#652B94",
    primaryCtaText: "#FFFFFF",
    primaryForeground: "#FFFFFF",
    primaryText: "#4A1D6E",

    secondary: "#F2EAE0",
    secondaryForeground: "#4A1D6E",

    muted: "#F3ECE0",
    mutedForeground: "#6B5878",

    accent: "#F5B700",
    accentForeground: "#2D163E",

    destructive: "#DC2626",
    destructiveForeground: "#FFFFFF",
    destructiveTintBg: "#FEE2E2",

    info: "#4A1D6E",
    infoForeground: "#FFFFFF",

    border: "#E0D5C5",
    divider: "#EAE1D3",
    input: "#C5B6A2",
    inputBg: "#FFFFFF",

    headerBg: "#FAF5EB",
    headerBorder: "#EAE1D3",
    headerText: "#2D163E",

    tabBarBg: "#FFFDF8",
    tabBarBorder: "#E6DDD0",
    tabActivePill: "#FCEEB5",
    tabActive: "#4A1D6E",
    tabInactive: "#6B5878",

    success: "#15803D",
    successForeground: "#FFFFFF",
    successText: "#15803D",
    successTintBg: "#DCFCE7",

    warning: "#B45309",
    warningForeground: "#2D163E",
    warningTintBg: "#FEF3C7",
    amberText: "#B45309",

    categoryBadgeBg: "#EFE4F7",
    categoryBadgeText: "#4A1D6E",

    surface: "#FFFDF8",
    surfaceElevated: "#FFFDF8",
    surfaceInner: "#F3ECE0",

    tileBg: "#FFFDF8",
    tileBorder: "#E6DDD0",
    tileIcon: "#4A1D6E",
    sectionHeading: "#4A1D6E",
    pillBg: "#F2EAE0",
    pillText: "#4A1D6E",
    heroAccent: "#4A1D6E",
    heroTintBg: "#EFE4F7",
    clockBadgeBg: "#F5C928",
    clockBadgeIcon: "#281A30",
  },

  dark: {
    text: "#E2E8F0",
    tint: "#64C8E8",

    background: "#101522",
    backgroundEnd: "#161D2E",
    foreground: "#E2E8F0",
    titleText: "#FFFFFF",

    card: "#212838",
    cardForeground: "#FFFFFF",
    cardBorder: "rgba(255,255,255,0.1)",
    cardBorderWidth: 1,

    primary: "#2554F5",
    primaryGradientEnd: "#5D44F8",
    primaryGlow: "#3B5BFF",
    primaryCtaStart: "#FF7A00",
    primaryCtaEnd: "#FFB800",
    primaryCtaText: "#0B1120",
    primaryForeground: "#FFFFFF",
    primaryText: "#38BDF8",

    secondary: "#2B384E",
    secondaryForeground: "#38BDF8",

    muted: "#181F2E",
    mutedForeground: "#94A3B8",

    accent: "#FFB800",
    accentForeground: "#0B1120",

    destructive: "#F0625D",
    destructiveForeground: "#FFFFFF",
    destructiveTintBg: "#2C1418",

    info: "#29B6F6",
    infoForeground: "#FFFFFF",

    border: "rgba(255,255,255,0.12)",
    divider: "rgba(255,255,255,0.08)",
    input: "rgba(255,255,255,0.22)",
    inputBg: "#181F2E",

    headerBg: "#101522",
    headerBorder: "rgba(255,255,255,0.08)",
    headerText: "#FFFFFF",

    tabBarBg: "#141B2D",
    tabBarBorder: "rgba(255,255,255,0.12)",
    tabActivePill: "rgba(255,184,0,0.16)",
    tabActive: "#FFB800",
    tabInactive: "#94A3B8",

    success: "#10B981",
    successForeground: "#FFFFFF",
    successText: "#10B981",
    successTintBg: "#0D2B26",

    warning: "#F59E0B",
    warningForeground: "#0B1120",
    warningTintBg: "#2B2110",
    amberText: "#FFB800",

    categoryBadgeBg: "#2B384E",
    categoryBadgeText: "#38BDF8",

    surface: "#212838",
    surfaceElevated: "#252D3F",
    surfaceInner: "#181F2E",

    tileBg: "#252D3F",
    tileBorder: "rgba(255,255,255,0.14)",
    tileIcon: "#FFFFFF",
    sectionHeading: "#64C8E8",
    pillBg: "#2B384E",
    pillText: "#38BDF8",
    heroAccent: "#10B981",
    heroTintBg: "#0D2B26",
    clockBadgeBg: "rgba(0,184,255,0.16)",
    clockBadgeIcon: "#29C5FF",
  },

  radius: 22,
};

export type AppThemeColors = typeof colors.light;

export function getCardStyle(isDark: boolean, padding = 18) {
  const c = isDark ? colors.dark : colors.light;
  return {
    backgroundColor: c.card,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    borderWidth: c.cardBorderWidth,
    borderColor: c.cardBorder,
    padding,
    shadowColor: isDark ? "#000000" : "#2D163E",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: isDark ? 0.30 : 0.09,
    shadowRadius: 14,
    elevation: isDark ? 4 : 3,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: isDark
            ? "0 6px 14px rgba(0, 0, 0, 0.32), -2px -2px 6px rgba(255, 255, 255, 0.03)"
            : "0 6px 14px rgba(45, 22, 62, 0.09), -3px -3px 8px rgba(255, 255, 255, 0.85)",
        }
      : {}),
  };
}

export function getTileStyle(isDark: boolean, size?: number, pressed = false) {
  const c = isDark ? colors.dark : colors.light;
  return {
    ...(size ? { width: size, height: size } : {}),
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.tileBg,
    borderWidth: 1,
    borderColor: c.tileBorder,
    shadowColor: isDark ? "#000000" : "#2D163E",
    shadowOffset: { width: 0, height: pressed ? 2 : isDark ? 8 : 5 },
    shadowOpacity: pressed ? (isDark ? 0.18 : 0.05) : isDark ? 0.36 : 0.11,
    shadowRadius: pressed ? 4 : 12,
    elevation: pressed ? 1 : isDark ? 6 : 4,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: pressed
            ? isDark
              ? "inset 0 2px 6px rgba(0, 0, 0, 0.45)"
              : "inset 0 2px 5px rgba(45, 22, 62, 0.12), inset 0 -1px 3px rgba(255, 255, 255, 0.6)"
            : isDark
              ? "0 8px 14px rgba(0, 0, 0, 0.38), -2px -2px 6px rgba(255, 255, 255, 0.04)"
              : "0 5px 12px rgba(45, 22, 62, 0.11), -3px -3px 8px rgba(255, 255, 255, 0.90)",
        }
      : {}),
    transform: [{ scale: pressed ? 0.96 : 1 }],
  };
}

export function getEmbossedSurfaceStyle(
  isDark: boolean,
  pressed = false,
  radius = 14
) {
  const c = isDark ? colors.dark : colors.light;
  return {
    borderRadius: radius,
    borderCurve: "continuous" as const,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: isDark ? "#000000" : "#2D163E",
    shadowOffset: { width: 0, height: pressed ? 1 : 3 },
    shadowOpacity: pressed ? 0.04 : isDark ? 0.24 : 0.08,
    shadowRadius: pressed ? 2 : 6,
    elevation: pressed ? 1 : 2,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: pressed
            ? isDark
              ? "inset 0 2px 4px rgba(0, 0, 0, 0.4)"
              : "inset 0 2px 4px rgba(45, 22, 62, 0.12)"
            : isDark
              ? "0 3px 8px rgba(0, 0, 0, 0.26), -1px -1px 3px rgba(255, 255, 255, 0.04)"
              : "0 3px 8px rgba(45, 22, 62, 0.08), -2px -2px 5px rgba(255, 255, 255, 0.85)",
        }
      : {}),
    transform: [{ scale: pressed ? 0.97 : 1 }],
  };
}

export function getPrimaryCtaStyle(
  pressed = false,
  height = 56,
  isDark = false
) {
  const c = isDark ? colors.dark : colors.light;
  const gradient = `linear-gradient(to right, ${c.primaryCtaStart} 0%, ${c.primaryCtaEnd} 100%)`;
  return {
    height,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.primaryCtaStart,
    borderWidth: 1,
    borderColor: isDark
      ? "rgba(255, 210, 100, 0.35)"
      : "rgba(255, 255, 255, 0.18)",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingHorizontal: 16,
    shadowColor: isDark ? "#FF7A00" : "#4A1D6E",
    shadowOffset: { width: 0, height: pressed ? 2 : 6 },
    shadowOpacity: pressed ? 0.18 : 0.30,
    shadowRadius: pressed ? 4 : 12,
    elevation: pressed ? 2 : 6,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: pressed
            ? isDark
              ? "inset 0 2px 6px rgba(0, 0, 0, 0.35)"
              : "inset 0 2px 6px rgba(20, 8, 34, 0.45)"
            : isDark
              ? "0 6px 14px rgba(255, 122, 0, 0.30), -2px -2px 6px rgba(255, 220, 120, 0.12)"
              : "0 6px 14px rgba(74, 29, 110, 0.30), -2px -2px 6px rgba(255, 255, 255, 0.35)",
        }
      : {}),
    transform: [{ scale: pressed ? 0.98 : 1 }],
    ...(process.env.EXPO_OS === "web"
      ? ({ backgroundImage: gradient } as object)
      : ({ experimental_backgroundImage: gradient } as object)),
  };
}

export default colors;
