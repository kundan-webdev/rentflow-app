export const RENTFLOW_STORAGE_KEY = "rentflow_app_v2";
export const RENTFLOW_SHARED_KEY = "rentflow_sync_v1";
export const RENTFLOW_CLOUD_COLLECTION = "rentflowWorkspaces";

const DEFAULT_PROPERTY = {
  name: "RentFlow Property",
  incharge: "",
  contact: "",
  currency: "INR",
  dueDay: 5,
  electricityRate: 8,
  defaultUpi: "",
};

export const EMPTY_STATE = {
  property: DEFAULT_PROPERTY,
  tenants: [],
  monthly: [],
  maintenance: [],
  ledger: [],
  invoices: [],
  receipts: [],
  updatedAt: 0,
};

export function createId(prefix) {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toMonthKey(value) {
  if (!value) return "";
  if (/^\d{4}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function toMonthLabel(monthKey) {
  if (!monthKey) return "Unknown";
  const [year, month] = monthKey.split("-").map(Number);
  if (!year || !month) return monthKey;
  return new Date(year, month - 1, 1).toLocaleString("en-IN", {
    month: "long",
    year: "numeric",
  });
}

function safeParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (_error) {
    return fallback;
  }
}

function dedupeByStableKey(list, keyBuilder) {
  const map = new Map();
  list.forEach((item) => {
    const key = keyBuilder(item);
    if (!map.has(key)) {
      map.set(key, item);
    }
  });
  return Array.from(map.values());
}

function stableHash(value) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function stableId(prefix, parts) {
  const seed = parts.map((item) => String(item || "").trim()).filter(Boolean).join("|").toLowerCase();
  if (!seed) return createId(prefix);
  return `${prefix}_${stableHash(seed)}`;
}

function normalizeTenant(raw) {
  return {
    id: String(raw?.id || "").trim() || stableId("ten", [raw?.name, raw?.flatNo, raw?.phone, raw?.createdAt]),
    name: String(raw?.name || "").trim(),
    flatNo: String(raw?.flatNo || raw?.flat || "").trim(),
    phone: String(raw?.phone || "").trim(),
    rent: toNumber(raw?.rent),
    upi: String(raw?.upi || "").trim(),
    status: String(raw?.status || "Active").trim(),
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
}

function normalizeInvoice(raw) {
  return {
    id:
      String(raw?.id || "").trim() ||
      stableId("inv", [raw?.tenantId, raw?.tenantName, raw?.fromDate, raw?.toDate, raw?.createdAt]),
    tenantId: String(raw?.tenantId || "").trim(),
    tenantName: String(raw?.tenantName || raw?.name || "").trim(),
    flatNo: String(raw?.flatNo || raw?.flat || "").trim(),
    fromDate: String(raw?.fromDate || "").trim(),
    toDate: String(raw?.toDate || "").trim(),
    meterPrev: toNumber(raw?.meterPrev),
    meterCurrent: toNumber(raw?.meterCurrent),
    units: toNumber(raw?.units),
    rent: toNumber(raw?.rent),
    electricity: toNumber(raw?.electricity),
    dues: toNumber(raw?.dues),
    subtotal: toNumber(raw?.subtotal),
    total: toNumber(raw?.total),
    upi: String(raw?.upi || "").trim(),
    note: String(raw?.note || "").trim(),
    monthKey: toMonthKey(raw?.monthKey || raw?.toDate || raw?.date),
    createdAt: raw?.createdAt || raw?.date || new Date().toISOString(),
  };
}

function normalizeReceipt(raw) {
  return {
    id:
      String(raw?.id || "").trim() ||
      stableId("rcp", [raw?.tenantId, raw?.tenantName, raw?.fromDate, raw?.toDate, raw?.createdAt]),
    tenantId: String(raw?.tenantId || "").trim(),
    tenantName: String(raw?.tenantName || raw?.name || "").trim(),
    flatNo: String(raw?.flatNo || raw?.flat || "").trim(),
    fromDate: String(raw?.fromDate || "").trim(),
    toDate: String(raw?.toDate || "").trim(),
    amount: toNumber(raw?.amount || raw?.total),
    upi: String(raw?.upi || "").trim(),
    note: String(raw?.note || "").trim(),
    monthKey: toMonthKey(raw?.monthKey || raw?.toDate || raw?.date),
    createdAt: raw?.createdAt || raw?.date || new Date().toISOString(),
  };
}

function normalizeMonthly(raw) {
  return {
    id: String(raw?.id || "").trim() || stableId("mon", [raw?.monthKey, raw?.month, raw?.createdAt]),
    monthKey: toMonthKey(raw?.monthKey || raw?.month) || toMonthKey(new Date().toISOString()),
    collectedRent: toNumber(raw?.collectedRent ?? raw?.rent),
    operatingExpense: toNumber(raw?.operatingExpense ?? raw?.expenses),
    electricityCost: toNumber(raw?.electricityCost ?? raw?.electricity),
    emi: toNumber(raw?.emi),
    unpaidAmount: toNumber(raw?.unpaidAmount),
    notes: String(raw?.notes || "").trim(),
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
}

function normalizeMaintenance(raw) {
  return {
    id: String(raw?.id || "").trim() || stableId("mnt", [raw?.date, raw?.work, raw?.createdAt]),
    date: String(raw?.date || "").trim(),
    monthKey: toMonthKey(raw?.monthKey || raw?.month || raw?.date),
    work: String(raw?.work || "").trim(),
    description: String(raw?.description || "").trim(),
    cost: toNumber(raw?.cost),
    billNo: String(raw?.billNo || "").trim(),
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
}

function normalizeLedgerEntry(raw) {
  const createdAtValue =
    typeof raw?.createdAt === "number" && Number.isFinite(raw?.createdAt)
      ? raw.createdAt
      : Date.parse(raw?.createdAt || "") || Date.now();
  const updatedAtValue =
    typeof raw?.updatedAt === "number" && Number.isFinite(raw?.updatedAt)
      ? raw.updatedAt
      : Date.parse(raw?.updatedAt || "") || undefined;

  const type = raw?.type === "CREDIT" ? "CREDIT" : "DEBIT";
  const category = ["RENT", "ELECTRICITY", "MAINTENANCE", "PAYMENT"].includes(raw?.category)
    ? raw.category
    : type === "CREDIT"
      ? "PAYMENT"
      : "RENT";
  const refType = raw?.refType === "RECEIPT" ? "RECEIPT" : "INVOICE";

  return {
    id:
      String(raw?.id || "").trim() ||
      stableId("led", [raw?.refType, raw?.refId, raw?.type, raw?.category, raw?.tenantId, raw?.createdAt]),
    type,
    category,
    tenantId: String(raw?.tenantId || "").trim(),
    propertyId: String(raw?.propertyId || "").trim(),
    amount: Math.max(0, toNumber(raw?.amount)),
    refId: String(raw?.refId || "").trim(),
    refType,
    month: toMonthKey(raw?.month || raw?.monthKey || raw?.toDate || raw?.fromDate || raw?.createdAt),
    paymentMode: String(raw?.paymentMode || "").trim(),
    transactionId: String(raw?.transactionId || "").trim(),
    note: String(raw?.note || "").trim(),
    createdAt: createdAtValue,
    updatedAt: updatedAtValue,
  };
}

export function normalizeState(rawState) {
  const raw = rawState || {};
  const property = {
    ...DEFAULT_PROPERTY,
    ...(raw.property || {}),
    dueDay: toNumber(raw?.property?.dueDay || DEFAULT_PROPERTY.dueDay) || DEFAULT_PROPERTY.dueDay,
    electricityRate:
      toNumber(raw?.property?.electricityRate || DEFAULT_PROPERTY.electricityRate) ||
      DEFAULT_PROPERTY.electricityRate,
  };

  return {
    property,
    tenants: Array.isArray(raw.tenants)
      ? dedupeByStableKey(
          raw.tenants.map(normalizeTenant).filter((t) => t.name),
          (item) => item.id || `tenant:${item.name}:${item.flatNo}:${item.createdAt}`,
        )
      : [],
    monthly: Array.isArray(raw.monthly)
      ? dedupeByStableKey(
          raw.monthly.map(normalizeMonthly),
          (item) => item.id || `monthly:${item.monthKey}:${item.createdAt}`,
        )
      : [],
    maintenance: Array.isArray(raw.maintenance)
      ? dedupeByStableKey(
          raw.maintenance.map(normalizeMaintenance),
          (item) => item.id || `maintenance:${item.date}:${item.work}:${item.createdAt}`,
        )
      : [],
    ledger: Array.isArray(raw.ledger)
      ? dedupeByStableKey(
          raw.ledger
            .map(normalizeLedgerEntry)
            .filter((item) => item.amount > 0 && item.tenantId && item.refId),
          (item) => `${item.refType}:${item.refId}:${item.type}:${item.category}`,
        )
      : [],
    invoices: Array.isArray(raw.invoices)
      ? dedupeByStableKey(
          raw.invoices.map(normalizeInvoice),
          (item) => item.id || `invoice:${item.tenantId}:${item.monthKey}:${item.createdAt}`,
        )
      : [],
    receipts: Array.isArray(raw.receipts)
      ? dedupeByStableKey(
          raw.receipts.map(normalizeReceipt),
          (item) => item.id || `receipt:${item.tenantId}:${item.monthKey}:${item.createdAt}`,
        )
      : [],
    updatedAt: toNumber(raw.updatedAt),
  };
}

export function readInitialRentflowState() {
  if (typeof window === "undefined") {
    return normalizeState(EMPTY_STATE);
  }

  const local = safeParse(localStorage.getItem(RENTFLOW_STORAGE_KEY), null);
  if (local) return normalizeState(local);

  const shared = safeParse(localStorage.getItem(RENTFLOW_SHARED_KEY), null);
  if (!shared) return normalizeState(EMPTY_STATE);

  const migrated = normalizeState({
    tenants: shared.tenants || [],
    invoices: shared.invoices || [],
    receipts: shared.receipts || [],
    monthly: shared.monthly || [],
    maintenance: shared.maintenance || [],
    ledger: shared.ledger || [],
    updatedAt: shared.lastUpdated || 0,
  });
  localStorage.setItem(RENTFLOW_STORAGE_KEY, JSON.stringify(migrated));
  return migrated;
}

export function writeRentflowState(state) {
  if (typeof window === "undefined") return;
  localStorage.setItem(RENTFLOW_STORAGE_KEY, JSON.stringify(state));
}

export function formatCurrency(amount, currencyCode = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currencyCode || "INR",
    maximumFractionDigits: 0,
  }).format(toNumber(amount));
}

export function getMonthStartDate(monthKey) {
  if (!monthKey) return new Date("2020-01-01T00:00:00.000Z");
  return new Date(`${monthKey}-01T00:00:00.000Z`);
}
