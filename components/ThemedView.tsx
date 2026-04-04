import React from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import { useTheme } from "@/context/ThemeContext";

interface ThemedViewProps {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

export function ThemedView({ style, children }: ThemedViewProps) {
  const { colors } = useTheme();
  return (
    <View style={[{ backgroundColor: colors.background }, style]}>
      {children}
    </View>
  );
}
