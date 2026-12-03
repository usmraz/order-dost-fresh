/**
 * Parses a Product Manager `packSize` value (packs per carton) safely.
 * Falls back to 1 when missing or invalid so display-only conversion never divides/multiplies by 0.
 */
export function resolvePacksPerCarton(packSize?: string | number | null): number {
  if (typeof packSize === "number") {
    return isFinite(packSize) && packSize > 0 ? packSize : 1;
  }
  if (typeof packSize !== "string") return 1;
  const trimmed = packSize.trim();
  if (!trimmed) return 1;
  const num = Number(trimmed);
  if (isFinite(num) && num > 0) return num;
  const match = trimmed.match(/(\d+(?:\.\d+)?)/);
  if (match) {
    const parsed = Number(match[1]);
    if (isFinite(parsed) && parsed > 0) return parsed;
  }
  return 1;
}

/**
 * Display-only conversion: converts stored Carton quantities to Packs (`Cartons * Packs per Carton`).
 */
export function cartonsToPacks(
  cartons: number,
  packSize?: string | number | null
): number {
  const safeCartons = isFinite(cartons) ? cartons : 0;
  return Math.round(safeCartons * resolvePacksPerCarton(packSize));
}
