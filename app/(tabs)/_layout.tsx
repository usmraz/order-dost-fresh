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
}: {
  name: React.ComponentProps<typeof Feather>["name"];
  color: string;
  focused: boolean;
  pillColor: string;
}) {
  return (
    <View
      style={[
        styles.iconPill,
        focused && { backgroundColor: pillColor },
      ]}
    >
      <Feather name={name} size={22} color={color} />
    </View>
  );
}

export default function TabLayout() {
  const { isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const bottomOffset = Math.max(isWeb ? 16 : insets.bottom, 16);
  const activePillColor = isDark ? "rgba(255, 184, 0, 0.14)" : "#FFF1E5";
  const activeColor = isDark ? "#FFB800" : "#FF7A00";
  const inactiveColor = isDark ? "#94A3B8" : "#5A6582";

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
          backgroundColor: isDark ? "#101522" : "#FFF9EF",
          borderTopWidth: 0,
          borderWidth: 1,
          borderColor: isDark ? "rgba(255, 255, 255, 0.1)" : "#FFF1E5",
          boxShadow: isDark
            ? "0 8px 24px rgba(0, 0, 0, 0.45)"
            : "0 6px 18px rgba(20, 27, 45, 0.08)",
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
          title: "Settings",
          tabBarIcon: ({ color, focused }) => (
            <M3TabIcon
              name="settings"
              color={color}
              focused={focused}
              pillColor={activePillColor}
            />
          ),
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
