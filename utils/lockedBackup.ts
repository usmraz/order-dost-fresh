import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";

const APP_DATA_STORAGE_KEY = "order_dost_app_data_v5";
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatBackupTimestamp(d: Date): string {
  return `${pad2(d.getDate())}-${MONTHS[d.getMonth()]}-${d.getFullYear()}-${pad2(
    d.getHours()
  )}-${pad2(d.getMinutes())}`;
}

/**
 * Exports a read-only backup JSON of stored AppData from AsyncStorage so locked users
 * can still back up their orders, products, discounts, and ABS policies before renewing.
 */
export async function exportStoredDataBackup(): Promise<{
  fileName: string;
  message: string;
}> {
  const now = new Date();
  const raw = await AsyncStorage.getItem(APP_DATA_STORAGE_KEY);
  let parsed: Record<string, unknown> = {};
  if (raw) {
    try {
      const candidate = JSON.parse(raw);
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      parsed = {};
    }
  }

  const payload = {
    app: "Order Dost",
    version: 1,
    createdAt: now.toISOString(),
    products: Array.isArray(parsed.products) ? parsed.products : [],
    categoryDiscounts:
      parsed.categoryDiscounts && typeof parsed.categoryDiscounts === "object"
        ? parsed.categoryDiscounts
        : {},
    absPolicies: Array.isArray(parsed.absPolicies) ? parsed.absPolicies : [],
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
  };

  const jsonText = JSON.stringify(payload, null, 2);
  const fileName = `order-dost-backup-${formatBackupTimestamp(now)}.json`;

  if (Platform.OS === "web") {
    await Share.share({ message: jsonText, title: fileName });
    return { fileName, message: `Prepared ${fileName} for sharing.` };
  }

  const baseDir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!baseDir) {
    await Share.share({ message: jsonText, title: fileName });
    return { fileName, message: `Shared ${fileName}.` };
  }

  const fileUri = `${baseDir}${fileName}`;
  await FileSystem.writeAsStringAsync(fileUri, jsonText, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: "application/json",
      UTI: "public.json",
      dialogTitle: `Share ${fileName}`,
    });
    return { fileName, message: `Backup ${fileName} ready to save or share.` };
  }

  await Share.share({ message: jsonText, title: fileName });
  return { fileName, message: `Shared ${fileName}.` };
}
