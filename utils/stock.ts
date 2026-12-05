import type { Product } from "@/constants/defaultData";

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toYMD(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseYMD(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export interface StockBatch {
  id: string;
  productCode: string;
  productName: string;
  batchNo: string;
  quantityReceived: number;
  quantityRemaining: number;
  expiryDate: string | null;
  orderDate: string;
  deliveryDate: string;
  createdAt: string;
}

export type StockAdjustmentMethod =
  | "SalesEntry"
  | "ManualUpdate"
  | "PhotoSheet"
  | "ProductReturn";

export interface StockAdjustment {
  id: string;
  date: string;
  method: StockAdjustmentMethod;
  productCode: string;
  batchNo: string;
  quantityChange: number;
  reason: string;
}

export interface StockStateData {
  batches: StockBatch[];
  adjustments: StockAdjustment[];
  nextBatchSequence: number;
}

export type ExpiryState = "expired" | "urgent" | "warning" | "good" | "none";

export interface ExpiryStatusInfo {
  state: ExpiryState;
  daysRemaining: number | null;
  label: string;
  color: string;
  bgColor: string;
}

export interface BatchChangePreview {
  batchId: string;
  batchNo: string;
  delta: number;
  label: string;
}

export interface StockAdjustmentPreview {
  productCode: string;
  appStock: number;
  newQty: number;
  difference: number;
  isNewStock: boolean;
  hasExistingBatch: boolean;
  batchChanges: BatchChangePreview[];
}

export type PhotoSheetRowStatus = "no_change" | "parsed" | "needs_check";

export interface PhotoSheetParsedRow {
  rowKey: string;
  productCode: string;
  productName: string;
  rawQtyText: string;
  sheetQty: number | null;
  status: PhotoSheetRowStatus;
  isNotFound?: boolean;
  errorNote?: string;
}

const SHORT_MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function genStockId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function formatBatchSequence(seq: number): string {
  return `B-${String(Math.max(1, seq)).padStart(3, "0")}`;
}

export function normalizeStockCode(code: string): string {
  const norm = code.trim().replace(/^#/, "").toUpperCase();
  return norm ? norm.replace(/^0+(?=.)/, "") : "";
}

export function codesMatch(a: string, b: string): boolean {
  const na = normalizeStockCode(a);
  const nb = normalizeStockCode(b);
  if (na && nb) return na === nb;
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}

export function formatStockDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "Expiry Not Entered";
  const parsed = parseYMD(dateStr);
  const d = parsed ? new Date(parsed.year, parsed.month, parsed.day) : new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const dd = String(d.getDate()).padStart(2, "0");
  const mmm = SHORT_MONTHS[d.getMonth()];
  const yyyy = d.getFullYear();
  return `${dd} ${mmm} ${yyyy}`;
}

function toTimestampMs(dateStr: string): number {
  const parsed = parseYMD(dateStr);
  if (parsed) {
    return new Date(parsed.year, parsed.month, parsed.day, 0, 0, 0, 0).getTime();
  }
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? 0 : t;
}

/**
 * FIFO order: oldest batch first by deliveryDate then createdAt.
 * Never orders alphabetically by batchNo.
 */
export function sortBatchesFifoOldestFirst(batches: StockBatch[]): StockBatch[] {
  return [...batches].sort((a, b) => {
    const delDiff = toTimestampMs(a.deliveryDate) - toTimestampMs(b.deliveryDate);
    if (delDiff !== 0) return delDiff;
    const createdDiff = toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt);
    if (createdDiff !== 0) return createdDiff;
    return a.id.localeCompare(b.id);
  });
}

export function sortBatchesNewestFirst(batches: StockBatch[]): StockBatch[] {
  return sortBatchesFifoOldestFirst(batches).reverse();
}

export function getProductAppStock(batches: StockBatch[], productCode: string): number {
  let total = 0;
  for (const b of batches) {
    if (codesMatch(b.productCode, productCode)) {
      total += b.quantityRemaining;
    }
  }
  return total;
}

export interface CreateBatchInput {
  productCode: string;
  productName: string;
  batchNoInput?: string;
  quantityReceived: number;
  expiryDate?: string | null;
  orderDate: string;
  deliveryDate: string;
  createdAt?: string;
}

/**
 * Always creates a brand-new separate StockBatch (never merges with existing batches).
 */
export function createStockBatchInState(
  state: StockStateData,
  input: CreateBatchInput
): { nextState: StockStateData; createdBatch: StockBatch } {
  const qty = Math.max(0, Math.round(input.quantityReceived));
  const trimmedBatchNo = (input.batchNoInput ?? "").trim();
  const useAutoSeq = trimmedBatchNo.length === 0;
  const batchNo = useAutoSeq
    ? formatBatchSequence(state.nextBatchSequence)
    : trimmedBatchNo;

  const normalizedExpiry =
    input.expiryDate && input.expiryDate.trim() !== ""
      ? input.expiryDate.trim()
      : null;

  // Ensure monotonic createdAt so rapid consecutive saves preserve strict FIFO order
  const requestedCreatedMs = input.createdAt
    ? toTimestampMs(input.createdAt)
    : Date.now();
  const maxExistingCreatedMs = state.batches.reduce(
    (max, b) => Math.max(max, toTimestampMs(b.createdAt)),
    0
  );
  const effectiveCreatedMs =
    requestedCreatedMs <= maxExistingCreatedMs
      ? maxExistingCreatedMs + 1
      : requestedCreatedMs;

  const createdBatch: StockBatch = {
    id: genStockId(),
    productCode: input.productCode,
    productName: input.productName,
    batchNo,
    quantityReceived: qty,
    quantityRemaining: qty,
    expiryDate: normalizedExpiry,
    orderDate: input.orderDate,
    deliveryDate: input.deliveryDate,
    createdAt: new Date(effectiveCreatedMs).toISOString(),
  };

  return {
    createdBatch,
    nextState: {
      ...state,
      batches: [...state.batches, createdBatch],
      nextBatchSequence: useAutoSeq
        ? state.nextBatchSequence + 1
        : state.nextBatchSequence,
    },
  };
}

export function previewFifoStockChange(
  batches: StockBatch[],
  productCode: string,
  newQty: number,
  nextBatchSequence = 1
): StockAdjustmentPreview {
  const matching = batches.filter((b) => codesMatch(b.productCode, productCode));
  const appStock = matching.reduce((sum, b) => sum + b.quantityRemaining, 0);
  const targetQty = Math.max(0, Math.round(newQty));
  const difference = targetQty - appStock;
  const batchChanges: BatchChangePreview[] = [];
  let isNewStock = false;

  if (difference < 0) {
    let remainingToDeduct = Math.abs(difference);
    const fifoBatches = sortBatchesFifoOldestFirst(
      matching.filter((b) => b.quantityRemaining > 0)
    );
    for (const batch of fifoBatches) {
      if (remainingToDeduct <= 0) break;
      const take = Math.min(batch.quantityRemaining, remainingToDeduct);
      if (take > 0) {
        batchChanges.push({
          batchId: batch.id,
          batchNo: batch.batchNo,
          delta: -take,
          label: `${batch.batchNo} - Deduct ${take} ${take === 1 ? "pack" : "packs"}`,
        });
        remainingToDeduct -= take;
      }
    }
  } else if (difference > 0 && appStock === 0) {
    // Case 2: Product in Master, but App Stock = 0 / No Batch -> Create new Auto B-xxx batch
    isNewStock = true;
    const autoBatchNo = formatBatchSequence(nextBatchSequence);
    batchChanges.push({
      batchId: "__create_new__",
      batchNo: autoBatchNo,
      delta: targetQty,
      label: `New Stock — Create ${autoBatchNo} (Expiry Not Entered)`,
    });
  } else if (difference > 0) {
    // Case 3: Surplus (New QTY > App Stock > 0) -> Add full difference to newest batch only
    const newest = sortBatchesNewestFirst(matching)[0];
    if (newest) {
      batchChanges.push({
        batchId: newest.id,
        batchNo: newest.batchNo,
        delta: difference,
        label: `Add +${difference} ${difference === 1 ? "pack" : "packs"} to ${newest.batchNo} (Newest Batch)`,
      });
    }
  }

  return {
    productCode,
    appStock,
    newQty: targetQty,
    difference,
    isNewStock,
    hasExistingBatch: matching.length > 0,
    batchChanges,
  };
}

export interface ApplyStockTargetParams {
  productCode: string;
  productName: string;
  newQty: number;
  method: StockAdjustmentMethod;
  date: string;
  reason: string;
}

export function applyTargetStockQtyInState(
  state: StockStateData,
  params: ApplyStockTargetParams
): StockStateData {
  const preview = previewFifoStockChange(
    state.batches,
    params.productCode,
    params.newQty,
    state.nextBatchSequence
  );

  if (preview.difference === 0 || preview.batchChanges.length === 0) {
    return state;
  }

  // Case 2: Create new StockBatch when App Stock === 0 / no batch exists
  if (preview.isNewStock) {
    const { nextState, createdBatch } = createStockBatchInState(state, {
      productCode: params.productCode,
      productName: params.productName,
      quantityReceived: preview.newQty,
      expiryDate: null,
      orderDate: params.date,
      deliveryDate: params.date,
    });
    const newAdj: StockAdjustment = {
      id: genStockId(),
      date: params.date,
      method: params.method,
      productCode: params.productCode,
      batchNo: createdBatch.batchNo,
      quantityChange: preview.newQty,
      reason: params.reason || "New Stock",
    };
    return {
      ...nextState,
      adjustments: [newAdj, ...nextState.adjustments],
    };
  }

  const deltaByBatchId = new Map<string, number>();
  const newAdjustments: StockAdjustment[] = [];

  for (const ch of preview.batchChanges) {
    deltaByBatchId.set(ch.batchId, (deltaByBatchId.get(ch.batchId) ?? 0) + ch.delta);
    newAdjustments.push({
      id: genStockId(),
      date: params.date,
      method: params.method,
      productCode: params.productCode,
      batchNo: ch.batchNo,
      quantityChange: ch.delta,
      reason: params.reason,
    });
  }

  const updatedBatches = state.batches.map((b) => {
    const delta = deltaByBatchId.get(b.id);
    if (delta === undefined) return b;
    return {
      ...b,
      quantityRemaining: Math.max(0, b.quantityRemaining + delta),
    };
  });

  return {
    ...state,
    batches: updatedBatches,
    adjustments: [...newAdjustments, ...state.adjustments],
  };
}

export function applySalesDeductionInState(
  state: StockStateData,
  params: {
    productCode: string;
    productName: string;
    quantitySold: number;
    date: string;
    reason?: string;
  }
): StockStateData {
  const sold = Math.round(params.quantitySold);
  if (sold === 0) return state;
  const appStock = getProductAppStock(state.batches, params.productCode);
  const newQty = Math.max(0, appStock - sold);
  return applyTargetStockQtyInState(state, {
    productCode: params.productCode,
    productName: params.productName,
    newQty,
    method: "SalesEntry",
    date: params.date,
    reason: params.reason ?? "Daily sales deduction",
  });
}

export function getExpiryDaysRemaining(
  expiryDate: string | null,
  referenceDate: Date = new Date()
): number | null {
  if (!expiryDate) return null;
  const parsed = parseYMD(expiryDate);
  let y: number;
  let m: number;
  let day: number;
  if (parsed) {
    y = parsed.year;
    m = parsed.month;
    day = parsed.day;
  } else {
    const d = new Date(expiryDate);
    if (isNaN(d.getTime())) return null;
    y = d.getFullYear();
    m = d.getMonth();
    day = d.getDate();
  }
  const expiryUtcDay = Date.UTC(y, m, day);
  const todayUtcDay = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  return Math.round((expiryUtcDay - todayUtcDay) / (24 * 60 * 60 * 1000));
}

export function getExpiryStatusInfo(
  expiryDate: string | null,
  referenceDate: Date = new Date()
): ExpiryStatusInfo {
  const days = getExpiryDaysRemaining(expiryDate, referenceDate);
  if (days === null) {
    return {
      state: "none",
      daysRemaining: null,
      label: "Expiry Not Entered",
      color: "#6B6470",
      bgColor: "#6B64701A",
    };
  }
  if (days < 0) {
    const ago = Math.abs(days);
    return {
      state: "expired",
      daysRemaining: days,
      label: `Expired ${ago}d ago`,
      color: "#ef4444",
      bgColor: "#ef44441A",
    };
  }
  if (days <= 30) {
    return {
      state: "urgent",
      daysRemaining: days,
      label: days === 0 ? "Expires Today" : `${days}d left`,
      color: "#ef4444",
      bgColor: "#ef44441A",
    };
  }
  if (days <= 90) {
    return {
      state: "warning",
      daysRemaining: days,
      label: `${days}d left`,
      color: "#b8860b",
      bgColor: "#F9E21938",
    };
  }
  return {
    state: "good",
    daysRemaining: days,
    label: `${days}d left`,
    color: "#4f7942",
    bgColor: "#4f79421A",
  };
}

export interface ExpiringSoonGroups {
  dated: { batch: StockBatch; status: ExpiryStatusInfo }[];
  notEntered: { batch: StockBatch; status: ExpiryStatusInfo }[];
}

export function getExpiringSoonGroups(
  batches: StockBatch[],
  referenceDate: Date = new Date()
): ExpiringSoonGroups {
  const active = batches.filter((b) => b.quantityRemaining > 0);
  const dated: { batch: StockBatch; status: ExpiryStatusInfo }[] = [];
  const notEntered: { batch: StockBatch; status: ExpiryStatusInfo }[] = [];

  for (const batch of active) {
    const status = getExpiryStatusInfo(batch.expiryDate, referenceDate);
    if (status.state === "none") {
      notEntered.push({ batch, status });
    } else {
      dated.push({ batch, status });
    }
  }

  dated.sort((a, b) => {
    const da = a.status.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    const db = b.status.daysRemaining ?? Number.MAX_SAFE_INTEGER;
    if (da !== db) return da - db;
    return toTimestampMs(a.batch.deliveryDate) - toTimestampMs(b.batch.deliveryDate);
  });

  notEntered.sort(
    (a, b) => toTimestampMs(a.batch.deliveryDate) - toTimestampMs(b.batch.deliveryDate)
  );

  return { dated, notEntered };
}

function normalizeNameForMatch(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Parses 4-digit box input or integer string (e.g. "0 0 1 5", "[0][0][1][5]", "0|0|1|5", "15").
 * Blank / empty boxes => { status: "empty" } (No Change, NOT 0).
 * Invalid characters => { status: "invalid" } (Needs Check).
 */
export function parseFourDigitBoxQty(
  rawQtyText: string
): { status: "empty" } | { status: "valid"; value: number } | { status: "invalid" } {
  const trimmed = rawQtyText.trim();
  if (!trimmed) return { status: "empty" };

  // Treat empty box placeholders ([], [ ], _, -, —, |) as blank = No Change
  const withoutEmptyBoxes = trimmed.replace(/[\[\]\s|_\-—]/g, "");
  if (withoutEmptyBoxes === "") {
    return { status: "empty" };
  }

  if (/^\d+$/.test(withoutEmptyBoxes)) {
    return { status: "valid", value: parseInt(withoutEmptyBoxes, 10) };
  }

  return { status: "invalid" };
}

function isBlankSheetTemplateLine(line: string): boolean {
  const cleaned = line.replace(/[\[\]\s|_\-—.]/g, "");
  return cleaned.length === 0;
}

/**
 * Parses text/OCR/CSV lines matching the new B&W sheet format:
 * PRODUCT NAME | QTY IN HAND (4 digit boxes, e.g. 0 0 1 5 = 15)
 * Also supports legacy CODE | PRODUCT NAME | QTY if entered.
 * Empty QTY => No Change (NOT 0).
 * Blank template rows => Ignored.
 * Handwritten / unrecognized product or unparseable QTY => Needs Check (never auto-creates product).
 */
export function parsePhotoSheetText(
  rawText: string,
  products: Product[]
): PhotoSheetParsedRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const productsByLongestName = [...products].sort(
    (a, b) => b.name.length - a.name.length
  );

  const results: PhotoSheetParsedRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip header / instruction lines
    if (
      (/product\s*name/i.test(line) && /qty/i.test(line)) ||
      (/^code\b/i.test(line) && /qty/i.test(line)) ||
      /^order dost\b/i.test(line) ||
      /^write only qty/i.test(line)
    ) {
      continue;
    }

    // Ignore blank bottom rows (e.g. "______ | [ ] [ ] [ ] [ ]")
    if (isBlankSheetTemplateLine(line)) {
      continue;
    }

    let rawCode = "";
    let rawName = "";
    let rawQtyText = "";
    let matchedProduct: Product | undefined;

    if (line.includes("|") || line.includes("\t") || line.includes(",")) {
      const sep = line.includes("|") ? "|" : line.includes("\t") ? "\t" : ",";
      const parts = line.split(sep).map((p) => p.trim());
      if (parts.length >= 3 && products.some((p) => codesMatch(p.code, parts[0]))) {
        rawCode = parts[0];
        rawName = parts[1];
        rawQtyText = parts.slice(2).join(" ");
        matchedProduct = products.find((p) => codesMatch(p.code, rawCode));
      } else {
        rawName = parts[0] ?? "";
        rawQtyText = parts.slice(1).join(" ");
        const normName = normalizeNameForMatch(rawName);
        matchedProduct =
          products.find((p) => normalizeNameForMatch(p.name) === normName) ??
          products.find((p) => codesMatch(p.code, rawName));
      }
    } else {
      // Un-delimited line: try matching product name prefix (longest first)
      const normLine = normalizeNameForMatch(line);
      for (const p of productsByLongestName) {
        const normP = normalizeNameForMatch(p.name);
        if (
          normLine === normP ||
          normLine.startsWith(`${normP} `) ||
          normLine.startsWith(`${normP}[`)
        ) {
          matchedProduct = p;
          rawName = p.name;
          rawQtyText = line.trim().slice(p.name.length).trim();
          break;
        }
      }

      if (!matchedProduct) {
        const tokens = line.split(/\s+/);
        if (tokens.length > 0 && products.some((p) => codesMatch(p.code, tokens[0]))) {
          rawCode = tokens[0];
          matchedProduct = products.find((p) => codesMatch(p.code, rawCode));
          rawQtyText = tokens.slice(1).join(" ");
        } else {
          // Handwritten or unknown line: extract trailing box/number tokens if present
          const boxMatch = line.match(
            /^(.*?)(\s*(?:\[[^\]]*\]\s*){1,4}|\s+(?:[0-9_?]\s+){1,3}[0-9_?]|\s+\d+)$/
          );
          if (boxMatch) {
            rawName = boxMatch[1].trim();
            rawQtyText = boxMatch[2].trim();
          } else {
            rawName = line;
            rawQtyText = "";
          }
        }
      }
    }

    if (!matchedProduct) {
      const displayName = rawName.replace(/[_\[\]]/g, "").trim() || rawCode;
      if (!displayName) continue;
      results.push({
        rowKey: `notfound_${i}_${displayName}`,
        productCode: rawCode ? rawCode.replace(/^#/, "") : "N/A",
        productName: displayName,
        rawQtyText,
        sheetQty: null,
        status: "needs_check",
        isNotFound: true,
        errorNote: "Not Found in Product Master — Skip",
      });
      continue;
    }

    const parsedQty = parseFourDigitBoxQty(rawQtyText);
    if (parsedQty.status === "empty") {
      results.push({
        rowKey: matchedProduct.code,
        productCode: matchedProduct.code,
        productName: matchedProduct.name,
        rawQtyText: "",
        sheetQty: null,
        status: "no_change",
      });
    } else if (parsedQty.status === "valid") {
      results.push({
        rowKey: matchedProduct.code,
        productCode: matchedProduct.code,
        productName: matchedProduct.name,
        rawQtyText: String(parsedQty.value),
        sheetQty: parsedQty.value,
        status: "parsed",
      });
    } else {
      results.push({
        rowKey: matchedProduct.code,
        productCode: matchedProduct.code,
        productName: matchedProduct.name,
        rawQtyText,
        sheetQty: null,
        status: "needs_check",
        errorNote: `Could not parse "${rawQtyText}"`,
      });
    }
  }

  return results;
}

export function getTodayYMDLocal(): string {
  const now = new Date();
  return toYMD(now.getFullYear(), now.getMonth(), now.getDate());
}

export interface ReturnBatchDeductionInput {
  batchId: string;
  productCode: string;
  productName: string;
  batchNo: string;
  quantity: number;
}

export interface ReturnStockValidationError {
  productCode: string;
  productName: string;
  batchId: string;
  batchNo: string;
  availableQty: number;
  requestedQty: number;
}

/**
 * Validate exact-batch deductions for a product return against live stock batches.
 * Aggregates requested quantities per batchId so duplicate batch lines cannot exceed available stock.
 */
export function validateBatchDeductionsForReturn(
  batches: StockBatch[],
  deductions: readonly ReturnBatchDeductionInput[]
): ReturnStockValidationError | null {
  const batchById = new Map<string, StockBatch>();
  for (const b of batches) {
    batchById.set(b.id, b);
  }

  const requestedByBatchId = new Map<string, number>();
  for (const d of deductions) {
    const qty = Math.round(d.quantity);
    if (qty <= 0) {
      return {
        productCode: d.productCode,
        productName: d.productName,
        batchId: d.batchId,
        batchNo: d.batchNo,
        availableQty: batchById.get(d.batchId)?.quantityRemaining ?? 0,
        requestedQty: qty,
      };
    }
    requestedByBatchId.set(d.batchId, (requestedByBatchId.get(d.batchId) ?? 0) + qty);
  }

  for (const d of deductions) {
    const target = batchById.get(d.batchId);
    const available = target ? target.quantityRemaining : 0;
    const totalRequested = requestedByBatchId.get(d.batchId) ?? 0;
    if (!target || totalRequested > available) {
      return {
        productCode: d.productCode,
        productName: d.productName,
        batchId: d.batchId,
        batchNo: target?.batchNo ?? d.batchNo,
        availableQty: available,
        requestedQty: totalRequested,
      };
    }
  }

  return null;
}

/**
 * Deduct returned pack quantities from their exact selected stock batches and record audit entries.
 * Returns the original state unchanged if validation fails.
 */
export function applyBatchDeductionsForReturnInState(
  state: StockStateData,
  params: {
    date: string;
    referenceNo: string;
    reason?: string;
    deductions: readonly ReturnBatchDeductionInput[];
  }
): {
  nextState: StockStateData;
  error: ReturnStockValidationError | null;
} {
  if (params.deductions.length === 0) {
    return { nextState: state, error: null };
  }

  const error = validateBatchDeductionsForReturn(state.batches, params.deductions);
  if (error) {
    return { nextState: state, error };
  }

  const deltaByBatchId = new Map<string, number>();
  const newAdjustments: StockAdjustment[] = [];
  const reasonSuffix = params.reason?.trim() ? ` (${params.reason.trim()})` : "";
  const adjReason = `Product Return ${params.referenceNo}${reasonSuffix}`;

  for (const d of params.deductions) {
    const qty = Math.round(d.quantity);
    deltaByBatchId.set(d.batchId, (deltaByBatchId.get(d.batchId) ?? 0) + qty);
    newAdjustments.push({
      id: genStockId(),
      date: params.date,
      method: "ProductReturn",
      productCode: d.productCode,
      batchNo: d.batchNo,
      quantityChange: -qty,
      reason: adjReason,
    });
  }

  const updatedBatches = state.batches.map((b) => {
    const deduct = deltaByBatchId.get(b.id);
    if (!deduct) return b;
    return {
      ...b,
      quantityRemaining: Math.max(0, b.quantityRemaining - deduct),
    };
  });

  return {
    error: null,
    nextState: {
      ...state,
      batches: updatedBatches,
      adjustments: [...newAdjustments, ...state.adjustments],
    },
  };
}

export interface ReallocateBatchEntry {
  batchNoInput: string;
  expiryDate: string | null;
  quantity: number;
}

/**
 * Reallocate an existing active StockBatch into one or more batches without changing total stock.
 * Never creates stock-in adjustments or increases total quantityRemaining.
 */
export function reallocateBatchInState(
  state: StockStateData,
  params: {
    sourceBatchId: string;
    entries: readonly ReallocateBatchEntry[];
  }
): {
  nextState: StockStateData;
  error: string | null;
} {
  const source = state.batches.find((b) => b.id === params.sourceBatchId);
  if (!source) {
    return { nextState: state, error: "Source stock batch not found." };
  }
  if (params.entries.length === 0) {
    return { nextState: state, error: "At least one batch entry is required." };
  }

  let totalAllocated = 0;
  const normalizedEntries: { batchNoInput: string; expiryDate: string | null; quantity: number }[] = [];
  for (const entry of params.entries) {
    const qty = Math.round(entry.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        nextState: state,
        error: "Each batch entry must have a quantity greater than 0 packs.",
      };
    }
    totalAllocated += qty;
    normalizedEntries.push({
      batchNoInput: entry.batchNoInput.trim(),
      expiryDate:
        entry.expiryDate && entry.expiryDate.trim() !== ""
          ? entry.expiryDate.trim()
          : null,
      quantity: qty,
    });
  }

  if (totalAllocated !== source.quantityRemaining) {
    return {
      nextState: state,
      error: `Allocated total (${totalAllocated} packs) must equal existing stock (${source.quantityRemaining} packs).`,
    };
  }

  const first = normalizedEntries[0];
  let nextSeq = state.nextBatchSequence;
  const firstBatchNo =
    first.batchNoInput.length > 0 ? first.batchNoInput : source.batchNo;

  const updatedBatches = state.batches.map((b) =>
    b.id === source.id
      ? {
          ...b,
          batchNo: firstBatchNo,
          expiryDate: first.expiryDate,
          quantityRemaining: first.quantity,
        }
      : b
  );

  let currentState: StockStateData = {
    ...state,
    batches: updatedBatches,
    nextBatchSequence: nextSeq,
  };

  for (let i = 1; i < normalizedEntries.length; i++) {
    const extra = normalizedEntries[i];
    currentState = createStockBatchInState(currentState, {
      productCode: source.productCode,
      productName: source.productName,
      batchNoInput: extra.batchNoInput,
      quantityReceived: extra.quantity,
      expiryDate: extra.expiryDate,
      orderDate: source.orderDate,
      deliveryDate: source.deliveryDate,
    }).nextState;
  }

  return { nextState: currentState, error: null };
}
