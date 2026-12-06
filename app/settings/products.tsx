import { CategoryBadge } from "@/components/CategoryBadge";
import { ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { PriceListUpdateModal } from "@/components/PriceListUpdateModal";
import { Text, TextInput } from "@/components/ScaledText";
import { getCardStyle, getPrimaryCtaStyle } from "@/constants/colors";
import { CATEGORIES, Category, Product } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction } from "@/utils/confirm";
import {
  base64ToUint8Array,
  comparePdfWithProducts,
  parsePriceListPdfBytes,
  PriceListComparison,
} from "@/utils/priceListPdf";
import { getProductTaxType, TaxType } from "@/utils/taxRates";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import { KeyboardProvider } from "react-native-keyboard-controller";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type StatusFilter = "all" | "active" | "archived";
type ConfirmActionType = "Archive" | "Delete";

interface PendingAction {
  product: Product;
  action: ConfirmActionType;
}

const SAF_DIR_STORAGE_KEY = "order_dost_backups_saf_dir_v1";
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function genId() {
  return Date.now().toString() + Math.random().toString(36).substr(2, 6);
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatTimestampForFile(d: Date): string {
  return `${pad2(d.getDate())}-${MONTHS[d.getMonth()]}-${d.getFullYear()}-${pad2(
    d.getHours()
  )}-${pad2(d.getMinutes())}`;
}

function getNameFromUri(uri: string): string {
  const decoded = decodeURIComponent(uri);
  const afterColon = decoded.includes(":") ? decoded.split(":").pop() ?? decoded : decoded;
  const parts = afterColon.split("/");
  return parts[parts.length - 1] || decoded;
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

async function getOrRequestBackupsSafDir(): Promise<string | null> {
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
    // Already Backups folder
  } else if (pickedName === "orderdost") {
    targetDir = await findOrCreateSafSubdir(targetDir, "Backups");
  } else {
    const orderDostUri = await findOrCreateSafSubdir(targetDir, "OrderDost");
    targetDir = await findOrCreateSafSubdir(orderDostUri, "Backups");
  }

  await AsyncStorage.setItem(SAF_DIR_STORAGE_KEY, targetDir);
  return targetDir;
}

async function createProductsBackupFile(
  products: Product[],
  promptSafIfNeeded = true
): Promise<{
  fileName: string;
  location: string;
}> {
  const now = new Date();
  const baseName = `order-dost-backup-${formatTimestampForFile(now)}`;
  const payload = {
    app: "Order Dost",
    version: 1,
    createdAt: now.toISOString(),
    products,
  };
  const jsonText = JSON.stringify(payload, null, 2);

  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && typeof document !== "undefined") {
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${baseName}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    return { fileName: `${baseName}.json`, location: "Browser Downloads" };
  }

  if (Platform.OS === "android") {
    const safDir = promptSafIfNeeded
      ? await getOrRequestBackupsSafDir()
      : await getSavedSafDirIfValid();
    if (safDir) {
      const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(
        safDir,
        baseName,
        "application/json"
      );
      await FileSystem.StorageAccessFramework.writeAsStringAsync(fileUri, jsonText, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      return {
        fileName: getNameFromUri(fileUri),
        location: "Downloads / OrderDost / Backups",
      };
    }
  }

  if (!FileSystem.documentDirectory) {
    throw new Error("Local storage is unavailable.");
  }
  const fallbackDir = `${FileSystem.documentDirectory}OrderDost/Backups/`;
  const info = await FileSystem.getInfoAsync(fallbackDir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(fallbackDir, { intermediates: true });
  }
  const fileName = `${baseName}.json`;
  await FileSystem.writeAsStringAsync(`${fallbackDir}${fileName}`, jsonText, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return {
    fileName,
    location:
      Platform.OS === "android"
        ? "App Storage / OrderDost / Backups"
        : "On My Device / OrderDost / Backups",
  };
}

function formatPriceUpdateDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

const BLANK_PRODUCT: Omit<Product, "code"> & { code: string } = {
  code: "",
  name: "",
  category: "Core",
  packSize: "",
  pricePerPack: 0,
  taxType: "Exempt",
};

const ALL_CATEGORIES = [null, ...CATEGORIES] as (Category | null)[];

export default function ProductManagerScreen() {
  const { colors, isDark } = useTheme();
  const { data, setProducts, updateProduct, addProduct, deleteProduct } = useAppData();
  const insets = useSafeAreaInsets();

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<Category | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<Product>(BLANK_PRODUCT as Product);
  const [saveError, setSaveError] = useState("");

  // Price List PDF Update state
  const [parsingPdf, setParsingPdf] = useState(false);
  const [pdfModalVisible, setPdfModalVisible] = useState(false);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfComparison, setPdfComparison] = useState<PriceListComparison | null>(null);

  // Confirmation popup state for Archive / Delete
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupErrorMsg, setBackupErrorMsg] = useState("");

  // Blocked delete notice popup state
  const [blockedDeleteProduct, setBlockedDeleteProduct] = useState<Product | null>(null);

  const usedProductCodes = useMemo(() => {
    const used = new Set<string>();
    for (const order of data.orders) {
      for (const item of order.items) {
        used.add(item.productCode);
      }
    }
    return used;
  }, [data.orders]);

  const activeCount = useMemo(
    () => data.products.filter((p) => !p.archived).length,
    [data.products]
  );
  const archivedCount = data.products.length - activeCount;

  const filtered = data.products.filter((p) => {
    const matchesSearch =
      search === "" ||
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.includes(search);
    const matchesCat = !catFilter || p.category === catFilter;
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" && !p.archived) ||
      (statusFilter === "archived" && Boolean(p.archived));
    return matchesSearch && matchesCat && matchesStatus;
  });

  const openEdit = (p: Product) => {
    setForm({ ...p, taxType: getProductTaxType(p) });
    setEditProduct(p);
    setIsNew(false);
    setSaveError("");
  };

  const openNew = () => {
    setForm({
      code: genId().slice(-8),
      name: "",
      category: "Core",
      packSize: "",
      pricePerPack: 0,
      taxType: "Exempt",
    });
    setIsNew(true);
    setEditProduct({} as Product);
    setSaveError("");
  };

  const handleSave = () => {
    if (!form.name.trim() || !form.code.trim()) {
      setSaveError("Product name and code are required.");
      return;
    }
    if (isNew && data.products.some((p) => p.code === form.code)) {
      setSaveError("A product with this code already exists.");
      return;
    }
    setSaveError("");
    const normalizedForm: Product = {
      ...form,
      taxType: getProductTaxType(form),
    };
    if (isNew) {
      addProduct(normalizedForm);
    } else {
      updateProduct(normalizedForm);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditProduct(null);
  };

  const requestArchive = (p: Product) => {
    setBackupMessage("");
    setBackupErrorMsg("");
    setPendingAction({ product: p, action: "Archive" });
  };

  const handleUnarchive = (p: Product) => {
    updateProduct({ ...p, archived: false });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const requestDelete = (p: Product) => {
    if (usedProductCodes.has(p.code)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setBlockedDeleteProduct(p);
      return;
    }
    setBackupMessage("");
    setBackupErrorMsg("");
    setPendingAction({ product: p, action: "Delete" });
  };

  const handlePopupBackupNow = async () => {
    setBackingUp(true);
    setBackupMessage("");
    setBackupErrorMsg("");
    try {
      const saved = await createProductsBackupFile(data.products);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setBackupMessage(`Backup saved: ${saved.fileName} (${saved.location})`);
    } catch (err: any) {
      setBackupErrorMsg(err?.message ?? "Could not save backup file.");
    } finally {
      setBackingUp(false);
    }
  };

  const handlePopupConfirm = () => {
    if (!pendingAction) return;
    const { product, action } = pendingAction;

    if (action === "Archive") {
      updateProduct({ ...product, archived: true });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      if (usedProductCodes.has(product.code)) {
        setPendingAction(null);
        setBlockedDeleteProduct(product);
        return;
      }
      deleteProduct(product.code);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }

    setPendingAction(null);
    setBackupMessage("");
    setBackupErrorMsg("");
  };

  const handlePopupCancel = () => {
    if (backingUp) return;
    setPendingAction(null);
    setBackupMessage("");
    setBackupErrorMsg("");
  };

  const handleUploadPriceListPdf = async () => {
    if (parsingPdf) return;
    Haptics.selectionAsync();
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (res.canceled || !res.assets || res.assets.length === 0) {
        return;
      }

      const asset = res.assets[0];
      if (!asset.name || !asset.name.toLowerCase().endsWith(".pdf")) {
        confirmAction(
          "Invalid File",
          "Please select a valid Price List PDF (.pdf) file.",
          () => {},
          "OK"
        );
        return;
      }

      setParsingPdf(true);
      let pdfBytes: Uint8Array;
      if (Platform.OS === "web") {
        if (asset.file) {
          const buf = await asset.file.arrayBuffer();
          pdfBytes = new Uint8Array(buf);
        } else {
          const resp = await fetch(asset.uri);
          const buf = await resp.arrayBuffer();
          pdfBytes = new Uint8Array(buf);
        }
      } else {
        const b64 = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        pdfBytes = base64ToUint8Array(b64);
      }

      const parsed = parsePriceListPdfBytes(pdfBytes);
      if (parsed.rows.length === 0) {
        confirmAction(
          "No Products Found",
          parsed.rawSpanCount === 0
            ? "Could not extract text from this PDF. If it is a scanned image PDF, please upload a text-based Price List PDF."
            : "No valid Price List rows (Productname | CODE | Packsize | Packing | MRP) were found in this PDF.",
          () => {},
          "OK"
        );
        return;
      }

      const comparison = comparePdfWithProducts(parsed.rows, data.products, data.orders);
      setPdfFileName(asset.name);
      setPdfComparison(comparison);
      setPdfModalVisible(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      confirmAction(
        "PDF Read Error",
        err?.message ?? "Could not read or parse the selected PDF file.",
        () => {},
        "OK"
      );
    } finally {
      setParsingPdf(false);
    }
  };

  const catCount = catFilter
    ? data.products.filter((p) => p.category === catFilter).length
    : data.products.length;

  return (
    <ScreenBackground>
      <ScreenHeader
        title="Product Manager"
        subtitle={`${data.products.length} products`}
        showBack
        rightSlot={
          <TouchableOpacity
            onPress={openNew}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            <Feather name="plus" size={20} color="#fff" />
          </TouchableOpacity>
        }
      />

      {/* Upload Price List PDF + Bulk Tax List action bar */}
      <View
        style={[
          styles.pdfActionBar,
          { backgroundColor: "transparent", borderBottomColor: colors.divider },
        ]}
      >
        <TouchableOpacity
          onPress={handleUploadPriceListPdf}
          disabled={parsingPdf}
          style={[
            styles.uploadPdfBtn,
            {
              backgroundColor: colors.pillBg,
              borderColor: colors.divider,
              opacity: parsingPdf ? 0.7 : 1,
            },
          ]}
          activeOpacity={0.8}
        >
          {parsingPdf ? (
            <ActivityIndicator size="small" color={colors.pillText} />
          ) : (
            <Feather name="upload" size={15} color={colors.pillText} />
          )}
          <Text style={[styles.uploadPdfBtnText, { color: colors.pillText }]} numberOfLines={1}>
            {parsingPdf ? "Parsing PDF..." : "Price List PDF"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            router.push("/settings/bulk-tax");
          }}
          style={[
            styles.uploadPdfBtn,
            {
              backgroundColor: isDark ? "rgba(255,122,0,0.16)" : colors.pillBg,
              borderColor: colors.primary,
            },
          ]}
          activeOpacity={0.8}
        >
          <Feather name="sliders" size={15} color={colors.primaryText} />
          <Text style={[styles.uploadPdfBtnText, { color: colors.primaryText }]} numberOfLines={1}>
            Bulk Tax List
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search + Category dropdown row — always visible */}
      <View
        style={[
          styles.filterBar,
          { backgroundColor: "transparent", borderBottomColor: colors.divider },
        ]}
      >
        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.inputBg, borderColor: colors.input, flex: 1 },
          ]}
        >
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <TextInput
            placeholder="Search name or code..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={setSearch}
            numberOfLines={1}
            multiline={false}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Feather name="x" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => {
            Haptics.selectionAsync();
            setDropdownOpen((v) => !v);
          }}
          style={[
            styles.dropdownTrigger,
            {
              backgroundColor: catFilter ? colors.primary : colors.pillBg,
              borderColor: catFilter ? colors.primary : colors.divider,
            },
          ]}
          activeOpacity={0.8}
        >
          <Feather
            name="filter"
            size={14}
            color={catFilter ? "#fff" : colors.pillText}
          />
          <Text
            style={[
              styles.dropdownTriggerText,
              { color: catFilter ? "#fff" : colors.pillText },
            ]}
            numberOfLines={1}
          >
            {catFilter ? catFilter.split(" ")[0] : "All"}
          </Text>
          <Feather
            name={dropdownOpen ? "chevron-up" : "chevron-down"}
            size={14}
            color={catFilter ? "#fff" : colors.pillText}
          />
        </TouchableOpacity>
      </View>

      {/* Status Filter Row: All / Active / Inactive */}
      <View
        style={[
          styles.statusFilterBar,
          { backgroundColor: "transparent", borderBottomColor: colors.divider },
        ]}
      >
        {(
          [
            { key: "all", label: `All (${data.products.length})` },
            { key: "active", label: `Active (${activeCount})` },
            { key: "archived", label: `Inactive (${archivedCount})` },
          ] as const
        ).map((tab) => {
          const selected = statusFilter === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => {
                Haptics.selectionAsync();
                setStatusFilter(tab.key);
              }}
              style={[
                styles.statusPill,
                {
                  backgroundColor: selected ? colors.primary : colors.pillBg,
                  borderColor: selected ? colors.primary : colors.divider,
                },
              ]}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.statusPillText,
                  { color: selected ? "#fff" : colors.pillText },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Dropdown list — shown below filter bar when open */}
      {dropdownOpen && (
        <View
          style={[
            styles.dropdownList,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {ALL_CATEGORIES.map((cat) => {
            const count = cat
              ? data.products.filter((p) => p.category === cat).length
              : data.products.length;
            const isSelected = catFilter === cat;
            return (
              <TouchableOpacity
                key={cat ?? "all"}
                onPress={() => {
                  Haptics.selectionAsync();
                  setCatFilter(cat);
                  setDropdownOpen(false);
                }}
                style={[
                  styles.dropdownItem,
                  { borderBottomColor: colors.border },
                  isSelected && { backgroundColor: `${colors.primary}12` },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.dropdownItemText,
                    { color: isSelected ? colors.primary : colors.foreground },
                  ]}
                >
                  {cat ?? "All Categories"}
                </Text>
                <Text
                  style={[styles.dropdownItemCount, { color: colors.mutedForeground }]}
                >
                  {count}
                </Text>
                {isSelected && <Feather name="check" size={15} color={colors.primary} />}
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Active filter indicator */}
      {catFilter && (
        <View
          style={[
            styles.activeFilter,
            {
              backgroundColor: `${colors.primary}12`,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <Text style={[styles.activeFilterText, { color: colors.primary }]}>
            Filtered: {catFilter} ({catCount})
          </Text>
          <TouchableOpacity onPress={() => setCatFilter(null)} style={styles.clearFilter}>
            <Feather name="x" size={13} color={colors.primary} />
            <Text style={[styles.clearFilterText, { color: colors.primary }]}>Clear</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(p) => p.code}
        renderItem={({ item }) => {
          const isArchived = Boolean(item.archived);
          return (
            <View
              style={[
                getCardStyle(isDark, 16),
                styles.productRow,
                isArchived && { opacity: 0.85 },
              ]}
            >
              <View style={styles.productTop}>
                <View style={styles.productInfo}>
                  <View style={styles.codeRow}>
                    <Text style={[styles.productCode, { color: colors.mutedForeground }]}>
                      #{item.code}
                    </Text>
                    {isArchived && (
                      <View
                        style={[
                          styles.archivedTag,
                          { backgroundColor: colors.muted, borderColor: colors.border },
                        ]}
                      >
                        <Text
                          style={[
                            styles.archivedTagText,
                            { color: colors.mutedForeground },
                          ]}
                        >
                          Inactive
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.productName, { color: colors.foreground }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={styles.productMeta}>
                    <CategoryBadge category={item.category} />
                    <View
                      style={[
                        styles.taxTag,
                        getProductTaxType(item) === "Taxable"
                          ? { backgroundColor: colors.primary, borderColor: colors.primary }
                          : {
                              backgroundColor: isDark ? "#334155" : "#E2E8F0",
                              borderColor: isDark ? "#475569" : "#CBD5E1",
                            },
                      ]}
                    >
                      <Text
                        style={[
                          styles.taxTagText,
                          {
                            color:
                              getProductTaxType(item) === "Taxable"
                                ? "#FFFFFF"
                                : isDark
                                  ? "#E2E8F0"
                                  : "#475569",
                          },
                        ]}
                      >
                        {getProductTaxType(item)}
                      </Text>
                    </View>
                    <Text style={[styles.productPackSize, { color: colors.mutedForeground }]}>
                      {item.packSize} / ctn{item.unitSize ? ` · ${item.unitSize}` : ""}
                    </Text>
                  </View>
                  <View style={styles.priceDateRow}>
                    <Text style={[styles.productPrice, { color: colors.primary }]}>
                      ₨ {item.pricePerPack.toLocaleString("en-PK")} / pack
                    </Text>
                    {item.lastPriceUpdate ? (
                      <Text style={[styles.lastUpdateText, { color: colors.mutedForeground }]}>
                        Updated {formatPriceUpdateDate(item.lastPriceUpdate)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <TouchableOpacity
                  onPress={() => openEdit(item)}
                  style={[styles.editIconBtn, { backgroundColor: `${colors.primary}18` }]}
                >
                  <Feather name="edit-2" size={16} color={colors.primary} />
                </TouchableOpacity>
              </View>

              <View style={[styles.cardActionRow, { borderTopColor: colors.border }]}>
                {isArchived ? (
                  <TouchableOpacity
                    onPress={() => handleUnarchive(item)}
                    style={[
                      styles.cardBtn,
                      { backgroundColor: `${colors.primary}18` },
                    ]}
                    activeOpacity={0.75}
                  >
                    <Feather name="eye" size={14} color={colors.primary} />
                    <Text style={[styles.cardBtnText, { color: colors.primary }]}>
                      Unarchive
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => requestArchive(item)}
                    style={[
                      styles.cardBtn,
                      { backgroundColor: colors.secondary },
                    ]}
                    activeOpacity={0.75}
                  >
                    <Feather name="archive" size={14} color={colors.foreground} />
                    <Text style={[styles.cardBtnText, { color: colors.foreground }]}>
                      Archive
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => requestDelete(item)}
                  style={[
                    styles.cardBtn,
                    { backgroundColor: `${colors.destructive}15` },
                  ]}
                  activeOpacity={0.75}
                >
                  <Feather name="trash-2" size={14} color={colors.destructive} />
                  <Text style={[styles.cardBtnText, { color: colors.destructive }]}>
                    Delete
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
        contentContainerStyle={[
          styles.list,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
        ]}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="package" size={36} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              No products found
            </Text>
          </View>
        }
      />

      {/* Confirmation Popup (Archive / Delete) */}
      <Modal
        visible={pendingAction !== null}
        transparent
        animationType="fade"
        onRequestClose={handlePopupCancel}
      >
        {pendingAction && (
          <View style={styles.popupOverlay}>
            <View
              style={[
                styles.popupCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.popupHeader}>
                <Feather
                  name={pendingAction.action === "Delete" ? "trash-2" : "archive"}
                  size={20}
                  color={
                    pendingAction.action === "Delete" ? colors.destructive : colors.primary
                  }
                />
                <Text style={[styles.popupTitle, { color: colors.foreground }]}>
                  Confirm {pendingAction.action}
                </Text>
              </View>

              <View
                style={[
                  styles.popupDetailsBox,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.popupDetailLine, { color: colors.foreground }]}>
                  <Text style={styles.popupBold}>Product Code: </Text>
                  #{pendingAction.product.code}
                </Text>
                <Text style={[styles.popupDetailLine, { color: colors.foreground }]}>
                  <Text style={styles.popupBold}>Product Name: </Text>
                  {pendingAction.product.name}
                </Text>
                <Text style={[styles.popupDetailLine, { color: colors.foreground }]}>
                  <Text style={styles.popupBold}>Pack Size: </Text>
                  {pendingAction.product.packSize || "—"}
                </Text>
                <Text style={[styles.popupDetailLine, { color: colors.foreground }]}>
                  <Text style={styles.popupBold}>Price: </Text>
                  ₨ {pendingAction.product.pricePerPack.toLocaleString("en-PK")} / pack
                </Text>
                <Text style={[styles.popupDetailLine, { color: colors.foreground }]}>
                  <Text style={styles.popupBold}>Action: </Text>
                  {pendingAction.action}
                </Text>
              </View>

              <View
                style={[
                  styles.warningBanner,
                  { backgroundColor: `${colors.warning}20`, borderColor: colors.warning },
                ]}
              >
                <Feather name="alert-triangle" size={15} color={colors.amberText} />
                <Text style={[styles.warningBannerText, { color: colors.amberText }]}>
                  This cannot be undone easily for Delete
                </Text>
              </View>

              {backupMessage !== "" && (
                <View
                  style={[
                    styles.popupMsgBox,
                    { backgroundColor: `${colors.success}15`, borderColor: colors.success },
                  ]}
                >
                  <Feather name="check-circle" size={14} color={colors.success} />
                  <Text style={[styles.popupMsgText, { color: colors.success }]}>
                    {backupMessage}
                  </Text>
                </View>
              )}

              {backupErrorMsg !== "" && (
                <View
                  style={[
                    styles.popupMsgBox,
                    {
                      backgroundColor: `${colors.destructive}15`,
                      borderColor: colors.destructive,
                    },
                  ]}
                >
                  <Feather name="alert-circle" size={14} color={colors.destructive} />
                  <Text style={[styles.popupMsgText, { color: colors.destructive }]}>
                    {backupErrorMsg}
                  </Text>
                </View>
              )}

              <TouchableOpacity
                onPress={handlePopupBackupNow}
                disabled={backingUp}
                style={[
                  styles.popupBackupBtn,
                  {
                    backgroundColor: colors.secondary,
                    borderColor: colors.border,
                    opacity: backingUp ? 0.6 : 1,
                  },
                ]}
                activeOpacity={0.8}
              >
                {backingUp ? (
                  <ActivityIndicator size="small" color={colors.foreground} />
                ) : (
                  <Feather name="download" size={15} color={colors.foreground} />
                )}
                <Text style={[styles.popupBackupBtnText, { color: colors.foreground }]}>
                  {backingUp ? "Backing Up Products..." : "Backup Now"}
                </Text>
              </TouchableOpacity>

              <View style={styles.popupButtonsRow}>
                <TouchableOpacity
                  onPress={handlePopupCancel}
                  disabled={backingUp}
                  style={[
                    styles.popupBtn,
                    { backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1 },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.popupBtnText, { color: colors.foreground }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handlePopupConfirm}
                  disabled={backingUp}
                  style={[
                    styles.popupBtn,
                    pendingAction.action === "Delete"
                      ? { backgroundColor: colors.destructive }
                      : getPrimaryCtaStyle(false, 44, isDark),
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.popupBtnText,
                      { color: pendingAction.action === "Delete" ? "#fff" : colors.primaryCtaText },
                    ]}
                  >
                    Confirm
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </Modal>

      {/* Blocked Delete Popup (product used in Archived Orders) */}
      <Modal
        visible={blockedDeleteProduct !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setBlockedDeleteProduct(null)}
      >
        {blockedDeleteProduct && (
          <View style={styles.popupOverlay}>
            <View
              style={[
                styles.popupCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.popupHeader}>
                <Feather name="shield" size={20} color={colors.destructive} />
                <Text style={[styles.popupTitle, { color: colors.foreground }]}>
                  Cannot Delete Product
                </Text>
              </View>

              <Text style={[styles.blockedText, { color: colors.foreground }]}>
                This product is in order history. Archive it instead.
              </Text>

              <View style={styles.popupButtonsRow}>
                <TouchableOpacity
                  onPress={() => setBlockedDeleteProduct(null)}
                  style={[
                    styles.popupBtn,
                    { backgroundColor: colors.secondary, borderColor: colors.border, borderWidth: 1 },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.popupBtnText, { color: colors.foreground }]}>OK</Text>
                </TouchableOpacity>

                {!blockedDeleteProduct.archived && (
                  <TouchableOpacity
                    onPress={() => {
                      const prod = blockedDeleteProduct;
                      setBlockedDeleteProduct(null);
                      requestArchive(prod);
                    }}
                    style={[styles.popupBtn, { backgroundColor: colors.primary }]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.popupBtnText, { color: "#fff" }]}>Archive</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        )}
      </Modal>

      {/* Edit / Add Modal */}
      <Modal visible={editProduct !== null} animationType="slide" presentationStyle="pageSheet">
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { backgroundColor: colors.primary }]}>
            <TouchableOpacity onPress={() => setEditProduct(null)} style={styles.modalCancelBtn}>
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{isNew ? "Add Product" : "Edit Product"}</Text>
            <TouchableOpacity onPress={handleSave} style={styles.modalSaveBtn}>
              <Text style={styles.modalSaveText}>Save</Text>
            </TouchableOpacity>
          </View>
          <KeyboardAwareScrollViewCompat headerHeight={56} contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator={false}>
            {saveError !== "" && (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: `${colors.destructive}15`,
                    borderColor: colors.destructive,
                  },
                ]}
              >
                <Feather name="alert-circle" size={14} color={colors.destructive} />
                <Text style={[styles.errorText, { color: colors.destructive }]}>
                  {saveError}
                </Text>
              </View>
            )}

            <View
              style={[
                styles.formGroup,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Product Code *
                </Text>
                <TextInput
                  value={form.code}
                  onChangeText={(v) => setForm({ ...form, code: v })}
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.border },
                  ]}
                  editable={isNew}
                  placeholder="e.g. 23814"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="default"
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Product Name *
                </Text>
                <TextInput
                  value={form.name}
                  onChangeText={(v) => setForm({ ...form, name: v })}
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.border },
                  ]}
                  placeholder="e.g. Actara 25WG"
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Pack Size (packs per carton)
                </Text>
                <TextInput
                  value={form.packSize}
                  onChangeText={(v) => setForm({ ...form, packSize: v })}
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.border },
                  ]}
                  placeholder="e.g. 100"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                  Price Per Pack (₨) — list rate per individual unit
                </Text>
                <TextInput
                  value={form.pricePerPack > 0 ? form.pricePerPack.toString() : ""}
                  onChangeText={(v) =>
                    setForm({ ...form, pricePerPack: parseInt(v, 10) || 0 })
                  }
                  style={[
                    styles.fieldInput,
                    { color: colors.foreground, borderColor: colors.border },
                  ]}
                  placeholder="e.g. 500 (price of 1 pack)"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numeric"
                />
                {form.taxType === "Taxable" && form.pricePerPack > 0 && (
  <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
    Price if S.T: {(form.pricePerPack / 1.164).toFixed(2)}
  </Text>
)}
              </View>
            </View>

            <View
              style={[
                styles.formGroup,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Category
              </Text>
              <View style={styles.categoryGrid}>
                {CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setForm({ ...form, category: cat })}
                    style={[
                      styles.catOption,
                      {
                        backgroundColor:
                          form.category === cat ? colors.primary : colors.secondary,
                        borderColor:
                          form.category === cat ? colors.primary : colors.border,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.catOptionText,
                        { color: form.category === cat ? "#fff" : colors.foreground },
                      ]}
                      numberOfLines={1}
                    >
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View
              style={[
                styles.formGroup,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                Tax Type
              </Text>
              <View style={styles.taxTypeToggleRow}>
                {(["Exempt", "Taxable"] as TaxType[]).map((type) => {
                  const active = getProductTaxType(form) === type;
                  const activeBg = type === "Taxable" ? colors.primary : "#64748B";
                  return (
                    <TouchableOpacity
                      key={type}
                      onPress={() => {
                        Haptics.selectionAsync();
                        setForm({ ...form, taxType: type });
                      }}
                      style={[
                        styles.taxTypeOption,
                        {
                          backgroundColor: active ? activeBg : colors.secondary,
                          borderColor: active ? activeBg : colors.border,
                        },
                      ]}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.taxTypeOptionText,
                          { color: active ? "#FFFFFF" : colors.foreground },
                        ]}
                      >
                        {type}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </KeyboardAwareScrollViewCompat>
        </View>
        </KeyboardProvider>
      </Modal>

      {/* Price List PDF Update Summary & Apply Modal */}
      <PriceListUpdateModal
        visible={pdfModalVisible}
        fileName={pdfFileName}
        comparison={pdfComparison}
        currentProducts={data.products}
        onBackupBeforeApply={(products) => createProductsBackupFile(products, false)}
        onApplyProducts={(nextProducts) => setProducts(nextProducts)}
        onClose={() => {
          setPdfModalVisible(false);
          setPdfComparison(null);
        }}
      />
    </ScreenBackground>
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
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  pdfActionBar: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  uploadPdfBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1.5,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  uploadPdfBtnText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  taxTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  taxTagText: {
    fontSize: 10,
    fontFamily: "Inter_700Bold",
  },
  taxTypeToggleRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  taxTypeOption: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  taxTypeOptionText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },

  // Filter bar — search + dropdown in one row
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  searchBox: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    paddingVertical: 0,
    includeFontPadding: false,
  },
  dropdownTrigger: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  dropdownTriggerText: { fontSize: 13, fontFamily: "Inter_600SemiBold", maxWidth: 80 },

  // Status filter tabs (All / Active / Archived)
  statusFilterBar: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  statusPill: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 7,
    borderRadius: 100,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Dropdown list
  dropdownList: { borderBottomWidth: 1, zIndex: 10 },
  dropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    gap: 10,
  },
  dropdownItemText: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  dropdownItemCount: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    minWidth: 28,
    textAlign: "right",
  },

  // Active filter strip
  activeFilter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  activeFilterText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  clearFilter: { flexDirection: "row", alignItems: "center", gap: 4 },
  clearFilterText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Product list
  list: { padding: 14 },
  productRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  productTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  productInfo: { flex: 1, gap: 4 },
  codeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  productCode: { fontSize: 10, fontFamily: "Inter_500Medium" },
  archivedTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 100,
    borderWidth: 1,
  },
  archivedTagText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  productName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  productMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  productPackSize: { fontSize: 11, fontFamily: "Inter_400Regular" },
  priceDateRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  productPrice: { fontSize: 13, fontFamily: "Inter_700Bold" },
  lastUpdateText: { fontSize: 10, fontFamily: "Inter_500Medium" },
  editIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardActionRow: {
    flexDirection: "row",
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  cardBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
  },
  cardBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 10 },
  emptyText: { fontSize: 15, fontFamily: "Inter_500Medium" },

  // Confirmation & Blocked Popups
  popupOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 20,
  },
  popupCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  popupHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  popupTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  popupDetailsBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  popupDetailLine: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  popupBold: { fontFamily: "Inter_700Bold" },
  warningBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  warningBannerText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  popupMsgBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  popupMsgText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  popupBackupBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
  },
  popupBackupBtnText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  popupButtonsRow: { flexDirection: "row", gap: 10 },
  popupBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
  },
  popupBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  blockedText: { fontSize: 14, fontFamily: "Inter_500Medium", lineHeight: 20 },

  // Add/Edit Modal
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 56,
    paddingBottom: 16,
  },
  modalTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
  modalCancelBtn: { padding: 4 },
  modalCancelText: { color: "#FFFFFFBB", fontSize: 15, fontFamily: "Inter_500Medium" },
  modalSaveBtn: { padding: 4 },
  modalSaveText: { color: "#F9E219", fontSize: 15, fontFamily: "Inter_700Bold" },
  modalContent: { padding: 16, gap: 14 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
  },
  errorText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },
  formGroup: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 12 },
  formField: { gap: 6 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", letterSpacing: 0.5 },
  fieldInput: {
    height: 44,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 0,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  fieldDivider: { height: 1 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  catOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1.5,
    minWidth: "45%",
    alignItems: "center",
  },
  catOptionText: { fontSize: 13, fontFamily: "Inter_500Medium" },
});
