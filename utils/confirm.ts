import { Alert, Platform } from "react-native";

/**
 * Cross-platform confirmation dialog.
 * On web: uses window.confirm (Alert.alert does nothing on web).
 * On native: uses Alert.alert with destructive button.
 */
export function confirmAction(
  title: string,
  message: string,
  onConfirm: () => void,
  confirmLabel = "Confirm"
) {
  if (Platform.OS === "web") {
    const ok = window.confirm(`${title}\n\n${message}`);
    if (ok) onConfirm();
  } else {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      { text: confirmLabel, style: "destructive", onPress: onConfirm },
    ]);
  }
}

export function confirmDiscardChanges(
  message: string,
  onDiscard: () => void,
  continueLabel = "Continue Editing"
) {
  if (Platform.OS === "web") {
    const ok = window.confirm(`Unsaved Changes\n\n${message}`);
    if (ok) onDiscard();
  } else {
    Alert.alert("Unsaved Changes", message, [
      { text: continueLabel, style: "cancel" },
      { text: "Discard Changes", style: "destructive", onPress: onDiscard },
    ]);
  }
}