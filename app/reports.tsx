import { ReportsHubContent } from "@/components/ReportsHubContent";
import React from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function AllReportsScreen() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "web" ? 40 : insets.bottom + 24;

  return <ReportsHubContent showBack bottomPadding={bottomPadding} />;
}
