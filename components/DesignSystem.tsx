import React from "react";
import {
  Pressable,
  PressableProps,
  StyleProp,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ScaledText";
import {
  getCardStyle,
  getEmbossedSurfaceStyle,
  getPrimaryCtaStyle,
  getTileStyle,
} from "@/constants/colors";
import { useTheme } from "@/context/ThemeContext";

export function ScreenBackground({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();

  const screenLinearGradient = "linear-gradient(to bottom, #101522 0%, #161D2E 100%)";

  const topRadialGlowGradient =
    "radial-gradient(ellipse at 50% 15%, rgba(59, 91, 255, 0.24) 0%, rgba(37, 84, 245, 0.08) 45%, rgba(16, 21, 34, 0) 75%)";

  return (
    <View
      style={[
        {
          flex: 1,
          overflow: "hidden",
          paddingTop: insets.top,
          backgroundColor: colors.background,
          ...(isDark
            ? process.env.EXPO_OS === "web"
              ? ({ backgroundImage: screenLinearGradient } as object)
              : ({ experimental_backgroundImage: screenLinearGradient } as object)
            : {}),
        },
        style,
      ]}
    >
      {isDark && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: -40,
            left: -24,
            right: -24,
            height: 340,
            ...(process.env.EXPO_OS === "web"
              ? ({ backgroundImage: topRadialGlowGradient } as object)
              : ({ experimental_backgroundImage: topRadialGlowGradient } as object)),
          }}
        />
      )}
      {children}
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightSlot,
  bottomSlot,
  titleNumberOfLines = 1,
  titleFontSize = 22,
}: {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
  bottomSlot?: React.ReactNode;
  titleNumberOfLines?: number;
  titleFontSize?: number;
}) {
  const { isDark, colors } = useTheme();

  return (
    <View
      style={{
        backgroundColor: "transparent",
        borderBottomWidth: 1,
        borderBottomColor: colors.divider,
        paddingHorizontal: 16,
        paddingTop: process.env.EXPO_OS === "web" ? 16 : 10,
        paddingBottom: 14,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
          {showBack && (
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                if (onBack) onBack();
                else router.back();
              }}
              accessibilityLabel="Back"
              style={({ pressed }) => ({
                width: 36,
                height: 36,
                backgroundColor: colors.pillBg,
                ...getEmbossedSurfaceStyle(isDark, pressed, 999),
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              <MaterialIcons
                name="arrow-back"
                size={18}
                color={colors.titleText}
              />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={titleNumberOfLines}
              style={{
                fontSize: titleFontSize,
                fontFamily: "Inter_700Bold",
                color: colors.titleText,
                letterSpacing: -0.4,
              }}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 13,
                  fontFamily: "Inter_500Medium",
                  color: colors.mutedForeground,
                  marginTop: 2,
                }}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {rightSlot ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{rightSlot}</View> : null}
      </View>
      {bottomSlot}
    </View>
  );
}

export function SectionHeader({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Text
      style={[
        {
          fontSize: 13,
          fontFamily: "Inter_700Bold",
          letterSpacing: 1.1,
          textTransform: "uppercase",
          color: colors.sectionHeading,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function PrimaryCtaButton({
  label,
  iconName,
  onPress,
  disabled,
  height = 56,
  style,
  rightText,
}: {
  label: string;
  iconName?: React.ComponentProps<typeof MaterialIcons>["name"];
  onPress: () => void;
  disabled?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
  rightText?: string;
}) {
  const { isDark, colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      disabled={disabled}
      style={({ pressed }) => [
        getPrimaryCtaStyle(pressed && !disabled, height, isDark),
        disabled && { opacity: 0.48 },
        style,
      ]}
    >
      {iconName ? (
        <MaterialIcons name={iconName} size={20} color={colors.primaryCtaText} />
      ) : null}
      <Text
        style={{
          fontSize: 17,
          fontFamily: "Inter_700Bold",
          color: colors.primaryCtaText,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
      {rightText ? (
        <Text
          style={{
            fontSize: 15,
            fontFamily: "Inter_700Bold",
            color: isDark ? "rgba(11, 17, 32, 0.85)" : "rgba(255, 255, 255, 0.90)",
            fontVariant: ["tabular-nums"],
            marginLeft: 4,
          }}
          numberOfLines={1}
        >
          {rightText}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function PillButton({
  label,
  iconName,
  onPress,
  style,
  textStyle,
  disabled,
  variant = "secondary",
}: {
  label: string;
  iconName?: React.ComponentProps<typeof MaterialIcons>["name"];
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  variant?: "secondary" | "danger" | "success";
}) {
  const { isDark, colors } = useTheme();
  const bg =
    variant === "danger"
      ? colors.destructiveTintBg
      : variant === "success"
        ? colors.successTintBg
        : colors.pillBg;
  const fg =
    variant === "danger"
      ? colors.destructive
      : variant === "success"
        ? colors.success
        : colors.pillText;
  const borderCol =
    variant === "danger"
      ? `${colors.destructive}40`
      : variant === "success"
        ? `${colors.success}40`
        : colors.border;

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          paddingHorizontal: 14,
          paddingVertical: 9,
          backgroundColor: bg,
          opacity: disabled ? 0.5 : 1,
        },
        getEmbossedSurfaceStyle(isDark, pressed && !disabled, 16),
        { borderColor: borderCol },
        style,
      ]}
    >
      {iconName ? <MaterialIcons name={iconName} size={16} color={fg} /> : null}
      <Text
        style={[
          {
            fontSize: 13,
            fontFamily: "Inter_700Bold",
            color: fg,
          },
          textStyle,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function TactileCard({
  children,
  style,
  padding = 18,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
}) {
  const { isDark } = useTheme();
  return <View style={[getCardStyle(isDark, padding), style]}>{children}</View>;
}

export function TactileIconTile({
  iconName,
  size = 42,
  iconSize = 20,
  onPress,
  style,
  ...rest
}: {
  iconName: React.ComponentProps<typeof MaterialIcons>["name"];
  size?: number;
  iconSize?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
} & Omit<PressableProps, "style" | "onPress">) {
  const { isDark, colors } = useTheme();
  const iconGlow = isDark
    ? {
        textShadowColor: "rgba(130,170,255,0.45)",
        textShadowOffset: { width: 0, height: 0 },
        textShadowRadius: 8,
      }
    : undefined;

  if (!onPress) {
    return (
      <View
        style={[
          getTileStyle(isDark, size),
          { alignItems: "center", justifyContent: "center" },
          style,
        ]}
      >
        <MaterialIcons
          name={iconName}
          size={iconSize}
          color={colors.tileIcon}
          style={iconGlow}
        />
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [
        getTileStyle(isDark, size, pressed),
        {
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
      {...rest}
    >
      <MaterialIcons
        name={iconName}
        size={iconSize}
        color={colors.tileIcon}
        style={iconGlow}
      />
    </Pressable>
  );
}

export function BadgePill({
  label,
  variant = "info",
  style,
}: {
  label: string | number;
  variant?: "urgent" | "info";
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = variant === "urgent" ? colors.destructive : colors.info;
  return (
    <View
      style={[
        {
          minWidth: 24,
          height: 22,
          borderRadius: 12,
          paddingHorizontal: 6,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Text
        style={{
          fontSize: 12,
          fontFamily: "Inter_700Bold",
          color: "#FFFFFF",
          fontVariant: ["tabular-nums"],
          lineHeight: 14,
        }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}
