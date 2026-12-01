import React from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";

export const MAX_FONT_SIZE_MULTIPLIER = 1.15;

/**
 * Set defaultProps fallback on RN Text and TextInput for any third-party wrappers.
 */
export function applyGlobalFontScalingCap(): void {
  const rnText = RNText as unknown as {
    defaultProps?: Record<string, unknown>;
  };
  rnText.defaultProps = {
    ...(rnText.defaultProps ?? {}),
    maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
  };
  const rnInput = RNTextInput as unknown as {
    defaultProps?: Record<string, unknown>;
  };
  rnInput.defaultProps = {
    ...(rnInput.defaultProps ?? {}),
    maxFontSizeMultiplier: MAX_FONT_SIZE_MULTIPLIER,
  };
}

export const Text = React.forwardRef<RNText, TextProps>(function ScaledText(
  { maxFontSizeMultiplier = MAX_FONT_SIZE_MULTIPLIER, ...props },
  ref
) {
  return (
    <RNText
      ref={ref}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      {...props}
    />
  );
});

export type ScaledTextInputRef = RNTextInput;

export const TextInput = React.forwardRef<RNTextInput, TextInputProps>(
  function ScaledTextInput(
    { maxFontSizeMultiplier = MAX_FONT_SIZE_MULTIPLIER, ...props },
    ref
  ) {
    return (
      <RNTextInput
        ref={ref}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        {...props}
      />
    );
  }
);
