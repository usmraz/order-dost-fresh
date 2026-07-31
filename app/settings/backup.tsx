import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  Platform,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function BackupManagerScreen() {
  const { colors } = useTheme();
  const { exportData, importData, data } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [importText, setImportText] = useState("");
  const [exportCopied, setExportCopied] = useState(false);
  const [importStatus, setImportStatus] = useState<"idle" | "success" | "error">("idle");
  const [importError, setImportError] = useState("");

  const handleExport = async () => {
    const exported = exportData();
    const json = JSON.stringify(exported, null, 2);
    try {
      await Share.share({ message: json, title: "Order Dost Backup" });
    } catch {}
  };

  const handleCopyExport = async () => {
    const exported = exportData();
    const json = JSON.stringify(exported, null, 2);
    await Clipboard.setStringAsync(json);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setExportCopied(true);
    setTimeout(() => setExportCopied(false), 2500);
  };

  const handleImport = () => {
    if (!importText.trim()) {
      Alert.alert("Empty Input", "Paste your backup JSON above.");
      return;
    }
    try {
      const parsed = JSON.parse(importText.trim());
      if (!parsed.products || !parsed.categoryDiscounts) {
        throw new Error("Invalid backup format — missing products or categoryDiscounts.");
      }
      Alert.alert(
        "Confirm Import",
        `This will replace ALL your current data with the backup.\n\nProducts: ${parsed.products?.length ?? 0}\nPolicies: ${parsed.absPolicies?.length ?? 0}\nOrders: ${parsed.orders?.length ?? 0}\n\nContinue?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Import",
            style: "destructive",
            onPress: () => {
              importData({
                products: parsed.products ?? [],
                categoryDiscounts: parsed.categoryDiscounts,
                absPolicies: parsed.absPolicies ?? [],
                orders: parsed.orders ?? [],
              });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              setImportStatus("success");
              setImportText("");
              setTimeout(() => setImportStatus("idle"), 3000);
            },
          },
        ]
      );
    } catch (err: any) {
      setImportStatus("error");
      setImportError(err.message ?? "Invalid JSON format.");
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      setImportText(text);
      setImportStatus("idle");
    } catch {
      Alert.alert("Error", "Could not paste from clipboard.");
    }
  };

  const stats = {
    products: data.products.length,
    policies: data.absPolicies.length,
    orders: data.orders.length,
    categories: Object.keys(data.categoryDiscounts).length,
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Text style={styles.headerTitleText}>Backup Manager</Text>
          <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>Export & Import data</Text>
        </View>
      </View>

      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[styles.scroll, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Current data stats */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>CURRENT DATA</Text>
          <View style={styles.statsGrid}>
            {[
              { label: "Products", value: stats.products },
              { label: "ABS Policies", value: stats.policies },
              { label: "Archived Orders", value: stats.orders },
              { label: "Categories", value: stats.categories },
            ].map((s) => (
              <View key={s.label} style={[styles.statBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Text style={[styles.statVal, { color: colors.primary }]}>{s.value}</Text>
                <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Export */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>EXPORT BACKUP</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Export all your products, category discounts, ABS policies, and order archive as JSON.
          </Text>
          <View style={styles.exportActions}>
            <TouchableOpacity
              onPress={handleExport}
              style={[styles.exportBtn, { backgroundColor: colors.primary }]}
              activeOpacity={0.85}
            >
              <Feather name="share-2" size={17} color="#fff" />
              <Text style={styles.exportBtnText}>Share / Save File</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleCopyExport}
              style={[styles.copyBtn, { backgroundColor: exportCopied ? colors.success : colors.secondary, borderColor: colors.border }]}
              activeOpacity={0.8}
            >
              <Feather name={exportCopied ? "check" : "copy"} size={17} color={exportCopied ? "#fff" : colors.foreground} />
              <Text style={[styles.copyBtnText, { color: exportCopied ? "#fff" : colors.foreground }]}>
                {exportCopied ? "Copied!" : "Copy JSON"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Import */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.cardLabel, { color: colors.mutedForeground }]}>IMPORT BACKUP</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Paste a previously exported JSON backup below. This will replace all current data.
          </Text>
          <TouchableOpacity
            onPress={handlePasteFromClipboard}
            style={[styles.pasteBtn, { backgroundColor: colors.secondary, borderColor: colors.border }]}
            activeOpacity={0.8}
          >
            <Feather name="clipboard" size={16} color={colors.foreground} />
            <Text style={[styles.pasteBtnText, { color: colors.foreground }]}>Paste from Clipboard</Text>
          </TouchableOpacity>
          <TextInput
            value={importText}
            onChangeText={(t) => { setImportText(t); setImportStatus("idle"); }}
            placeholder='{"products": [...], "categoryDiscounts": {...}, ...}'
            placeholderTextColor={colors.mutedForeground}
            multiline
            numberOfLines={6}
            style={[styles.importInput, { color: colors.foreground, borderColor: importStatus === "error" ? colors.destructive : colors.border, backgroundColor: colors.background }]}
          />
          {importStatus === "error" && (
            <View style={[styles.statusMsg, { backgroundColor: `${colors.destructive}15`, borderColor: colors.destructive }]}>
              <Feather name="alert-circle" size={15} color={colors.destructive} />
              <Text style={[styles.statusText, { color: colors.destructive }]}>{importError}</Text>
            </View>
          )}
          {importStatus === "success" && (
            <View style={[styles.statusMsg, { backgroundColor: `${colors.success}15`, borderColor: colors.success }]}>
              <Feather name="check-circle" size={15} color={colors.success} />
              <Text style={[styles.statusText, { color: colors.success }]}>Data imported successfully!</Text>
            </View>
          )}
          <TouchableOpacity
            onPress={handleImport}
            style={[styles.importBtn, { backgroundColor: colors.destructive, opacity: importText.trim() ? 1 : 0.5 }]}
            activeOpacity={0.85}
            disabled={!importText.trim()}
          >
            <Feather name="upload" size={17} color="#fff" />
            <Text style={styles.importBtnText}>Import & Replace Data</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.warningCard, { backgroundColor: `${colors.warning}15`, borderColor: colors.warning }]}>
          <Feather name="alert-triangle" size={16} color="#b8860b" />
          <Text style={[styles.warningText, { color: "#b8860b" }]}>
            Importing replaces ALL current data. Always export a backup before importing.
          </Text>
        </View>
      </KeyboardAwareScrollViewCompat>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingBottom: 12, gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1 },
  headerTitleText: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium" },
  scroll: { padding: 14, gap: 14 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
  cardLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  cardDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statBox: { flex: 1, minWidth: "42%", alignItems: "center", borderRadius: 12, borderWidth: 1, paddingVertical: 12, gap: 4 },
  statVal: { fontSize: 22, fontFamily: "Inter_700Bold" },
  statLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  exportActions: { flexDirection: "row", gap: 10 },
  exportBtn: { flex: 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 12 },
  exportBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  copyBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 13, borderRadius: 12, borderWidth: 1 },
  copyBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  pasteBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignSelf: "flex-start" },
  pasteBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  importInput: { borderWidth: 1.5, borderRadius: 12, padding: 12, fontSize: 12, fontFamily: "Inter_400Regular", minHeight: 120, textAlignVertical: "top" },
  importBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 13, borderRadius: 12 },
  importBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  statusMsg: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 10, borderWidth: 1, padding: 12 },
  statusText: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium", lineHeight: 19 },
  warningCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderRadius: 12, borderWidth: 1, padding: 14 },
  warningText: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
});
