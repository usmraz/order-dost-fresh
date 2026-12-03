const colors = {
  light: {
    text: "#141B2D",
    tint: "#C2410C",

    background: "#FFF9EF",
    backgroundEnd: "#FFF9EF",
    foreground: "#141B2D",
    titleText: "#141B2D",

    card: "#FFFFFF",
    cardForeground: "#141B2D",
    cardBorder: "#FFFFFF",
    cardBorderWidth: 1.5,

    primary: "#FF7A00",
    primaryGradientEnd: "#FFB800",
    primaryGlow: "#FF7A00",
    primaryCtaStart: "#FF7A00",
    primaryCtaEnd: "#FFB800",
    primaryCtaText: "#141B2D",
    primaryForeground: "#FFFFFF",
    primaryText: "#C2410C",

    secondary: "#FFF1E5",
    secondaryForeground: "#C2410C",

    muted: "#FFF1E5",
    mutedForeground: "#5A6582",

    accent: "#FFB800",
    accentForeground: "#141B2D",

    destructive: "#DC2626",
    destructiveForeground: "#FFFFFF",
    destructiveTintBg: "#FEE2E2",

    info: "#FF7A00",
    infoForeground: "#FFFFFF",

    border: "#FFF1E5",
    divider: "#FFF1E5",
    input: "#E6D7C3",
    inputBg: "#FFFFFF",

    headerBg: "#FFF9EF",
    headerBorder: "#FFF9EF",
    headerText: "#141B2D",

    tabBarBg: "#FFF9EF",
    tabBarBorder: "#FFF1E5",
    tabActivePill: "#FFF1E5",
    tabActive: "#FF7A00",
    tabInactive: "#5A6582",

    success: "#16A34A",
    successForeground: "#FFFFFF",
    successText: "#16A34A",
    successTintBg: "#DCFCE7",

    warning: "#C2410C",
    warningForeground: "#141B2D",
    warningTintBg: "#FFF1E5",
    amberText: "#C2410C",

    categoryBadgeBg: "#FFF1E5",
    categoryBadgeText: "#C2410C",

    surface: "#FFFFFF",
    surfaceElevated: "#FFFFFF",
    surfaceInner: "#FFF9EF",

    tileBg: "#FFFFFF",
    tileBorder: "rgba(255,255,255,0.95)",
    tileIcon: "#141B2D",
    sectionHeading: "#C2410C",
    pillBg: "#FFF1E5",
    pillText: "#C2410C",
    heroAccent: "#C2410C",
    heroTintBg: "#FFF1E5",
    clockBadgeBg: "#FF7A00",
    clockBadgeIcon: "#FFFFFF",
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

    border: "rgba(255,255,255,0.1)",
    divider: "rgba(255,255,255,0.08)",
    input: "rgba(255,255,255,0.14)",
    inputBg: "#181F2E",

    headerBg: "#101522",
    headerBorder: "rgba(255,255,255,0.08)",
    headerText: "#FFFFFF",

    tabBarBg: "#101522",
    tabBarBorder: "rgba(255,255,255,0.1)",
    tabActivePill: "rgba(255,184,0,0.14)",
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
    shadowColor: isDark ? "#000000" : "#2E3A59",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: isDark ? 0.28 : 0.06,
    shadowRadius: 14,
    elevation: isDark ? 4 : 3,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: isDark
            ? "0 6px 14px rgba(0, 0, 0, 0.28)"
            : "0 6px 14px rgba(46, 58, 89, 0.06)",
        }
      : {}),
  };
}

export function getTileStyle(isDark: boolean, size?: number) {
  const c = isDark ? colors.dark : colors.light;
  return {
    ...(size ? { width: size, height: size } : {}),
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.tileBg,
    borderWidth: 1,
    borderColor: c.tileBorder,
    shadowColor: isDark ? "#000000" : "#2E3A59",
    shadowOffset: { width: 0, height: isDark ? 8 : 6 },
    shadowOpacity: isDark ? 0.35 : 0.08,
    shadowRadius: 12,
    elevation: isDark ? 6 : 3,
    ...(process.env.EXPO_OS !== "ios"
      ? {
          boxShadow: isDark
            ? "0 8px 12px rgba(0, 0, 0, 0.35)"
            : "0 6px 12px rgba(46, 58, 89, 0.08)",
        }
      : {}),
  };
}

export function getPrimaryCtaStyle(pressed = false, height = 56) {
  const gradient = "linear-gradient(to right, #FF7A00 0%, #FFB800 100%)";
  return {
    height,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: "#FF7A00",
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingHorizontal: 16,
    shadowColor: "#FF7A00",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.30,
    shadowRadius: 12,
    elevation: 6,
    ...(process.env.EXPO_OS !== "ios"
      ? { boxShadow: "0 6px 12px rgba(255, 122, 0, 0.30)" }
      : {}),
    transform: [{ scale: pressed ? 0.98 : 1 }],
    ...(process.env.EXPO_OS === "web"
      ? ({ backgroundImage: gradient } as object)
      : ({ experimental_backgroundImage: gradient } as object)),
  };
}

export default colors;
