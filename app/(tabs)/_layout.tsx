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
      <Feather name={name} size={24} color={color} />
    </View>
  );
}

export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";
  const bottomPad = isWeb ? 16 : insets.bottom;
  const tabBarHeight = 60 + bottomPad;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.tabActive,
        tabBarInactiveTintColor: colors.tabInactive,
        headerShown: false,
        tabBarAllowFontScaling: true,
        tabBarLabel: ({ color, children }) => (
          <Text
            maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
            numberOfLines={1}
            ellipsizeMode="tail"
            adjustsFontSizeToFit={false}
            style={[styles.tabLabel, { color }]}
          >
            {children}
          </Text>
        ),
        tabBarStyle: {
          position: "absolute",
          backgroundColor: colors.tabBarBg,
          borderTopWidth: 1,
          borderTopColor: colors.tabBarBorder,
          elevation: 0,
          height: tabBarHeight,
          paddingBottom: bottomPad,
          paddingTop: 4,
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
              pillColor={colors.tabActivePill}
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
              pillColor={colors.tabActivePill}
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
              pillColor={colors.tabActivePill}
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
              pillColor={colors.tabActivePill}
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
              pillColor={colors.tabActivePill}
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
