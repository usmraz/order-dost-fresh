import { Text } from "@/components/ScaledText";
import { getCardStyle } from "@/constants/colors";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

export const ADMIN_NAME = "Muhammad Usman Razzaq";
export const ADMIN_COMPANY = "Naya Sawera Pesticides";
export const ADMIN_PHONE_DISPLAY = "+92 304 22 888 22";
export const ADMIN_PHONE_DIAL = "+923042288822";
export const ADMIN_WHATSAPP_DIGITS = "923042288822";

export function buildAdminWhatsAppUrl(deviceId: string): string {
  const safeId = deviceId?.trim() || "Unknown";
  const message = `Hello, my Device ID is ${safeId}, please activate my Order Dost.`;
  return `https://wa.me/${ADMIN_WHATSAPP_DIGITS}?text=${encodeURIComponent(message)}`;
}

interface AdminContactCardProps {
  deviceId: string;
  isDark?: boolean;
}

/**
 * Reusable Warm Harvest admin support card with WhatsApp, Call, and Copy actions.
 */
export function AdminContactCard({ deviceId, isDark = false }: AdminContactCardProps) {
  const [copiedPhone, setCopiedPhone] = useState(false);

  const titleColor = isDark ? "#FFFFFF" : "#141B2D";
  const bodyColor = isDark ? "#E2E8F0" : "#141B2D";
  const mutedColor = isDark ? "#94A3B8" : "#5A6582";
  const sectionHeadingColor = isDark ? "#FFB800" : "#C2410C";
  const infoBoxBg = isDark ? "#181F2E" : "#FFF9EF";
  const infoBoxBorder = isDark ? "rgba(255,255,255,0.1)" : "#FFF1E5";
  const secondaryBg = isDark ? "#252D3F" : "#FFFFFF";
  const secondaryBorder = isDark ? "rgba(255,255,255,0.14)" : "#E6D7C3";
  const secondaryTextColor = isDark ? "#FFFFFF" : "#141B2D";

  const handleOpenWhatsApp = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const url = buildAdminWhatsAppUrl(deviceId);
    await Linking.openURL(url).catch(() => {});
  };

  const handleCall = async () => {
    Haptics.selectionAsync();
    await Linking.openURL(`tel:${ADMIN_PHONE_DIAL}`).catch(() => {});
  };

  const handleCopyPhone = async () => {
    Haptics.selectionAsync();
    await Clipboard.setStringAsync(ADMIN_PHONE_DISPLAY);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  return (
    <View style={[getCardStyle(isDark, 18), styles.card]}>
      <Text style={[styles.sectionEyebrow, { color: sectionHeadingColor }]}>
        ADMIN SUPPORT
      </Text>
      <Text style={[styles.cardTitle, { color: titleColor }]}>
        Need Help? Contact Admin
      </Text>

      <View
        style={[
          styles.infoBox,
          { backgroundColor: infoBoxBg, borderColor: infoBoxBorder },
        ]}
      >
        <Text style={[styles.adminName, { color: titleColor }]}>{ADMIN_NAME}</Text>
        <Text style={[styles.companyText, { color: mutedColor }]}>{ADMIN_COMPANY}</Text>
        <Text selectable style={[styles.phoneText, { color: bodyColor }]}>
          {ADMIN_PHONE_DISPLAY}
        </Text>
      </View>

      <Pressable
        onPress={handleOpenWhatsApp}
        accessibilityRole="button"
        accessibilityLabel="Contact Admin on WhatsApp"
        style={({ pressed }) => [
          styles.whatsappBtn,
          { transform: [{ scale: pressed ? 0.98 : 1 }] },
        ]}
      >
        <MaterialCommunityIcons name="whatsapp" size={18} color="#FFFFFF" />
        <Text style={styles.whatsappBtnText} numberOfLines={1}>
          WhatsApp
        </Text>
      </Pressable>

      <View style={styles.secondaryRow}>
        <Pressable
          onPress={handleCall}
          accessibilityRole="button"
          accessibilityLabel={`Call ${ADMIN_PHONE_DISPLAY}`}
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: secondaryBg,
              borderColor: secondaryBorder,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            },
          ]}
        >
          <Feather name="phone-call" size={15} color={secondaryTextColor} />
          <Text
            style={[styles.secondaryBtnText, { color: secondaryTextColor }]}
            numberOfLines={1}
          >
            Call
          </Text>
        </Pressable>

        <Pressable
          onPress={handleCopyPhone}
          accessibilityRole="button"
          accessibilityLabel={`Copy number ${ADMIN_PHONE_DISPLAY}`}
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: secondaryBg,
              borderColor: secondaryBorder,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            },
          ]}
        >
          <Feather
            name={copiedPhone ? "check" : "copy"}
            size={15}
            color={copiedPhone ? (isDark ? "#10B981" : "#16A34A") : secondaryTextColor}
          />
          <Text
            style={[
              styles.secondaryBtnText,
              {
                color: copiedPhone
                  ? isDark
                    ? "#10B981"
                    : "#16A34A"
                  : secondaryTextColor,
              },
            ]}
            numberOfLines={1}
          >
            {copiedPhone ? "Copied!" : "Copy Number"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    gap: 10,
  },
  sectionEyebrow: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    letterSpacing: 1,
  },
  cardTitle: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
  },
  infoBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 3,
  },
  adminName: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  companyText: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
  },
  phoneText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    fontVariant: ["tabular-nums"],
    marginTop: 2,
  },
  whatsappBtn: {
    height: 48,
    borderRadius: 14,
    borderCurve: "continuous",
    backgroundColor: "#25D366",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  whatsappBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  secondaryRow: {
    flexDirection: "row",
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
});
