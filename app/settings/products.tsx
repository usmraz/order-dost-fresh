import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CategoryBadge } from "@/components/CategoryBadge";
import { CATEGORIES, Category, Product } from "@/constants/defaultData";
import { useAppData } from "@/context/AppDataContext";
import { useTheme } from "@/context/ThemeContext";

function genId() {
  return Date.now().toString() + Math.random().toString(36).substr(2, 6);
}

const BLANK_PRODUCT: Omit<Product, "code"> & { code: string } = {
  code: "",
  name: "",
  category: "Core",
  packSize: "",
  pricePerPack: 0,
};

export default function ProductManagerScreen() {
  const { colors } = useTheme();
  const { data, updateProduct, addProduct, deleteProduct } = useAppData();
  const insets = useSafeAreaInsets();
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<Category | null>(null);
  const [editProduct, setEditProduct] = useState<Product | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<Product>(BLANK_PRODUCT as Product);

  const filtered = data.products.filter((p) => {
    const matchesSearch = search === "" || p.name.toLowerCase().includes(search.toLowerCase()) || p.code.includes(search);
    const matchesCat = !catFilter || p.category === catFilter;
    return matchesSearch && matchesCat;
  });

  const openEdit = (p: Product) => {
    setForm({ ...p });
    setEditProduct(p);
    setIsNew(false);
  };

  const openNew = () => {
    setForm({ code: genId().slice(-8), name: "", category: "Core", packSize: "", pricePerPack: 0 });
    setIsNew(true);
    setEditProduct({} as Product);
  };

  const handleSave = () => {
    if (!form.name.trim() || !form.code.trim()) {
      Alert.alert("Missing Fields", "Product name and code are required.");
      return;
    }
    if (isNew) {
      if (data.products.some((p) => p.code === form.code)) {
        Alert.alert("Duplicate Code", "A product with this code already exists.");
        return;
      }
      addProduct(form);
    } else {
      updateProduct(form);
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditProduct(null);
  };

  const handleDelete = (p: Product) => {
    Alert.alert("Delete Product", `Remove "${p.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive", onPress: () => {
          deleteProduct(p.code);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }
      },
    ]);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.primary, paddingTop: topPad + 8 }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerTitle}>
          <Text style={styles.headerTitleText}>Product Manager</Text>
          <Text style={[styles.headerSub, { color: "#FFFFFFBB" }]}>{data.products.length} products</Text>
        </View>
        <TouchableOpacity onPress={openNew} style={[styles.addBtn, { backgroundColor: "#FFFFFF22" }]}>
          <Feather name="plus" size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={[styles.searchBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Feather name="search" size={15} color={colors.mutedForeground} />
          <TextInput
            placeholder="Search name or code..."
            placeholderTextColor={colors.mutedForeground}
            value={search}
            onChangeText={setSearch}
            style={[styles.searchInput, { color: colors.foreground }]}
          />
        </View>
      </View>

      {/* Category filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.catBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}
        contentContainerStyle={styles.catContent}
      >
        {[null, ...CATEGORIES].map((cat) => (
          <TouchableOpacity
            key={cat ?? "all"}
            onPress={() => setCatFilter(cat as Category | null)}
            style={[styles.catPill, { backgroundColor: catFilter === cat ? colors.primary : colors.secondary, borderColor: catFilter === cat ? colors.primary : colors.border }]}
          >
            <Text style={[styles.catPillText, { color: catFilter === cat ? "#fff" : colors.foreground }]}>
              {cat ?? "All"}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <FlatList
        data={filtered}
        keyExtractor={(p) => p.code}
        renderItem={({ item }) => (
          <View style={[styles.productRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.productInfo}>
              <Text style={[styles.productCode, { color: colors.mutedForeground }]}>#{item.code}</Text>
              <Text style={[styles.productName, { color: colors.foreground }]} numberOfLines={1}>{item.name}</Text>
              <View style={styles.productMeta}>
                <CategoryBadge category={item.category} />
                <Text style={[styles.productPackSize, { color: colors.mutedForeground }]}>{item.packSize}</Text>
              </View>
              <Text style={[styles.productPrice, { color: colors.primary }]}>
                ₨ {(item.pricePerPack * (Number(item.packSize) || 1)).toLocaleString("en-PK")} / ctn
              </Text>
            </View>
            <View style={styles.productActions}>
              <TouchableOpacity onPress={() => openEdit(item)} style={[styles.actionBtn, { backgroundColor: `${colors.primary}18` }]}>
                <Feather name="edit-2" size={16} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => handleDelete(item)} style={[styles.actionBtn, { backgroundColor: `${colors.destructive}18` }]}>
                <Feather name="trash-2" size={16} color={colors.destructive} />
              </TouchableOpacity>
            </View>
          </View>
        )}
        contentContainerStyle={[styles.list, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="package" size={36} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No products found</Text>
          </View>
        }
      />

      {/* Edit Modal */}
      <Modal visible={editProduct !== null} animationType="slide" presentationStyle="pageSheet">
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
          <ScrollView contentContainerStyle={styles.modalContent} showsVerticalScrollIndicator={false}>
            <View style={[styles.formGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Product Code *</Text>
                <TextInput
                  value={form.code}
                  onChangeText={(v) => setForm({ ...form, code: v })}
                  style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border }]}
                  editable={isNew}
                  placeholder="e.g. 23814"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="default"
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Product Name *</Text>
                <TextInput
                  value={form.name}
                  onChangeText={(v) => setForm({ ...form, name: v })}
                  style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border }]}
                  placeholder="e.g. Actara 25WG"
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Pack Size (packs per carton)</Text>
                <TextInput
                  value={form.packSize}
                  onChangeText={(v) => setForm({ ...form, packSize: v })}
                  style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border }]}
                  placeholder="e.g. 100"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.fieldDivider, { backgroundColor: colors.border }]} />
              <View style={styles.formField}>
                <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Price Per Pack (₨) — list rate per individual unit</Text>
                <TextInput
                  value={form.pricePerPack > 0 ? form.pricePerPack.toString() : ""}
                  onChangeText={(v) => setForm({ ...form, pricePerPack: parseInt(v, 10) || 0 })}
                  style={[styles.fieldInput, { color: colors.foreground, borderColor: colors.border }]}
                  placeholder="e.g. 500 (price of 1 pack)"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numeric"
                />
              </View>
            </View>

            <View style={[styles.formGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Category</Text>
              <View style={styles.categoryGrid}>
                {CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setForm({ ...form, category: cat })}
                    style={[styles.catOption, {
                      backgroundColor: form.category === cat ? colors.primary : colors.secondary,
                      borderColor: form.category === cat ? colors.primary : colors.border,
                    }]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.catOptionText, { color: form.category === cat ? "#fff" : colors.foreground }]} numberOfLines={1}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </ScrollView>
        </View>
      </Modal>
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
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  searchBar: { paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1 },
  searchBox: { flexDirection: "row", alignItems: "center", borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, gap: 8 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular" },
  catBar: { borderBottomWidth: 1 },
  catContent: { paddingHorizontal: 14, paddingVertical: 8, gap: 8, flexDirection: "row" },
  catPill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 100, borderWidth: 1 },
  catPillText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  list: { padding: 14 },
  productRow: { borderRadius: 14, borderWidth: 1, padding: 14, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  productInfo: { flex: 1, gap: 4 },
  productCode: { fontSize: 10, fontFamily: "Inter_500Medium" },
  productName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  productMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  productPackSize: { fontSize: 11, fontFamily: "Inter_400Regular" },
  productPrice: { fontSize: 13, fontFamily: "Inter_700Bold" },
  productActions: { gap: 8 },
  actionBtn: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 10 },
  emptyText: { fontSize: 15, fontFamily: "Inter_500Medium" },
  modalContainer: { flex: 1 },
  modalHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 56, paddingBottom: 16 },
  modalTitle: { flex: 1, textAlign: "center", fontSize: 17, fontFamily: "Inter_700Bold", color: "#fff" },
  modalCancelBtn: { padding: 4 },
  modalCancelText: { color: "#FFFFFFBB", fontSize: 15, fontFamily: "Inter_500Medium" },
  modalSaveBtn: { padding: 4 },
  modalSaveText: { color: "#F9E219", fontSize: 15, fontFamily: "Inter_700Bold" },
  modalContent: { padding: 16, gap: 14 },
  formGroup: { borderRadius: 14, borderWidth: 1, padding: 16, gap: 12 },
  formField: { gap: 6 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_600SemiBold", letterSpacing: 0.5 },
  fieldInput: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: "Inter_400Regular" },
  fieldDivider: { height: 1 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  catOption: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1.5, minWidth: "45%", alignItems: "center" },
  catOptionText: { fontSize: 13, fontFamily: "Inter_500Medium" },
});
