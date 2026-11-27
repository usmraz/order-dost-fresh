import { ABSPolicy } from "@/context/AppDataContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const PERMISSION_ASKED_KEY = "order_dost_abs_notif_permission_asked_v1";
const SENT_MILESTONES_KEY = "order_dost_abs_notif_sent_v1";
const SCHEDULED_MILESTONES_KEY = "order_dost_abs_notif_scheduled_v1";
const LAST_DAILY_CHECK_KEY = "order_dost_abs_notif_last_daily_v1";
const ABS_CHANNEL_ID = "abs-ending-reminders";

const MILESTONES = [7, 3, 0] as const;

let handlerConfigured = false;

export function configureNotificationHandler() {
  if (handlerConfigured || Platform.OS === "web") return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ABS_CHANNEL_ID, {
    name: "ABS Policy Reminders",
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#7A2B83",
  });
}

/**
 * Ask notification permission once on first ABS screen open.
 * If denied, never blocks the app and skips notifications cleanly.
 */
export async function requestAbsNotificationPermissionOnce(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  configureNotificationHandler();

  try {
    await ensureAndroidChannel();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      await AsyncStorage.setItem(PERMISSION_ASKED_KEY, "true");
      return true;
    }

    const alreadyAsked = await AsyncStorage.getItem(PERMISSION_ASKED_KEY);
    if (alreadyAsked === "true") {
      return false;
    }

    await AsyncStorage.setItem(PERMISSION_ASKED_KEY, "true");
    const req = await Notifications.requestPermissionsAsync();
    return req.granted;
  } catch {
    return false;
  }
}

export async function hasNotificationPermission(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    const perm = await Notifications.getPermissionsAsync();
    return perm.granted;
  } catch {
    return false;
  }
}

function parseLocalYMD(dateStr: string): Date | null {
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    return isNaN(d.getTime()) ? null : d;
  }
  const fallback = new Date(dateStr);
  if (isNaN(fallback.getTime())) return null;
  fallback.setHours(0, 0, 0, 0);
  return fallback;
}

function getTodayStart(): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function isActiveToday(policy: ABSPolicy, today: Date): { active: boolean; daysLeft: number } {
  if (!policy.active) return { active: false, daysLeft: -1 };
  const start = parseLocalYMD(policy.startDate);
  const end = parseLocalYMD(policy.endDate);
  if (!start || !end) return { active: false, daysLeft: -1 };
  if (today < start) return { active: false, daysLeft: -1 };

  const diffMs = end.getTime() - today.getTime();
  const daysLeft = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) return { active: false, daysLeft };
  return { active: true, daysLeft };
}

async function readJsonMap<T>(key: string): Promise<Record<string, T>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function milestoneKey(policy: ABSPolicy, milestone: number): string {
  return `${policy.id}::${policy.endDate}::${milestone}`;
}

function buildNotificationContent(policy: ABSPolicy, milestone: number) {
  return {
    title: "ABS Ending Soon",
    body: `${policy.name} ends in ${milestone} days - ${policy.endDate}. Tap to view.`,
    data: { screen: "/settings/abs", policyId: policy.id },
    ...(Platform.OS === "android" ? { channelId: ABS_CHANNEL_ID } : {}),
  };
}

/**
 * Checks all active ABS policies for 7-day, 3-day, and 0-day (last day) milestones,
 * sends immediate local notifications for reached milestones (once per policy/milestone),
 * and schedules upcoming 9:00 AM reminders for future milestones so the once-daily check
 * works even if the app is closed on that day.
 */
export async function checkAndSyncAbsNotifications(policies: ABSPolicy[]): Promise<void> {
  if (Platform.OS === "web") return;
  configureNotificationHandler();

  try {
    const granted = await hasNotificationPermission();
    if (!granted) return;

    await ensureAndroidChannel();

    const sentMap = await readJsonMap<boolean>(SENT_MILESTONES_KEY);
    const scheduledMap = await readJsonMap<{ notifId: string; fireAt: number }>(
      SCHEDULED_MILESTONES_KEY
    );

    const today = getTodayStart();
    const now = Date.now();

    // Mark any previously scheduled future notifications whose fireAt time has already passed
    let sentUpdated = false;
    let scheduledUpdated = false;

    for (const [key, entry] of Object.entries(scheduledMap)) {
      if (now >= entry.fireAt) {
        sentMap[key] = true;
        delete scheduledMap[key];
        sentUpdated = true;
        scheduledUpdated = true;
      }
    }

    // Cancel all existing future ABS scheduled notifications and re-sync cleanly
    for (const entry of Object.values(scheduledMap)) {
      await Notifications.cancelScheduledNotificationAsync(entry.notifId).catch(() => {});
    }
    const nextScheduledMap: Record<string, { notifId: string; fireAt: number }> = {};
    if (Object.keys(scheduledMap).length > 0) {
      scheduledUpdated = true;
    }

    for (const policy of policies) {
      const { active, daysLeft } = isActiveToday(policy, today);
      if (!active) continue;

      const endDate = parseLocalYMD(policy.endDate);
      if (!endDate) continue;

      for (const milestone of MILESTONES) {
        const key = milestoneKey(policy, milestone);
        if (sentMap[key]) continue;

        if (daysLeft === milestone) {
          // Reached milestone today — fire local notification once immediately
          await Notifications.scheduleNotificationAsync({
            content: buildNotificationContent(policy, milestone),
            trigger: null,
          });
          sentMap[key] = true;
          sentUpdated = true;
        } else if (daysLeft > milestone) {
          // Future milestone — schedule for 9:00 AM on that milestone day
          const fireDate = new Date(endDate.getTime());
          fireDate.setDate(fireDate.getDate() - milestone);
          fireDate.setHours(9, 0, 0, 0);

          if (fireDate.getTime() > now) {
            const notifId = await Notifications.scheduleNotificationAsync({
              content: buildNotificationContent(policy, milestone),
              trigger: {
                type: Notifications.SchedulableTriggerInputTypes.DATE,
                date: fireDate,
              },
            });
            nextScheduledMap[key] = { notifId, fireAt: fireDate.getTime() };
            scheduledUpdated = true;
          }
        }
      }
    }

    if (sentUpdated) {
      await AsyncStorage.setItem(SENT_MILESTONES_KEY, JSON.stringify(sentMap));
    }
    if (scheduledUpdated || Object.keys(nextScheduledMap).length > 0) {
      await AsyncStorage.setItem(SCHEDULED_MILESTONES_KEY, JSON.stringify(nextScheduledMap));
    }
    await AsyncStorage.setItem(LAST_DAILY_CHECK_KEY, new Date().toISOString().split("T")[0]);
  } catch (err) {
    console.warn("ABS notification check skipped:", err);
  }
}

export async function runDailyCheckIfNeeded(policies: ABSPolicy[]): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const todayStr = new Date().toISOString().split("T")[0];
    const lastDay = await AsyncStorage.getItem(LAST_DAILY_CHECK_KEY);
    if (lastDay !== todayStr) {
      await checkAndSyncAbsNotifications(policies);
    }
  } catch {}
}
