import { toMonthKey, toNumber } from "@/lib/rentflow-defaults";

function toLedgerList(state) {
  return Array.isArray(state?.ledger) ? state.ledger : [];
}

function ledgerDelta(entry) {
  const amount = Math.max(0, toNumber(entry?.amount));
  return entry?.type === "CREDIT" ? -amount : amount;
}

function sortByCreatedAtAsc(list) {
  return [...list].sort((a, b) => toNumber(a?.createdAt) - toNumber(b?.createdAt));
}

export function getTenantBalance(state, tenantId) {
  if (!tenantId) return 0;
  const entries = toLedgerList(state).filter((item) => item.tenantId === tenantId);
  return entries.reduce((sum, item) => sum + ledgerDelta(item), 0);
}

export function getMonthBalance(state, tenantId, month) {
  if (!tenantId || !month) return 0;
  const entries = toLedgerList(state).filter((item) => item.tenantId === tenantId && item.month === month);
  return entries.reduce((sum, item) => sum + ledgerDelta(item), 0);
}

export function getTotalRevenue(state) {
  return toLedgerList(state)
    .filter((item) => item.type === "CREDIT")
    .reduce((sum, item) => sum + Math.max(0, toNumber(item.amount)), 0);
}

export function getTotalDues(state) {
  const tenantBalances = new Map();
  toLedgerList(state).forEach((entry) => {
    if (!entry.tenantId) return;
    tenantBalances.set(entry.tenantId, (tenantBalances.get(entry.tenantId) || 0) + ledgerDelta(entry));
  });
  return Array.from(tenantBalances.values()).reduce((sum, balance) => sum + Math.max(0, balance), 0);
}

export function getMonthlySeries(state) {
  const map = new Map();
  toLedgerList(state).forEach((entry) => {
    const month = entry.month || toMonthKey(entry.createdAt);
    if (!month) return;
    const row = map.get(month) || { month, debit: 0, credit: 0, net: 0 };
    const amount = Math.max(0, toNumber(entry.amount));
    if (entry.type === "CREDIT") {
      row.credit += amount;
      row.net -= amount;
    } else {
      row.debit += amount;
      row.net += amount;
    }
    map.set(month, row);
  });
  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

function stableLedgerId(type, refType, refId) {
  const seed = `${type}:${refType}:${refId}`.toLowerCase();
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return `led_${hash.toString(36)}`;
}

export function createLedgerDebitFromInvoice(invoice) {
  const amount = Math.max(0, toNumber(invoice?.total));
  return {
    id: stableLedgerId("DEBIT", "INVOICE", invoice?.id || ""),
    type: "DEBIT",
    category: "RENT",
    tenantId: String(invoice?.tenantId || "").trim(),
    amount,
    refId: String(invoice?.id || "").trim(),
    refType: "INVOICE",
    month: toMonthKey(invoice?.monthKey || invoice?.toDate || invoice?.fromDate || invoice?.createdAt),
    note: String(invoice?.note || "").trim(),
    createdAt: Date.parse(invoice?.createdAt || "") || Date.now(),
  };
}

export function createLedgerCreditFromReceipt(receipt) {
  const amount = Math.max(0, toNumber(receipt?.amount));
  return {
    id: stableLedgerId("CREDIT", "RECEIPT", receipt?.id || ""),
    type: "CREDIT",
    category: "PAYMENT",
    tenantId: String(receipt?.tenantId || "").trim(),
    amount,
    refId: String(receipt?.id || "").trim(),
    refType: "RECEIPT",
    month: toMonthKey(receipt?.monthKey || receipt?.toDate || receipt?.fromDate || receipt?.createdAt),
    paymentMode: String(receipt?.paymentMode || "UPI").trim(),
    transactionId: String(receipt?.transactionId || "").trim(),
    note: String(receipt?.note || "").trim(),
    createdAt: Date.parse(receipt?.createdAt || "") || Date.now(),
  };
}

export function buildLedgerFromState(state) {
  const invoices = Array.isArray(state?.invoices) ? state.invoices : [];
  const receipts = Array.isArray(state?.receipts) ? state.receipts : [];
  const combined = [
    ...invoices.map(createLedgerDebitFromInvoice),
    ...receipts.map(createLedgerCreditFromReceipt),
  ].filter((entry) => entry.amount > 0 && entry.tenantId && entry.refId);

  const map = new Map();
  combined.forEach((entry) => {
    map.set(`${entry.refType}:${entry.refId}:${entry.type}`, entry);
  });
  return sortByCreatedAtAsc(Array.from(map.values()));
}

export function upsertLedgerEntryByRef(ledger, entry) {
  const list = Array.isArray(ledger) ? ledger : [];
  const index = list.findIndex(
    (item) => item.refType === entry.refType && item.refId === entry.refId && item.type === entry.type,
  );
  if (index === -1) return [entry, ...list];
  const next = [...list];
  next[index] = {
    ...next[index],
    ...entry,
    updatedAt: Date.now(),
  };
  return next;
}

export function removeLedgerEntryByRef(ledger, refType, refId) {
  const list = Array.isArray(ledger) ? ledger : [];
  return list.filter((item) => !(item.refType === refType && item.refId === refId));
}

export function getTenantRunningLedger(state, tenantId, month = "all", search = "") {
  const q = String(search || "").trim().toLowerCase();
  const filtered = toLedgerList(state).filter((entry) => {
    if (tenantId && entry.tenantId !== tenantId) return false;
    if (month && month !== "all" && entry.month !== month) return false;
    if (!q) return true;
    return [entry.refType, entry.refId, entry.category, entry.note, entry.transactionId]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });

  const ordered = sortByCreatedAtAsc(filtered);
  let balance = 0;
  return ordered.map((entry) => {
    balance += ledgerDelta(entry);
    return { ...entry, runningBalance: balance };
  });
}
