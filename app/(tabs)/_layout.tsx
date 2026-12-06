import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import React from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MAX_FONT_SIZE_MULTIPLIER, Text } from "@/components/ScaledText";
import { useTheme } from "@/context/ThemeContext";

function M3TabIcon({
  name,
  color,
  focused,
  pillColor,
  isDark,
}: {
  name: React.ComponentProps<typeof Feather>["name"];
  color: string;
  focused: boolean;
  pillColor: string;
  isDark: boolean;
}) {
  return (
    <View
      style={[
        styles.iconPill,
        focused && {
          backgroundColor: pillColor,
          borderWidth: 1,
          borderColor: isDark
            ? "rgba(255, 184, 0, 0.30)"
            : "rgba(74, 29, 110, 0.16)",
          shadowColor: isDark ? "#000000" : "#2D163E",
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.28 : 0.10,
          shadowRadius: 4,
          elevation: 2,
          ...(process.env.EXPO_OS !== "ios"
            ? {
                boxShadow: isDark
                  ? "0 2px 6px rgba(0, 0, 0, 0.35)"
                  : "0 2px 6px rgba(45, 22, 62, 0.12), -1px -1px 3px rgba(255, 255, 255, 0.75)",
              }
            : {}),
        },
      ]}
    >
      <Feather name={name} size={22} color={color} />
    </View>
  );
}

export default function TabLayout() {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const bottomOffset = Math.max(isWeb ? 16 : insets.bottom, 16);
  const activePillColor = colors.tabActivePill;
  const activeColor = colors.tabActive;
  const inactiveColor = colors.tabInactive;

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        tabBarActiveTintColor: activeColor,
        tabBarInactiveTintColor: inactiveColor,
        headerShown: false,
        tabBarAllowFontScaling: true,
        tabBarLabel: ({ color, focused, children }) => (
          <Text
            maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
            numberOfLines={1}
            ellipsizeMode="tail"
            adjustsFontSizeToFit={false}
            style={[
              styles.tabLabel,
              {
                color,
                fontFamily: focused ? "Inter_700Bold" : "Inter_500Medium",
              },
            ]}
          >
            {children}
          </Text>
        ),
        tabBarStyle: {
          position: "absolute",
          left: 16,
          right: 16,
          bottom: bottomOffset,
          height: 66,
          borderRadius: 28,
          borderCurve: "continuous",
          paddingTop: 6,
          paddingBottom: 6,
          backgroundColor: colors.tabBarBg,
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: colors.tabBarBorder,
          shadowColor: isDark ? "#000000" : "#2D163E",
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: isDark ? 0.38 : 0.12,
          shadowRadius: 16,
          elevation: 8,
          boxShadow: isDark
            ? "0 8px 24px rgba(0, 0, 0, 0.45), -2px -2px 8px rgba(255, 255, 255, 0.04)"
            : "0 8px 22px rgba(45, 22, 62, 0.12), -3px -3px 10px rgba(255, 255, 255, 0.90)",
        },
      }}
    >
      <Tabs.Screen
        name="welcome"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="home"
              color={color}
              focused={focused}
              pillColor={activePillColor}
              isDark={isDark}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "New Order",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="package"
              color={color}
              focused={focused}
              pillColor={activePillColor}
              isDark={isDark}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="sms"
        options={{
          title: "SMS",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="message-square"
              color={color}
              focused={focused}
              pillColor={activePillColor}
              isDark={isDark}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="stock"
        options={{
          title: "Stock",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="bar-chart-2"
              color={color}
              focused={focused}
              pillColor={activePillColor}
              isDark={isDark}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reports"
        options={{
          title: "Reports",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="pie-chart"
              color={color}
              focused={focused}
              pillColor={activePillColor}
              isDark={isDark}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="archive"
        options={{
          href: null,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 54,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textAlign: "center",
  },
});
