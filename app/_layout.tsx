import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Font from "expo-font";
import * as Notifications from "expo-notifications";
import { router, Stack, useRootNavigationState } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LicenseBanner } from "@/components/LicenseBanner";
import { LicenseLock } from "@/components/LicenseLock";
import { AppDataProvider, useAppData } from "@/context/AppDataContext";
import { OrderProvider } from "@/context/OrderContext";
import { ThemeProvider } from "@/context/ThemeContext";
import {
  checkAndSyncAbsNotifications,
  configureNotificationHandler,
  runDailyCheckIfNeeded,
} from "@/utils/absNotifications";
import {
  checkInitialLicense,
  forceRecheck,
  getCachedLicense,
  getDeviceId,
  isCacheFresh,
  LicenseStatus,
  NO_INTERNET_REASON,
  refreshLicenseInBackground,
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
  const { data } = useAppData();
  const rootNavState = useRootNavigationState();
  const handledNotifIdRef = useRef<string | null>(null);
  const openedWelcomeRef = useRef(false);
  const policiesRef = useRef(data.absPolicies);
  policiesRef.current = data.absPolicies;

  // Open Welcome screen first on app launch once root navigator is ready
  useEffect(() => {
    if (!rootNavState?.key || openedWelcomeRef.current) return;
    openedWelcomeRef.current = true;
    router.replace("/(tabs)/welcome");
  }, [rootNavState?.key]);

  // Check active ABS policies on app open + once daily
  useEffect(() => {
    if (!data.loaded || Platform.OS === "web") return;
    configureNotificationHandler();
    checkAndSyncAbsNotifications(data.absPolicies);
  }, [data.loaded, data.absPolicies]);

  useEffect(() => {
    if (!data.loaded || Platform.OS === "web") return;

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        runDailyCheckIfNeeded(policiesRef.current);
      }
    });

    const dailyTimer = setInterval(() => {
      runDailyCheckIfNeeded(policiesRef.current);
    }, 24 * 60 * 60 * 1000);

    return () => {
      appStateSub.remove();
      clearInterval(dailyTimer);
    };
  }, [data.loaded]);

  // Open ABS Manager when user taps an ABS reminder notification
  useEffect(() => {
    if (Platform.OS === "web") return;

    const handleResponse = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (handledNotifIdRef.current === id) return;
      const targetScreen = response.notification.request.content.data?.screen;
      if (targetScreen === "/settings/abs") {
        handledNotifIdRef.current = id;
        router.push("/settings/abs");
      }
    };

    Notifications.getLastNotificationResponseAsync()
      .then(handleResponse)
      .catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
    return () => sub.remove();
  }, []);

  return (
    <>
      {licenseStatus.type === "trial" && licenseStatus.daysLeft !== undefined && (
        <LicenseBanner daysLeft={licenseStatus.daysLeft} />
      )}
      <Stack screenOptions={{ headerBackTitle: "Back" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="delivery-check" options={{ headerShown: false }} />
        <Stack.Screen name="order-report" options={{ headerShown: false }} />
        <Stack.Screen name="order-detail" options={{ headerShown: false }} />
        <Stack.Screen name="order-outcome-report" options={{ headerShown: false }} />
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
    let cancelled = false;
    // Guarantee native splash hides within 1 second max
    const splashTimer = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 1000);

    async function prepare() {
      try {
        const fontPromise =
          Platform.OS !== "web"
            ? Promise.race([
                Font.loadAsync({
                  Inter_400Regular,
                  Inter_500Medium,
                  Inter_600SemiBold,
                  Inter_700Bold,
                }),
                new Promise((resolve) => setTimeout(resolve, 1000)),
              ])
            : Promise.resolve();

        // Read device ID and cached license locally (non-blocking, no network)
        const [, id, cached] = await Promise.all([
          fontPromise,
          getDeviceId(),
          getCachedLicense(),
        ]);

        if (cancelled) return;

        setDeviceId(id);
        setAppReady(true);
        clearTimeout(splashTimer);
        SplashScreen.hideAsync().catch(() => {});

        if (cached) {
          // Cache-first: show app (or lock if previously denied) immediately
          setLicenseStatus(cached);

          // Skip network check if last successful check was < 24 hours ago
          if (!isCacheFresh(cached)) {
            refreshLicenseInBackground(id).then((fresh) => {
              if (!cancelled && fresh) {
                setLicenseStatus(fresh);
              }
            });
          }
        } else {
          // First install (no saved license): check server with 3s timeout
          const initial = await checkInitialLicense(id);
          if (!cancelled) {
            setLicenseStatus(initial);
          }
        }
      } catch (e) {
        console.warn("Prepare error:", e);
        if (!cancelled) {
          setLicenseStatus({
            status: "denied",
            type: "denied",
            reason: NO_INTERNET_REASON,
            checkedAt: Date.now(),
          });
          setAppReady(true);
        }
        clearTimeout(splashTimer);
        SplashScreen.hideAsync().catch(() => {});
      }
    }

    prepare();

    return () => {
      cancelled = true;
      clearTimeout(splashTimer);
    };
  }, []);

  const handleRetry = async () => {
    const result = await forceRecheck();
    setLicenseStatus(result);
  };

  // Still loading
  if (!appReady || !licenseStatus) {
    return (
      <View style={styles.loading}>
        <View style={styles.splashLogoCircle}>
          <Text style={styles.splashLogoText}>OD</Text>
        </View>
        <Text style={styles.splashTitle}>Order Dost</Text>
        <View style={styles.splashAccentLine} />
        <ActivityIndicator size="large" color="#F9E219" style={{ marginTop: 8 }} />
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
    backgroundColor: "#7A2B83",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  splashLogoCircle: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  splashLogoText: {
    fontSize: 28,
    color: "#7A2B83",
    fontFamily: "Inter_700Bold",
  },
  splashTitle: {
    fontSize: 24,
    color: "#FFFFFF",
    fontFamily: "Inter_700Bold",
  },
  splashAccentLine: {
    width: 64,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#F9E219",
  },
  loadingText: {
    fontSize: 14,
    color: "#FFFFFFDD",
    fontFamily: "Inter_500Medium",
  },
});