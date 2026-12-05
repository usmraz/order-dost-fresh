import React, { forwardRef } from "react";
import {
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";

type Props = ScrollViewProps & {
  keyboardShouldPersistTaps?: "always" | "never" | "handled";
  /**
   * Retained for caller compatibility; native KeyboardAwareScrollView
   * automatically measures focused inputs relative to the keyboard.
   */
  headerHeight?: number;
  /**
   * Distance between the keyboard and the focused TextInput. Default is 32.
   */
  bottomOffset?: number;
  /**
   * Extra bottom spacing when the keyboard is open. Default is 16.
   */
  extraKeyboardSpace?: number;
};

export const DEFAULT_KEYBOARD_BOTTOM_OFFSET = 32;
export const DEFAULT_EXTRA_KEYBOARD_SPACE = 16;

export const KeyboardAwareScrollViewCompat = forwardRef<ScrollView, Props>(
  function KeyboardAwareScrollViewCompat(
    {
      children,
      keyboardShouldPersistTaps = "handled",
      style,
      contentContainerStyle,
      headerHeight: _headerHeight,
      bottomOffset = DEFAULT_KEYBOARD_BOTTOM_OFFSET,
      extraKeyboardSpace = DEFAULT_EXTRA_KEYBOARD_SPACE,
      showsVerticalScrollIndicator = false,
      ...props
    },
    forwardedRef
  ) {
    if (Platform.OS === "web") {
      return (
        <ScrollView
          ref={forwardedRef}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          style={style}
          contentContainerStyle={contentContainerStyle}
          showsVerticalScrollIndicator={showsVerticalScrollIndicator}
          {...props}
        >
          {children}
        </ScrollView>
      );
    }

    return (
      <KeyboardAwareScrollView
        ref={forwardedRef}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        bottomOffset={bottomOffset}
        extraKeyboardSpace={extraKeyboardSpace}
        style={[styles.flex, style]}
        contentContainerStyle={contentContainerStyle}
        showsVerticalScrollIndicator={showsVerticalScrollIndicator}
        {...props}
      >
        {children}
      </KeyboardAwareScrollView>
    );
  }
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
