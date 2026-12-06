export interface SavedSmsProgress {
  orderSignature: string;
  totalCount: number;
  openedCount: number;
  preparedTexts: string[];
  archivedOrderId?: string | null;
}

export interface SmsGroupLike {
  policyId: string | null;
  smsText: string;
}

/**
 * Deterministic fingerprint of the current order's generated SMS groups.
 * Used to detect when an order was modified via "Change Order" vs resumed unchanged.
 */
export function buildSmsOrderSignature(groups: readonly SmsGroupLike[]): string {
  return groups
    .map((g) => `${g.policyId ?? "regular"}:${g.smsText}`)
    .join("\n---\n");
}

/**
 * Resolve sequential SMS progress for a multi-SMS order (>= 2 messages).
 * Returns null for single-SMS orders so single-SMS workflow stays unchanged.
 */
export function resolveSmsWorkflowState(
  saved: SavedSmsProgress | null | undefined,
  currentGroups: readonly SmsGroupLike[]
): SavedSmsProgress | null {
  if (currentGroups.length <= 1) return null;
  const sig = buildSmsOrderSignature(currentGroups);
  if (
    saved &&
    saved.orderSignature === sig &&
    saved.preparedTexts.length === currentGroups.length &&
    saved.totalCount === currentGroups.length
  ) {
    return saved;
  }
  return {
    orderSignature: sig,
    totalCount: currentGroups.length,
    openedCount: 0,
    preparedTexts: currentGroups.map((g) => g.smsText),
    archivedOrderId: null,
  };
}

export function advanceSmsProgress(
  progress: SavedSmsProgress,
  archivedOrderId?: string | null
): SavedSmsProgress {
  const nextOpened = Math.min(progress.totalCount, progress.openedCount + 1);
  return {
    ...progress,
    openedCount: nextOpened,
    archivedOrderId: archivedOrderId ?? progress.archivedOrderId ?? null,
  };
}

export function isFinalSmsOpened(progress: SavedSmsProgress): boolean {
  return progress.totalCount > 0 && progress.openedCount >= progress.totalCount;
}

export function getNextSmsButtonLabel(progress: SavedSmsProgress): string {
  const nextIndex = Math.min(progress.totalCount, progress.openedCount + 1);
  return `Send SMS ${nextIndex}/${progress.totalCount}`;
}
