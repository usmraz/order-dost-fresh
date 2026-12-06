import { ReportsHubContent } from "@/components/ReportsHubContent";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import React from "react";

export default function ReportsTabScreen() {
  const tabBarHeight = useBottomTabBarHeight();

  return (
    <ReportsHubContent showBack={false} bottomPadding={tabBarHeight + 24} />
  );
}
