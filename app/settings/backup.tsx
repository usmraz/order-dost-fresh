import {
  Category,
  CategoryDiscountRates,
  Product,
} from "@/constants/defaultData";
import { ABSPolicy,
 ArchivedOrder,
 useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import * as Sharing from "expo-sharing";
import React,
 { useCallback,
 useEffect,
 useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type SectionKey = "products" | "categoryDiscounts" | "absPolicies" | "orders";

type SelectionMap = Record<SectionKey, boolean>;

interface BackupPayload {
  app?: string;
  version?: number;
  createdAt?: string;
  products?: Product[];
  categoryDiscounts?: Record<Category, CategoryDiscountRates>;
  absPolicies?: ABSPolicy[];
  orders?: ArchivedOrder[];
}

interface BackupSaveResult {
  fileName: string;
  uri: string;
  locationLabel: string;
  createdAt: Date;
  includedText: string;
  sizeBytes: number;
  jsonContent: string;
}

interface BackupFileEntry {
  name: string;
  uri: string;
  sizeBytes?: number;
  date: Date | null;
  isSaf: boolean;
}

interface RestorePreview {
  fileName: string;
  backupDateLabel: string;
  containsText: string;
  available: SelectionMap;
  counts: Record<SectionKey, number>;
  payload: BackupPayload;
}

const SAF_DIR_STORAGE_KEY = "order_dost_backups_saf_dir_v1";
const DISPLAY_DOWNLOADS_PATH = "Downloads / OrderDost / Backups";
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const DEFAULT_SELECTION: SelectionMap = {
  products: true,
  categoryDiscounts: true,
  absPolicies: true,
  orders: true,
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatTimestampForFile(d: Date): string {
  const dd = pad2(d.getDate());
  const mmm = MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  return `${dd}-${mmm}-${yyyy}-${hh}-${mm}`;
}

function formatHumanDate(d: Date): string {
  const dd = pad2(d.getDate());
  const mmm = MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  return `${dd} ${mmm} ${yyyy}, ${hh}:${mm}`;
}

function parseDateFromFilename(name: string): Date | null {
  const match = name.match(/(\d{2})-([A-Za-z]{3})-(\d{4})-(\d{2})-(\d{2})\.json$/i);
  if (!match) return null;
  const [, ddStr, mmmStr, yyyyStr, hhStr, mmStr] = match;
  const monthIdx = MONTHS.findIndex((m) => m.toLowerCase() === mmmStr.toLowerCase());
  if (monthIdx < 0) return null;
  const parsed = new Date(
    Number(yyyyStr),
    monthIdx,
    Number(ddStr),
    Number(hhStr),
    Number(mmStr),
    0,
    0
  );
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getNameFromUri(uri: string): string {
  const decoded = decodeURIComponent(uri);
  const afterColon = decoded.includes(":") ? decoded.split(":").pop() ?? decoded : decoded;
  const parts = afterColon.split("/");
  return parts[parts.length - 1] || decoded;
}

function getFallbackDirUri(): string | null {
  if (!FileSystem.documentDirectory) return null;
  return `${FileSystem.documentDirectory}OrderDost/Backups/`;
}

async function ensureFallbackDir(): Promise<string> {
  const dir = getFallbackDirUri();
  if (!dir) throw new Error("Local storage directory is unavailable.");
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

async function getSavedSafDirIfValid(): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  try {
    const saved = await AsyncStorage.getItem(SAF_DIR_STORAGE_KEY);
    if (!saved) return null;
    await FileSystem.StorageAccessFramework.readDirectoryAsync(saved);
    return saved;
  } catch {
    await AsyncStorage.removeItem(SAF_DIR_STORAGE_KEY).catch(() => {});
    return null;
  }
}

async function findOrCreateSafSubdir(parentUri: string, folderName: string): Promise<string> {
  const { StorageAccessFramework } = FileSystem;
  const children = await StorageAccessFramework.readDirectoryAsync(parentUri);
  const existing = children.find(
    (childUri) => getNameFromUri(childUri).toLowerCase() === folderName.toLowerCase()
  );
  if (existing) return existing;
  return await StorageAccessFramework.makeDirectoryAsync(parentUri, folderName);
}

async function requestAndroidBackupsSafDir(): Promise<string | null> {
  if (Platform.OS !== "android") return null;
  const existing = await getSavedSafDirIfValid();
  if (existing) return existing;

  const { StorageAccessFramework } = FileSystem;
  const initialUri = StorageAccessFramework.getUriForDirectoryInRoot("Download");
  const perm = await StorageAccessFramework.requestDirectoryPermissionsAsync(initialUri);
  if (!perm.granted || !perm.directoryUri) {
    return null;
  }

  let targetDir = perm.directoryUri;
  const pickedName = getNameFromUri(targetDir).toLowerCase();

  if (pickedName === "backups") {
    // User directly picked Backups folder
  } else if (pickedName === "orderdost") {
    targetDir = await findOrCreateSafSubdir(targetDir, "Backups");
  } else {
    const orderDostUri = await findOrCreateSafSubdir(targetDir, "OrderDost");
    targetDir = await findOrCreateSafSubdir(orderDostUri, "Backups");
  }

  await AsyncStorage.setItem(SAF_DIR_STORAGE_KEY, targetDir);
  return targetDir;
}

function buildSummaryText(counts: Partial<Record<SectionKey, number>>): string {
  const parts: string[] = [];
  if (counts.products !== undefined) parts.push(`${counts.products} Products`);
  if (counts.categoryDiscounts !== undefined) {
    parts.push(`${counts.categoryDiscounts} Category Discounts`);
  }
  if (counts.absPolicies !== undefined) parts.push(`${counts.absPolicies} ABS Policies`);
  if (counts.orders !== undefined) parts.push(`${counts.orders} Archived Orders`);
  return parts.join(", ");
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function validateAndParseBackup(rawText: string, fileName?: string): RestorePreview {
  if (fileName && !fileName.toLowerCase().endsWith(".json")) {
    throw new Error("Invalid backup file");
  }
  if (!rawText || !rawText.trim()) {
    throw new Error("Invalid backup file");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    throw new Error("Invalid backup file");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid backup file");
  }

  const available: SelectionMap = {
    products: false,
    categoryDiscounts: false,
    absPolicies: false,
    orders: false,
  };
  const counts: Record<SectionKey, number> = {
    products: 0,
    categoryDiscounts: 0,
    absPolicies: 0,
    orders: 0,
  };

  if (parsed.products !== undefined) {
    if (!Array.isArray(parsed.products)) throw new Error("Invalid backup file");
    const validProducts = parsed.products.every(
      (p: any) =>
        p &&
        typeof p === "object" &&
        !Array.isArray(p) &&
        typeof p.code === "string" &&
        typeof p.name === "string" &&
        typeof p.category === "string" &&
        typeof p.packSize === "string" &&
        isFiniteNumber(p.pricePerPack) &&
        p.pricePerPack >= 0
    );
    if (!validProducts) throw new Error("Invalid backup file");
    available.products = true;
    counts.products = parsed.products.length;
  }

  if (parsed.categoryDiscounts !== undefined) {
    if (
      !parsed.categoryDiscounts ||
      typeof parsed.categoryDiscounts !== "object" ||
      Array.isArray(parsed.categoryDiscounts)
    ) {
      throw new Error("Invalid backup file");
    }
    const entries = Object.values(parsed.categoryDiscounts);
    if (entries.length === 0) throw new Error("Invalid backup file");
    const validDiscounts = entries.every(
      (r: any) =>
        r &&
        typeof r === "object" &&
        !Array.isArray(r) &&
        isFiniteNumber(r.Cash) &&
        isFiniteNumber(r.BG) &&
        isFiniteNumber(r.Credit) &&
        r.Cash >= 0 && r.Cash <= 100 &&
        r.BG >= 0 && r.BG <= 100 &&
        r.Credit >= 0 && r.Credit <= 100
    );
    if (!validDiscounts) throw new Error("Invalid backup file");
    available.categoryDiscounts = true;
    counts.categoryDiscounts = entries.length;
  }

  if (parsed.absPolicies !== undefined) {
    if (!Array.isArray(parsed.absPolicies)) throw new Error("Invalid backup file");
    const validAbs = parsed.absPolicies.every(
      (p: any) =>
        p &&
        typeof p === "object" &&
        !Array.isArray(p) &&
        typeof p.id === "string" &&
        typeof p.name === "string" &&
        typeof p.startDate === "string" &&
        typeof p.endDate === "string" &&
        typeof p.active === "boolean" &&
        isFiniteNumber(p.extraDiscountPercent) &&
        p.extraDiscountPercent >= 0 &&
        isFiniteNumber(p.absAmount) &&
        p.absAmount >= 0 &&
        Array.isArray(p.productCodes) &&
        p.productCodes.every((code: any) => typeof code === "string")
    );
    if (!validAbs) throw new Error("Invalid backup file");
    available.absPolicies = true;
    counts.absPolicies = parsed.absPolicies.length;
  }

  if (parsed.orders !== undefined) {
    if (!Array.isArray(parsed.orders)) throw new Error("Invalid backup file");
    const validOrders = parsed.orders.every(
      (o: any) =>
        o &&
        typeof o === "object" &&
        !Array.isArray(o) &&
        typeof o.id === "string" &&
        typeof o.date === "string" &&
        ["Cash", "BG", "Credit", "ABS"].includes(o.paymentMode) &&
        ["Regular", "ABS"].includes(o.cashType) &&
        isFiniteNumber(o.grossTotal) &&
        isFiniteNumber(o.totalDiscount) &&
        isFiniteNumber(o.netTotal) &&
        typeof o.smsText === "string" &&
        Array.isArray(o.items) &&
        o.items.every(
          (item: any) =>
            item &&
            typeof item === "object" &&
            !Array.isArray(item) &&
            typeof item.productCode === "string" &&
            typeof item.productName === "string" &&
            isFiniteNumber(item.quantity) &&
            item.quantity > 0 &&
            isFiniteNumber(item.netValue) &&
            (item.pricePerPack === undefined || isFiniteNumber(item.pricePerPack))
        ) &&
        (o.whtRate === undefined || isFiniteNumber(o.whtRate)) &&
        (o.whtAmount === undefined || isFiniteNumber(o.whtAmount)) &&
        (o.finalAmount === undefined || isFiniteNumber(o.finalAmount))
    );
    if (!validOrders) throw new Error("Invalid backup file");
    available.orders = true;
    counts.orders = parsed.orders.length;
  }

  if (
    !available.products &&
    !available.categoryDiscounts &&
    !available.absPolicies &&
    !available.orders
  ) {
    throw new Error("Invalid backup file");
  }

  const summaryCounts: Partial<Record<SectionKey, number>> = {};
  if (available.products) summaryCounts.products = counts.products;
  if (available.categoryDiscounts) summaryCounts.categoryDiscounts = counts.categoryDiscounts;
  if (available.absPolicies) summaryCounts.absPolicies = counts.absPolicies;
  if (available.orders) summaryCounts.orders = counts.orders;

  let backupDateLabel = "Unknown date";
  if (typeof parsed.createdAt === "string") {
    const d = new Date(parsed.createdAt);
    if (!isNaN(d.getTime())) {
      backupDateLabel = formatHumanDate(d);
    }
  } else if (fileName) {
    const d = parseDateFromFilename(fileName);
    if (d) backupDateLabel = formatHumanDate(d);
  }

  return {
    fileName: fileName ?? "backup.json",
    backupDateLabel,
    containsText: buildSummaryText(summaryCounts),
    available,
    counts,
    payload: parsed as BackupPayload,
  };
}

export default function BackupManagerScreen() {
  const { colors } = useTheme();
  const { importData, data } = useAppData();
  const insets = useSafeAreaInsets();
  const headerTopPad = Platform.OS === "web" ? 16 : 8;

  // Backup checkboxes (all ticked by default)
  const [backupSelection, setBackupSelection] = useState<SelectionMap>({ ...DEFAULT_SELECTION });
  const [backupError, setBackupError] = useState("");
  const [savingBackup, setSavingBackup] = useState(false);
  const [lastBackup, setLastBackup] = useState<BackupSaveResult | null>(null);
  const [viewFileModal, setViewFileModal] = useState<BackupSaveResult | null>(null);

  // Restore state
  const [restoreError, setRestoreError] = useState("");
  const [restoreSuccess, setRestoreSuccess] = useState("");
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [restoreSelection, setRestoreSelection] = useState<SelectionMap>({ ...DEFAULT_SELECTION });
  const [restoring, setRestoring] = useState(false);

  // Saved backup files list
  const [backupFiles, setBackupFiles] = useState<BackupFileEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [hasDownloadsAccess, setHasDownloadsAccess] = useState(Platform.OS !== "android");

  const loadBackupFiles = useCallback(async () => {
    if (Platform.OS === "web") {
      setBackupFiles([]);
      return;
    }
    setLoadingFiles(true);
    try {
      const entries: BackupFileEntry[] = [];
      const seenNames = new Set<string>();

      const safDir = await getSavedSafDirIfValid();
      setHasDownloadsAccess(Platform.OS !== "android" || safDir !== null);

      if (safDir) {
        try {
          const childUris = await FileSystem.StorageAccessFramework.readDirectoryAsync(safDir);
          for (const uri of childUris) {
            const name = getNameFromUri(uri);
            if (!name.toLowerCase().endsWith(".json")) continue;
            let sizeBytes: number | undefined;
            try {
              const info = await FileSystem.getInfoAsync(uri);
              if (info.exists && !info.isDirectory && "size" in info) {
                sizeBytes = info.size;
              }
            } catch {}
            seenNames.add(name);
            entries.push({
              name,
              uri,
              sizeBytes,
              date: parseDateFromFilename(name),
              isSaf: true,
            });
          }
        } catch {}
      }

      const fallbackDir = getFallbackDirUri();
      if (fallbackDir) {
        try {
          const dirInfo = await FileSystem.getInfoAsync(fallbackDir);
          if (dirInfo.exists && dirInfo.isDirectory) {
            const names = await FileSystem.readDirectoryAsync(fallbackDir);
            for (const name of names) {
              if (!name.toLowerCase().endsWith(".json") || seenNames.has(name)) continue;
              const uri = `${fallbackDir}${name}`;
              let sizeBytes: number | undefined;
              let modDate: Date | null = parseDateFromFilename(name);
              try {
                const info = await FileSystem.getInfoAsync(uri);
                if (info.exists && !info.isDirectory) {
                  if ("size" in info) sizeBytes = info.size;
                  if (!modDate && "modificationTime" in info && info.modificationTime) {
                    modDate = new Date(info.modificationTime * 1000);
                  }
                }
              } catch {}
              entries.push({
                name,
                uri,
                sizeBytes,
                date: modDate,
                isSaf: false,
              });
            }
          }
        } catch {}
      }

      entries.sort((a, b) => {
        const ta = a.date ? a.date.getTime() : 0;
        const tb = b.date ? b.date.getTime() : 0;
        if (tb !== ta) return tb - ta;
        return b.name.localeCompare(a.name);
      });

      setBackupFiles(entries);
    } finally {
      setLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    loadBackupFiles();
  }, [loadBackupFiles]);

  const toggleBackupKey = (key: SectionKey) => {
    Haptics.selectionAsync();
    setBackupSelection((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (next.products || next.categoryDiscounts || next.absPolicies || next.orders) {
        setBackupError("");
      }
      return next;
    });
  };

  const toggleRestoreKey = (key: SectionKey) => {
    Haptics.selectionAsync();
    setRestoreSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const writeFileToStorage = async (
    baseNameWithoutExt: string,
    jsonText: string,
    promptDownloadsIfNeeded: boolean
  ): Promise<{ fileName: string; uri: string; locationLabel: string }> => {
    if (Platform.OS === "web") {
      if (typeof window !== "undefined" && typeof document !== "undefined") {
        const blob = new Blob([jsonText], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${baseNameWithoutExt}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
      return {
        fileName: `${baseNameWithoutExt}.json`,
        uri: "",
        locationLabel: "Browser Downloads",
      };
    }

    if (Platform.OS === "android") {
      const safDir = promptDownloadsIfNeeded
        ? await requestAndroidBackupsSafDir()
        : await getSavedSafDirIfValid();

      if (safDir) {
        setHasDownloadsAccess(true);
        const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
          safDir,
          baseNameWithoutExt,
          "application/json"
        );
        await FileSystem.StorageAccessFramework.writeAsStringAsync(fileUri, jsonText, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        return {
          fileName: getNameFromUri(fileUri),
          uri: fileUri,
          locationLabel: DISPLAY_DOWNLOADS_PATH,
        };
      }
    }

    const fallbackDir = await ensureFallbackDir();
    const fileName = `${baseNameWithoutExt}.json`;
    const fileUri = `${fallbackDir}${fileName}`;
    await FileSystem.writeAsStringAsync(fileUri, jsonText, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return {
      fileName,
      uri: fileUri,
      locationLabel:
        Platform.OS === "android"
          ? "App Storage / OrderDost / Backups"
          : "On My Device / OrderDost / Backups",
    };
  };

  const handleCreateBackup = async () => {
    const anySelected =
      backupSelection.products ||
      backupSelection.categoryDiscounts ||
      backupSelection.absPolicies ||
      backupSelection.orders;

    if (!anySelected) {
      setBackupError("Please select at least 1 item to backup");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }

    setBackupError("");
    setSavingBackup(true);

    try {
      const now = new Date();
      const payload: BackupPayload = {
        app: "Order Dost",
        version: 1,
        createdAt: now.toISOString(),
      };
      const counts: Partial<Record<SectionKey, number>> = {};

      if (backupSelection.products) {
        payload.products = data.products;
        counts.products = data.products.length;
      }
      if (backupSelection.categoryDiscounts) {
        payload.categoryDiscounts = data.categoryDiscounts;
        counts.categoryDiscounts = Object.keys(data.categoryDiscounts).length;
      }
      if (backupSelection.absPolicies) {
        payload.absPolicies = data.absPolicies;
        counts.absPolicies = data.absPolicies.length;
      }
      if (backupSelection.orders) {
        payload.orders = data.orders;
        counts.orders = data.orders.length;
      }

      const jsonText = JSON.stringify(payload, null, 2);
      const baseName = `order-dost-backup-${formatTimestampForFile(now)}`;
      const saved = await writeFileToStorage(baseName, jsonText, true);

      setLastBackup({
        fileName: saved.fileName,
        uri: saved.uri,
        locationLabel: saved.locationLabel,
        createdAt: now,
        includedText: buildSummaryText(counts),
        sizeBytes: jsonText.length,
        jsonContent: jsonText,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await loadBackupFiles();
    } catch (err: any) {
      setBackupError(err?.message ?? "Could not create backup file.");
    } finally {
      setSavingBackup(false);
    }
  };

  const handleShareFile = async (uri: string, fileName: string, cachedContent?: string) => {
    try {
      if (Platform.OS === "web") {
        if (cachedContent) {
          await Share.share({ message: cachedContent, title: fileName });
        }
        return;
      }

      let shareUri = uri;
      if (!shareUri || shareUri.startsWith("content://")) {
        const content =
          cachedContent ??
          (await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.UTF8 }));
        const cacheUri = `${FileSystem.cacheDirectory}${fileName}`;
        await FileSystem.writeAsStringAsync(cacheUri, content, {
          encoding: FileSystem.EncodingType.UTF8,
        });
        shareUri = cacheUri;
      }

      const available = await Sharing.isAvailableAsync();
      if (available) {
        await Sharing.shareAsync(shareUri, {
          mimeType: "application/json",
          UTI: "public.json",
          dialogTitle: `Share ${fileName}`,
        });
      } else {
        const content =
          cachedContent ??
          (await FileSystem.readAsStringAsync(shareUri, {
            encoding: FileSystem.EncodingType.UTF8,
          }));
        await Share.share({ message: content, title: fileName });
      }
    } catch {
      setBackupError("Could not share backup file.");
    }
  };

  const handleViewBackupFile = async (entry: BackupSaveResult) => {
    setViewFileModal(entry);
  };

  const handleConnectDownloads = async () => {
    try {
      const dir = await requestAndroidBackupsSafDir();
      if (dir) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await loadBackupFiles();
      }
    } catch {}
  };

  const openRestorePreviewFromText = (rawText: string, fileName: string) => {
    setRestoreError("");
    setRestoreSuccess("");
    try {
      const preview = validateAndParseBackup(rawText, fileName);
      setRestorePreview(preview);
      setRestoreSelection({
        products: preview.available.products,
        categoryDiscounts: preview.available.categoryDiscounts,
        absPolicies: preview.available.absPolicies,
        orders: preview.available.orders,
      });
    } catch {
      setRestorePreview(null);
      setRestoreError("Invalid backup file");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const handlePickRestoreFile = async () => {
    setRestoreError("");
    setRestoreSuccess("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/json", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      if (!asset.name || !asset.name.toLowerCase().endsWith(".json")) {
        setRestoreError("Invalid backup file");
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        return;
      }

      let rawText = "";
      if (Platform.OS === "web") {
        if (asset.file) {
          rawText = await asset.file.text();
        } else {
          const resp = await fetch(asset.uri);
          rawText = await resp.text();
        }
      } else {
        rawText = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      openRestorePreviewFromText(rawText, asset.name);
    } catch {
      setRestoreError("Invalid backup file");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const handleRestoreFromListEntry = async (entry: BackupFileEntry) => {
    setRestoreError("");
    setRestoreSuccess("");
    try {
      const rawText = await FileSystem.readAsStringAsync(entry.uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      openRestorePreviewFromText(rawText, entry.name);
    } catch {
      setRestoreError("Invalid backup file");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;

    const anyTicked =
      (restorePreview.available.products && restoreSelection.products) ||
      (restorePreview.available.categoryDiscounts && restoreSelection.categoryDiscounts) ||
      (restorePreview.available.absPolicies && restoreSelection.absPolicies) ||
      (restorePreview.available.orders && restoreSelection.orders);

    if (!anyTicked) {
      return;
    }

    setRestoring(true);
    try {
      // Safety backup before restore
      const now = new Date();
      const safetyPayload: BackupPayload = {
        app: "Order Dost",
        version: 1,
        createdAt: now.toISOString(),
        products: data.products,
        categoryDiscounts: data.categoryDiscounts,
        absPolicies: data.absPolicies,
        orders: data.orders,
      };
      const safetyJson = JSON.stringify(safetyPayload, null, 2);
      const safetyName = `backup-before-restore-${formatTimestampForFile(now)}`;
      await writeFileToStorage(safetyName, safetyJson, false);

      // Apply ONLY ticked sections; keep unticked sections unchanged
      const restoredCounts: Partial<Record<SectionKey, number>> = {};

      const nextProducts =
        restorePreview.available.products &&
        restoreSelection.products &&
        restorePreview.payload.products
          ? restorePreview.payload.products
          : data.products;
      if (restorePreview.available.products && restoreSelection.products) {
        restoredCounts.products = nextProducts.length;
      }

      const nextCategoryDiscounts =
        restorePreview.available.categoryDiscounts &&
        restoreSelection.categoryDiscounts &&
        restorePreview.payload.categoryDiscounts
          ? restorePreview.payload.categoryDiscounts
          : data.categoryDiscounts;
      if (restorePreview.available.categoryDiscounts && restoreSelection.categoryDiscounts) {
        restoredCounts.categoryDiscounts = Object.keys(nextCategoryDiscounts).length;
      }

      const nextAbsPolicies =
        restorePreview.available.absPolicies &&
        restoreSelection.absPolicies &&
        restorePreview.payload.absPolicies
          ? restorePreview.payload.absPolicies
          : data.absPolicies;
      if (restorePreview.available.absPolicies && restoreSelection.absPolicies) {
        restoredCounts.absPolicies = nextAbsPolicies.length;
      }

      const nextOrders =
        restorePreview.available.orders &&
        restoreSelection.orders &&
        restorePreview.payload.orders
          ? restorePreview.payload.orders
          : data.orders;
      if (restorePreview.available.orders && restoreSelection.orders) {
        restoredCounts.orders = nextOrders.length;
      }

      importData({
        products: nextProducts,
        categoryDiscounts: nextCategoryDiscounts,
        absPolicies: nextAbsPolicies,
        orders: nextOrders,
      });

      setRestorePreview(null);
      setRestoreError("");
      setRestoreSuccess(`Restored: ${buildSummaryText(restoredCounts)}`);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await loadBackupFiles();
    } catch {
      setRestoreError("Could not complete restore. Your existing data was not changed.");
    } finally {
      setRestoring(false);
    }
  };

  const handleDeleteBackupFile = (entry: BackupFileEntry) => {
    confirmAction(
      "Delete Backup",
      `Delete "${entry.name}"? This cannot be undone.`,
      async () => {
        try {
          if (entry.isSaf) {
            await FileSystem.StorageAccessFramework.deleteAsync(entry.uri, { idempotent: true });
          } else {
            await FileSystem.deleteAsync(entry.uri, { idempotent: true });
          }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          await loadBackupFiles();
        } catch {
          setBackupError("Could not delete backup file.");
        }
      },
      "Delete"
    );
  };

  const itemDefs: { key: SectionKey; label: string; count: number }[] = [
    { key: "products", label: "Products", count: data.products.length },
    {
      key: "categoryDiscounts",
      label: "Category Discounts",
      count: Object.keys(data.categoryDiscounts).length,
    },
    { key: "absPolicies", label: "ABS Policies", count: data.absPolicies.length },
    { key: "orders", label: "Archived Orders", count: data.orders.length },
  ];

  const hasRestoreSelection = restorePreview
    ? (restorePreview.available.products && restoreSelection.products) ||
      (restorePreview.available.categoryDiscounts && restoreSelection.categoryDiscounts) ||
      (restorePreview.available.absPolicies && restoreSelection.absPolicies) ||
      (restorePreview.available.orders && restoreSelection.orders)
    : false;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.headerBg, paddingTop: headerTopPad }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Text style={styles.headerTitleText}>Backup Manager</Text>
          <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>
            Local file backup & selective restore
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. CREATE BACKUP */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>CREATE BACKUP</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Choose what to include in your backup file. Saved as a .json file in{" "}
            {DISPLAY_DOWNLOADS_PATH}.
          </Text>

          <View style={styles.checkboxList}>
            {itemDefs.map((item) => {
              const checked = backupSelection[item.key];
              return (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => toggleBackupKey(item.key)}
                  style={[
                    styles.checkboxRow,
                    {
                      backgroundColor: checked ? `${colors.primary}12` : colors.background,
                      borderColor: checked ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      {
                        backgroundColor: checked ? colors.primary : "transparent",
                        borderColor: checked ? colors.primary : colors.mutedForeground,
                      },
                    ]}
                  >
                    {checked && <Feather name="check" size={13} color="#fff" />}
                  </View>
                  <Text style={[styles.checkboxLabel, { color: colors.foreground }]}>
                    {item.label}
                  </Text>
                  <View style={[styles.countPill, { backgroundColor: colors.secondary }]}>
                    <Text style={[styles.countPillText, { color: colors.foreground }]}>
                      {item.count}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {backupError !== "" && (
            <View
              style={[
                styles.statusMsg,
                {
                  backgroundColor: `${colors.destructive}15`,
                  borderColor: colors.destructive,
                },
              ]}
            >
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.statusText, { color: colors.destructive }]}>
                {backupError}
              </Text>
            </View>
          )}

          <TouchableOpacity
            onPress={handleCreateBackup}
            disabled={savingBackup}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, opacity: savingBackup ? 0.7 : 1 }]}
            activeOpacity={0.85}
          >
            {savingBackup ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Feather name="download" size={17} color="#fff" />
            )}
            <Text style={styles.primaryBtnText}>
              {savingBackup ? "Creating Backup..." : "Create Backup"}
            </Text>
          </TouchableOpacity>

          {lastBackup && (
            <View
              style={[
                styles.successBox,
                {
                  backgroundColor: `${colors.success}14`,
                  borderColor: colors.success,
                },
              ]}
            >
              <View style={styles.successHeader}>
                <Feather name="check-circle" size={17} color={colors.success} />
                <Text style={[styles.successTitle, { color: colors.success }]}>
                  Backup Saved Successfully
                </Text>
              </View>
              <View style={styles.metaRows}>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>File: </Text>
                  {lastBackup.fileName}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Location: </Text>
                  {lastBackup.locationLabel}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Date: </Text>
                  {formatHumanDate(lastBackup.createdAt)}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Included: </Text>
                  {lastBackup.includedText}
                </Text>
              </View>
              <View style={styles.afterSaveActions}>
                <TouchableOpacity
                  onPress={() =>
                    handleShareFile(lastBackup.uri, lastBackup.fileName, lastBackup.jsonContent)
                  }
                  style={[styles.afterSaveBtn, { backgroundColor: colors.primary }]}
                  activeOpacity={0.8}
                >
                  <Feather name="share-2" size={15} color="#fff" />
                  <Text style={styles.afterSaveBtnText}>Share File</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleViewBackupFile(lastBackup)}
                  style={[
                    styles.afterSaveBtn,
                    {
                      backgroundColor: colors.card,
                      borderWidth: 1,
                      borderColor: colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Feather name="folder" size={15} color={colors.foreground} />
                  <Text style={[styles.afterSaveBtnText, { color: colors.foreground }]}>
                    Open Folder / View File
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* 2. RESTORE FROM FILE */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>RESTORE BACKUP</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Pick a .json backup file to preview its contents and choose which items to restore. Your
            current data is auto-saved safely before any restore.
          </Text>

          <TouchableOpacity
            onPress={handlePickRestoreFile}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: colors.secondary,
                borderColor: colors.border,
              },
            ]}
            activeOpacity={0.85}
          >
            <Feather name="upload" size={17} color={colors.foreground} />
            <Text style={[styles.secondaryBtnText, { color: colors.foreground }]}>
              Restore From File
            </Text>
          </TouchableOpacity>

          {restoreError !== "" && (
            <View
              style={[
                styles.statusMsg,
                {
                  backgroundColor: `${colors.destructive}15`,
                  borderColor: colors.destructive,
                },
              ]}
            >
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.statusText, { color: colors.destructive }]}>
                {restoreError}
              </Text>
            </View>
          )}

          {restoreSuccess !== "" && (
            <View
              style={[
                styles.statusMsg,
                {
                  backgroundColor: `${colors.success}15`,
                  borderColor: colors.success,
                },
              ]}
            >
              <Feather name="check-circle" size={15} color={colors.success} />
              <Text style={[styles.statusText, { color: colors.success }]}>
                {restoreSuccess}
              </Text>
            </View>
          )}
        </View>

        {/* 3. SAVED BACKUPS LIST */}
        {Platform.OS !== "web" && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.listHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>
                  SAVED BACKUPS ({backupFiles.length})
                </Text>
                <Text style={[styles.folderSub, { color: colors.mutedForeground }]}>
                  {hasDownloadsAccess
                    ? DISPLAY_DOWNLOADS_PATH
                    : "App Storage / OrderDost / Backups"}
                </Text>
              </View>
              <TouchableOpacity
                onPress={loadBackupFiles}
                style={[styles.iconRefreshBtn, { backgroundColor: colors.secondary }]}
              >
                <Feather name="refresh-cw" size={15} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            {Platform.OS === "android" && !hasDownloadsAccess && (
              <TouchableOpacity
                onPress={handleConnectDownloads}
                style={[
                  styles.connectBtn,
                  { backgroundColor: `${colors.primary}15`, borderColor: colors.primary },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="folder-plus" size={15} color={colors.primary} />
                <Text style={[styles.connectBtnText, { color: colors.primary }]}>
                  Connect Downloads / OrderDost / Backups Folder
                </Text>
              </TouchableOpacity>
            )}

            {loadingFiles ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.emptyListText, { color: colors.mutedForeground }]}>
                  Loading backup files...
                </Text>
              </View>
            ) : backupFiles.length === 0 ? (
              <Text style={[styles.emptyListText, { color: colors.mutedForeground }]}>
                No backup files saved yet.
              </Text>
            ) : (
              <View style={styles.fileList}>
                {backupFiles.map((file) => (
                  <View
                    key={file.uri}
                    style={[
                      styles.fileItem,
                      {
                        backgroundColor: colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.fileTop}>
                      <Feather name="file-text" size={16} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[styles.fileName, { color: colors.foreground }]}
                          numberOfLines={1}
                        >
                          {file.name}
                        </Text>
                        <Text style={[styles.fileMeta, { color: colors.mutedForeground }]}>
                          {file.date ? formatHumanDate(file.date) : "Saved file"} ·{" "}
                          {formatBytes(file.sizeBytes)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.fileActions}>
                      <TouchableOpacity
                        onPress={() => handleRestoreFromListEntry(file)}
                        style={[styles.fileActionBtn, { backgroundColor: `${colors.primary}18` }]}
                        activeOpacity={0.75}
                      >
                        <Feather name="rotate-ccw" size={13} color={colors.primary} />
                        <Text style={[styles.fileActionText, { color: colors.primary }]}>
                          Restore
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleShareFile(file.uri, file.name)}
                        style={[styles.fileActionBtn, { backgroundColor: colors.secondary }]}
                        activeOpacity={0.75}
                      >
                        <Feather name="share-2" size={13} color={colors.foreground} />
                        <Text style={[styles.fileActionText, { color: colors.foreground }]}>
                          Share
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => handleDeleteBackupFile(file)}
                        style={[
                          styles.fileActionBtn,
                          { backgroundColor: `${colors.destructive}15` },
                        ]}
                        activeOpacity={0.75}
                      >
                        <Feather name="trash-2" size={13} color={colors.destructive} />
                        <Text style={[styles.fileActionText, { color: colors.destructive }]}>
                          Delete
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* RESTORE PREVIEW MODAL */}
      <Modal
        visible={restorePreview !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => !restoring && setRestorePreview(null)}
      >
        {restorePreview && (
          <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
            <View style={[styles.modalHeader, { backgroundColor: colors.primary }]}>
              <TouchableOpacity
                onPress={() => !restoring && setRestorePreview(null)}
                style={styles.modalHeaderBtn}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Restore Preview</Text>
              <View style={styles.modalHeaderBtn} />
            </View>

            <ScrollView contentContainerStyle={styles.modalContent}>
              <View
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>
                  BACKUP DETAILS
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>File: </Text>
                  {restorePreview.fileName}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Backup Date: </Text>
                  {restorePreview.backupDateLabel}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Contains: </Text>
                  {restorePreview.containsText}
                </Text>
              </View>

              <View
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>
                  WHAT TO RESTORE
                </Text>
                <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
                  Only ticked items will be replaced. Unchecked items and data not in this file
                  will remain unchanged.
                </Text>

                <View style={styles.checkboxList}>
                  {itemDefs
                    .filter((item) => restorePreview.available[item.key])
                    .map((item) => {
                      const checked = restoreSelection[item.key];
                      const count = restorePreview.counts[item.key];
                      return (
                        <TouchableOpacity
                          key={item.key}
                          onPress={() => toggleRestoreKey(item.key)}
                          style={[
                            styles.checkboxRow,
                            {
                              backgroundColor: checked
                                ? `${colors.primary}12`
                                : colors.background,
                              borderColor: checked ? colors.primary : colors.border,
                            },
                          ]}
                          activeOpacity={0.75}
                        >
                          <View
                            style={[
                              styles.checkboxBox,
                              {
                                backgroundColor: checked ? colors.primary : "transparent",
                                borderColor: checked
                                  ? colors.primary
                                  : colors.mutedForeground,
                              },
                            ]}
                          >
                            {checked && <Feather name="check" size={13} color="#fff" />}
                          </View>
                          <Text style={[styles.checkboxLabel, { color: colors.foreground }]}>
                            {item.label}
                          </Text>
                          <View
                            style={[styles.countPill, { backgroundColor: colors.secondary }]}
                          >
                            <Text style={[styles.countPillText, { color: colors.foreground }]}>
                              {count}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              </View>

              <View
                style={[
                  styles.warningCard,
                  { backgroundColor: `${colors.warning}18`, borderColor: colors.warning },
                ]}
              >
                <Feather name="shield" size={16} color="#b8860b" />
                <Text style={[styles.warningText, { color: "#b8860b" }]}>
                  Safety auto-backup: Your current app data will be saved automatically to{" "}
                  {DISPLAY_DOWNLOADS_PATH} before restoring.
                </Text>
              </View>

              <TouchableOpacity
                onPress={handleConfirmRestore}
                disabled={!hasRestoreSelection || restoring}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: !hasRestoreSelection || restoring ? 0.5 : 1,
                  },
                ]}
                activeOpacity={0.85}
              >
                {restoring ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Feather name="check" size={17} color="#fff" />
                )}
                <Text style={styles.primaryBtnText}>
                  {restoring ? "Restoring..." : "Confirm Restore"}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </Modal>

      {/* VIEW FILE MODAL */}
      <Modal
        visible={viewFileModal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setViewFileModal(null)}
      >
        {viewFileModal && (
          <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
            <View style={[styles.modalHeader, { backgroundColor: colors.primary }]}>
              <TouchableOpacity
                onPress={() => setViewFileModal(null)}
                style={styles.modalHeaderBtn}
              >
                <Text style={styles.modalCancelText}>Close</Text>
              </TouchableOpacity>
              <Text style={styles.modalTitle}>Backup File</Text>
              <TouchableOpacity
                onPress={() =>
                  handleShareFile(
                    viewFileModal.uri,
                    viewFileModal.fileName,
                    viewFileModal.jsonContent
                  )
                }
                style={styles.modalHeaderBtn}
              >
                <Text style={styles.modalActionText}>Share</Text>
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalContent}>
              <View
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>File: </Text>
                  {viewFileModal.fileName}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Folder: </Text>
                  {viewFileModal.locationLabel}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Date: </Text>
                  {formatHumanDate(viewFileModal.createdAt)}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Size: </Text>
                  {formatBytes(viewFileModal.sizeBytes)}
                </Text>
                <Text style={[styles.metaLine, { color: colors.foreground }]}>
                  <Text style={styles.metaBold}>Included: </Text>
                  {viewFileModal.includedText}
                </Text>
              </View>

              <View
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>
                  FILE PREVIEW
                </Text>
                <Text
                  selectable
                  style={[styles.jsonPreviewText, { color: colors.foreground }]}
                >
                  {viewFileModal.jsonContent.slice(0, 6000)}
                  {viewFileModal.jsonContent.length > 6000 ? "\n... (truncated preview)" : ""}
                </Text>
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 10,
  },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1 },
  headerTitleText: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  scroll: { padding: 14, gap: 14 },

  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  cardDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },

  checkboxList: { gap: 8 },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxLabel: { flex: 1, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  countPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 100 },
  countPillText: { fontSize: 12, fontFamily: "Inter_700Bold" },

  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  primaryBtnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_700Bold" },

  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: { fontSize: 15, fontFamily: "Inter_700Bold" },

  successBox: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  successHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  successTitle: { fontSize: 14, fontFamily: "Inter_700Bold" },
  metaRows: { gap: 4 },
  metaLine: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  metaBold: { fontFamily: "Inter_700Bold" },
  afterSaveActions: { flexDirection: "row", gap: 8, marginTop: 2 },
  afterSaveBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  afterSaveBtnText: { color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" },

  statusMsg: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  statusText: { flex: 1, fontSize: 13, fontFamily: "Inter_600SemiBold", lineHeight: 19 },

  listHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  folderSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  iconRefreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  connectBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  connectBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  emptyListText: { fontSize: 13, fontFamily: "Inter_400Regular", paddingVertical: 4 },

  fileList: { gap: 10 },
  fileItem: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 10 },
  fileTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  fileName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  fileMeta: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  fileActions: { flexDirection: "row", gap: 8 },
  fileActionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    borderRadius: 8,
  },
  fileActionText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  warningCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  warningText: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },

  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 16,
  },
  modalHeaderBtn: { minWidth: 60 },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold", color: "#fff" },
  modalCancelText: { color: "#FFFFFFBB", fontSize: 15, fontFamily: "Inter_500Medium" },
  modalActionText: {
    color: "#F9E219",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    textAlign: "right",
  },
  modalContent: { padding: 16, gap: 14, paddingBottom: 40 },
  jsonPreviewText: { fontSize: 11, fontFamily: "monospace", lineHeight: 17 },
});
