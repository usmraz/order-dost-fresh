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