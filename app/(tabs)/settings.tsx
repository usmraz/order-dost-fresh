import {
  ScreenBackground,
  ScreenHeader,
  SectionHeader,
} from "@/components/DesignSystem";
import { getCardStyle, getTileStyle } from "@/constants/colors";
import { Feather } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import * as Haptics from "expo-haptics";
import { Href, router } from "expo-router";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text } from "@/components/ScaledText";
import { useAppData } from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";

type ThemeMode = "light" | "dark" | "system";

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: "sun" | "moon" | "monitor" }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "dark", label: "Dark", icon: "moon" },
  { value: "system", label: "System", icon: "monitor" },
];

interface MenuItemProps {
  icon: string;
  label: string;
  subtitle?: string;
  onPress: () => void;
  badge?: string;
  badgeColor?: string;
}

function MenuItem({ icon, label, subtitle, onPress, badge, badgeColor }: MenuItemProps) {
  const { colors, isDark } = useTheme();
  return (
    <Pressable
      onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [
        styles.menuItem,
        { borderBottomColor: colors.divider, transform: [{ scale: pressed ? 0.985 : 1 }] },
      ]}
    >
      <View
        style={[
          getTileStyle(isDark, 38),
          { borderRadius: 12, alignItems: "center", justifyContent: "center" },
        ]}
      >
        <Feather name={icon as any} size={18} color={colors.tileIcon} />
      </View>
      <View style={styles.menuText}>
        <Text style={[styles.menuLabel, { color: colors.foreground }]}>{label}</Text>
        {subtitle && <Text style={[styles.menuSub, { color: colors.mutedForeground }]}>{subtitle}</Text>}
      </View>
      {badge && (
        <View style={[styles.badge, { backgroundColor: badgeColor ?? colors.info }]}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
      <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { colors, mode, setMode, isDark } = useTheme();
  const { data, getActivePolicies } = useAppData();
  const { batches } = useStock();
  const activeStockBatches = batches.filter((b) => b.quantityRemaining > 0).length;
  const tabBarHeight = useBottomTabBarHeight();
  const activePolicies = getActivePolicies();

  return (
    <ScreenBackground>
      <ScreenHeader title="Settings" />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: tabBarHeight + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Theme */}
        <View style={[getCardStyle(isDark, 18), styles.section]}>
          <SectionHeader>APPEARANCE</SectionHeader>
          <View style={styles.themeRow}>
            {THEME_OPTIONS.map((t) => {
              const isActive = mode === t.value;
              return (
                <TouchableOpacity
                  key={t.value}
                  onPress={() => { Haptics.selectionAsync(); setMode(t.value); }}
                  style={[styles.themePill, {
                    backgroundColor: isActive ? colors.primary : colors.pillBg,
                    borderColor: isActive ? colors.primary : colors.divider,
                  }]}
                  activeOpacity={0.8}
                >
                  <Feather name={t.icon} size={15} color={isActive ? "#fff" : colors.pillText} />
                  <Text style={[styles.themePillText, { color: isActive ? "#fff" : colors.pillText }]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={[styles.themeNote, { color: colors.mutedForeground }]}>
            Currently: {isDark ? "Dark" : "Light"} mode
          </Text>
          <MenuItem
            icon="layout"
            label="Home Screen Settings"
            subtitle="Show or hide sections on Home"
            onPress={() => router.push("/settings/home")}
          />
        </View>

        {/* Reports */}
        <View style={[getCardStyle(isDark, 18), styles.section]}>
          <SectionHeader>REPORTS</SectionHeader>
          <MenuItem
            icon="file-text"
            label="Order Report"
            subtitle="Orders table, details & A4 PDF export"
            onPress={() => router.push("/order-report")}
          />
          <MenuItem
            icon="trending-up"
            label="Total Purchases Report"
            subtitle="Date, mode, ABS & credit due status"
            onPress={() => router.push("/total-purchases-report")}
          />
          <MenuItem
            icon="award"
            label="Target vs Achievement Report"
            subtitle="Month-wise target vs actual purchases"
            onPress={() => router.push("/target-achievement-report")}
          />
          <MenuItem
            icon="credit-card"
            label="Purchases by Payment Mode"
            subtitle="Monthly net totals by Cash, ABS, Credit & BG"
            onPress={() => router.push("/purchases-by-payment-mode")}
          />
          <MenuItem
            icon="layers"
            label="Purchases by Category"
            subtitle="Monthly net totals by product category"
            onPress={() => router.push("/purchases-by-category")}
          />
          <MenuItem
            icon="star"
            label="Purchases by ABS Policy"
            subtitle="Monthly net totals grouped by ABS policy"
            onPress={() => router.push("/purchases-by-abs-policy")}
          />
          <MenuItem
            icon="clock"
            label="Credit Ledger"
            subtitle="90-day credit payables, due dates & mark paid"
            onPress={() => router.push("/credit-ledger")}
          />
          <MenuItem
            icon="percent"
            label="Sales Tax Report"
            subtitle="Month-wise Sales Tax, Further Tax & WHT breakdown"
            onPress={() => router.push("/sales-tax-report")}
          />
        </View>

        {/* Data managers */}
        <View style={[getCardStyle(isDark, 18), styles.section]}>
          <SectionHeader>DATA MANAGEMENT</SectionHeader>
          <MenuItem
            icon="box"
            label="Stock Management"
            subtitle="Batches, FIFO sales entry, manual & photo sheet"
            onPress={() => router.push("/stock" as Href)}
            badge={activeStockBatches > 0 ? `${activeStockBatches}` : undefined}
            badgeColor={colors.info}
          />
          <MenuItem
            icon="archive"
            label="Archive"
            subtitle="View Sent Orders & Drafts"
            onPress={() => router.push("/(tabs)/archive")}
          />
          <MenuItem
            icon="package"
            label="Product Manager"
            subtitle={`${data.products.length} products`}
            onPress={() => router.push("/settings/products")}
          />
          <MenuItem
            icon="percent"
            label="Category Manager"
            subtitle="Edit discount rates per category"
            onPress={() => router.push("/settings/categories")}
          />
          <MenuItem
            icon="sliders"
            label="Tax Rates Setup"
            subtitle="Set WHT, Sales Tax & Further Tax percentages"
            onPress={() => router.push("/settings/tax-rates")}
          />
          <MenuItem
            icon="star"
            label="ABS Manager"
            subtitle="Advance Booking Scheme policies"
            onPress={() => router.push("/settings/abs")}
            badge={activePolicies.length > 0 ? `${activePolicies.length} active` : undefined}
            badgeColor={colors.info}
          />
          <MenuItem
            icon="hard-drive"
            label="Backup Manager"
            subtitle="Export / Import all data"
            onPress={() => router.push("/settings/backup")}
          />
          <MenuItem
            icon="target"
            label="Sales Target"
            subtitle="Set month-wise, annual & product targets"
            onPress={() => router.push("/sales-target")}
          />
          <MenuItem
            icon="activity"
            label="Activity Log"
            subtitle="History & 1-tap revert for orders, stock & payments"
            onPress={() => router.push("/activity-log")}
          />
          <MenuItem
            icon="shield"
            label="Activation & Status"
            subtitle="License details, device ID & admin contact"
            onPress={() => router.push("/activation-status")}
          />
        </View>

        {/* About */}
        <View style={[getCardStyle(isDark, 18), styles.section]}>
          <SectionHeader>ABOUT</SectionHeader>
          <View style={styles.aboutRow}>
            <View style={[styles.logo, { backgroundColor: colors.primary }]}>
              <Text style={styles.logoText}>OD</Text>
            </View>
            <View>
              <Text style={[styles.aboutTitle, { color: colors.titleText }]}>Order Dost</Text>
              <Text style={[styles.aboutSub, { color: colors.mutedForeground }]}>Naya Sawera Pesticides</Text>
              <Text style={[styles.aboutVersion, { color: colors.mutedForeground }]}>v2.0.0</Text>
            </View>
          </View>
          <Text style={[styles.aboutDesc, { color: colors.mutedForeground }]}>
            Calculate pesticide orders with category-based discounts and ABS policies. Generate formatted SMS for your supplier.
          </Text>
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerTitle: { fontSize: 22, fontFamily: "Inter_700Bold", color: "#fff" },
  scroll: { padding: 14, gap: 14 },
  section: { borderRadius: 12, borderWidth: 1, padding: 16, gap: 12 },
  sectionTitle: { fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 1.2 },
  themeRow: { flexDirection: "row", gap: 8 },
  themePill: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, borderRadius: 16, borderWidth: 1 },
  themePillText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  themeNote: { fontSize: 12, fontFamily: "Inter_400Regular" },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1, gap: 12 },
  menuIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  menuText: { flex: 1 },
  menuLabel: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  menuSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 100 },
  badgeText: { color: "#fff", fontSize: 11, fontFamily: "Inter_700Bold" },
  aboutRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  logo: { width: 50, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#FFFFFF", fontSize: 18, fontFamily: "Inter_700Bold" },
  aboutTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  aboutSub: { fontSize: 13, fontFamily: "Inter_500Medium" },
  aboutVersion: { fontSize: 11, fontFamily: "Inter_400Regular" },
  aboutDesc: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 20 },
});
