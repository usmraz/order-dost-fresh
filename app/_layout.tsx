import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Font from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LicenseBanner } from "@/components/LicenseBanner";
import { LicenseLock } from "@/components/LicenseLock";
import { AppDataProvider } from "@/context/AppDataContext";
import { OrderProvider } from "@/context/OrderContext";
import { ThemeProvider } from "@/context/ThemeContext";
import {
  checkLicense,
  forceRecheck,
  getDeviceId,
  LicenseStatus,
} from "@/utils/license";

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient();

if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (e) => {
    const msg: string = e?.reason?.message ?? "";
    if (msg.includes("timeout exceeded") || msg.includes("fontfaceobserver")) {
      e.preventDefault();
    }
  });
}

function RootLayoutNav({ licenseStatus }: { licenseStatus: LicenseStatus }) {
  return (
    <>
      {licenseStatus.type === "trial" && licenseStatus.daysLeft !== undefined && (
        <LicenseBanner daysLeft={licenseStatus.daysLeft} />
      )}
      <Stack screenOptions={{ headerBackTitle: "Back" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings/products" options={{ headerShown: false }} />
        <Stack.Screen name="settings/categories" options={{ headerShown: false }} />
        <Stack.Screen name="settings/abs" options={{ headerShown: false }} />
        <Stack.Screen name="settings/backup" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [appReady, setAppReady] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [deviceId, setDeviceId] = useState("");

  useEffect(() => {
    async function prepare() {
      try {
        // Load fonts
        if (Platform.OS !== "web") {
          await Font.loadAsync({
            Inter_400Regular,
            Inter_500Medium,
            Inter_600SemiBold,
            Inter_700Bold,
          });
        }

        // Get device ID and check license in parallel
        const [id, license] = await Promise.all([
          getDeviceId(),
          checkLicense(),
        ]);

        setDeviceId(id);
        setLicenseStatus(license);
      } catch (e) {
        console.warn("Prepare error:", e);
        // If something goes wrong, allow app to open
        setLicenseStatus({ status: "approved", type: "offline", checkedAt: Date.now() });
      } finally {
        setAppReady(true);
        SplashScreen.hideAsync().catch(() => {});
      }
    }
    prepare();
  }, []);

  const handleRetry = async () => {
    const result = await forceRecheck();
    setLicenseStatus(result);
  };

  // Still loading
  if (!appReady || !licenseStatus) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#7A2B83" />
        <Text style={styles.loadingText}>Starting Order Dost...</Text>
      </View>
    );
  }

  // Denied — full screen lock
  if (licenseStatus.status === "denied") {
    return (
      <SafeAreaProvider>
        <LicenseLock
          deviceId={deviceId}
          reason={licenseStatus.reason}
          onRetry={handleRetry}
        />
      </SafeAreaProvider>
    );
  }

  // Approved (active, trial, or offline) — load app normally
  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AppDataProvider>
            <ThemeProvider>
              <OrderProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <RootLayoutNav licenseStatus={licenseStatus} />
                </GestureHandlerRootView>
              </OrderProvider>
            </ThemeProvider>
          </AppDataProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: "#F8F5FA",
    alignItems: "center",
    justifyContent: "center",
    gap: 16,
  },
  loadingText: {
    fontSize: 15,
    color: "#7a6d80",
    fontFamily: "Inter_500Medium",
  },
});