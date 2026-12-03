const OK_ALERT_VALUES = new Set([
  "",
  "all delivered ok",
  "no unavailable products",
  "no record",
  "all ok",
]);

export interface HomeAlertState {
  showNotReceived: boolean;
  showWarehouseUnavailable: boolean;
  notReceivedText: string;
  warehouseUnavailableText: string;
}

/**
 * Classifies the two Home alert summaries independently so Home renders
 * only active problem alerts and suppresses OK / empty placeholders.
 */
export function getHomeAlertStates(summary: {
  lastNotDeliveredText?: string | null;
  lastNotAvailableText?: string | null;
}): HomeAlertState {
  const rawNotReceived = (summary.lastNotDeliveredText ?? "").trim();
  const rawWarehouse = (summary.lastNotAvailableText ?? "").trim();

  const showNotReceived = !OK_ALERT_VALUES.has(rawNotReceived.toLowerCase());
  const showWarehouseUnavailable = !OK_ALERT_VALUES.has(rawWarehouse.toLowerCase());

  return {
    showNotReceived,
    showWarehouseUnavailable,
    notReceivedText: showNotReceived ? rawNotReceived : "",
    warehouseUnavailableText: showWarehouseUnavailable ? rawWarehouse : "",
  };
}
