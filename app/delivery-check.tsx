import { CalendarPickerModal } from "@/components/CalendarPickerModal";
import { PrimaryCtaButton, ScreenBackground, ScreenHeader } from "@/components/DesignSystem";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { SortToggleButton } from "@/components/SortToggleButton";
import { useActivityLog } from "@/context/ActivityLogContext";
import { sortByDate, useSortOrder } from "@/utils/sortPreferences";
import {
  DeliveryCheckItem,
  DeliveryShortageReason,
  isOrderSuperseded,
  useAppData,
} from "@/context/AppDataContext";
import { useStock } from "@/context/StockContext";
import { useTheme } from "@/context/ThemeContext";
import { confirmAction, confirmDiscardChanges } from "@/utils/confirm";
import {
  buildDeliveryBatchInputsForRow,
  DeliveryBatchEntryDraft,
  getDeliveryProgress,
  getDeliveryQueueRowStatus,
  getNextPendingOrderAfterSave,
  getPendingDeliveryOrders,
  sumBatchEntryQty,
} from "@/utils/deliveryQueue";
import { cartonsToPacks } from "@/utils/packQuantity";
import { codesMatch, formatStockDate } from "@/utils/stock";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router,
 useLocalSearchParams } from "expo-router";
import React,
 { useCallback,
 useEffect,
 useMemo,
 useRef,
 useState } from "react";
import {
  BackHandler,
  Modal,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { Text, TextInput } from "@/components/ScaledText";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const SHORTAGE_REASONS: DeliveryShortageReason[] = [
  "Not Available",
  "Short Supply",
  "Damaged",
  "Missing",
];

interface RowState {
  productCode: string;
  productName: string;
  orderedQty: number;
  expectedPacks: number;
  receivedText: string;
  reason?: DeliveryShortageReason;
  absPolicyId?: string | null;
  batches: DeliveryBatchEntryDraft[];
}

function serializeDeliveryRowsSnapshot(rows: readonly RowState[]): string {
  return JSON.stringify(
    rows.map((r) => ({
      productCode: r.productCode,
      receivedText: r.receivedText.trim(),
      reason: r.reason ?? "",
      batches: r.batches.map((b) => ({
        batchNoText: b.batchNoText.trim(),
        expiryDate: b.expiryDate ?? "",
        qtyText: b.qtyText.trim(),
      })),
    }))
  );
}

function fmt(n: number) {
  return `₨ ${Math.round(n).toLocaleString("en-PK")}`;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getModeLabel(paymentMode: string, cashType: string, policyName?: string) {
  if (paymentMode === "BG") return "BG";
  if (paymentMode === "Credit") return "Credit";
  if (paymentMode === "ABS" || cashType === "ABS") return `ABS${policyName ? ` · ${policyName}` : ""}`;
  return "Cash";
}

export default function DeliveryCheckScreen() {
  const { orderId, viewOnly } = useLocalSearchParams<{
    orderId?: string;
    viewOnly?: string;
  }>();
  const initialOrderId =
    typeof orderId === "string" && orderId.length > 0 ? orderId : null;
  const { colors } = useTheme();
  const { data, saveDeliveryCheck, revertDeliveryCheck } = useAppData();
  const { batches, addDeliveryBatches, removeDeliveryBatches } = useStock();
  const { recordActivity } = useActivityLog();
  const insets = useSafeAreaInsets();

  const [activeOrderId, setActiveOrderId] = useState<string | null>(initialOrderId);
  const [sessionCheckedIds, setSessionCheckedIds] = useState<string[]>([]);
  const [allCompleted, setAllCompleted] = useState(false);
  const [sortOrder, toggleSortOrder] = useSortOrder("delivery_check", "desc");

  const pendingOrders = useMemo(
    () => getPendingDeliveryOrders(data.orders, sortOrder),
    [data.orders, sortOrder]
  );

  const sessionCheckedSet = useMemo(
    () => new Set(sessionCheckedIds),
    [sessionCheckedIds]
  );

  const queueListOrders = useMemo(() => {
    const checkedRows = data.orders.filter(
      (o) => sessionCheckedSet.has(o.id) && !isOrderSuperseded(o, data.orders)
    );
    return sortByDate([...pendingOrders, ...checkedRows], (o) => o.date, sortOrder);
  }, [data.orders, pendingOrders, sessionCheckedSet, sortOrder]);

  const order = useMemo(
    () => (activeOrderId ? data.orders.find((o) => o.id === activeOrderId) : undefined),
    [data.orders, activeOrderId]
  );

  const isSuperseded = useMemo(
    () => (order ? isOrderSuperseded(order, data.orders) : false),
    [order, data.orders]
  );
  const isReadOnly = isSuperseded || viewOnly === "1";

  const [rows, setRows] = useState<RowState[]>([]);
  const [reasonPickerCode, setReasonPickerCode] = useState<string | null>(null);
  const [expiryPickerTarget, setExpiryPickerTarget] = useState<{
    productCode: string;
    batchId: string;
  } | null>(null);
  const [validationError, setValidationError] = useState<string>("");
  const [savedToastVisible, setSavedToastVisible] = useState(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formScrollRef = useRef<ScrollView | null>(null);
  const initialRowsSnapshotRef = useRef<string>("");

  useEffect(() => {
    return () => {
      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!order) return;
    setValidationError("");
    setReasonPickerCode(null);
    setExpiryPickerTarget(null);
    const initialRows: RowState[] = order.items.map((item) => {
      const existing = order.deliveryCheck?.items.find(
        (d) => d.productCode === item.productCode
      );
      const packSize =
        item.packSize ??
        data.products.find((p) => codesMatch(p.code, item.productCode))?.packSize;
      const expectedPacks =
        existing?.expectedPacks ?? cartonsToPacks(item.quantity, packSize);
      const initialQty = existing ? existing.receivedQty : expectedPacks;
      return {
        productCode: item.productCode,
        productName: item.productName,
        orderedQty: item.quantity,
        expectedPacks,
        receivedText: String(initialQty),
        reason: existing?.reason,
        absPolicyId: item.absPolicyId,
        batches: [
          {
            id: `${item.productCode}_1`,
            batchNoText: "",
            expiryDate: null,
            qtyText: String(initialQty),
          },
        ],
      };
    });
    initialRowsSnapshotRef.current = serializeDeliveryRowsSnapshot(initialRows);
    setRows(initialRows);
    formScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [order, data.products]);

  const hasUnsavedChanges = useMemo(() => {
    if (!order || isReadOnly) return false;
    return serializeDeliveryRowsSnapshot(rows) !== initialRowsSnapshotRef.current;
  }, [order, isReadOnly, rows]);

  const handleExitScreen = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/welcome");
    }
  }, []);

  const handleGoBackToHome = () => {
    Haptics.selectionAsync();
    router.replace("/(tabs)/welcome");
  };

  const performFormBack = useCallback(() => {
    if (!initialOrderId || sessionCheckedIds.length > 0) {
      setActiveOrderId(null);
      setAllCompleted(false);
      return;
    }
    handleExitScreen();
  }, [initialOrderId, sessionCheckedIds.length, handleExitScreen]);

  const handleFormBack = useCallback(() => {
    if (!hasUnsavedChanges) {
      performFormBack();
      return;
    }
    confirmDiscardChanges(
      "You have unsaved delivery check changes. Discard changes or continue checking?",
      performFormBack,
      "Continue Checking"
    );
  }, [hasUnsavedChanges, performFormBack]);

  useEffect(() => {
    if (!order || isReadOnly || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (reasonPickerCode !== null || expiryPickerTarget !== null) {
        return false;
      }
      handleFormBack();
      return true;
    });
    return () => sub.remove();
  }, [order, isReadOnly, reasonPickerCode, expiryPickerTarget, handleFormBack]);

  const handleReceivedChange = (productCode: string, text: string) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode || row.batches.length > 1) return row;
        const parsed = parseInt(cleaned, 10);
        const keepReason =
          !isNaN(parsed) && parsed < row.expectedPacks ? row.reason : undefined;
        const firstBatch = row.batches[0] ?? {
          id: `${productCode}_1`,
          batchNoText: "",
          expiryDate: null,
          qtyText: cleaned,
        };
        return {
          ...row,
          receivedText: cleaned,
          reason: keepReason,
          batches: [{ ...firstBatch, qtyText: cleaned }],
        };
      })
    );
  };

  const handleTickToggle = (productCode: string) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode) return row;
        const firstBatch = row.batches[0] ?? {
          id: `${productCode}_1`,
          batchNoText: "",
          expiryDate: null,
          qtyText: String(row.expectedPacks),
        };
        return {
          ...row,
          receivedText: String(row.expectedPacks),
          reason: undefined,
          batches: [{ ...firstBatch, qtyText: String(row.expectedPacks) }],
        };
      })
    );
  };

  const handleAllSameAsOrder = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        const firstBatch = row.batches[0] ?? {
          id: `${row.productCode}_1`,
          batchNoText: "",
          expiryDate: null,
          qtyText: String(row.expectedPacks),
        };
        return {
          ...row,
          receivedText: String(row.expectedPacks),
          reason: undefined,
          batches: [{ ...firstBatch, qtyText: String(row.expectedPacks) }],
        };
      })
    );
  };

  const handleSelectReason = (productCode: string, reason: DeliveryShortageReason) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) =>
        row.productCode === productCode ? { ...row, reason } : row
      )
    );
    setReasonPickerCode(null);
  };

  const handleBatchNoChange = (
    productCode: string,
    batchId: string,
    batchNoText: string
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.productCode === productCode
          ? {
              ...row,
              batches: row.batches.map((b) =>
                b.id === batchId ? { ...b, batchNoText } : b
              ),
            }
          : row
      )
    );
  };

  const handleBatchExpirySelect = (
    productCode: string,
    batchId: string,
    expiryDate: string | null
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.productCode === productCode
          ? {
              ...row,
              batches: row.batches.map((b) =>
                b.id === batchId ? { ...b, expiryDate } : b
              ),
            }
          : row
      )
    );
    setExpiryPickerTarget(null);
  };

  const handleBatchQtyChange = (
    productCode: string,
    batchId: string,
    text: string
  ) => {
    const cleaned = text.replace(/[^0-9]/g, "");
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode) return row;
        const nextBatches = row.batches.map((b) =>
          b.id === batchId ? { ...b, qtyText: cleaned } : b
        );
        const totalReceived = sumBatchEntryQty(nextBatches);
        const keepReason =
          totalReceived < row.expectedPacks ? row.reason : undefined;
        return {
          ...row,
          batches: nextBatches,
          receivedText: String(totalReceived),
          reason: keepReason,
        };
      })
    );
  };

  const handleAddBatchEntry = (productCode: string) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode) return row;
        const syncedFirst =
          row.batches.length === 1
            ? [{ ...row.batches[0], qtyText: row.receivedText }]
            : row.batches;
        const nextBatches: DeliveryBatchEntryDraft[] = [
          ...syncedFirst,
          {
            id: `${productCode}_${Date.now()}_${syncedFirst.length + 1}`,
            batchNoText: "",
            expiryDate: null,
            qtyText: "",
          },
        ];
        const totalReceived = sumBatchEntryQty(nextBatches);
        return {
          ...row,
          batches: nextBatches,
          receivedText: String(totalReceived),
        };
      })
    );
  };

  const handleRemoveBatchEntry = (productCode: string, batchId: string) => {
    Haptics.selectionAsync();
    setValidationError("");
    setRows((prev) =>
      prev.map((row) => {
        if (row.productCode !== productCode || row.batches.length <= 1) return row;
        const nextBatches = row.batches.filter((b) => b.id !== batchId);
        const totalReceived =
          nextBatches.length === 1
            ? parseInt(nextBatches[0].qtyText, 10) || 0
            : sumBatchEntryQty(nextBatches);
        const nextReceivedText =
          nextBatches.length === 1 && nextBatches[0].qtyText.trim() !== ""
            ? nextBatches[0].qtyText
            : String(totalReceived);
        const keepReason =
          totalReceived < row.expectedPacks ? row.reason : undefined;
        return {
          ...row,
          batches: nextBatches,
          receivedText: nextReceivedText,
          reason: keepReason,
        };
      })
    );
  };

  const handleSave = () => {
    if (!order || isReadOnly) return;
    const wasPending = !order.deliveryCheck;
    if (!wasPending && savedToastVisible) return;

    for (const row of rows) {
      if (row.batches.length > 1) {
        for (let i = 0; i < row.batches.length; i++) {
          const b = row.batches[i];
          const bQty = parseInt(b.qtyText, 10);
          if (b.qtyText.trim() === "" || isNaN(bQty) || bQty <= 0) {
            setValidationError(
              `Enter received quantity for ${row.productName} (Batch ${i + 1})`
            );
            confirmAction(
              "Missing Quantity",
              `Please enter a valid received quantity for ${row.productName} (Batch ${i + 1}).`,
              () => {},
              "OK"
            );
            return;
          }
        }
      }
      if (row.receivedText.trim() === "") {
        setValidationError(`Enter received quantity for ${row.productName}`);
        confirmAction(
          "Missing Quantity",
          `Please enter a valid received quantity for ${row.productName}.`,
          () => {},
          "OK"
        );
        return;
      }
      const received = parseInt(row.receivedText, 10);
      if (isNaN(received) || received < 0) {
        setValidationError(`Invalid quantity for ${row.productName}`);
        return;
      }
      if (received < row.expectedPacks && !row.reason) {
        setValidationError(`Please pick a reason for ${row.productName}`);
        confirmAction(
          "Reason Required",
          `Please select a shortage reason for ${row.productName}.`,
          () => {},
          "OK"
        );
        return;
      }
    }

    const checkedItems: DeliveryCheckItem[] = rows.map((row) => {
      const receivedQty = parseInt(row.receivedText, 10);
      const shortageQty = Math.max(0, row.expectedPacks - receivedQty);
      const excessQty = Math.max(0, receivedQty - row.expectedPacks);
      return {
        productCode: row.productCode,
        productName: row.productName,
        orderedQty: row.orderedQty,
        expectedPacks: row.expectedPacks,
        receivedQty,
        shortageQty,
        excessQty,
        reason: shortageQty > 0 ? row.reason : undefined,
      };
    });

    const hasChanges = checkedItems.some(
      (i) => i.receivedQty !== (i.expectedPacks ?? i.orderedQty)
    );
    const orderAmount = order.finalAmount ?? order.netTotal;

    const performSaveDelivery = () => {
      const checkedAt = new Date().toISOString();
      const previousDeliveryCheck = order.deliveryCheck;
      const prevBatchIds = batches.map((b) => b.id);

      saveDeliveryCheck(order.id, {
        status: hasChanges ? "With Changes" : "OK",
        checkedAt,
        items: checkedItems,
      });

      const batchInputs = rows.flatMap((row) =>
        buildDeliveryBatchInputsForRow({
          productCode: row.productCode,
          productName: row.productName,
          receivedText: row.receivedText,
          batches: row.batches,
          orderDate: order.date,
          deliveryDate: checkedAt,
        })
      );

      if (batchInputs.length > 0) {
        addDeliveryBatches(batchInputs);
      }

      recordActivity({
        action: "Mark Delivered",
        amountText: fmt(orderAmount),
        targetLabel: `Order · ${formatDate(order.date)} (${order.items.length} products)`,
        previousValue: previousDeliveryCheck
          ? `Delivered (${previousDeliveryCheck.status})`
          : "Pending",
        newValue: `Delivered (${hasChanges ? "With Changes" : "OK"})`,
        revertPayload: {
          kind: "delivery_state",
          orderId: order.id,
          previousDeliveryCheck,
          checkedAtCreatedBatches: batchInputs.length > 0 ? checkedAt : undefined,
          prevBatchIds,
        },
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSavedToastVisible(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);

      if (wasPending) {
        toastTimerRef.current = setTimeout(() => {
          setSavedToastVisible(false);
        }, 1800);

        setSessionCheckedIds((prev) =>
          prev.includes(order.id) ? prev : [...prev, order.id]
        );

        const nextPendingOrder = getNextPendingOrderAfterSave(
          data.orders,
          order.id,
          sortOrder
        );
        if (nextPendingOrder) {
          setActiveOrderId(nextPendingOrder.id);
        } else {
          setActiveOrderId(null);
          setAllCompleted(true);
        }
        return;
      }

      if (!initialOrderId || sessionCheckedIds.length > 0) {
        toastTimerRef.current = setTimeout(() => {
          setSavedToastVisible(false);
        }, 1800);
        setActiveOrderId(null);
        return;
      }

      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      navTimerRef.current = setTimeout(() => {
        handleExitScreen();
      }, 650);
    };

    confirmAction(
      "Confirm Delivery Check",
      `Mark delivery checked for Order (${formatDate(order.date)}, ${fmt(orderAmount)}, ${
        order.items.length
      } ${order.items.length === 1 ? "product" : "products"})?`,
      performSaveDelivery,
      "Confirm"
    );
  };

  const handleRevertToPending = () => {
    if (!order || !order.deliveryCheck || isSuperseded) return;
    const prevCheck = order.deliveryCheck;
    const orderAmount = order.finalAmount ?? order.netTotal;
    confirmAction(
      "Revert to Pending",
      `Revert delivery check for Order (${formatDate(order.date)}, ${fmt(
        orderAmount
      )}) back to Pending?`,
      () => {
        revertDeliveryCheck(order.id, undefined);
        if (prevCheck.checkedAt) {
          removeDeliveryBatches(prevCheck.checkedAt);
        }
        recordActivity({
          action: "Revert Delivery",
          amountText: fmt(orderAmount),
          targetLabel: `Order · ${formatDate(order.date)} (${order.items.length} products)`,
          previousValue: `Delivered (${prevCheck.status})`,
          newValue: "Pending",
          revertPayload: {
            kind: "delivery_state",
            orderId: order.id,
            previousDeliveryCheck: prevCheck,
          },
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (initialOrderId) {
          handleExitScreen();
        } else {
          setActiveOrderId(null);
        }
      },
      "Yes, Revert"
    );
  };

  if (activeOrderId && !order) {
    return (
      <ScreenBackground>
        <ScreenHeader
          title="Check Deliveries"
          showBack
          onBack={handleFormBack}
        />
        <View style={styles.empty}>
          <Feather name="alert-circle" size={44} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.titleText }]}>Order not found</Text>
        </View>
      </ScreenBackground>
    );
  }

  if (!order) {
    const showAllDone = allCompleted || queueListOrders.length === 0;

    return (
      <ScreenBackground>
        <ScreenHeader
          title="Check Deliveries"
          subtitle={`Pending: ${pendingOrders.length} ${pendingOrders.length === 1 ? "order" : "orders"}`}
          showBack
          onBack={handleExitScreen}
          rightSlot={
            <TouchableOpacity
              onPress={handleExitScreen}
              style={[styles.doneHeaderBtn, { backgroundColor: colors.pillBg }]}
            >
              <Text style={[styles.doneHeaderBtnText, { color: colors.pillText }]}>Done</Text>
            </TouchableOpacity>
          }
        />

        {savedToastVisible && (
          <View style={[styles.savedToastBanner, { backgroundColor: colors.success }]}>
            <Feather name="check-circle" size={15} color="#fff" />
            <Text style={styles.savedToastText}>Delivery Saved</Text>
          </View>
        )}

        {showAllDone ? (
          <View style={styles.allDoneWrap}>
            <View style={[styles.allDoneIconBox, { backgroundColor: `${colors.success}20` }]}>
              <Feather name="check-circle" size={44} color={colors.success} />
            </View>
            <Text style={[styles.allDoneTitle, { color: colors.foreground }]}>
              All Deliveries Checked
            </Text>
            <Text style={[styles.allDoneSub, { color: colors.mutedForeground }]}>
              {sessionCheckedIds.length > 0
                ? `${sessionCheckedIds.length} ${sessionCheckedIds.length === 1 ? "order" : "orders"} checked and saved.`
                : "There are no pending orders for delivery check."}
            </Text>
            <TouchableOpacity
              onPress={handleGoBackToHome}
              style={[styles.backHomeBtn, { backgroundColor: colors.success }]}
              activeOpacity={0.85}
            >
              <Feather name="home" size={16} color="#fff" />
              <Text style={styles.backHomeBtnText}>Back to Home</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24 },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.queueSortHeaderRow}>
              <Text style={[styles.queueSortLabel, { color: colors.mutedForeground }]}>
                Pending Orders ({queueListOrders.length})
              </Text>
              <SortToggleButton sortOrder={sortOrder} onToggle={toggleSortOrder} />
            </View>
            {queueListOrders.map((item) => {
              const rowStatus = getDeliveryQueueRowStatus(item, sessionCheckedSet);
              const isChecked = rowStatus === "Checked";
              const isPartial = rowStatus === "Partial";
              const statusBg = isChecked
                ? `${colors.success}18`
                : isPartial
                  ? "#F9E21933"
                  : "#EA580C18";
              const statusBorder = isChecked
                ? colors.success
                : isPartial
                  ? "#b8860b"
                  : "#EA580C";
              const statusColor = isChecked
                ? colors.success
                : isPartial
                  ? "#b8860b"
                  : "#EA580C";

              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setAllCompleted(false);
                    setActiveOrderId(item.id);
                  }}
                  style={[
                    styles.queueCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: isChecked ? colors.success : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <View style={styles.queueCardTopRow}>
                    <Text style={[styles.queueOrderDate, { color: colors.foreground }]}>
                      {formatDate(item.date)}
                    </Text>
                    <View
                      style={[
                        styles.queueStatusBadge,
                        { backgroundColor: statusBg, borderColor: statusBorder },
                      ]}
                    >
                      <Feather
                        name={isChecked ? "check-circle" : "clock"}
                        size={12}
                        color={statusColor}
                      />
                      <Text style={[styles.queueStatusText, { color: statusColor }]}>
                        {rowStatus}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.queueCardBottomRow}>
                    <Text style={[styles.queueMetaText, { color: colors.mutedForeground }]}>
                      {item.items.length} {item.items.length === 1 ? "product" : "products"}
                    </Text>
                    <View style={styles.queueRightWrap}>
                      <Text style={[styles.queueNetTotal, { color: colors.primaryText }]}>
                        {fmt(item.netTotal)}
                      </Text>
                      <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </ScreenBackground>
    );
  }

  const modeLabel = getModeLabel(order.paymentMode, order.cashType, order.absPolicyName);
  const isQueuePendingOrder = !isReadOnly && !order.deliveryCheck;
  const queueProgress = getDeliveryProgress(pendingOrders.length, sessionCheckedIds.length);

  return (
    <ScreenBackground>
      <ScreenHeader
        title={
          isSuperseded
            ? "Delivery History"
            : isReadOnly
              ? "Delivery Details"
              : "Delivery Check"
        }
        subtitle={
          isQueuePendingOrder
            ? `Order ${queueProgress.current} of ${queueProgress.total} · ${order.items.length} products`
            : `${order.items.length} products`
        }
        showBack
        onBack={handleFormBack}
        rightSlot={
          isQueuePendingOrder ? (
            <View style={[styles.progressHeaderPill, { backgroundColor: colors.pillBg }]}>
              <Text style={[styles.progressHeaderPillText, { color: colors.pillText }]}>
                Order {queueProgress.current} of {queueProgress.total}
              </Text>
            </View>
          ) : undefined
        }
      />

      {savedToastVisible && (
        <View style={[styles.savedToastBanner, { backgroundColor: colors.success }]}>
          <Feather name="check-circle" size={15} color="#fff" />
          <Text style={styles.savedToastText}>Delivery Saved</Text>
        </View>
      )}

      <KeyboardAwareScrollViewCompat
        ref={formScrollRef}
        headerHeight={64}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Platform.OS === "web" ? 40 : insets.bottom + 24,
          },
        ]}
      >
        {/* Order info card */}
        <View
          style={[
            styles.orderInfoCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.infoItem}>
            <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Date</Text>
            <Text style={[styles.infoVal, { color: colors.foreground }]}>
              {formatDate(order.date)}
            </Text>
          </View>
          <View style={styles.infoDividerRow}>
            <View style={styles.infoItem}>
              <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Payment Mode</Text>
              <Text style={[styles.infoVal, { color: colors.foreground }]}>{modeLabel}</Text>
            </View>
            <View style={[styles.infoItem, { alignItems: "flex-end" }]}>
              <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>Order Total</Text>
              <Text style={[styles.infoVal, { color: colors.primary }]}>
                {fmt(order.netTotal)}
              </Text>
            </View>
          </View>
        </View>

        {isReadOnly ? (
          <View
            style={[
              styles.supersededBanner,
              { backgroundColor: "#6B647018", borderColor: "#6B6470" },
            ]}
          >
            <Feather name="info" size={16} color="#6B6470" />
            <Text style={[styles.supersededBannerText, { color: colors.foreground }]}>
              {isSuperseded
                ? "Revised / Superseded Order (History Only) — Delivery check and stock batches must be recorded on the latest active order."
                : order.deliveryCheck
                  ? "Delivery Details (View Only) — Read-only view. Use Check Delivery to change delivery status."
                  : "Delivery Not Checked Yet (View Only) — Use Check Delivery to record received quantities."}
            </Text>
          </View>
        ) : (
          /* Top button: All Received - Same as Order */
          <TouchableOpacity
            onPress={handleAllSameAsOrder}
            style={[
              styles.allSameBtn,
              { backgroundColor: `${colors.success}18`, borderColor: colors.success },
            ]}
            activeOpacity={0.8}
          >
            <Feather name="check-circle" size={16} color={colors.success} />
            <Text style={[styles.allSameBtnText, { color: colors.success }]}>
              All Received - Same as Order
            </Text>
          </TouchableOpacity>
        )}

        {validationError !== "" && (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: `${colors.destructive}15`, borderColor: colors.destructive },
            ]}
          >
            <Feather name="alert-triangle" size={14} color={colors.destructive} />
            <Text style={[styles.errorText, { color: colors.destructive }]}>
              {validationError}
            </Text>
          </View>
        )}

        {/* Table Header */}
        <View
          style={[
            styles.tableHeader,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.colHeaderName, { color: colors.mutedForeground }]}>Product</Text>
          <Text style={[styles.colHeaderOrdered, { color: colors.mutedForeground }]}>Ordered</Text>
          <Text style={[styles.colHeaderReceived, { color: colors.mutedForeground }]}>
            Received (packs)
          </Text>
          <Text style={[styles.colHeaderTick, { color: colors.mutedForeground }]}>Tick</Text>
        </View>

        {/* Product Rows */}
        {rows.map((row) => {
          const parsedReceived = parseInt(row.receivedText, 10);
          const hasValidQty = row.receivedText.trim() !== "" && !isNaN(parsedReceived);
          const isMatched = hasValidQty && parsedReceived === row.expectedPacks;
          const isShortage = hasValidQty && parsedReceived < row.expectedPacks;
          const isExcess = hasValidQty && parsedReceived > row.expectedPacks;
          const shortageQty = isShortage ? row.expectedPacks - parsedReceived : 0;
          const excessQty = isExcess ? parsedReceived - row.expectedPacks : 0;
          const missingReason = isShortage && !row.reason;

          return (
            <View
              key={row.productCode}
              style={[
                styles.productCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.productRow}>
                <View style={styles.colName}>
                  <Text style={[styles.productName, { color: colors.foreground }]}>
                    {row.productName}
                  </Text>
                  <Text style={[styles.productCode, { color: colors.mutedForeground }]}>
                    #{row.productCode}
                  </Text>
                </View>

                <View style={styles.colOrdered}>
                  <Text style={[styles.orderedVal, { color: colors.foreground }]}>
                    {row.orderedQty} {row.orderedQty === 1 ? "ctn" : "ctns"}
                  </Text>
                  <Text style={[styles.productCode, { color: colors.mutedForeground }]}>
                    {row.expectedPacks} {row.expectedPacks === 1 ? "pack" : "packs"}
                  </Text>
                </View>

                <View style={styles.colReceived}>
                  <TextInput
                    value={row.receivedText}
                    onChangeText={(text) => handleReceivedChange(row.productCode, text)}
                    placeholder="0"
                    placeholderTextColor={colors.mutedForeground}
                    keyboardType="numeric"
                    selectTextOnFocus
                    editable={!isReadOnly && row.batches.length === 1}
                    style={[
                      styles.qtyInput,
                      {
                        color: colors.foreground,
                        borderColor: !hasValidQty ? colors.destructive : colors.input,
                        backgroundColor:
                          row.batches.length > 1 ? colors.secondary : colors.inputBg,
                        opacity: isReadOnly ? 0.6 : 1,
                      },
                    ]}
                  />
                </View>

                <TouchableOpacity
                  onPress={() => handleTickToggle(row.productCode)}
                  disabled={isReadOnly}
                  style={[
                    styles.tickBox,
                    {
                      backgroundColor: isMatched ? colors.success : "transparent",
                      borderColor: isMatched ? colors.success : colors.border,
                      opacity: isReadOnly ? 0.6 : 1,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  {isMatched && <Feather name="check" size={14} color="#fff" />}
                </TouchableOpacity>
              </View>

              {isShortage && (
                <View style={[styles.shortageBox, { borderTopColor: colors.border }]}>
                  <Text style={[styles.shortageLabel, { color: colors.destructive }]}>
                    Shortage: {shortageQty} {shortageQty === 1 ? "pack" : "packs"}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      Keyboard.dismiss();
                      setReasonPickerCode(row.productCode);
                    }}
                    disabled={isReadOnly}
                    style={[
                      styles.reasonDropdown,
                      {
                        backgroundColor: colors.inputBg,
                        borderColor: missingReason ? colors.destructive : colors.input,
                        opacity: isReadOnly ? 0.6 : 1,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.reasonDropdownText,
                        {
                          color: row.reason ? colors.foreground : colors.mutedForeground,
                        },
                      ]}
                    >
                      {row.reason ?? "Select Reason..."}
                    </Text>
                    <Feather name="chevron-down" size={15} color={colors.mutedForeground} />
                  </TouchableOpacity>
                </View>
              )}

              {isExcess && (
                <View style={[styles.excessRow, { borderTopColor: colors.border }]}>
                  <View
                    style={[
                      styles.excessTag,
                      { backgroundColor: "#F9E21928", borderColor: "#b8860b" },
                    ]}
                  >
                    <Feather name="plus-circle" size={12} color="#b8860b" />
                    <Text style={styles.excessTagText}>
                      Excess (+{excessQty} {excessQty === 1 ? "pack" : "packs"})
                    </Text>
                  </View>
                </View>
              )}

              {!isReadOnly && (row.batches.length > 1 || (hasValidQty && parsedReceived > 0)) &&
                row.batches.map((batch, batchIndex) => (
                  <View
                    key={batch.id}
                    style={[styles.batchRow, { borderTopColor: colors.border }]}
                  >
                    <View style={styles.batchField}>
                      <Text style={[styles.batchFieldLabel, { color: colors.mutedForeground }]}>
                        Batch No (Optional)
                      </Text>
                      <TextInput
                        value={batch.batchNoText}
                        onChangeText={(text) =>
                          handleBatchNoChange(row.productCode, batch.id, text)
                        }
                        placeholder="Auto B-001..."
                        placeholderTextColor={colors.mutedForeground}
                        autoCapitalize="characters"
                        style={[
                          styles.batchInput,
                          {
                            color: colors.foreground,
                            borderColor: colors.input,
                            backgroundColor: colors.inputBg,
                          },
                        ]}
                      />
                    </View>

                    <View style={styles.batchField}>
                      <Text style={[styles.batchFieldLabel, { color: colors.mutedForeground }]}>
                        Expiry Date (Optional)
                      </Text>
                      <View style={styles.expiryPickerRow}>
                        <TouchableOpacity
                          onPress={() => {
                            Haptics.selectionAsync();
                            Keyboard.dismiss();
                            setExpiryPickerTarget({
                              productCode: row.productCode,
                              batchId: batch.id,
                            });
                          }}
                          style={[
                            styles.expiryBtn,
                            {
                              borderColor: batch.expiryDate ? colors.primary : colors.input,
                              backgroundColor: colors.inputBg,
                            },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather
                            name="calendar"
                            size={13}
                            color={batch.expiryDate ? colors.primary : colors.mutedForeground}
                          />
                          <Text
                            style={[
                              styles.expiryBtnText,
                              {
                                color: batch.expiryDate
                                  ? colors.foreground
                                  : colors.mutedForeground,
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {batch.expiryDate
                              ? formatStockDate(batch.expiryDate)
                              : "Skip / Pick Date"}
                          </Text>
                        </TouchableOpacity>
                        {batch.expiryDate && (
                          <TouchableOpacity
                            onPress={() =>
                              handleBatchExpirySelect(row.productCode, batch.id, null)
                            }
                            style={[
                              styles.expiryClearBtn,
                              { backgroundColor: colors.secondary, borderColor: colors.border },
                            ]}
                          >
                            <Feather name="x" size={13} color={colors.mutedForeground} />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>

                    {row.batches.length > 1 && (
                      <View style={styles.batchQtyField}>
                        <Text style={[styles.batchFieldLabel, { color: colors.mutedForeground }]}>
                          Packs
                        </Text>
                        <TextInput
                          value={batch.qtyText}
                          onChangeText={(text) =>
                            handleBatchQtyChange(row.productCode, batch.id, text)
                          }
                          placeholder="0"
                          placeholderTextColor={colors.mutedForeground}
                          keyboardType="numeric"
                          selectTextOnFocus
                          style={[
                            styles.batchQtyInput,
                            {
                              color: colors.foreground,
                              borderColor:
                                batch.qtyText.trim() === "" ||
                                (parseInt(batch.qtyText, 10) || 0) <= 0
                                  ? colors.destructive
                                  : colors.input,
                              backgroundColor: colors.inputBg,
                            },
                          ]}
                        />
                      </View>
                    )}

                    <View style={styles.batchActionWrap}>
                      {batchIndex === 0 ? (
                        <TouchableOpacity
                          onPress={() => handleAddBatchEntry(row.productCode)}
                          accessibilityLabel={`Add batch for ${row.productName}`}
                          style={[
                            styles.batchActionBtn,
                            { backgroundColor: colors.secondary, borderColor: colors.border },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather name="plus" size={14} color={colors.primary} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          onPress={() => handleRemoveBatchEntry(row.productCode, batch.id)}
                          accessibilityLabel={`Remove batch ${batchIndex + 1} for ${row.productName}`}
                          style={[
                            styles.batchActionBtn,
                            { backgroundColor: colors.secondary, borderColor: colors.border },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Feather name="x" size={14} color={colors.mutedForeground} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
            </View>
          );
        })}

        {!isReadOnly && (
          <>
            {savedToastVisible && (
              <View style={[styles.savedToast, { backgroundColor: colors.success }]}>
                <Feather name="check-circle" size={15} color="#fff" />
                <Text style={styles.savedToastText}>Delivery Saved</Text>
              </View>
            )}

            <PrimaryCtaButton
              label="Save Delivery Check"
              iconName="check"
              onPress={handleSave}
              disabled={!isQueuePendingOrder && savedToastVisible}
            />

            {order.deliveryCheck && (
              <TouchableOpacity
                onPress={handleRevertToPending}
                style={[
                  styles.revertPendingBtn,
                  {
                    backgroundColor: `${colors.destructive}14`,
                    borderColor: colors.destructive,
                  },
                ]}
                activeOpacity={0.8}
              >
                <Feather name="rotate-ccw" size={15} color={colors.destructive} />
                <Text style={[styles.revertPendingBtnText, { color: colors.destructive }]}>
                  Revert to Pending
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </KeyboardAwareScrollViewCompat>

      {/* Reason Picker Modal */}
      <Modal
        visible={reasonPickerCode !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setReasonPickerCode(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setReasonPickerCode(null)}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              Select Shortage Reason
            </Text>
            {SHORTAGE_REASONS.map((reason) => {
              const currentRow = rows.find((r) => r.productCode === reasonPickerCode);
              const selected = currentRow?.reason === reason;
              return (
                <TouchableOpacity
                  key={reason}
                  onPress={() =>
                    reasonPickerCode && handleSelectReason(reasonPickerCode, reason)
                  }
                  style={[
                    styles.reasonOption,
                    {
                      backgroundColor: selected ? `${colors.primary}18` : colors.background,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.reasonOptionText,
                      { color: selected ? colors.primary : colors.foreground },
                    ]}
                  >
                    {reason}
                  </Text>
                  {selected && <Feather name="check" size={16} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              onPress={() => setReasonPickerCode(null)}
              style={[
                styles.reasonCancelBtn,
                { backgroundColor: colors.secondary, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.reasonCancelText, { color: colors.foreground }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      {/* Expiry Calendar Picker Modal */}
      <CalendarPickerModal
        visible={expiryPickerTarget !== null}
        title="Expiry Date (Optional)"
        value={
          expiryPickerTarget
            ? rows
                .find((r) => r.productCode === expiryPickerTarget.productCode)
                ?.batches.find((b) => b.id === expiryPickerTarget.batchId)
                ?.expiryDate ?? null
            : null
        }
        allowClear
        clearLabel="Skip (Expiry Not Entered)"
        onSelect={(ymd) => {
          if (expiryPickerTarget) {
            handleBatchExpirySelect(
              expiryPickerTarget.productCode,
              expiryPickerTarget.batchId,
              ymd
            );
          }
        }}
        onClose={() => setExpiryPickerTarget(null)}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold", color: "#fff" },
  headerSub: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 2 },
  doneHeaderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 100,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  doneHeaderBtnText: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#fff" },
  progressHeaderPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 100,
    backgroundColor: "#F9E219",
  },
  progressHeaderPillText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#222222" },
  savedToastBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  queueSortHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  queueSortLabel: {
    fontSize: 12,
    fontFamily: "Inter_700Bold",
  },
  queueCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  queueCardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  queueOrderDate: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  queueStatusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  queueStatusText: {
    fontSize: 11,
    fontFamily: "Inter_700Bold",
  },
  queueCardBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  queueMetaText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  queueRightWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  queueNetTotal: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
  allDoneWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 12,
  },
  allDoneIconBox: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  allDoneTitle: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    textAlign: "center",
  },
  allDoneSub: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    textAlign: "center",
    lineHeight: 19,
  },
  backHomeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 6,
  },
  backHomeBtnText: {
    color: "#fff",
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  scrollContent: { padding: 14, gap: 12 },
  orderInfoCard: { borderRadius: 12, borderWidth: 1, padding: 14, gap: 10 },
  infoItem: { gap: 2 },
  infoDividerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  infoLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  infoVal: { fontSize: 14, fontFamily: "Inter_700Bold" },
  allSameBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  allSameBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  supersededBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  supersededBannerText: { flex: 1, fontSize: 12, fontFamily: "Inter_600SemiBold", lineHeight: 17 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: { fontSize: 12, fontFamily: "Inter_600SemiBold", flex: 1 },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  colHeaderName: { flex: 1, fontSize: 11, fontFamily: "Inter_600SemiBold" },
  colHeaderOrdered: { width: 62, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colHeaderReceived: { width: 64, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colHeaderTick: { width: 32, fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  productCard: { borderRadius: 12, borderWidth: 1, padding: 12, gap: 10 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  colName: { flex: 1, gap: 2 },
  productName: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  productCode: { fontSize: 10, fontFamily: "Inter_400Regular" },
  colOrdered: { width: 62, alignItems: "center" },
  orderedVal: { fontSize: 12, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  colReceived: { width: 64, alignItems: "center" },
  qtyInput: {
    width: 58,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 4,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  tickBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  shortageBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 8,
  },
  shortageLabel: { fontSize: 12, fontFamily: "Inter_700Bold" },
  reasonDropdown: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  reasonDropdownText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  excessRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
  },
  excessTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 100,
    borderWidth: 1,
  },
  excessTagText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#b8860b" },
  batchRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: 10,
  },
  batchField: { flex: 1, flexBasis: 180, minWidth: 160, gap: 4 },
  batchFieldLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  batchInput: {
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 12,
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 14,
    fontFamily: "Inter_600SemiBold",
  },
  expiryPickerRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  expiryBtn: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  expiryBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },
  expiryClearBtn: {
    width: 36,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  batchQtyField: { width: 76, gap: 4 },
  batchQtyInput: {
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 0,
    paddingHorizontal: 8,
    textAlign: "center",
    textAlignVertical: "center",
    includeFontPadding: false,
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  batchActionWrap: { width: 38, justifyContent: "flex-end", alignItems: "center" },
  batchActionBtn: {
    width: 36,
    height: 42,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  savedToast: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  savedToastText: { color: "#fff", fontSize: 13, fontFamily: "Inter_700Bold" },
  saveBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 15,
    borderRadius: 12,
    marginTop: 6,
  },
  saveBtnText: { color: "#222222", fontSize: 15, fontFamily: "Inter_700Bold" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  modalMessage: { fontSize: 14, fontFamily: "Inter_500Medium", lineHeight: 21 },
  reasonOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  reasonOptionText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  reasonCancelBtn: {
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: 4,
  },
  reasonCancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  modalActionsCol: { gap: 10, marginTop: 4 },
  modalPrimaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
  },
  modalPrimaryBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_700Bold" },
  modalSecondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalSecondaryBtnText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  revertPendingBtn: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  revertPendingBtnText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
  },
});
