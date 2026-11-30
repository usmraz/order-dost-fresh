import AsyncStorage from "@react-native-async-storage/async-storage";

export const HOME_SECTIONS_STORAGE_KEY = "order_dost_home_sections_v1";

export type HomeSectionId =
  | "order_overview_refresh"
  | "delivery_reminder"
  | "expiring_soon"
  | "products_not_received"
  | "warehouse_unavailable"
  | "total_purchased"
  | "abs_snapshot"
  | "credit_snapshot"
  | "quick_actions"
  | "purchase_reports";

export interface HomeSectionDefinition {
  id: HomeSectionId;
  label: string;
  description: string;
}

/**
 * Default Home Screen section order (Option C + ABS Snapshot + Credit Snapshot pre-reorder layout).
 */
export const HOME_SECTIONS: readonly HomeSectionDefinition[] = [
  {
    id: "order_overview_refresh",
    label: "Order Overview & Refresh",
    description: "Order Overview heading and Refresh button",
  },
  {
    id: "quick_actions",
    label: "Quick Actions",
    description: "New Order, Check Delivery, Drafts, Reports, Products, ABS & Archive",
  },
  {
    id: "delivery_reminder",
    label: "Delivery Not Checked Reminder",
    description: "Alert banner for overdue unchecked deliveries",
  },
  {
    id: "expiring_soon",
    label: "Expiring Soon",
    description: "Stock batches sorted by nearest expiry date",
  },
  {
    id: "total_purchased",
    label: "Total Purchased",
    description: "Monthly and yearly purchase totals & verification status",
  },
  {
    id: "abs_snapshot",
    label: "ABS Snapshot",
    description: "Active ABS policy consumption, remaining limit & last date",
  },
  {
    id: "credit_snapshot",
    label: "Credit Snapshot",
    description: "Unpaid & partial credit dues, paid progress & next due date",
  },
  {
    id: "products_not_received",
    label: "Products Not Received",
    description: "Items short or not delivered per order SMS",
  },
  {
    id: "warehouse_unavailable",
    label: "Warehouse Availability",
    description: "Items unavailable in warehouse from revisions",
  },
  {
    id: "purchase_reports",
    label: "Purchase Reports",
    description: "Payment Mode, Category, ABS Policy & Credit Ledger links",
  },
] as const;

// Previous temporary order from initial reorder release — migrated only if user never reordered manually.
const LEGACY_REORDER_RELEASE_ORDER: readonly HomeSectionId[] = [
  "order_overview_refresh",
  "delivery_reminder",
  "expiring_soon",
  "products_not_received",
  "warehouse_unavailable",
  "total_purchased",
  "abs_snapshot",
  "credit_snapshot",
  "quick_actions",
  "purchase_reports",
];

const VALID_HOME_SECTION_SET = new Set<HomeSectionId>(
  HOME_SECTIONS.map((section) => section.id)
);

export const HOME_SECTION_MAP: Record<HomeSectionId, HomeSectionDefinition> =
  HOME_SECTIONS.reduce(
    (acc, section) => {
      acc[section.id] = section;
      return acc;
    },
    {} as Record<HomeSectionId, HomeSectionDefinition>
  );

export type HomeSectionVisibility = Record<HomeSectionId, boolean>;

export interface HomeSectionPreferences {
  order: HomeSectionId[];
  visibility: HomeSectionVisibility;
  hasCustomOrder?: boolean;
}

export function getDefaultHomeSectionOrder(): HomeSectionId[] {
  return HOME_SECTIONS.map((section) => section.id);
}

export function getDefaultHomeSectionVisibility(): HomeSectionVisibility {
  const defaults = {} as HomeSectionVisibility;
  for (const section of HOME_SECTIONS) {
    defaults[section.id] = true;
  }
  return defaults;
}

export function getDefaultHomeSectionPreferences(): HomeSectionPreferences {
  return {
    order: getDefaultHomeSectionOrder(),
    visibility: getDefaultHomeSectionVisibility(),
    hasCustomOrder: false,
  };
}

/**
 * Keep valid section IDs in saved order without duplicates, appending any missing IDs at their default positions.
 */
export function normalizeHomeSectionOrder(rawOrder: unknown): HomeSectionId[] {
  const seen = new Set<HomeSectionId>();
  const normalized: HomeSectionId[] = [];

  if (Array.isArray(rawOrder)) {
    for (const candidate of rawOrder) {
      if (
        typeof candidate === "string" &&
        VALID_HOME_SECTION_SET.has(candidate as HomeSectionId) &&
        !seen.has(candidate as HomeSectionId)
      ) {
        const id = candidate as HomeSectionId;
        seen.add(id);
        normalized.push(id);
      }
    }
  }

  for (const section of HOME_SECTIONS) {
    if (!seen.has(section.id)) {
      normalized.push(section.id);
    }
  }

  return normalized;
}

function normalizeVisibilityRecord(rawVisibility: unknown): HomeSectionVisibility {
  const defaults = getDefaultHomeSectionVisibility();
  if (!rawVisibility || typeof rawVisibility !== "object") {
    return defaults;
  }
  const source = rawVisibility as Record<string, unknown>;
  const next: HomeSectionVisibility = { ...defaults };
  for (const section of HOME_SECTIONS) {
    if (typeof source[section.id] === "boolean") {
      next[section.id] = source[section.id] as boolean;
    }
  }
  return next;
}

function ordersEqual(
  a: readonly HomeSectionId[],
  b: readonly HomeSectionId[]
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Move one section 1 position up or down while preserving all other positions (including hidden OFF sections).
 */
export function moveHomeSectionStep(
  order: readonly HomeSectionId[],
  id: HomeSectionId,
  direction: "up" | "down"
): HomeSectionId[] {
  const idx = order.indexOf(id);
  if (idx === -1) return [...order];
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= order.length) return [...order];
  const next = [...order];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

/**
 * Reorder a section from fromIndex to toIndex while shifting intermediate rows cleanly.
 */
export function reorderHomeSectionToIndex(
  order: readonly HomeSectionId[],
  fromIndex: number,
  toIndex: number
): HomeSectionId[] {
  if (
    fromIndex < 0 ||
    fromIndex >= order.length ||
    toIndex < 0 ||
    toIndex >= order.length ||
    fromIndex === toIndex
  ) {
    return [...order];
  }
  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function isHomeSectionPreferencesDefault(
  prefs: HomeSectionPreferences
): boolean {
  const defaultOrder = getDefaultHomeSectionOrder();
  if (!ordersEqual(prefs.order, defaultOrder)) return false;
  for (const id of defaultOrder) {
    if (!prefs.visibility[id]) return false;
  }
  return true;
}

export async function loadHomeSectionPreferences(): Promise<HomeSectionPreferences> {
  const defaults = getDefaultHomeSectionPreferences();
  try {
    const raw = await AsyncStorage.getItem(HOME_SECTIONS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return defaults;

    const record = parsed as Record<string, unknown>;
    if ("visibility" in record || "order" in record) {
      const normalizedOrder = normalizeHomeSectionOrder(record.order);
      const visibility = normalizeVisibilityRecord(record.visibility);
      const explicitCustom = record.hasCustomOrder === true;

      // If previous temporary default order was saved without manual reordering, revert to original default.
      if (
        !explicitCustom &&
        ordersEqual(normalizedOrder, LEGACY_REORDER_RELEASE_ORDER)
      ) {
        return {
          order: getDefaultHomeSectionOrder(),
          visibility,
          hasCustomOrder: false,
        };
      }

      return {
        order: normalizedOrder,
        visibility,
        hasCustomOrder:
          explicitCustom || !ordersEqual(normalizedOrder, getDefaultHomeSectionOrder()),
      };
    }

    // Legacy v1 flat visibility format support
    return {
      order: getDefaultHomeSectionOrder(),
      visibility: normalizeVisibilityRecord(record),
      hasCustomOrder: false,
    };
  } catch {
    return defaults;
  }
}

export async function saveHomeSectionPreferences(
  prefs: HomeSectionPreferences
): Promise<void> {
  const normalizedOrder = normalizeHomeSectionOrder(prefs.order);
  const payload: HomeSectionPreferences = {
    order: normalizedOrder,
    visibility: normalizeVisibilityRecord(prefs.visibility),
    hasCustomOrder:
      prefs.hasCustomOrder === true ||
      !ordersEqual(normalizedOrder, getDefaultHomeSectionOrder()),
  };
  await AsyncStorage.setItem(
    HOME_SECTIONS_STORAGE_KEY,
    JSON.stringify(payload)
  );
}

export async function resetHomeSectionPreferences(): Promise<HomeSectionPreferences> {
  const defaults = getDefaultHomeSectionPreferences();
  await saveHomeSectionPreferences(defaults);
  return defaults;
}

export async function loadHomeSectionVisibility(): Promise<HomeSectionVisibility> {
  const prefs = await loadHomeSectionPreferences();
  return prefs.visibility;
}

export async function saveHomeSectionVisibility(
  visibility: HomeSectionVisibility
): Promise<void> {
  const current = await loadHomeSectionPreferences();
  await saveHomeSectionPreferences({
    order: current.order,
    visibility,
    hasCustomOrder: current.hasCustomOrder,
  });
}

export async function resetHomeSectionVisibility(): Promise<HomeSectionVisibility> {
  const defaults = await resetHomeSectionPreferences();
  return defaults.visibility;
}
