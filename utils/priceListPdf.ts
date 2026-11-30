import { inflateSync, unzlibSync } from "fflate";
import { Category, Product } from "@/constants/defaultData";
import type { ArchivedOrder } from "@/context/AppDataContext";

export interface PdfTextSpan {
  page: number;
  x: number;
  y: number;
  text: string;
}

export interface PdfProductRow {
  id: string;
  page: number;
  baseName: string;
  code: string;
  unitSize: string;
  packingRaw: string;
  packSize: string;
  pricePerPack: number;
}

export interface PriceChangedItem {
  pdfRow: PdfProductRow;
  existingProduct: Product;
  oldPrice: number;
  newPrice: number;
}

export interface PriceSameItem {
  pdfRow: PdfProductRow;
  existingProduct: Product;
}

export interface NewProductCandidate {
  pdfRow: PdfProductRow;
  suggestedName: string;
}

export interface CodeChangedCandidate {
  id: string;
  oldProduct: Product;
  newPdfRow: PdfProductRow;
}

export interface DuplicateCodeGroup {
  normalizedCode: string;
  code: string;
  rows: PdfProductRow[];
  existingProduct: Product | null;
}

export interface PacksizeDifferentItem {
  pdfRow: PdfProductRow;
  existingProduct: Product;
}

export interface DuplicateInSamePdfEntry {
  pdfRow: PdfProductRow;
  normalizedCode: string;
  existingProduct: Product | null;
  lastOrderDate: string | null;
  totalOrderedQty: number;
  orderCount: number;
  priceChanged: boolean;
  oldPrice: number | null;
  newPrice: number;
}

export interface DuplicateInSamePdfGroup {
  id: string; // normalized groupKey (baseName||unitSize)
  baseName: string;
  unitSize: string;
  entries: DuplicateInSamePdfEntry[];
}

export interface DuplicateInPdfChoice {
  mode: "keep_both" | "keep_one";
  keepCode?: string; // normalizedCode when mode === "keep_one"
  categories: Record<string, Category>; // normalizedCode -> Category for new products
}

export interface NotInPdfItem {
  product: Product;
  lastOrderDate: string | null;
  totalOrderedQty: number;
}

export interface PriceListComparison {
  totalInPdf: number;
  priceSame: PriceSameItem[];
  priceChanged: PriceChangedItem[];
  newProducts: NewProductCandidate[];
  notInPdf: Product[];
  notInPdfItems: NotInPdfItem[];
  codeChanged: CodeChangedCandidate[];
  duplicateInSamePdf: DuplicateInSamePdfGroup[];
  duplicateCodes: DuplicateCodeGroup[];
  packsizeDifferent: PacksizeDifferentItem[];
  reviewNeededCount: number;
}

export interface DuplicateResolution {
  selectedRowId: string | null; // null = skip
  category: Category;
}

export interface ApplyPriceUpdatesInput {
  currentProducts: Product[];
  comparison: PriceListComparison;
  confirmedPriceChangedCodes: Set<string>;
  selectedNewProducts: Map<string, Category>; // normalizedCode -> Category
  confirmedCodeChangedIds: Set<string>;
  duplicateInSamePdfChoices?: Map<string, DuplicateInPdfChoice>; // groupId -> choice
  duplicateResolutions: Map<string, DuplicateResolution>; // normalizedCode -> resolution
  confirmedPacksizeDiffCodes: Set<string>;
  discontinuedCodes?: Set<string>; // normalizedCodes explicitly marked Inactive - Discontinued
  updatedAt?: string;
}

export interface ApplyPriceUpdatesResult {
  nextProducts: Product[];
  pricesUpdated: number;
  newAdded: number;
  inactivated: number;
  linkedExisting: number;
}

// ── Normalization & Parsing Helpers ───────────────────────────────────────────

export function normalizeCode(code: string): string {
  return code.trim().replace(/^#/, "").toUpperCase();
}

export function normalizeBaseName(name?: string): string {
  if (!name) return "";
  return name.trim().replace(/\s+/g, " ").toUpperCase();
}

export function normalizeUnitSize(raw?: string): string {
  if (!raw) return "";
  let s = raw.trim().toUpperCase().replace(/\s+/g, " ");
  if (!s) return "";
  s = s.replace(/(\d)\s*([A-Z]+)/g, "$1 $2");
  s = s
    .replace(/\b(LT|LTR|LTRS|LITRE|LITRES|LITER|LITERS|L)\b/g, "LT")
    .replace(/\b(GMS|GRAMS|GRAM|GM|G)\b/g, "GM")
    .replace(/\b(MLS|ML)\b/g, "ML")
    .replace(/\b(KGS|KILOGRAMS|KILOGRAM|KG)\b/g, "KG");
  return s.replace(/\s+/g, " ").trim();
}

export function buildGroupKey(baseName?: string, unitSize?: string): string {
  const b = normalizeBaseName(baseName);
  const u = normalizeUnitSize(unitSize);
  return `${b}||${u}`;
}

export function formatProductDisplayName(baseName: string, unitSize: string): string {
  const cleanBase = baseName.trim().replace(/\s+/g, " ");
  const cleanUnit = unitSize.trim().replace(/\s+/g, " ");
  if (!cleanUnit) return cleanBase;
  if (normalizeUnitSize(cleanBase).endsWith(normalizeUnitSize(cleanUnit))) {
    return cleanBase;
  }
  return `${cleanBase} ${cleanUnit}`.trim();
}

/**
 * Units Per Carton Rule:
 * Multiply all numbers in Packing BEFORE unit.
 * Examples:
 * - "12 X 1 LT" -> "12"
 * - "10 X 10 X 24 GM" -> "100"
 * - "12 X 1 X 30 GM" -> "12"
 */
export function parseUnitsPerCarton(packingRaw: string): string {
  const s = packingRaw.trim().toUpperCase();
  if (!s) return "1";

  const unitSuffixRegex =
    /(?:^|[X×*]\s*)\d+(?:\.\d+)?\s*(?:ML|MLS|LT|LTR|LTRS|LITRE|LITRES|LITER|LITERS|L|GM|GMS|GRAM|GRAMS|G|KG|KGS|KILO|PACK|PACKS|PKT|PKTS|PC|PCS|BOTTLE|BOTTLES|BAG|BAGS|SACHET|SACHETS|TAB|TABS|CAP|CAPS)\b\.?(?:\s+(?:POUCH|BAG|BOTTLE|JAR|TIN|BOX|DRUM|CAN|CARTON|CTN|PACK|PKT))?\s*$/i;

  let beforeUnit = s;
  if (unitSuffixRegex.test(s)) {
    beforeUnit = s.replace(unitSuffixRegex, "").trim();
  }

  if (!beforeUnit) return "1";
  const nums = beforeUnit.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length === 0) return "1";

  const total = nums.reduce((acc, n) => acc * parseFloat(n), 1);
  if (!isFinite(total) || total <= 0) return "1";
  return String(Math.round(total));
}

export function parseMrpPrice(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/,/g, "")
    .replace(/\b(RS\.?|PKR|MRP)\b/gi, "")
    .replace(/₨/g, "")
    .replace(/\/=/g, "")
    .trim();
  const m = cleaned.match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const val = parseFloat(m[0]);
  if (!isFinite(val) || val <= 0) return null;
  return Math.round(val * 100) / 100;
}

// ── Base64 & Byte Utilities (Hermes/RN/Web safe) ──────────────────────────────

const B64_LOOKUP = (() => {
  const table = new Uint8Array(256);
  table.fill(255);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (let i = 0; i < chars.length; i++) {
    table[chars.charCodeAt(i)] = i;
  }
  return table;
})();

export function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const len = clean.length;
  let padding = 0;
  if (len >= 2) {
    if (clean[len - 1] === "=") padding++;
    if (clean[len - 2] === "=") padding++;
  }
  const outLen = Math.floor((len * 3) / 4) - padding;
  const out = new Uint8Array(Math.max(0, outLen));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const a = B64_LOOKUP[clean.charCodeAt(i)];
    const b = B64_LOOKUP[clean.charCodeAt(i + 1)];
    const c = clean[i + 2] === "=" ? 0 : B64_LOOKUP[clean.charCodeAt(i + 2)];
    const d = clean[i + 3] === "=" ? 0 : B64_LOOKUP[clean.charCodeAt(i + 3)];
    if (a === 255 || b === 255) continue;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (p < outLen) out[p++] = (triple >> 16) & 0xff;
    if (p < outLen) out[p++] = (triple >> 8) & 0xff;
    if (p < outLen) out[p++] = triple & 0xff;
  }
  return out;
}

function bytesToLatin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = start; i < end; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, end));
    parts.push(String.fromCharCode.apply(null, slice as unknown as number[]));
  }
  return parts.join("");
}

// ── PDF Decompression & Predictor Support ─────────────────────────────────────

function applyPngPredictor(data: Uint8Array, columns: number, colors = 1, bpc = 8): Uint8Array {
  const bytesPerPixel = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowBytes = Math.ceil((columns * colors * bpc) / 8);
  const stride = rowBytes + 1;
  if (stride <= 1 || data.length < stride) return data;

  const numRows = Math.floor(data.length / stride);
  const out = new Uint8Array(numRows * rowBytes);

  for (let r = 0; r < numRows; r++) {
    const srcOff = r * stride;
    const dstOff = r * rowBytes;
    const filter = data[srcOff];
    for (let i = 0; i < rowBytes; i++) {
      const x = data[srcOff + 1 + i];
      const a = i >= bytesPerPixel ? out[dstOff + i - bytesPerPixel] : 0;
      const b = r > 0 ? out[dstOff - rowBytes + i] : 0;
      const c = r > 0 && i >= bytesPerPixel ? out[dstOff - rowBytes + i - bytesPerPixel] : 0;

      let val = x;
      if (filter === 1) {
        val = (x + a) & 0xff;
      } else if (filter === 2) {
        val = (x + b) & 0xff;
      } else if (filter === 3) {
        val = (x + Math.floor((a + b) / 2)) & 0xff;
      } else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 0xff;
      }
      out[dstOff + i] = val;
    }
  }
  return out;
}

function decodeAsciiHex(bytes: Uint8Array): Uint8Array {
  const hex = bytesToLatin1(bytes).replace(/[^0-9A-Fa-f]/g, "");
  const padded = hex.length % 2 === 1 ? hex + "0" : hex;
  const out = new Uint8Array(padded.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function decodeAscii85(bytes: Uint8Array): Uint8Array {
  const str = bytesToLatin1(bytes)
    .replace(/^<~/, "")
    .replace(/~>[\s\S]*$/, "")
    .replace(/\s+/g, "");
  const out: number[] = [];
  let i = 0;
  while (i < str.length) {
    if (str[i] === "z") {
      out.push(0, 0, 0, 0);
      i++;
      continue;
    }
    const chunk = str.slice(i, i + 5);
    const origLen = chunk.length;
    if (origLen === 0) break;
    const padded = chunk.padEnd(5, "u");
    let val = 0;
    for (let k = 0; k < 5; k++) {
      val = val * 85 + (padded.charCodeAt(k) - 33);
    }
    const b0 = (val >>> 24) & 0xff;
    const b1 = (val >>> 16) & 0xff;
    const b2 = (val >>> 8) & 0xff;
    const b3 = val & 0xff;
    if (origLen >= 2) out.push(b0);
    if (origLen >= 3) out.push(b1);
    if (origLen >= 4) out.push(b2);
    if (origLen >= 5) out.push(b3);
    i += origLen;
  }
  return new Uint8Array(out);
}

function decompressStream(rawBytes: Uint8Array, dictStr: string): Uint8Array {
  let bytes = rawBytes;
  const filters: string[] = [];
  const filterArrayMatch = dictStr.match(/\/Filter\s*\[([^\]]+)\]/);
  if (filterArrayMatch) {
    const names = filterArrayMatch[1].match(/\/[A-Za-z0-9]+/g);
    if (names) filters.push(...names);
  } else {
    const singleFilter = dictStr.match(/\/Filter\s*(\/[A-Za-z0-9]+)/);
    if (singleFilter) filters.push(singleFilter[1]);
  }

  for (const f of filters) {
    if (f === "/ASCIIHexDecode") {
      bytes = decodeAsciiHex(bytes);
    } else if (f === "/ASCII85Decode") {
      bytes = decodeAscii85(bytes);
    } else if (f === "/FlateDecode" || f === "/Fl") {
      try {
        bytes = unzlibSync(bytes);
      } catch {
        try {
          bytes = inflateSync(bytes);
        } catch {
          return bytes;
        }
      }
      const predMatch = dictStr.match(/\/Predictor\s+(\d+)/);
      if (predMatch) {
        const predictor = parseInt(predMatch[1], 10);
        if (predictor >= 10) {
          const colsMatch = dictStr.match(/\/Columns\s+(\d+)/);
          const colorsMatch = dictStr.match(/\/Colors\s+(\d+)/);
          const bpcMatch = dictStr.match(/\/BitsPerComponent\s+(\d+)/);
          const cols = colsMatch ? parseInt(colsMatch[1], 10) : 1;
          const colors = colorsMatch ? parseInt(colorsMatch[1], 10) : 1;
          const bpc = bpcMatch ? parseInt(bpcMatch[1], 10) : 8;
          bytes = applyPngPredictor(bytes, cols, colors, bpc);
        }
      }
    }
  }
  return bytes;
}

// ── PDF Object & CMap Extraction ──────────────────────────────────────────────

interface PdfObject {
  id: number;
  gen: number;
  dict: string;
  body: string;
  streamBytes?: Uint8Array;
}

interface FontInfo {
  isTwoByte: boolean;
  toUnicode: Map<number, string>;
  differences: Map<number, string>;
}

const WIN_ANSI_EXTENDED: Record<number, string> = {
  0x80: "\u20AC", 0x82: "\u201A", 0x83: "\u0192", 0x84: "\u201E",
  0x85: "\u2026", 0x86: "\u2020", 0x87: "\u2021", 0x88: "\u02C6",
  0x89: "\u2030", 0x8A: "\u0160", 0x8B: "\u2039", 0x8C: "\u0152",
  0x8E: "\u017D", 0x91: "\u2018", 0x92: "\u2019", 0x93: "\u201C",
  0x94: "\u201D", 0x95: "\u2022", 0x96: "\u2013", 0x97: "\u2014",
  0x98: "\u02DC", 0x99: "\u2122", 0x9A: "\u0161", 0x9B: "\u203A",
  0x9C: "\u0153", 0x9E: "\u017E", 0x9F: "\u0178",
};

const GLYPH_TO_CHAR: Record<string, string> = {
  space: " ", exclam: "!", quotedbl: '"', numbersign: "#", dollar: "$",
  percent: "%", ampersand: "&", quotesingle: "'", parenleft: "(", parenright: ")",
  asterisk: "*", plus: "+", comma: ",", hyphen: "-", minus: "-", period: ".",
  slash: "/", zero: "0", one: "1", two: "2", three: "3", four: "4",
  five: "5", six: "6", seven: "7", eight: "8", nine: "9", colon: ":",
  semicolon: ";", less: "<", equal: "=", greater: ">", question: "?", at: "@",
  bracketleft: "[", backslash: "\\", bracketright: "]", underscore: "_",
  braceleft: "{", bar: "|", braceright: "}", endash: "-", emdash: "-",
  bullet: "•", quoteleft: "'", quoteright: "'", quotedblleft: '"', quotedblright: '"',
  multiply: "X",
};

function glyphNameToChar(name: string): string | null {
  if (GLYPH_TO_CHAR[name]) return GLYPH_TO_CHAR[name];
  if (name.length === 1) return name;
  const uniMatch = name.match(/^uni([0-9A-Fa-f]{4})$/);
  if (uniMatch) return String.fromCharCode(parseInt(uniMatch[1], 16));
  return null;
}

function hexToUtf16(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length === 0) return "";
  if (clean.length <= 2) {
    return String.fromCharCode(parseInt(clean, 16));
  }
  let out = "";
  for (let i = 0; i + 4 <= clean.length; i += 4) {
    const code = parseInt(clean.slice(i, i + 4), 16);
    if (code > 0) out += String.fromCharCode(code);
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string): { map: Map<number, string>; isTwoByte: boolean } {
  const map = new Map<number, string>();
  let isTwoByte = false;

  const csMatch = cmapText.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (csMatch) {
    const firstHex = csMatch[1].match(/<([0-9A-Fa-f]+)>/);
    if (firstHex && firstHex[1].length >= 4) {
      isTwoByte = true;
    }
  }

  const bfCharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfCharRegex.exec(cmapText)) !== null) {
    const lineRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let lm: RegExpExecArray | null;
    while ((lm = lineRegex.exec(m[1])) !== null) {
      if (lm[1].length >= 4) isTwoByte = true;
      const src = parseInt(lm[1], 16);
      const dst = hexToUtf16(lm[2]);
      if (dst) map.set(src, dst);
    }
  }

  const bfRangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRegex.exec(cmapText)) !== null) {
    const block = m[1];
    // Array destination: <start> <end> [<d1> <d2> ...]
    const arrRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([^\]]+)\]/g;
    let am: RegExpExecArray | null;
    while ((am = arrRegex.exec(block)) !== null) {
      if (am[1].length >= 4) isTwoByte = true;
      const start = parseInt(am[1], 16);
      const end = parseInt(am[2], 16);
      const items = am[3].match(/<([0-9A-Fa-f]+)>/g) ?? [];
      for (let i = 0; i < items.length && start + i <= end; i++) {
        const dst = hexToUtf16(items[i].slice(1, -1));
        if (dst) map.set(start + i, dst);
      }
    }
    // Single offset destination: <start> <end> <dstStart>
    const singleRegex = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let sm: RegExpExecArray | null;
    while ((sm = singleRegex.exec(block)) !== null) {
      if (sm[1].length >= 4) isTwoByte = true;
      const start = parseInt(sm[1], 16);
      const end = parseInt(sm[2], 16);
      const dstBase = parseInt(sm[3], 16);
      const span = Math.min(end - start, 4096);
      for (let i = 0; i <= span; i++) {
        map.set(start + i, String.fromCharCode(dstBase + i));
      }
    }
  }

  return { map, isTwoByte };
}

function parsePdfObjects(pdfBytes: Uint8Array): {
  objects: Map<number, PdfObject>;
  rawLatin1: string;
} {
  const rawLatin1 = bytesToLatin1(pdfBytes);
  const objects = new Map<number, PdfObject>();

  const objHeaderRegex = /(?:^|[\r\n])\s*(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = objHeaderRegex.exec(rawLatin1)) !== null) {
    const id = parseInt(m[1], 10);
    const gen = parseInt(m[2], 10);
    const bodyStart = m.index + m[0].length;
    const endObjIdx = rawLatin1.indexOf("endobj", bodyStart);
    if (endObjIdx === -1) continue;

    const bodyRaw = rawLatin1.slice(bodyStart, endObjIdx);
    const streamMatch = bodyRaw.match(/\bstream(?:\r\n|\n|\r)/);

    if (streamMatch && streamMatch.index !== undefined) {
      const dictPart = bodyRaw.slice(0, streamMatch.index).trim();
      const streamDataRelStart = streamMatch.index + streamMatch[0].length;
      const streamDataAbsStart = bodyStart + streamDataRelStart;

      let endStreamRel = bodyRaw.lastIndexOf("endstream");
      if (endStreamRel < streamDataRelStart) {
        endStreamRel = bodyRaw.length;
      }
      let streamDataAbsEnd = bodyStart + endStreamRel;
      // Strip single trailing EOL before endstream
      if (streamDataAbsEnd > streamDataAbsStart && rawLatin1[streamDataAbsEnd - 1] === "\n") {
        streamDataAbsEnd--;
        if (streamDataAbsEnd > streamDataAbsStart && rawLatin1[streamDataAbsEnd - 1] === "\r") {
          streamDataAbsEnd--;
        }
      } else if (streamDataAbsEnd > streamDataAbsStart && rawLatin1[streamDataAbsEnd - 1] === "\r") {
        streamDataAbsEnd--;
      }

      const rawStreamBytes = pdfBytes.subarray(streamDataAbsStart, streamDataAbsEnd);
      const decompressed = decompressStream(rawStreamBytes, dictPart);
      objects.set(id, {
        id,
        gen,
        dict: dictPart,
        body: dictPart,
        streamBytes: decompressed,
      });
    } else {
      objects.set(id, {
        id,
        gen,
        dict: bodyRaw.trim(),
        body: bodyRaw.trim(),
      });
    }
  }

  // Extract objects embedded inside /Type /ObjStm compressed object streams
  for (const obj of Array.from(objects.values())) {
    if (!obj.streamBytes || !/\/Type\s*\/ObjStm\b/.test(obj.dict)) continue;
    const nMatch = obj.dict.match(/\/N\s+(\d+)/);
    const firstMatch = obj.dict.match(/\/First\s+(\d+)/);
    if (!nMatch || !firstMatch) continue;
    const n = parseInt(nMatch[1], 10);
    const first = parseInt(firstMatch[1], 10);
    const text = bytesToLatin1(obj.streamBytes);
    const header = text.slice(0, first).trim();
    const tokens = header.split(/\s+/);
    const entries: { objId: number; offset: number }[] = [];
    for (let i = 0; i + 1 < tokens.length && entries.length < n; i += 2) {
      const oid = parseInt(tokens[i], 10);
      const off = parseInt(tokens[i + 1], 10);
      if (!isNaN(oid) && !isNaN(off)) entries.push({ objId: oid, offset: off });
    }
    for (let i = 0; i < entries.length; i++) {
      const start = first + entries[i].offset;
      const end = i + 1 < entries.length ? first + entries[i + 1].offset : text.length;
      const embeddedBody = text.slice(start, end).trim();
      if (!objects.has(entries[i].objId)) {
        objects.set(entries[i].objId, {
          id: entries[i].objId,
          gen: 0,
          dict: embeddedBody,
          body: embeddedBody,
        });
      }
    }
  }

  return { objects, rawLatin1 };
}

function resolveFontInfo(
  fontObjId: number,
  objects: Map<number, PdfObject>,
  cache: Map<number, FontInfo>
): FontInfo {
  const cached = cache.get(fontObjId);
  if (cached) return cached;

  const info: FontInfo = {
    isTwoByte: false,
    toUnicode: new Map(),
    differences: new Map(),
  };
  cache.set(fontObjId, info);

  const fontObj = objects.get(fontObjId);
  if (!fontObj) return info;

  if (/\/Encoding\s*\/Identity-H\b/.test(fontObj.body) || /\/Subtype\s*\/Type0\b/.test(fontObj.body)) {
    info.isTwoByte = true;
  }

  const toUniMatch = fontObj.body.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
  if (toUniMatch) {
    const cmapObj = objects.get(parseInt(toUniMatch[1], 10));
    if (cmapObj?.streamBytes) {
      const parsed = parseToUnicodeCMap(bytesToLatin1(cmapObj.streamBytes));
      info.toUnicode = parsed.map;
      if (parsed.isTwoByte) info.isTwoByte = true;
    }
  }

  const encRefMatch = fontObj.body.match(/\/Encoding\s+(\d+)\s+\d+\s+R/);
  const encText = encRefMatch ? objects.get(parseInt(encRefMatch[1], 10))?.body ?? "" : fontObj.body;
  const diffMatch = encText.match(/\/Differences\s*\[([\s\S]*?)\]/);
  if (diffMatch) {
    const tokens = diffMatch[1].match(/\d+|\/[^\s/[\]<>()]+/g) ?? [];
    let code = 0;
    for (const tok of tokens) {
      if (/^\d+$/.test(tok)) {
        code = parseInt(tok, 10);
      } else if (tok.startsWith("/")) {
        const ch = glyphNameToChar(tok.slice(1));
        if (ch) info.differences.set(code, ch);
        code++;
      }
    }
  }

  return info;
}

function collectFontMapFromResources(
  resourcesText: string,
  objects: Map<number, PdfObject>,
  fontCache: Map<number, FontInfo>,
  outMap: Map<string, FontInfo>
) {
  let fontDictText = resourcesText;
  const fontRefMatch = resourcesText.match(/\/Font\s+(\d+)\s+\d+\s+R/);
  if (fontRefMatch) {
    fontDictText = objects.get(parseInt(fontRefMatch[1], 10))?.body ?? resourcesText;
  } else {
    const inlineMatch = resourcesText.match(/\/Font\s*<<([\s\S]*?)>>/);
    if (inlineMatch) fontDictText = inlineMatch[1];
  }
  const pairRegex = /\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(fontDictText)) !== null) {
    outMap.set(m[1], resolveFontInfo(parseInt(m[2], 10), objects, fontCache));
  }
}

function findPageOrder(
  objects: Map<number, PdfObject>,
  rawLatin1: string
): { pageObj: PdfObject; inheritedResources: string }[] {
  const pages: { pageObj: PdfObject; inheritedResources: string }[] = [];
  const visited = new Set<number>();

  let rootId: number | null = null;
  const rootMatch = rawLatin1.match(/\/Root\s+(\d+)\s+\d+\s+R/);
  if (rootMatch) {
    rootId = parseInt(rootMatch[1], 10);
  } else {
    for (const obj of objects.values()) {
      if (/\/Type\s*\/Catalog\b/.test(obj.body)) {
        rootId = obj.id;
        break;
      }
    }
  }

  if (rootId !== null) {
    const catalog = objects.get(rootId);
    const pagesRef = catalog?.body.match(/\/Pages\s+(\d+)\s+\d+\s+R/);
    if (pagesRef) {
      const walk = (nodeId: number, parentRes: string) => {
        if (visited.has(nodeId)) return;
        visited.add(nodeId);
        const node = objects.get(nodeId);
        if (!node) return;

        let res = parentRes;
        const resRef = node.body.match(/\/Resources\s+(\d+)\s+\d+\s+R/);
        if (resRef) {
          res = (objects.get(parseInt(resRef[1], 10))?.body ?? "") + "\n" + parentRes;
        } else {
          const resInline = node.body.match(/\/Resources\s*<<([\s\S]*?)>>\s*(?:\/|$)/);
          if (resInline) res = resInline[1] + "\n" + parentRes;
        }

        const kidsMatch = node.body.match(/\/Kids\s*\[([\s\S]*?)\]/);
        if (kidsMatch) {
          const refs = kidsMatch[1].match(/(\d+)\s+\d+\s+R/g) ?? [];
          for (const ref of refs) {
            const kidId = parseInt(ref, 10);
            walk(kidId, res);
          }
        } else if (/\/Type\s*\/Page\b/.test(node.body) && !/\/Type\s*\/Pages\b/.test(node.body)) {
          pages.push({ pageObj: node, inheritedResources: res });
        }
      };
      walk(parseInt(pagesRef[1], 10), "");
    }
  }

  if (pages.length === 0) {
    const allPages = Array.from(objects.values())
      .filter((o) => /\/Type\s*\/Page\b/.test(o.body) && !/\/Type\s*\/Pages\b/.test(o.body))
      .sort((a, b) => a.id - b.id);
    for (const p of allPages) {
      pages.push({ pageObj: p, inheritedResources: p.body });
    }
  }

  return pages;
}

// ── Content Stream Tokenizer & Text State Machine ─────────────────────────────

type Token =
  | { type: "num"; value: number }
  | { type: "name"; value: string }
  | { type: "str"; bytes: Uint8Array }
  | { type: "hex"; bytes: Uint8Array }
  | { type: "arr_start" }
  | { type: "arr_end" }
  | { type: "op"; value: string };

function tokenizeContentStream(src: string): Token[] {
  const tokens: Token[] = [];
  const len = src.length;
  let i = 0;

  while (i < len) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f" || ch === "\0") {
      i++;
      continue;
    }
    if (ch === "%") {
      while (i < len && src[i] !== "\n" && src[i] !== "\r") i++;
      continue;
    }
    if (ch === "[") {
      tokens.push({ type: "arr_start" });
      i++;
      continue;
    }
    if (ch === "]") {
      tokens.push({ type: "arr_end" });
      i++;
      continue;
    }
    if (ch === "<" && src[i + 1] === "<") {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (src[i] === "<" && src[i + 1] === "<") {
          depth++;
          i += 2;
        } else if (src[i] === ">" && src[i + 1] === ">") {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }
    if (ch === "<") {
      i++;
      let hex = "";
      while (i < len && src[i] !== ">") {
        if (/[0-9A-Fa-f]/.test(src[i])) hex += src[i];
        i++;
      }
      if (src[i] === ">") i++;
      if (hex.length % 2 === 1) hex += "0";
      const bytes = new Uint8Array(hex.length / 2);
      for (let k = 0; k < bytes.length; k++) {
        bytes[k] = parseInt(hex.slice(k * 2, k * 2 + 2), 16);
      }
      tokens.push({ type: "hex", bytes });
      continue;
    }
    if (ch === "(") {
      i++;
      let depth = 1;
      const out: number[] = [];
      while (i < len && depth > 0) {
        const c = src[i];
        if (c === "\\") {
          i++;
          if (i >= len) break;
          const esc = src[i];
          if (esc === "n") { out.push(10); i++; }
          else if (esc === "r") { out.push(13); i++; }
          else if (esc === "t") { out.push(9); i++; }
          else if (esc === "b") { out.push(8); i++; }
          else if (esc === "f") { out.push(12); i++; }
          else if (esc === "\r") {
            i++;
            if (src[i] === "\n") i++;
          } else if (esc === "\n") {
            i++;
          } else if (esc >= "0" && esc <= "7") {
            let oct = esc;
            i++;
            for (let k = 0; k < 2 && i < len && src[i] >= "0" && src[i] <= "7"; k++) {
              oct += src[i++];
            }
            out.push(parseInt(oct, 8) & 0xff);
          } else {
            out.push(esc.charCodeAt(0) & 0xff);
            i++;
          }
        } else if (c === "(") {
          depth++;
          out.push(40);
          i++;
        } else if (c === ")") {
          depth--;
          if (depth > 0) out.push(41);
          i++;
        } else {
          out.push(c.charCodeAt(0) & 0xff);
          i++;
        }
      }
      tokens.push({ type: "str", bytes: new Uint8Array(out) });
      continue;
    }
    if (ch === "/") {
      i++;
      let name = "";
      while (i < len && !/[\s()<>[\]{}/%]/.test(src[i])) {
        name += src[i++];
      }
      tokens.push({ type: "name", value: name });
      continue;
    }
    // Number or operator
    let word = "";
    while (i < len && !/[\s()<>[\]{}/%]/.test(src[i])) {
      word += src[i++];
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      tokens.push({ type: "num", value: parseFloat(word) });
    } else if (word) {
      tokens.push({ type: "op", value: word });
    }
  }

  return tokens;
}

function decodePdfBytesWithFont(bytes: Uint8Array, font: FontInfo | null): string {
  if (bytes.length === 0) return "";

  // UTF-16BE BOM check
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let s = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    }
    return s;
  }

  if (font && font.toUnicode.size > 0) {
    if (font.isTwoByte && bytes.length >= 2) {
      let s = "";
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const code = (bytes[i] << 8) | bytes[i + 1];
        const mapped = font.toUnicode.get(code);
        if (mapped !== undefined) {
          s += mapped;
        } else if (code >= 32 && code < 127) {
          s += String.fromCharCode(code);
        }
      }
      return s;
    }
    let s = "";
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      const mapped = font.toUnicode.get(b) ?? font.differences.get(b);
      if (mapped !== undefined) {
        s += mapped;
      } else if (WIN_ANSI_EXTENDED[b]) {
        s += WIN_ANSI_EXTENDED[b];
      } else if (b >= 32) {
        s += String.fromCharCode(b);
      }
    }
    return s;
  }

  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (font?.differences.has(b)) {
      s += font.differences.get(b)!;
    } else if (WIN_ANSI_EXTENDED[b]) {
      s += WIN_ANSI_EXTENDED[b];
    } else if (b >= 32 || b === 9) {
      s += String.fromCharCode(b);
    }
  }
  return s;
}

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function interpretContentStream(
  streamText: string,
  pageNum: number,
  fontMap: Map<string, FontInfo>,
  xObjectMap: Map<string, PdfObject>,
  objects: Map<number, PdfObject>,
  fontCache: Map<number, FontInfo>,
  spans: PdfTextSpan[],
  depth = 0
) {
  if (depth > 4) return;
  const tokens = tokenizeContentStream(streamText);
  const operands: Token[] = [];

  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  const ctmStack: Matrix6[] = [];
  let textMatrix: Matrix6 = [1, 0, 0, 1, 0, 0];
  let lineMatrix: Matrix6 = [1, 0, 0, 1, 0, 0];
  let leading = 12;
  let currentFont: FontInfo | null = null;
  let inArray = false;
  let arrayItems: Token[] = [];

  const getNum = (idx: number, def = 0): number => {
    const t = operands[idx];
    return t && t.type === "num" ? t.value : def;
  };

  const emitText = (text: string) => {
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    const combined = multiplyMatrix(textMatrix, ctm);
    spans.push({
      page: pageNum,
      x: combined[4],
      y: combined[5],
      text: cleaned,
    });
  };

  for (const tok of tokens) {
    if (tok.type === "arr_start") {
      inArray = true;
      arrayItems = [];
      continue;
    }
    if (tok.type === "arr_end") {
      inArray = false;
      operands.push({ type: "op", value: "__ARRAY__" } as Token);
      (operands[operands.length - 1] as any).items = arrayItems;
      continue;
    }
    if (inArray) {
      arrayItems.push(tok);
      continue;
    }
    if (tok.type !== "op") {
      operands.push(tok);
      continue;
    }

    const op = tok.value;
    if (op === "q") {
      ctmStack.push([...ctm]);
    } else if (op === "Q") {
      ctm = ctmStack.pop() ?? [1, 0, 0, 1, 0, 0];
    } else if (op === "cm" && operands.length >= 6) {
      const m: Matrix6 = [
        getNum(operands.length - 6),
        getNum(operands.length - 5),
        getNum(operands.length - 4),
        getNum(operands.length - 3),
        getNum(operands.length - 2),
        getNum(operands.length - 1),
      ];
      ctm = multiplyMatrix(m, ctm);
    } else if (op === "BT") {
      textMatrix = [1, 0, 0, 1, 0, 0];
      lineMatrix = [1, 0, 0, 1, 0, 0];
    } else if (op === "ET") {
      // end text object
    } else if (op === "Tf" && operands.length >= 2) {
      const fname = operands[operands.length - 2];
      if (fname.type === "name") {
        currentFont = fontMap.get(fname.value) ?? null;
      }
    } else if (op === "TL" && operands.length >= 1) {
      leading = getNum(operands.length - 1, 12);
    } else if (op === "Tm" && operands.length >= 6) {
      textMatrix = [
        getNum(operands.length - 6, 1),
        getNum(operands.length - 5, 0),
        getNum(operands.length - 4, 0),
        getNum(operands.length - 3, 1),
        getNum(operands.length - 2, 0),
        getNum(operands.length - 1, 0),
      ];
      lineMatrix = [...textMatrix];
    } else if ((op === "Td" || op === "TD") && operands.length >= 2) {
      const tx = getNum(operands.length - 2, 0);
      const ty = getNum(operands.length - 1, 0);
      if (op === "TD") leading = -ty;
      lineMatrix = multiplyMatrix([1, 0, 0, 1, tx, ty], lineMatrix);
      textMatrix = [...lineMatrix];
    } else if (op === "T*") {
      lineMatrix = multiplyMatrix([1, 0, 0, 1, 0, -leading], lineMatrix);
      textMatrix = [...lineMatrix];
    } else if (op === "Tj" && operands.length >= 1) {
      const t = operands[operands.length - 1];
      if (t.type === "str" || t.type === "hex") {
        emitText(decodePdfBytesWithFont(t.bytes, currentFont));
      }
    } else if ((op === "'" || op === '"') && operands.length >= 1) {
      lineMatrix = multiplyMatrix([1, 0, 0, 1, 0, -leading], lineMatrix);
      textMatrix = [...lineMatrix];
      const t = operands[operands.length - 1];
      if (t.type === "str" || t.type === "hex") {
        emitText(decodePdfBytesWithFont(t.bytes, currentFont));
      }
    } else if (op === "TJ" && operands.length >= 1) {
      const last = operands[operands.length - 1] as any;
      const items: Token[] = last?.items ?? [];
      let combined = "";
      for (const item of items) {
        if (item.type === "str" || item.type === "hex") {
          combined += decodePdfBytesWithFont(item.bytes, currentFont);
        } else if (item.type === "num" && item.value < -220) {
          if (combined && !combined.endsWith(" ")) combined += " ";
        }
      }
      emitText(combined);
    } else if (op === "Do" && operands.length >= 1) {
      const nameTok = operands[operands.length - 1];
      if (nameTok.type === "name") {
        const xobj = xObjectMap.get(nameTok.value);
        if (xobj?.streamBytes && /\/Subtype\s*\/Form\b/.test(xobj.dict)) {
          const nestedFonts = new Map(fontMap);
          collectFontMapFromResources(xobj.dict, objects, fontCache, nestedFonts);
          interpretContentStream(
            bytesToLatin1(xobj.streamBytes),
            pageNum,
            nestedFonts,
            xObjectMap,
            objects,
            fontCache,
            spans,
            depth + 1
          );
        }
      }
    }

    operands.length = 0;
  }
}

export function extractPdfTextSpans(pdfBytes: Uint8Array): PdfTextSpan[] {
  const { objects, rawLatin1 } = parsePdfObjects(pdfBytes);
  const pages = findPageOrder(objects, rawLatin1);
  const fontCache = new Map<number, FontInfo>();
  const spans: PdfTextSpan[] = [];

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const { pageObj, inheritedResources } = pages[pIdx];
    const pageNum = pIdx + 1;

    const fontMap = new Map<string, FontInfo>();
    collectFontMapFromResources(inheritedResources + "\n" + pageObj.body, objects, fontCache, fontMap);

    const xObjectMap = new Map<string, PdfObject>();
    const xobjMatch = (inheritedResources + "\n" + pageObj.body).match(/\/XObject\s*<<([\s\S]*?)>>/);
    if (xobjMatch) {
      const pairRegex = /\/([A-Za-z0-9_+.-]+)\s+(\d+)\s+\d+\s+R/g;
      let xm: RegExpExecArray | null;
      while ((xm = pairRegex.exec(xobjMatch[1])) !== null) {
        const target = objects.get(parseInt(xm[2], 10));
        if (target) xObjectMap.set(xm[1], target);
      }
    }

    const contentIds: number[] = [];
    const arrMatch = pageObj.body.match(/\/Contents\s*\[([\s\S]*?)\]/);
    if (arrMatch) {
      const refs = arrMatch[1].match(/(\d+)\s+\d+\s+R/g) ?? [];
      for (const r of refs) contentIds.push(parseInt(r, 10));
    } else {
      const singleMatch = pageObj.body.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      if (singleMatch) contentIds.push(parseInt(singleMatch[1], 10));
    }

    const streamChunks: string[] = [];
    for (const cid of contentIds) {
      const cobj = objects.get(cid);
      if (cobj?.streamBytes) {
        streamChunks.push(bytesToLatin1(cobj.streamBytes));
      }
    }
    if (streamChunks.length > 0) {
      interpretContentStream(
        streamChunks.join("\n"),
        pageNum,
        fontMap,
        xObjectMap,
        objects,
        fontCache,
        spans
      );
    }
  }

  return spans;
}

// ── Table Row & Column Parsing ────────────────────────────────────────────────

interface RowCell {
  x: number;
  text: string;
}

interface PageRow {
  page: number;
  y: number;
  cells: RowCell[];
}

type ColumnKey = "productName" | "code" | "packSize" | "packing" | "mrp";

interface ColumnBounds {
  key: ColumnKey;
  minX: number;
  maxX: number;
}

function groupSpansIntoRows(spans: PdfTextSpan[]): PageRow[] {
  const byPage = new Map<number, PdfTextSpan[]>();
  for (const s of spans) {
    const arr = byPage.get(s.page) ?? [];
    arr.push(s);
    byPage.set(s.page, arr);
  }

  const allRows: PageRow[] = [];
  const pageNums = Array.from(byPage.keys()).sort((a, b) => a - b);

  for (const pageNum of pageNums) {
    const pageSpans = [...byPage.get(pageNum)!].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 3.5) return b.y - a.y;
      return a.x - b.x;
    });

    const rows: PageRow[] = [];
    for (const span of pageSpans) {
      const existingRow = rows.find((r) => Math.abs(r.y - span.y) <= 3.5);
      if (existingRow) {
        existingRow.cells.push({ x: span.x, text: span.text });
      } else {
        rows.push({ page: pageNum, y: span.y, cells: [{ x: span.x, text: span.text }] });
      }
    }

    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.cells.sort((a, b) => a.x - b.x);
      // Merge tightly adjacent spans in the same cell
      const merged: RowCell[] = [];
      for (const c of r.cells) {
        const prev = merged[merged.length - 1];
        if (prev && c.x - (prev.x + prev.text.length * 4.5) < 6) {
          prev.text = `${prev.text} ${c.text}`.replace(/\s+/g, " ").trim();
        } else {
          merged.push({ ...c });
        }
      }
      r.cells = merged;
      allRows.push(r);
    }
  }

  return allRows;
}

function matchHeaderColumn(text: string): ColumnKey | null {
  const t = text.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!t) return null;
  if (t === "productname" || t === "product" || t === "itemname" || t === "products") {
    return "productName";
  }
  if (t === "code" || t === "productcode" || t === "itemcode" || t === "sku") {
    return "code";
  }
  if (t === "packsize" || t === "unitsize" || t === "size") {
    return "packSize";
  }
  if (t === "packing" || t === "cartonpacking" || t === "ctnpacking") {
    return "packing";
  }
  if (t === "mrp" || t === "price" || t === "rate" || t === "tp" || t === "mrprs") {
    return "mrp";
  }
  return null;
}

function isHeaderRow(row: PageRow): boolean {
  let matched = 0;
  for (const c of row.cells) {
    if (matchHeaderColumn(c.text) !== null) matched++;
  }
  return matched >= 3;
}

function buildColumnBoundsFromHeader(row: PageRow): ColumnBounds[] | null {
  const found: { key: ColumnKey; x: number }[] = [];
  for (const cell of row.cells) {
    const col = matchHeaderColumn(cell.text);
    if (col && !found.some((f) => f.key === col)) {
      found.push({ key: col, x: cell.x });
    }
  }
  if (found.length < 4) return null;
  found.sort((a, b) => a.x - b.x);

  const bounds: ColumnBounds[] = [];
  for (let i = 0; i < found.length; i++) {
    const prevX = i === 0 ? -Infinity : (found[i - 1].x + found[i].x) / 2;
    const nextX = i === found.length - 1 ? Infinity : (found[i].x + found[i + 1].x) / 2;
    bounds.push({
      key: found[i].key,
      minX: i === 0 ? -Infinity : prevX,
      maxX: i === found.length - 1 ? Infinity : nextX,
    });
  }
  // Adjust slightly: left-aligned columns often start near header X, right-aligned MRP ends near header X
  // Shift boundaries slightly left of each header x when cell starts slightly before header text
  return bounds;
}

function isIgnorableNoiseLine(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t) return true;
  if (/^page\s+\d+(\s+of\s+\d+)?$/.test(t)) return true;
  if (/(price\s*list|effective\s*(from|date)|confidential|syngenta|terms\s*&?\s*conditions)/i.test(t)) {
    return true;
  }
  return false;
}

function isValidPdfCode(raw: string): boolean {
  const c = normalizeCode(raw);
  if (c.length < 2 || c.length > 20) return false;
  if (!/\d/.test(c)) return false;
  if (/^(CODE|MRP|PACK|SIZE)$/i.test(c)) return false;
  return /^[A-Z0-9-]+$/.test(c);
}

function parseRowsWithBounds(rows: PageRow[]): PdfProductRow[] {
  let bounds: ColumnBounds[] | null = null;
  let lastProductName = "";
  const results: PdfProductRow[] = [];

  for (const row of rows) {
    if (isHeaderRow(row)) {
      const nextBounds = buildColumnBoundsFromHeader(row);
      if (nextBounds) bounds = nextBounds;
      continue;
    }

    if (!bounds) continue;

    const cols: Record<ColumnKey, string> = {
      productName: "",
      code: "",
      packSize: "",
      packing: "",
      mrp: "",
    };

    for (const cell of row.cells) {
      // Find closest matching column bound (with small tolerance)
      let target = bounds.find((b) => cell.x >= b.minX && cell.x < b.maxX);
      if (!target) {
        target = bounds[bounds.length - 1];
      }
      cols[target.key] = cols[target.key]
        ? `${cols[target.key]} ${cell.text}`.trim()
        : cell.text.trim();
    }

    const rowFullText = `${cols.productName} ${cols.code} ${cols.packSize} ${cols.packing} ${cols.mrp}`.trim();
    if (isIgnorableNoiseLine(rowFullText)) continue;

    // Group-title-only row (e.g. "MATCH 050 EC" on its own row above codes)
    if (cols.productName && !cols.code && !cols.mrp && !cols.packing) {
      lastProductName = cols.productName.trim().replace(/\s+/g, " ");
      continue;
    }

    if (!isValidPdfCode(cols.code)) {
      // Sometimes Productname wraps across two lines before the code row
      if (cols.productName && !cols.code && !cols.mrp) {
        lastProductName = cols.productName.trim().replace(/\s+/g, " ");
      }
      continue;
    }

    const mrp = parseMrpPrice(cols.mrp);
    if (mrp === null) continue;

    const cleanName = cols.productName.trim().replace(/\s+/g, " ");
    if (cleanName) {
      lastProductName = cleanName;
    }
    const effectiveBaseName = cleanName || lastProductName;
    if (!effectiveBaseName) continue;

    const cleanCode = normalizeCode(cols.code);
    const cleanUnitSize = cols.packSize.trim().replace(/\s+/g, " ");
    const cleanPacking = cols.packing.trim().replace(/\s+/g, " ");

    results.push({
      id: `${cleanCode}__${results.length}`,
      page: row.page,
      baseName: effectiveBaseName,
      code: cleanCode,
      unitSize: cleanUnitSize,
      packingRaw: cleanPacking,
      packSize: parseUnitsPerCarton(cleanPacking),
      pricePerPack: mrp,
    });
  }

  return results;
}

function parseRowsFallbackText(rows: PageRow[]): PdfProductRow[] {
  const results: PdfProductRow[] = [];
  let lastProductName = "";

  // Match lines like:
  // [Optional Productname] <CODE> <Packsize e.g. 1 LT> <Packing e.g. 12 X 1 LT> <MRP e.g. 3,700.00>
  const rowRegex =
    /^(?:(.+?)\s+)?([A-Z0-9-]{3,12})\s+(\d+(?:\.\d+)?\s*(?:ML|LT|LTR|L|GM|G|KG|PACK|PKT|PC|PCS))\s+(.+?)\s+([0-9][0-9,]*(?:\.\d+)?)$/i;

  for (const row of rows) {
    if (isHeaderRow(row)) continue;
    const line = row.cells.map((c) => c.text).join(" ").replace(/\s+/g, " ").trim();
    if (!line || isIgnorableNoiseLine(line)) continue;

    const m = line.match(rowRegex);
    if (!m) {
      // If line looks like a standalone product title (letters/numbers, no MRP at end)
      if (!/\d+\.\d{2}$/.test(line) && line.length > 2 && line.length < 60 && !/\bX\b/i.test(line)) {
        lastProductName = line;
      }
      continue;
    }

    const [, rawName, rawCode, rawUnitSize, rawPacking, rawMrp] = m;
    if (!isValidPdfCode(rawCode)) continue;
    const mrp = parseMrpPrice(rawMrp);
    if (mrp === null) continue;

    const cleanName = (rawName ?? "").trim();
    if (cleanName) lastProductName = cleanName;
    const effectiveBaseName = cleanName || lastProductName;
    if (!effectiveBaseName) continue;

    const cleanCode = normalizeCode(rawCode);
    results.push({
      id: `${cleanCode}__${results.length}`,
      page: row.page,
      baseName: effectiveBaseName,
      code: cleanCode,
      unitSize: rawUnitSize.trim().replace(/\s+/g, " "),
      packingRaw: rawPacking.trim(),
      packSize: parseUnitsPerCarton(rawPacking),
      pricePerPack: mrp,
    });
  }

  return results;
}

export function parsePriceListPdfBytes(pdfBytes: Uint8Array): {
  rows: PdfProductRow[];
  rawSpanCount: number;
} {
  const spans = extractPdfTextSpans(pdfBytes);
  const groupedRows = groupSpansIntoRows(spans);

  let rows = parseRowsWithBounds(groupedRows);
  if (rows.length === 0) {
    rows = parseRowsFallbackText(groupedRows);
  }

  return { rows, rawSpanCount: spans.length };
}

// ── Comparison Engine ─────────────────────────────────────────────────────────

function matchesLegacyProductName(appName: string, pdfBaseName: string, pdfUnitSize: string): boolean {
  const appNorm = normalizeUnitSize(appName);
  const combinedNorm = normalizeUnitSize(`${pdfBaseName} ${pdfUnitSize}`.trim());
  if (!appNorm || !combinedNorm) return false;
  return appNorm === combinedNorm;
}

function buildOrderStatsByCode(
  orders: ArchivedOrder[]
): Map<string, { lastOrderDate: string | null; totalOrderedQty: number; orderCount: number }> {
  const stats = new Map<
    string,
    { lastOrderDate: string | null; totalOrderedQty: number; orderIds: Set<string> }
  >();

  for (const order of orders) {
    if (order.status === "Revised") continue;
    for (const item of order.items) {
      const key = normalizeCode(item.productCode);
      const existing = stats.get(key);
      if (!existing) {
        stats.set(key, {
          lastOrderDate: order.date || null,
          totalOrderedQty: item.quantity,
          orderIds: new Set([order.id]),
        });
      } else {
        existing.totalOrderedQty += item.quantity;
        existing.orderIds.add(order.id);
        if (order.date) {
          const prevTime = existing.lastOrderDate ? new Date(existing.lastOrderDate).getTime() : 0;
          const nextTime = new Date(order.date).getTime();
          if (!isNaN(nextTime) && nextTime > prevTime) {
            existing.lastOrderDate = order.date;
          }
        }
      }
    }
  }

  const out = new Map<
    string,
    { lastOrderDate: string | null; totalOrderedQty: number; orderCount: number }
  >();
  for (const [k, v] of stats.entries()) {
    out.set(k, {
      lastOrderDate: v.lastOrderDate,
      totalOrderedQty: v.totalOrderedQty,
      orderCount: v.orderIds.size,
    });
  }
  return out;
}

export function comparePdfWithProducts(
  pdfRows: PdfProductRow[],
  appProducts: Product[],
  orders: ArchivedOrder[] = []
): PriceListComparison {
  const appByCode = new Map<string, Product>();
  for (const p of appProducts) {
    appByCode.set(normalizeCode(p.code), p);
  }
  const orderStatsByCode = buildOrderStatsByCode(orders);

  // Group PDF rows by CODE to find exact duplicate CODEs first
  const rowsByCode = new Map<string, PdfProductRow[]>();
  for (const row of pdfRows) {
    const key = normalizeCode(row.code);
    const list = rowsByCode.get(key) ?? [];
    list.push(row);
    rowsByCode.set(key, list);
  }

  const duplicateCodes: DuplicateCodeGroup[] = [];
  const uniquePdfRows: PdfProductRow[] = [];

  for (const [normCode, group] of rowsByCode.entries()) {
    if (group.length > 1) {
      duplicateCodes.push({
        normalizedCode: normCode,
        code: group[0].code,
        rows: group,
        existingProduct: appByCode.get(normCode) ?? null,
      });
    } else {
      uniquePdfRows.push(group[0]);
    }
  }

  // Check PDF itself for Duplicate in Same PDF:
  // 2 or more distinct codes with Same BaseName + Same Packsize (unitSize)
  const rowsByProductGroup = new Map<string, PdfProductRow[]>();
  for (const row of uniquePdfRows) {
    const groupKey = buildGroupKey(row.baseName, row.unitSize);
    const list = rowsByProductGroup.get(groupKey) ?? [];
    list.push(row);
    rowsByProductGroup.set(groupKey, list);
  }

  const duplicateInSamePdf: DuplicateInSamePdfGroup[] = [];
  const duplicateInSamePdfCodes = new Set<string>();
  const matchedAppCodes = new Set<string>();

  for (const [groupKey, groupRows] of rowsByProductGroup.entries()) {
    if (groupRows.length < 2) continue;

    const entries: DuplicateInSamePdfEntry[] = groupRows.map((pdfRow) => {
      const normCode = normalizeCode(pdfRow.code);
      duplicateInSamePdfCodes.add(normCode);
      const existing = appByCode.get(normCode) ?? null;
      if (existing) {
        matchedAppCodes.add(normCode);
      }
      const orderStats = orderStatsByCode.get(normCode);
      const priceChanged = existing
        ? Math.abs(existing.pricePerPack - pdfRow.pricePerPack) > 0.01
        : false;
      return {
        pdfRow,
        normalizedCode: normCode,
        existingProduct: existing,
        lastOrderDate: orderStats?.lastOrderDate ?? null,
        totalOrderedQty: orderStats?.totalOrderedQty ?? 0,
        orderCount: orderStats?.orderCount ?? 0,
        priceChanged,
        oldPrice: existing ? existing.pricePerPack : null,
        newPrice: pdfRow.pricePerPack,
      };
    });

    // Put codes that were already in App first, then new codes
    entries.sort((a, b) => {
      if (a.existingProduct && !b.existingProduct) return -1;
      if (!a.existingProduct && b.existingProduct) return 1;
      return a.pdfRow.code.localeCompare(b.pdfRow.code);
    });

    duplicateInSamePdf.push({
      id: groupKey,
      baseName: groupRows[0].baseName,
      unitSize: groupRows[0].unitSize,
      entries,
    });
  }

  const priceSame: PriceSameItem[] = [];
  const priceChanged: PriceChangedItem[] = [];
  const packsizeDifferent: PacksizeDifferentItem[] = [];
  const unmatchedPdfRows: PdfProductRow[] = [];

  for (const pdfRow of uniquePdfRows) {
    const normCode = normalizeCode(pdfRow.code);
    if (duplicateInSamePdfCodes.has(normCode)) {
      continue;
    }

    const existing = appByCode.get(normCode);

    if (!existing) {
      unmatchedPdfRows.push(pdfRow);
      continue;
    }

    matchedAppCodes.add(normCode);

    const existingUnitNorm = normalizeUnitSize(existing.unitSize);
    const pdfUnitNorm = normalizeUnitSize(pdfRow.unitSize);

    // First-time update (existing.unitSize is empty) OR matching packsize (unitSize)
    if (existingUnitNorm === "" || existingUnitNorm === pdfUnitNorm) {
      if (Math.abs(existing.pricePerPack - pdfRow.pricePerPack) > 0.01) {
        priceChanged.push({
          pdfRow,
          existingProduct: existing,
          oldPrice: existing.pricePerPack,
          newPrice: pdfRow.pricePerPack,
        });
      } else {
        priceSame.push({
          pdfRow,
          existingProduct: existing,
        });
      }
    } else {
      packsizeDifferent.push({
        pdfRow,
        existingProduct: existing,
      });
    }
  }

  // Duplicate codes also count as seen in PDF for Not-in-PDF accounting
  for (const dup of duplicateCodes) {
    if (dup.existingProduct) {
      matchedAppCodes.add(dup.normalizedCode);
    }
  }

  // Unmatched active App products for Code Changed detection
  const unmatchedActiveApp = appProducts.filter(
    (p) => !p.archived && !matchedAppCodes.has(normalizeCode(p.code))
  );

  const codeChanged: CodeChangedCandidate[] = [];
  const usedOldCodes = new Set<string>();
  const newProducts: NewProductCandidate[] = [];

  for (const pdfRow of unmatchedPdfRows) {
    const pdfKey = buildGroupKey(pdfRow.baseName, pdfRow.unitSize);

    // 1. Exact BaseName + UnitSize match against active unmatched app product
    let oldMatch = unmatchedActiveApp.find((p) => {
      const pCode = normalizeCode(p.code);
      if (usedOldCodes.has(pCode)) return false;
      if (p.unitSize && p.unitSize.trim() !== "") {
        return buildGroupKey(p.baseName || p.name, p.unitSize) === pdfKey;
      }
      return false;
    });

    // 2. Fallback for old unlinked app products (unitSize === "") where combined name matches
    if (!oldMatch) {
      oldMatch = unmatchedActiveApp.find((p) => {
        const pCode = normalizeCode(p.code);
        if (usedOldCodes.has(pCode)) return false;
        if (!p.unitSize || p.unitSize.trim() === "") {
          return matchesLegacyProductName(p.name, pdfRow.baseName, pdfRow.unitSize);
        }
        return false;
      });
    }

    if (oldMatch) {
      usedOldCodes.add(normalizeCode(oldMatch.code));
      codeChanged.push({
        id: `${normalizeCode(oldMatch.code)}->${normalizeCode(pdfRow.code)}`,
        oldProduct: oldMatch,
        newPdfRow: pdfRow,
      });
    } else {
      newProducts.push({
        pdfRow,
        suggestedName: formatProductDisplayName(pdfRow.baseName, pdfRow.unitSize),
      });
    }
  }

  const notInPdf = appProducts.filter((p) => !matchedAppCodes.has(normalizeCode(p.code)));
  const notInPdfItems: NotInPdfItem[] = notInPdf
    .filter((p) => !p.archived)
    .map((product) => {
      const stats = orderStatsByCode.get(normalizeCode(product.code));
      return {
        product,
        lastOrderDate: stats?.lastOrderDate ?? null,
        totalOrderedQty: stats?.totalOrderedQty ?? 0,
      };
    });

  const reviewNeededCount =
    duplicateInSamePdf.length +
    codeChanged.length +
    duplicateCodes.length +
    packsizeDifferent.length;

  return {
    totalInPdf: pdfRows.length,
    priceSame,
    priceChanged,
    newProducts,
    notInPdf,
    notInPdfItems,
    codeChanged,
    duplicateInSamePdf,
    duplicateCodes,
    packsizeDifferent,
    reviewNeededCount,
  };
}

// ── Apply Confirmed Updates ───────────────────────────────────────────────────

export function applyPriceListUpdates(input: ApplyPriceUpdatesInput): ApplyPriceUpdatesResult {
  const {
    currentProducts,
    comparison,
    confirmedPriceChangedCodes,
    selectedNewProducts,
    confirmedCodeChangedIds,
    duplicateInSamePdfChoices = new Map<string, DuplicateInPdfChoice>(),
    duplicateResolutions,
    confirmedPacksizeDiffCodes,
    discontinuedCodes = new Set<string>(),
    updatedAt = new Date().toISOString(),
  } = input;

  const updatedMap = new Map<string, Product>();
  for (const p of currentProducts) {
    updatedMap.set(normalizeCode(p.code), { ...p });
  }

  let pricesUpdated = 0;
  let newAdded = 0;
  let inactivated = 0;
  let linkedExisting = 0;

  // 1. Price Same: fill unitSize + baseName on first Price List update where CODE matches (keep name & category & price)
  for (const item of comparison.priceSame) {
    const key = normalizeCode(item.existingProduct.code);
    const target = updatedMap.get(key);
    if (!target) continue;
    const needsLink = !target.unitSize || target.unitSize.trim() === "";
    if (needsLink || target.packSize !== item.pdfRow.packSize) {
      updatedMap.set(key, {
        ...target,
        unitSize: target.unitSize && target.unitSize.trim() !== "" ? target.unitSize : item.pdfRow.unitSize,
        baseName:
          target.unitSize && target.unitSize.trim() !== ""
            ? target.baseName || item.pdfRow.baseName
            : item.pdfRow.baseName,
        packSize: item.pdfRow.packSize || target.packSize,
        lastPriceUpdate: updatedAt,
      });
      if (needsLink) linkedExisting++;
    }
  }

  // 2. Confirmed Price Changed: update ONLY pricePerPack + packSize + unitSize + baseName (if unlinked) + lastPriceUpdate
  for (const item of comparison.priceChanged) {
    const key = normalizeCode(item.existingProduct.code);
    if (!confirmedPriceChangedCodes.has(key)) continue;
    const target = updatedMap.get(key);
    if (!target) continue;
    const hadUnit = Boolean(target.unitSize && target.unitSize.trim() !== "");
    updatedMap.set(key, {
      ...target,
      pricePerPack: item.newPrice,
      packSize: item.pdfRow.packSize || target.packSize,
      unitSize: hadUnit ? target.unitSize : item.pdfRow.unitSize,
      baseName: hadUnit ? target.baseName || item.pdfRow.baseName : item.pdfRow.baseName,
      lastPriceUpdate: updatedAt,
    });
    pricesUpdated++;
  }

  // 3. Confirmed Packsize Different (manual review override)
  for (const item of comparison.packsizeDifferent) {
    const key = normalizeCode(item.existingProduct.code);
    if (!confirmedPacksizeDiffCodes.has(key)) continue;
    const target = updatedMap.get(key);
    if (!target) continue;
    updatedMap.set(key, {
      ...target,
      pricePerPack: item.pdfRow.pricePerPack,
      packSize: item.pdfRow.packSize || target.packSize,
      unitSize: item.pdfRow.unitSize,
      baseName: item.pdfRow.baseName,
      lastPriceUpdate: updatedAt,
    });
    pricesUpdated++;
  }

  // 4. Checked New Products (with selected Category)
  for (const candidate of comparison.newProducts) {
    const key = normalizeCode(candidate.pdfRow.code);
    const chosenCat = selectedNewProducts.get(key);
    if (!chosenCat || updatedMap.has(key)) continue;
    updatedMap.set(key, {
      code: candidate.pdfRow.code,
      name: candidate.suggestedName,
      baseName: candidate.pdfRow.baseName,
      unitSize: candidate.pdfRow.unitSize,
      category: chosenCat,
      packSize: candidate.pdfRow.packSize,
      pricePerPack: candidate.pdfRow.pricePerPack,
      archived: false,
      lastPriceUpdate: updatedAt,
    });
    newAdded++;
  }

  // 5. Confirmed Code Changed: mark old archived = true (with baseName/unitSize linked for reports), create new active product
  for (const item of comparison.codeChanged) {
    if (!confirmedCodeChangedIds.has(item.id)) continue;
    const oldKey = normalizeCode(item.oldProduct.code);
    const newKey = normalizeCode(item.newPdfRow.code);
    const oldTarget = updatedMap.get(oldKey);

    if (oldTarget && !oldTarget.archived) {
      updatedMap.set(oldKey, {
        ...oldTarget,
        archived: true,
        baseName: oldTarget.unitSize ? oldTarget.baseName : item.newPdfRow.baseName,
        unitSize: oldTarget.unitSize || item.newPdfRow.unitSize,
      });
      inactivated++;
    }

    if (!updatedMap.has(newKey)) {
      updatedMap.set(newKey, {
        code: item.newPdfRow.code,
        name: formatProductDisplayName(item.newPdfRow.baseName, item.newPdfRow.unitSize),
        baseName: item.newPdfRow.baseName,
        unitSize: item.newPdfRow.unitSize,
        category: item.oldProduct.category,
        packSize: item.newPdfRow.packSize,
        pricePerPack: item.newPdfRow.pricePerPack,
        archived: false,
        lastPriceUpdate: updatedAt,
      });
      newAdded++;
    }
  }

  // 5b. Resolved Duplicate in Same PDF groups
  for (const group of comparison.duplicateInSamePdf) {
    const choice = duplicateInSamePdfChoices.get(group.id);
    if (!choice) continue;

    // Fallback category from any existing product in the same group
    const fallbackCategory: Category =
      group.entries.find((e) => e.existingProduct)?.existingProduct?.category ?? "Core";

    for (const entry of group.entries) {
      const codeKey = entry.normalizedCode;
      const shouldKeepActive =
        choice.mode === "keep_both" ||
        (choice.mode === "keep_one" && choice.keepCode === codeKey);

      const existing = updatedMap.get(codeKey);
      const chosenCategory = choice.categories[codeKey] ?? fallbackCategory;

      if (shouldKeepActive) {
        if (existing) {
          const hadUnit = Boolean(existing.unitSize && existing.unitSize.trim() !== "");
          const priceDiff = Math.abs(existing.pricePerPack - entry.pdfRow.pricePerPack) > 0.01;
          updatedMap.set(codeKey, {
            ...existing,
            pricePerPack: entry.pdfRow.pricePerPack,
            packSize: entry.pdfRow.packSize || existing.packSize,
            unitSize: hadUnit ? existing.unitSize : entry.pdfRow.unitSize,
            baseName: hadUnit ? existing.baseName || entry.pdfRow.baseName : entry.pdfRow.baseName,
            archived: false,
            lastPriceUpdate: updatedAt,
          });
          if (priceDiff) pricesUpdated++;
          else if (!hadUnit) linkedExisting++;
        } else {
          updatedMap.set(codeKey, {
            code: entry.pdfRow.code,
            name: formatProductDisplayName(entry.pdfRow.baseName, entry.pdfRow.unitSize),
            baseName: entry.pdfRow.baseName,
            unitSize: entry.pdfRow.unitSize,
            category: chosenCategory,
            packSize: entry.pdfRow.packSize,
            pricePerPack: entry.pdfRow.pricePerPack,
            archived: false,
            lastPriceUpdate: updatedAt,
          });
          newAdded++;
        }
      } else {
        // Mark as archived = true, NOT delete (keep old product details/category for old orders)
        if (existing) {
          const wasArchived = Boolean(existing.archived);
          updatedMap.set(codeKey, {
            ...existing,
            archived: true,
            baseName: existing.unitSize ? existing.baseName : entry.pdfRow.baseName,
            unitSize: existing.unitSize || entry.pdfRow.unitSize,
          });
          if (!wasArchived) inactivated++;
        } else {
          // Record the inactivated new code as archived = true so it won't reappear as active or unlinked
          updatedMap.set(codeKey, {
            code: entry.pdfRow.code,
            name: formatProductDisplayName(entry.pdfRow.baseName, entry.pdfRow.unitSize),
            baseName: entry.pdfRow.baseName,
            unitSize: entry.pdfRow.unitSize,
            category: chosenCategory,
            packSize: entry.pdfRow.packSize,
            pricePerPack: entry.pdfRow.pricePerPack,
            archived: true,
            lastPriceUpdate: updatedAt,
          });
          inactivated++;
        }
      }
    }
  }

  // 6. Resolved Duplicate CODEs
  for (const dup of comparison.duplicateCodes) {
    const res = duplicateResolutions.get(dup.normalizedCode);
    if (!res || !res.selectedRowId) continue;
    const picked = dup.rows.find((r) => r.id === res.selectedRowId);
    if (!picked) continue;

    const existing = updatedMap.get(dup.normalizedCode);
    if (existing) {
      const hadUnit = Boolean(existing.unitSize && existing.unitSize.trim() !== "");
      updatedMap.set(dup.normalizedCode, {
        ...existing,
        pricePerPack: picked.pricePerPack,
        packSize: picked.packSize || existing.packSize,
        unitSize: hadUnit ? existing.unitSize : picked.unitSize,
        baseName: hadUnit ? existing.baseName || picked.baseName : picked.baseName,
        lastPriceUpdate: updatedAt,
      });
      pricesUpdated++;
    } else {
      updatedMap.set(dup.normalizedCode, {
        code: picked.code,
        name: formatProductDisplayName(picked.baseName, picked.unitSize),
        baseName: picked.baseName,
        unitSize: picked.unitSize,
        category: res.category,
        packSize: picked.packSize,
        pricePerPack: picked.pricePerPack,
        archived: false,
        lastPriceUpdate: updatedAt,
      });
      newAdded++;
    }
  }

  // 7. Explicitly marked Discontinued (Not in PDF) -> archived = true (never delete)
  for (const normCode of discontinuedCodes) {
    const target = updatedMap.get(normCode);
    if (!target || target.archived) continue;
    updatedMap.set(normCode, {
      ...target,
      archived: true,
    });
    inactivated++;
  }

  return {
    nextProducts: Array.from(updatedMap.values()),
    pricesUpdated,
    newAdded,
    inactivated,
    linkedExisting,
  };
}
