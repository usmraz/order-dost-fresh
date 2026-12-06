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
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { applyGlobalFontScalingCap, Text } from "@/components/ScaledText";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LicenseBanner } from "@/components/LicenseBanner";
import { LicenseLock } from "@/components/LicenseLock";
import { UndoToast } from "@/components/UndoToast";
import { ActivityLogProvider } from "@/context/ActivityLogContext";
import { AppDataProvider, useAppData } from "@/context/AppDataContext";
import { LicenseProvider } from "@/context/LicenseContext";
import { OrderProvider } from "@/context/OrderContext";
import { ProductReturnsProvider } from "@/context/ProductReturnsContext";
import { SalesTargetProvider } from "@/context/SalesTargetContext";
import { StockProvider } from "@/context/StockContext";
import { TaxRatesProvider } from "@/context/TaxRatesContext";
import { ThemeProvider, useTheme } from "@/context/ThemeContext";
import {
  checkAndSyncAbsNotifications,
  configureNotificationHandler,
  runDailyCheckIfNeeded,
} from "@/utils/absNotifications";
import {
  BACKGROUND_SYNC_COOLDOWN_MS,
  checkInitialLicense,
  evaluateCurrentLicenseState,
  forceRecheck,
  getCachedLicense,
  getDeviceId,
  LicenseStatus,
  refreshLicenseInBackground,
  shouldRunPeriodicSync,
  subscribeToNetworkReconnect,
  VERIFICATION_REQUIRED_REASON,
} from "@/utils/license";

applyGlobalFontScalingCap();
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

function RootLayoutNav({
  licenseStatus,
  onCheckAgain,
}: {
  licenseStatus: LicenseStatus;
  onCheckAgain: () => Promise<LicenseStatus | null>;
}) {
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
      {licenseStatus.type === "trial" ? (
        <LicenseBanner type="trial" daysLeft={licenseStatus.daysLeft} onCheckAgain={onCheckAgain} />
      ) : licenseStatus.type === "active" && licenseStatus.inOfflineGrace ? (
        <LicenseBanner type="offline" graceDaysLeft={licenseStatus.graceDaysLeft} />
      ) : null}
      <Stack screenOptions={{ headerBackTitle: "Back" }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="reports" options={{ headerShown: false }} />
        <Stack.Screen name="delivery-check" options={{ headerShown: false }} />
        <Stack.Screen name="order-report" options={{ headerShown: false }} />
        <Stack.Screen name="order-detail" options={{ headerShown: false }} />
        <Stack.Screen name="total-purchases-report" options={{ headerShown: false }} />
        <Stack.Screen name="purchases-by-payment-mode" options={{ headerShown: false }} />
        <Stack.Screen name="purchases-by-category" options={{ headerShown: false }} />
        <Stack.Screen name="purchases-by-abs-policy" options={{ headerShown: false }} />
        <Stack.Screen name="credit-ledger" options={{ headerShown: false }} />
        <Stack.Screen name="sales-tax-report" options={{ headerShown: false }} />
        <Stack.Screen name="stock-sales" options={{ headerShown: false }} />
        <Stack.Screen name="stock-manual" options={{ headerShown: false }} />
        <Stack.Screen name="stock-photo" options={{ headerShown: false }} />
        <Stack.Screen name="product-returns" options={{ headerShown: false }} />
        <Stack.Screen name="product-return-form" options={{ headerShown: false }} />
        <Stack.Screen name="product-return-detail" options={{ headerShown: false }} />
        <Stack.Screen name="settings/products" options={{ headerShown: false }} />
        <Stack.Screen name="settings/bulk-tax" options={{ headerShown: false }} />
        <Stack.Screen name="settings/tax-rates" options={{ headerShown: false }} />
        <Stack.Screen name="settings/categories" options={{ headerShown: false }} />
        <Stack.Screen name="settings/abs" options={{ headerShown: false }} />
        <Stack.Screen name="settings/backup" options={{ headerShown: false }} />
        <Stack.Screen name="settings/home" options={{ headerShown: false }} />
        <Stack.Screen name="sales-target" options={{ headerShown: false }} />
        <Stack.Screen name="target-achievement-report" options={{ headerShown: false }} />
        <Stack.Screen name="activity-log" options={{ headerShown: false }} />
        <Stack.Screen name="activation-status" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}

function ThemedAppShell({ licenseStatus, onCheckAgain }: { licenseStatus: LicenseStatus; onCheckAgain: () => Promise<LicenseStatus | null> }) {
  const { isDark } = useTheme();
  const statusBg = isDark ? "#101522" : "#FAF5EB";

  useEffect(() => {
    if (Platform.OS === "web") return;
    SystemUI.setBackgroundColorAsync(statusBg).catch(() => {});
  }, [statusBg]);

  return (
    <>
      <StatusBar
        style={isDark ? "light" : "dark"}
        backgroundColor="transparent"
        translucent={true}
      />
      <SafeAreaView
        style={{ flex: 1, backgroundColor: "transparent" }}
        edges={["left", "right"]}
      >
        <GestureHandlerRootView
          style={{ flex: 1, backgroundColor: "transparent" }}
        >
          <RootLayoutNav licenseStatus={licenseStatus} onCheckAgain={onCheckAgain} />
          <UndoToast />
        </GestureHandlerRootView>
      </SafeAreaView>
    </>
  );
}

export default function RootLayout() {
  const [appReady, setAppReady] = useState(false);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const retryCountRef = useRef(0);
  const retryInFlightRef = useRef(false);
  const pendingReconnectSyncRef = useRef(false);
  const lastSyncAttemptRef = useRef(0);
  const isMountedRef = useRef(true);
  const licenseStatusRef = useRef<LicenseStatus | null>(null);
  licenseStatusRef.current = licenseStatus;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const runSharedLicenseSync = useCallback(
    async (
      targetDeviceId: string,
      options: { force: boolean; countAgainstCap: boolean }
    ) => {
      if (!targetDeviceId || !isMountedRef.current) return;

      if (retryInFlightRef.current) {
        if (options.force) {
          pendingReconnectSyncRef.current = true;
        }
        return;
      }

      const now = Date.now();
      if (!options.force && now - lastSyncAttemptRef.current < BACKGROUND_SYNC_COOLDOWN_MS) {
        return;
      }

      retryInFlightRef.current = true;
      lastSyncAttemptRef.current = now;
      if (options.countAgainstCap) {
        retryCountRef.current += 1;
      }

      let syncResult: LicenseStatus | undefined;
      try {
        syncResult = await refreshLicenseInBackground(targetDeviceId);
        if (isMountedRef.current) {
          if (
            syncResult.status === "approved" &&
            !syncResult.needsServerRegistration &&
            !syncResult.inOfflineGrace
          ) {
            retryCountRef.current = 0;
          }
          setLicenseStatus(syncResult);
        }
      } catch {
        // Keep current evaluated state on unexpected error
      } finally {
        retryInFlightRef.current = false;
        const shouldFollowUp =
          pendingReconnectSyncRef.current &&
          isMountedRef.current &&
          (!syncResult ||
            Boolean(syncResult.needsServerRegistration) ||
            Boolean(syncResult.inOfflineGrace));
        pendingReconnectSyncRef.current = false;
        if (shouldFollowUp) {
          void runSharedLicenseSync(targetDeviceId, {
            force: true,
            countAgainstCap: false,
          });
        }
      }
    },
    []
  );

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

        // Read device ID and signed local license state (non-blocking, no network)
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
          // Open immediately with locally verified state (including cached denials)
          setLicenseStatus(cached);

          // Always synchronize quietly in the background on startup using shared in-flight guard
          void runSharedLicenseSync(id, { force: true, countAgainstCap: false });
        } else {
          // Clean first launch (or reinstall with cleared storage): check server with bounded timeout
          retryInFlightRef.current = true;
          lastSyncAttemptRef.current = Date.now();
          try {
            const initial = await checkInitialLicense(id);
            if (!cancelled) {
              setLicenseStatus(initial);
            }
          } finally {
            retryInFlightRef.current = false;
          }
        }
      } catch (e) {
        console.warn("Prepare error:", e);
        if (!cancelled) {
          // Never grant approval from the RootLayout catch handler
          setLicenseStatus({
            status: "denied",
            type: "denied",
            code: "verification_failed",
            reason: VERIFICATION_REQUIRED_REASON,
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
  }, [runSharedLicenseSync]);

  const hasLicenseStatus = Boolean(licenseStatus);

  // Periodic local expiry/clock check + 24h active sync + automatic background sync on reconnect/resume
  useEffect(() => {
    if (!deviceId || !hasLicenseStatus) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedulePeriodicCheck = () => {
      if (cancelled) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        if (cancelled) return;
        const current = licenseStatusRef.current;
        if (!current) return;

        let latestStatus = current;
        if (current.status === "approved") {
          const localEval = await evaluateCurrentLicenseState(deviceId);
          if (cancelled) return;
          latestStatus = localEval;
          if (localEval.status === "denied") {
            setLicenseStatus(localEval);
            return;
          }
          if (
            localEval.inOfflineGrace !== current.inOfflineGrace ||
            localEval.daysLeft !== current.daysLeft ||
            localEval.graceDaysLeft !== current.graceDaysLeft
          ) {
            setLicenseStatus(localEval);
          }
        }

        const syncDecision = shouldRunPeriodicSync(
          latestStatus,
          Date.now(),
          retryCountRef.current,
          lastSyncAttemptRef.current
        );
        if (syncDecision.shouldSync) {
          await runSharedLicenseSync(deviceId, {
            force: true,
            countAgainstCap: syncDecision.countAgainstRetryCap,
          });
        }

        schedulePeriodicCheck();
      }, 60000);
    };

    schedulePeriodicCheck();

    const unsubscribeReconnect = subscribeToNetworkReconnect(() => {
      const current = licenseStatusRef.current;
      const forceImmediate = Boolean(
        current?.needsServerRegistration || current?.inOfflineGrace
      );
      void runSharedLicenseSync(deviceId, {
        force: forceImmediate,
        countAgainstCap: false,
      });
    });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      unsubscribeReconnect();
    };
  }, [deviceId, hasLicenseStatus, runSharedLicenseSync]);

  const handleRetry = async () => {
    if (retryInFlightRef.current) return;
    retryInFlightRef.current = true;
    lastSyncAttemptRef.current = Date.now();
    try {
      const result = await forceRecheck();
      setLicenseStatus(result);
    } finally {
      retryInFlightRef.current = false;
    }
  };

  const handleTrialCheckAgain = async (): Promise<LicenseStatus | null> => {
    // Reuse the shared in-flight guard used by startup, reconnect, and periodic sync.
    if (retryInFlightRef.current || !deviceId) return null;
    retryInFlightRef.current = true;
    lastSyncAttemptRef.current = Date.now();
    try {
      const result = await refreshLicenseInBackground(deviceId);
      if (isMountedRef.current) {
        if (
          result.status === "approved" &&
          !result.needsServerRegistration &&
          !result.inOfflineGrace
        ) {
          retryCountRef.current = 0;
        }
        setLicenseStatus(result);
      }
      return result;
    } finally {
      retryInFlightRef.current = false;
    }
  };

  // Still loading
  if (!appReady || !licenseStatus) {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor="transparent" translucent={true} />
        <SafeAreaView style={styles.loading} edges={["top", "bottom"]}>
          <View style={styles.splashLogoCircle}>
            <Text style={styles.splashLogoText}>OD</Text>
          </View>
          <Text style={styles.splashTitle}>Order Dost</Text>
          <View style={styles.splashAccentLine} />
          <ActivityIndicator size="large" color="#38BDF8" style={{ marginTop: 8 }} />
          <Text style={styles.loadingText}>Starting Order Dost...</Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  // Denied — full screen lock
  if (licenseStatus.status === "denied") {
    return (
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor="transparent" translucent={true} />
        <SafeAreaView style={{ flex: 1, backgroundColor: "#101522" }} edges={["top", "bottom"]}>
          <LicenseLock
            deviceId={deviceId}
            code={licenseStatus.code}
            reason={licenseStatus.reason}
            errorDetail={licenseStatus.errorDetail}
            verifiedAtMs={licenseStatus.verifiedAtMs}
            graceDaysLeft={licenseStatus.graceDaysLeft}
            onRetry={handleRetry}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  // Approved (active, trial, or offline) — load app normally
  return (
    <SafeAreaProvider>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <AppDataProvider>
              <StockProvider>
                <ProductReturnsProvider>
                  <SalesTargetProvider>
                    <TaxRatesProvider>
                      <ThemeProvider>
                        <OrderProvider>
                          <ActivityLogProvider>
                            <LicenseProvider
                              deviceId={deviceId}
                              licenseStatus={licenseStatus}
                              checkAgain={handleTrialCheckAgain}
                            >
                              <ThemedAppShell
                                licenseStatus={licenseStatus}
                                onCheckAgain={handleTrialCheckAgain}
                              />
                            </LicenseProvider>
                          </ActivityLogProvider>
                        </OrderProvider>
                      </ThemeProvider>
                    </TaxRatesProvider>
                  </SalesTargetProvider>
                </ProductReturnsProvider>
              </StockProvider>
            </AppDataProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: "#101522",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  splashLogoCircle: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: "#2554F5",
    alignItems: "center",
    justifyContent: "center",
  },
  splashLogoText: {
    fontSize: 28,
    color: "#FFFFFF",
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
    backgroundColor: "#38BDF8",
  },
  loadingText: {
    fontSize: 14,
    color: "#FFFFFFDD",
    fontFamily: "Inter_500Medium",
  },
});
