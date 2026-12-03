import { useAppData } from "@/context/AppDataContext";
import { useOrder } from "@/context/OrderContext";
import { useStock } from "@/context/StockContext";
import {
  ACTIVITY_LOG_STORAGE_KEY,
  ActivityLogEntry,
  createActivityLogEntry,
  CreateActivityLogInput,
  markEntryRevertedAndAppendLog,
  UNDO_TOAST_DURATION_MS,
} from "@/utils/activityLog";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export interface RecordActivityOptions extends CreateActivityLogInput {
  showToast?: boolean;
}

interface ActivityLogContextValue {
  logs: ActivityLogEntry[];
  loaded: boolean;
  toastEntry: ActivityLogEntry | null;
  recordActivity: (input: RecordActivityOptions) => ActivityLogEntry;
  undoToast: () => boolean;
  dismissToast: () => void;
  revertLogEntry: (entryId: string) => boolean;
}

const ActivityLogContext = createContext<ActivityLogContextValue>(
  {} as ActivityLogContextValue
);

function persistLogs(entries: ActivityLogEntry[]) {
  AsyncStorage.setItem(ACTIVITY_LOG_STORAGE_KEY, JSON.stringify(entries)).catch(
    () => {}
  );
}

export function ActivityLogProvider({ children }: { children: React.ReactNode }) {
  const {
    restoreCreditOrderState,
    revertDeliveryCheck,
    restoreDeletedOrder,
  } = useAppData();
  const { restoreScopedStock, removeDeliveryBatches } = useStock();
  const { loadDraft } = useOrder();

  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [toastEntry, setToastEntry] = useState<ActivityLogEntry | null>(null);

  const logsRef = useRef<ActivityLogEntry[]>([]);
  logsRef.current = logs;
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(ACTIVITY_LOG_STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              logsRef.current = parsed;
              setLogs(parsed);
            }
          } catch {}
        }
        setLoaded(true);
      })
      .catch(() => {
        setLoaded(true);
      });

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastEntry(null);
  }, []);

  const recordActivity = useCallback(
    (input: RecordActivityOptions): ActivityLogEntry => {
      const entry = createActivityLogEntry(input);
      const nextLogs = [entry, ...logsRef.current];
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      persistLogs(nextLogs);

      if (input.showToast !== false && entry.revertPayload.kind !== "none") {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToastEntry(entry);
        toastTimerRef.current = setTimeout(() => {
          setToastEntry(null);
          toastTimerRef.current = null;
        }, UNDO_TOAST_DURATION_MS);
      }

      return entry;
    },
    []
  );

  const revertLogEntry = useCallback(
    (entryId: string): boolean => {
      const target = logsRef.current.find((entry) => entry.id === entryId);
      if (!target || target.revertedAt || target.revertPayload.kind === "none") {
        return false;
      }

      const payload = target.revertPayload;
      switch (payload.kind) {
        case "credit_state":
          restoreCreditOrderState(payload.orderId, payload.previousCredit);
          break;
        case "delivery_state":
          revertDeliveryCheck(payload.orderId, payload.previousDeliveryCheck);
          if (payload.checkedAtCreatedBatches) {
            removeDeliveryBatches(
              payload.checkedAtCreatedBatches,
              payload.prevBatchIds
            );
          }
          break;
        case "deleted_order":
          restoreDeletedOrder(payload.order, payload.previousIndex);
          break;
        case "duplicate_order":
          loadDraft(payload.previousCartState);
          break;
        case "stock_update":
          restoreScopedStock({
            productCodes: payload.productCodes,
            previousBatches: payload.previousBatches,
            prevAdjustmentIds: payload.prevAdjustmentIds,
            prevNextBatchSequence: payload.prevNextBatchSequence,
          });
          break;
        default:
          return false;
      }

      const nextLogs = markEntryRevertedAndAppendLog(
        logsRef.current,
        entryId,
        new Date().toISOString()
      );
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      persistLogs(nextLogs);

      setToastEntry((current) => (current?.id === entryId ? null : current));
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      return true;
    },
    [
      loadDraft,
      removeDeliveryBatches,
      restoreCreditOrderState,
      restoreDeletedOrder,
      restoreScopedStock,
      revertDeliveryCheck,
    ]
  );

  const undoToast = useCallback((): boolean => {
    if (!toastEntry) return false;
    return revertLogEntry(toastEntry.id);
  }, [toastEntry, revertLogEntry]);

  return (
    <ActivityLogContext.Provider
      value={{
        logs,
        loaded,
        toastEntry,
        recordActivity,
        undoToast,
        dismissToast,
        revertLogEntry,
      }}
    >
      {children}
    </ActivityLogContext.Provider>
  );
}

export function useActivityLog() {
  return useContext(ActivityLogContext);
}
