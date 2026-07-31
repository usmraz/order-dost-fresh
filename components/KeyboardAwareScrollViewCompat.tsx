import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = ScrollViewProps & {
  keyboardShouldPersistTaps?: "always" | "never" | "handled";
  /**
   * Extra offset on top of the safe area inset.
   * Use this to account for your screen's header height.
   *
   * Common values in this app:
   *   - Screens with a simple single-line header (sms, backup, categories, abs, products): 56
   *   - Screens with a taller header (new order screen): 140
   *   - No header: 0
   *
   * On iOS this is added to the top safe area inset automatically.
   * On Android this is used as the full keyboardVerticalOffset.
   */
  headerHeight?: number;
};

export function KeyboardAwareScrollViewCompat({
  children,
  keyboardShouldPersistTaps = "handled",
  style,
  contentContainerStyle,
  headerHeight = 56,
  ...props
}: Props) {
  const insets = useSafeAreaInsets();

  if (Platform.OS === "web") {
    return (
      <ScrollView
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        style={style}
        contentContainerStyle={contentContainerStyle}
        {...props}
      >
        {children}
      </ScrollView>
    );
  }

  // On iOS: offset = status bar (safe area top) + header height
  // On Android: offset = header height only (system handles status bar separately)
  const offset =
    Platform.OS === "ios"
      ? insets.top + headerHeight
      : headerHeight;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={offset}
    >
      <ScrollView
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        style={[styles.flex, style]}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={false}
        {...props}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});