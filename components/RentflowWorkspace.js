"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { doc, getDoc, getDocFromCache, setDoc } from "firebase/firestore";
import { useFirebase } from "@/components/FirebaseProvider";
import { db } from "@/lib/firebase";
import {
  RENTFLOW_CLOUD_COLLECTION,
  createId,
  formatCurrency,
  normalizeState,
  readInitialRentflowState,
  toMonthKey,
  toMonthLabel,
  toNumber,
  writeRentflowState,
} from "@/lib/rentflow-defaults";
import {
  buildLedgerFromState,
  createLedgerCreditFromReceipt,
  createLedgerDebitFromInvoice,
  getMonthlySeries as getLedgerMonthlySeries,
  getTenantBalance,
  getTotalDues,
  getTotalRevenue,
  removeLedgerEntryByRef,
  upsertLedgerEntryByRef,
} from "@/lib/ledger-utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import ReportsPanel from "@/components/reports/ReportsPanel";
import styles from "@/components/RentflowWorkspace.module.css";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "tenants", label: "Tenants" },
  { id: "billing", label: "Billing Studio" },
  { id: "operations", label: "Operations" },
  { id: "reports", label: "Reports" },
];

function getInitialTab(entryPoint) {
  if (entryPoint === "invoice" || entryPoint === "receipt") return "billing";
  if (entryPoint === "reports") return "reports";
  return "overview";
}

function getInitialBillingMode(entryPoint) {
  return entryPoint === "receipt" ? "receipt" : "invoice";
}

function nowDateInput() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const fromDate = `${year}-${month}-01`;
  const last = new Date(year, now.getMonth() + 1, 0).getDate();
  const toDate = `${year}-${month}-${String(last).padStart(2, "0")}`;
  return { fromDate, toDate };
}

function descendingByDate(list, key) {
  return [...list].sort((a, b) => new Date(b[key]).getTime() - new Date(a[key]).getTime());
}

function isFirestoreOfflineError(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "").toLowerCase();
  return code === "unavailable" || message.includes("client is offline");
}

function upsertById(list, item) {
  const index = list.findIndex((entry) => entry.id === item.id);
  if (index === -1) return [item, ...list];
  const next = [...list];
  next[index] = item;
  return next;
}

function removeById(list, id) {
  return list.filter((item) => item.id !== id);
}

export default function RentflowWorkspace({ entryPoint = "dashboard" }) {
  const { currentUser } = useFirebase();
  const [state, setState] = useState(() => normalizeState({}));
  const [hasHydratedState, setHasHydratedState] = useState(false);
  const [activeTab, setActiveTab] = useState(() => getInitialTab(entryPoint));
  const [billingMode, setBillingMode] = useState(() => getInitialBillingMode(entryPoint));
  const [syncStatus, setSyncStatus] = useState("Local workspace active");
  const [syncError, setSyncError] = useState("");
  const [cloudReady, setCloudReady] = useState(false);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const saveTimerRef = useRef(null);
  const stateUpdatedRef = useRef(state.updatedAt);
  const previewRef = useRef(null);
  const qrCanvasRef = useRef(null);

  const month = useMemo(() => currentMonthRange(), []);

  const [tenantForm, setTenantForm] = useState({
    id: "",
    name: "",
    flatNo: "",
    phone: "",
    rent: "",
    upi: "",
    status: "Active",
  });

  const [invoiceForm, setInvoiceForm] = useState({
    id: "",
    tenantId: "",
    tenantName: "",
    flatNo: "",
    fromDate: month.fromDate,
    toDate: month.toDate,
    meterPrev: "",
    meterCurrent: "",
    rent: "",
    upi: state.property.defaultUpi || "",
    note: "",
  });

  const [receiptForm, setReceiptForm] = useState({
    id: "",
    tenantId: "",
    tenantName: "",
    flatNo: "",
    fromDate: month.fromDate,
    toDate: month.toDate,
    amount: "",
    upi: state.property.defaultUpi || "",
    note: "",
  });

  const [maintenanceForm, setMaintenanceForm] = useState({
    id: "",
    date: nowDateInput(),
    work: "",
    description: "",
    cost: "",
    billNo: "",
  });

  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState(null);
  const [tenantQuery, setTenantQuery] = useState("");
  const [propertyForm, setPropertyForm] = useState({
    currency: state.property.currency || "INR",
    dueDay: String(toNumber(state.property.dueDay) || 5),
    electricityRate: String(toNumber(state.property.electricityRate) || 8),
    defaultUpi: state.property.defaultUpi || "",
  });

  const showToast = useCallback((message, tone = "info") => {
    setToast({
      id: Date.now(),
      message,
      tone,
    });
  }, []);

  const stats = useMemo(() => {
    const invoices = state.invoices.reduce((sum, item) => sum + toNumber(item.total), 0);
    const receipts = state.receipts.reduce((sum, item) => sum + toNumber(item.amount), 0);
    const dues = getTotalDues(state);
    const maintenance = state.maintenance.reduce((sum, item) => sum + toNumber(item.cost), 0);
    const activeTenants = state.tenants.filter((item) => item.status !== "Inactive").length;
    const revenue = getTotalRevenue(state);
    return {
      invoices,
      receipts,
      dues,
      maintenance,
      activeTenants,
      revenue,
    };
  }, [state]);

  const monthlySeries = useMemo(() => getLedgerMonthlySeries(state).slice(-6), [state]);

  const reminders = useMemo(() => {
    return state.tenants
      .filter((item) => item.status !== "Inactive")
      .map((item) => ({ ...item, balance: getTenantBalance({ ledger: state.ledger }, item.id) }))
      .filter((item) => item.balance > 0)
      .sort((a, b) => b.balance - a.balance);
  }, [state.ledger, state.tenants]);

  function mutateState(mutator) {
    setState((previous) => {
      const next = normalizeState(mutator(previous));
      return { ...next, updatedAt: Date.now() };
    });
  }

  useEffect(() => {
    const initialState = readInitialRentflowState();
    setState(initialState);
    stateUpdatedRef.current = initialState.updatedAt;
    setHasHydratedState(true);
  }, []);

  useEffect(() => {
    if (!hasHydratedState) return;
    writeRentflowState(state);
    stateUpdatedRef.current = state.updatedAt;
    window.dispatchEvent(new CustomEvent("rentflow:state-changed", { detail: { updatedAt: state.updatedAt } }));
  }, [hasHydratedState, state]);

  useEffect(() => {
    if (!hasHydratedState) return;
    if ((state.ledger?.length || 0) > 0) return;
    if (state.invoices.length === 0 && state.receipts.length === 0) return;

    setState((previous) => {
      if ((previous.ledger?.length || 0) > 0) return previous;
      const migratedLedger = buildLedgerFromState(previous);
      if (migratedLedger.length === 0) return previous;
      const next = normalizeState({
        ...previous,
        ledger: migratedLedger,
      });
      return { ...next, updatedAt: Date.now() };
    });
    showToast("Ledger migrated from historical invoices and receipts.", "info");
  }, [hasHydratedState, showToast, state.invoices.length, state.ledger?.length, state.receipts.length]);

  useEffect(() => {
    setPropertyForm({
      currency: state.property.currency || "INR",
      dueDay: String(toNumber(state.property.dueDay) || 5),
      electricityRate: String(toNumber(state.property.electricityRate) || 8),
      defaultUpi: state.property.defaultUpi || "",
    });
  }, [state.property.currency, state.property.defaultUpi, state.property.dueDay, state.property.electricityRate]);

  useEffect(() => {
    if (!state.property.defaultUpi) return;
    setInvoiceForm((previous) =>
      previous.upi ? previous : { ...previous, upi: state.property.defaultUpi || "" },
    );
    setReceiptForm((previous) =>
      previous.upi ? previous : { ...previous, upi: state.property.defaultUpi || "" },
    );
  }, [state.property.defaultUpi]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    async function loadWorkspaceFromFirebase() {
      if (!currentUser) {
        setCloudReady(false);
        setSyncStatus("Local cache mode (saved in browser)");
        setSyncError("");
        return;
      }

      setSyncStatus("Connecting Firebase cloud...");
      const ref = doc(db, RENTFLOW_CLOUD_COLLECTION, currentUser.uid);
      try {
        const snap = await getDoc(ref);
        if (cancelled) return;

        if (snap.exists()) {
          const remote = normalizeState(snap.data()?.state || {});
          if (toNumber(remote.updatedAt) > toNumber(stateUpdatedRef.current)) {
            setState(remote);
            writeRentflowState(remote);
            setSyncStatus("Firebase data loaded.");
            showToast("Cloud backup restored.", "success");
          } else {
            setSyncStatus("Firebase connected.");
          }
        } else {
          setSyncStatus("Firebase connected. First sync pending.");
        }

        setCloudReady(true);
        setSyncError("");
      } catch (error) {
        if (cancelled) return;
        if (isFirestoreOfflineError(error)) {
          try {
            const cachedSnap = await getDocFromCache(ref);
            if (cancelled) return;
            if (cachedSnap.exists()) {
              const cachedRemote = normalizeState(cachedSnap.data()?.state || {});
              if (toNumber(cachedRemote.updatedAt) > toNumber(stateUpdatedRef.current)) {
                setState(cachedRemote);
                writeRentflowState(cachedRemote);
                showToast("Offline cache restored.", "info");
              }
            }
          } catch (_cacheError) {
            // No cached cloud document available yet.
          }

          setCloudReady(true);
          setSyncStatus("Offline mode: local data active. Cloud sync will auto resume.");
          setSyncError("");
          return;
        }

        setCloudReady(false);
        setSyncStatus("Using local cache only.");
        setSyncError(error?.message || "Firebase load failed");
      }
    }
    loadWorkspaceFromFirebase();
    return () => {
      cancelled = true;
    };
  }, [connectionAttempt, currentUser, showToast]);

  useEffect(() => {
    if (!currentUser) return undefined;
    function handleOnline() {
      setSyncStatus("Network restored. Reconnecting Firebase...");
      setConnectionAttempt((count) => count + 1);
    }

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [currentUser]);

  useEffect(() => {
    if (!cloudReady || !currentUser) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        setSyncStatus("Syncing Firebase...");
        await setDoc(
          doc(db, RENTFLOW_CLOUD_COLLECTION, currentUser.uid),
          {
            state,
            updatedAt: state.updatedAt,
            owner: currentUser.uid,
          },
          { merge: true },
        );
        setSyncStatus("Firebase synced");
        setSyncError("");
      } catch (error) {
        if (isFirestoreOfflineError(error)) {
          setSyncStatus("Offline mode: saved locally, waiting for internet.");
          setSyncError("");
          return;
        }
        setSyncStatus("Saved locally");
        setSyncError(error?.message || "Firebase sync failed");
      }
    }, 1000);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [cloudReady, currentUser, state]);

  useEffect(() => {
    if (!preview || !qrCanvasRef.current) return;
    const amount = preview.type === "invoice" ? preview.total : preview.amount;
    const upi = preview.upi || state.property.defaultUpi || "";
    const value = upi
      ? `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(
          preview.tenantName,
        )}&am=${toNumber(amount).toFixed(2)}&cu=INR`
      : `https://rentflow.app/pay?amount=${toNumber(amount).toFixed(2)}`;
    QRCode.toCanvas(qrCanvasRef.current, value, {
      width: 120,
      margin: 1,
      color: { dark: "#0d1d34", light: "#f6fbff" },
    }).catch(() => {});
  }, [preview, state.property.defaultUpi]);

  function handleTenantSave(event) {
    event.preventDefault();
    if (!tenantForm.name.trim()) {
      showToast("Tenant name is required.", "warn");
      return;
    }
    const isEditing = Boolean(tenantForm.id);
    const payload = {
      id: tenantForm.id || createId("ten"),
      name: tenantForm.name.trim(),
      flatNo: tenantForm.flatNo.trim(),
      phone: tenantForm.phone.trim(),
      rent: toNumber(tenantForm.rent),
      upi: tenantForm.upi.trim(),
      status: tenantForm.status || "Active",
      createdAt: tenantForm.id
        ? state.tenants.find((item) => item.id === tenantForm.id)?.createdAt || new Date().toISOString()
        : new Date().toISOString(),
    };
    mutateState((previous) => {
      const exists = previous.tenants.some((item) => item.id === payload.id);
      return {
        ...previous,
        tenants: exists
          ? previous.tenants.map((item) => (item.id === payload.id ? payload : item))
          : [payload, ...previous.tenants],
      };
    });
    setTenantForm({ id: "", name: "", flatNo: "", phone: "", rent: "", upi: "", status: "Active" });
    showToast(isEditing ? "Tenant updated." : "Tenant added.", "success");
  }

  function handlePropertySave(event) {
    event.preventDefault();
    mutateState((previous) => ({
      ...previous,
      property: {
        ...previous.property,
        currency: propertyForm.currency || "INR",
        dueDay: Math.min(28, Math.max(1, toNumber(propertyForm.dueDay) || 5)),
        electricityRate: Math.max(1, toNumber(propertyForm.electricityRate) || 8),
        defaultUpi: propertyForm.defaultUpi.trim(),
      },
    }));
    showToast("Workspace settings saved.", "success");
  }

  function editTenant(tenantId) {
    const tenant = state.tenants.find((item) => item.id === tenantId);
    if (!tenant) return;
    setTenantForm({
      id: tenant.id,
      name: tenant.name,
      flatNo: tenant.flatNo,
      phone: tenant.phone,
      rent: String(tenant.rent || ""),
      upi: tenant.upi,
      status: tenant.status,
    });
    setActiveTab("tenants");
  }

  function deleteTenant(tenantId) {
    mutateState((previous) => ({
      ...previous,
      tenants: previous.tenants.filter((item) => item.id !== tenantId),
      invoices: previous.invoices.filter((item) => item.tenantId !== tenantId),
      receipts: previous.receipts.filter((item) => item.tenantId !== tenantId),
      ledger: previous.ledger.filter((item) => item.tenantId !== tenantId),
    }));
    showToast("Tenant removed.", "warn");
  }

  function selectInvoiceTenant(tenantId) {
    const tenant = state.tenants.find((item) => item.id === tenantId);
    setInvoiceForm((previous) => ({
      ...previous,
      tenantId,
      tenantName: tenant?.name || "",
      flatNo: tenant?.flatNo || "",
      rent: tenant?.rent ? String(tenant.rent) : previous.rent,
      upi: tenant?.upi || previous.upi || state.property.defaultUpi || "",
    }));
  }

  function selectReceiptTenant(tenantId) {
    const tenant = state.tenants.find((item) => item.id === tenantId);
    setReceiptForm((previous) => ({
      ...previous,
      tenantId,
      tenantName: tenant?.name || "",
      flatNo: tenant?.flatNo || "",
      amount: tenant?.rent ? String(tenant.rent) : previous.amount,
      upi: tenant?.upi || previous.upi || state.property.defaultUpi || "",
    }));
  }

  function generateInvoice(event) {
    event.preventDefault();
    if (!invoiceForm.tenantName.trim()) {
      showToast("Tenant name is required for invoice.", "warn");
      return;
    }
    if (toNumber(invoiceForm.rent) <= 0) {
      showToast("Rent amount should be greater than 0.", "warn");
      return;
    }
    if (toNumber(invoiceForm.meterCurrent) < toNumber(invoiceForm.meterPrev)) {
      showToast("Current meter cannot be lower than previous meter.", "warn");
      return;
    }
    const units = Math.max(0, toNumber(invoiceForm.meterCurrent) - toNumber(invoiceForm.meterPrev));
    const electricity = units * toNumber(state.property.electricityRate || 8);
    const rent = toNumber(invoiceForm.rent);
    const subtotal = rent + electricity;
    const total = subtotal;
    const existing = state.invoices.find((item) => item.id === invoiceForm.id);
    setPreview({
      id: invoiceForm.id || createId("inv"),
      type: "invoice",
      tenantId: invoiceForm.tenantId,
      tenantName: invoiceForm.tenantName.trim(),
      flatNo: invoiceForm.flatNo.trim(),
      fromDate: invoiceForm.fromDate,
      toDate: invoiceForm.toDate,
      meterPrev: toNumber(invoiceForm.meterPrev),
      meterCurrent: toNumber(invoiceForm.meterCurrent),
      units,
      rent,
      electricity,
      subtotal,
      total,
      upi: invoiceForm.upi.trim() || state.property.defaultUpi,
      note: invoiceForm.note.trim(),
      monthKey: toMonthKey(invoiceForm.toDate || invoiceForm.fromDate || new Date().toISOString()),
      createdAt: existing?.createdAt || new Date().toISOString(),
    });
    showToast("Invoice preview generated.", "success");
  }

  function generateReceipt(event) {
    event.preventDefault();
    if (!receiptForm.tenantName.trim()) {
      showToast("Tenant name is required for receipt.", "warn");
      return;
    }
    if (toNumber(receiptForm.amount) <= 0) {
      showToast("Receipt amount should be greater than 0.", "warn");
      return;
    }
    const existing = state.receipts.find((item) => item.id === receiptForm.id);
    setPreview({
      id: receiptForm.id || createId("rcp"),
      type: "receipt",
      tenantId: receiptForm.tenantId,
      tenantName: receiptForm.tenantName.trim(),
      flatNo: receiptForm.flatNo.trim(),
      fromDate: receiptForm.fromDate,
      toDate: receiptForm.toDate,
      amount: toNumber(receiptForm.amount),
      upi: receiptForm.upi.trim() || state.property.defaultUpi,
      note: receiptForm.note.trim(),
      monthKey: toMonthKey(receiptForm.toDate || receiptForm.fromDate || new Date().toISOString()),
      createdAt: existing?.createdAt || new Date().toISOString(),
    });
    showToast("Receipt preview generated.", "success");
  }

  function addMaintenance(event) {
    event.preventDefault();
    if (!maintenanceForm.work.trim()) {
      showToast("Maintenance work title is required.", "warn");
      return;
    }
    const existing = state.maintenance.find((entry) => entry.id === maintenanceForm.id);
    const isEditing = Boolean(existing);
    const item = {
      id: maintenanceForm.id || createId("mnt"),
      date: maintenanceForm.date || nowDateInput(),
      monthKey: toMonthKey(maintenanceForm.date || nowDateInput()),
      work: maintenanceForm.work.trim(),
      description: maintenanceForm.description.trim(),
      cost: toNumber(maintenanceForm.cost),
      billNo: maintenanceForm.billNo.trim(),
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
    mutateState((previous) => ({
      ...previous,
      maintenance: upsertById(previous.maintenance, item),
    }));
    setMaintenanceForm({ id: "", date: nowDateInput(), work: "", description: "", cost: "", billNo: "" });
    showToast(isEditing ? "Maintenance entry updated." : "Maintenance entry added.", "success");
  }

  function editMaintenance(entryId) {
    const entry = state.maintenance.find((item) => item.id === entryId);
    if (!entry) return;
    setMaintenanceForm({
      id: entry.id,
      date: entry.date || nowDateInput(),
      work: entry.work || "",
      description: entry.description || "",
      cost: String(toNumber(entry.cost) || ""),
      billNo: entry.billNo || "",
    });
    setActiveTab("operations");
  }

  function deleteMaintenance(entryId) {
    mutateState((previous) => ({
      ...previous,
      maintenance: removeById(previous.maintenance, entryId),
    }));
    if (maintenanceForm.id === entryId) {
      setMaintenanceForm({ id: "", date: nowDateInput(), work: "", description: "", cost: "", billNo: "" });
    }
    showToast("Maintenance entry removed.", "warn");
  }

  function savePreview() {
    if (!preview) {
      showToast("Generate preview first.", "warn");
      return;
    }
    if (preview.type === "invoice") {
      const alreadyExists = state.invoices.some((item) => item.id === preview.id);
      const invoiceRecord = {
        ...preview,
        id: preview.id || createId("inv"),
        monthKey: preview.monthKey || toMonthKey(preview.toDate || preview.fromDate || new Date().toISOString()),
        createdAt: preview.createdAt || new Date().toISOString(),
      };
      const ledgerEntry = createLedgerDebitFromInvoice(invoiceRecord);
      mutateState((previous) => {
        const invoices = upsertById(previous.invoices, invoiceRecord);
        const ledger = upsertLedgerEntryByRef(previous.ledger, ledgerEntry);
        return { ...previous, invoices, ledger };
      });
      showToast(alreadyExists ? "Invoice updated." : "Invoice saved to history.", "success");
      setPreview(null);
      setInvoiceForm((previous) => ({ ...previous, id: "" }));
      return;
    }

    const alreadyExists = state.receipts.some((item) => item.id === preview.id);
    const receiptRecord = {
      ...preview,
      id: preview.id || createId("rcp"),
      monthKey: preview.monthKey || toMonthKey(preview.toDate || preview.fromDate || new Date().toISOString()),
      createdAt: preview.createdAt || new Date().toISOString(),
    };
    const ledgerEntry = createLedgerCreditFromReceipt(receiptRecord);
    mutateState((previous) => {
      const receipts = upsertById(previous.receipts, receiptRecord);
      const ledger = upsertLedgerEntryByRef(previous.ledger, ledgerEntry);
      return { ...previous, receipts, ledger };
    });
    showToast(alreadyExists ? "Receipt updated." : "Receipt saved to history.", "success");
    setPreview(null);
    setReceiptForm((previous) => ({ ...previous, id: "" }));
  }

  function openInvoiceForEdit(invoiceId) {
    const invoice = state.invoices.find((item) => item.id === invoiceId);
    if (!invoice) return;
    setBillingMode("invoice");
    setActiveTab("billing");
    setInvoiceForm({
      id: invoice.id,
      tenantId: invoice.tenantId || "",
      tenantName: invoice.tenantName || "",
      flatNo: invoice.flatNo || "",
      fromDate: invoice.fromDate || month.fromDate,
      toDate: invoice.toDate || month.toDate,
      meterPrev: String(toNumber(invoice.meterPrev) || ""),
      meterCurrent: String(toNumber(invoice.meterCurrent) || ""),
      rent: String(toNumber(invoice.rent) || ""),
      upi: invoice.upi || state.property.defaultUpi || "",
      note: invoice.note || "",
    });
    setPreview({ ...invoice, type: "invoice" });
    showToast("Invoice loaded for edit.", "info");
  }

  function openReceiptForEdit(receiptId) {
    const receipt = state.receipts.find((item) => item.id === receiptId);
    if (!receipt) return;
    setBillingMode("receipt");
    setActiveTab("billing");
    setReceiptForm({
      id: receipt.id,
      tenantId: receipt.tenantId || "",
      tenantName: receipt.tenantName || "",
      flatNo: receipt.flatNo || "",
      fromDate: receipt.fromDate || month.fromDate,
      toDate: receipt.toDate || month.toDate,
      amount: String(toNumber(receipt.amount) || ""),
      upi: receipt.upi || state.property.defaultUpi || "",
      note: receipt.note || "",
    });
    setPreview({ ...receipt, type: "receipt" });
    showToast("Receipt loaded for edit.", "info");
  }

  function deleteInvoiceRecord(invoiceId) {
    mutateState((previous) => ({
      ...previous,
      invoices: removeById(previous.invoices, invoiceId),
      ledger: removeLedgerEntryByRef(previous.ledger, "INVOICE", invoiceId),
    }));
    if (preview?.type === "invoice" && preview.id === invoiceId) {
      setPreview(null);
    }
    setInvoiceForm((previous) => (previous.id === invoiceId ? { ...previous, id: "" } : previous));
    showToast("Invoice deleted.", "warn");
  }

  function deleteReceiptRecord(receiptId) {
    mutateState((previous) => ({
      ...previous,
      receipts: removeById(previous.receipts, receiptId),
      ledger: removeLedgerEntryByRef(previous.ledger, "RECEIPT", receiptId),
    }));
    if (preview?.type === "receipt" && preview.id === receiptId) {
      setPreview(null);
    }
    setReceiptForm((previous) => (previous.id === receiptId ? { ...previous, id: "" } : previous));
    showToast("Receipt deleted.", "warn");
  }

  async function exportPreviewAsImage() {
    if (!previewRef.current || !preview) {
      showToast("Generate preview first.", "warn");
      return;
    }
    const canvas = await html2canvas(previewRef.current, { scale: 2, backgroundColor: "#f4f9ff" });
    const link = document.createElement("a");
    link.download = `${preview.type}_${preview.tenantName.replace(/\s+/g, "_") || "rentflow"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("PNG downloaded.", "success");
  }

  async function exportPreviewAsPdf() {
    if (!previewRef.current || !preview) {
      showToast("Generate preview first.", "warn");
      return;
    }
    const canvas = await html2canvas(previewRef.current, { scale: 2, backgroundColor: "#f4f9ff" });
    const image = canvas.toDataURL("image/png");
    const pdf = new jsPDF("p", "pt", "a4");
    const width = pdf.internal.pageSize.getWidth() - 48;
    const height = (canvas.height / canvas.width) * width;
    pdf.addImage(image, "PNG", 24, 24, width, height);
    pdf.save(`${preview.type}_${preview.tenantName.replace(/\s+/g, "_") || "rentflow"}.pdf`);
    showToast("PDF downloaded.", "success");
  }

  function sharePreviewWhatsApp() {
    if (!preview) {
      showToast("Generate preview first.", "warn");
      return;
    }
    const amount = preview.type === "invoice" ? preview.total : preview.amount;
    const text = [
      preview.type === "invoice" ? "RentFlow Invoice" : "RentFlow Receipt",
      `Tenant: ${preview.tenantName}`,
      `Flat: ${preview.flatNo || "-"}`,
      `Period: ${preview.fromDate} to ${preview.toDate}`,
      `Amount: ${formatCurrency(amount, state.property.currency)}`,
      preview.upi ? `UPI: ${preview.upi}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noreferrer");
    showToast("WhatsApp share opened.", "success");
  }

  const maxSeriesValue = Math.max(1, ...monthlySeries.map((item) => item.credit));

  const maintenanceHistory = useMemo(() => descendingByDate(state.maintenance, "createdAt"), [state.maintenance]);

  const filteredTenants = useMemo(() => {
    const q = tenantQuery.trim().toLowerCase();
    if (!q) return state.tenants;
    return state.tenants.filter((item) =>
      [item.name, item.flatNo, item.phone, item.upi].join(" ").toLowerCase().includes(q),
    );
  }, [state.tenants, tenantQuery]);


  return (
    <section className={styles.workspace}>
      <header className={styles.hero}>
        <div>
          <p className={styles.kicker}>Unified Product</p>
          <h1>RentFlow Operating System</h1>
          <p className={styles.subtitle}>
            Single app experience for tenancy, invoicing, receipts, maintenance, dues, and analytics.
          </p>
        </div>
        <div className={styles.syncCard}>
          <Badge variant="outline" className={styles.syncMode}>
            {currentUser ? "Signed In" : "Local Guest"}
          </Badge>
          <p>{syncStatus}</p>
          {syncError ? <p className={styles.syncError}>{syncError}</p> : null}
        </div>
      </header>

      <div className={styles.stats}>
        <Card>
          <CardContent className="p-3">
          <p>Revenue</p>
          <h3>{formatCurrency(stats.revenue, state.property.currency)}</h3>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
          <p>Active Tenants</p>
          <h3>{stats.activeTenants}</h3>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
          <p>Pending Dues</p>
          <h3>{formatCurrency(stats.dues, state.property.currency)}</h3>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3">
          <p>Maintenance</p>
          <h3>{formatCurrency(stats.maintenance, state.property.currency)}</h3>
          </CardContent>
        </Card>
      </div>

      <div className={styles.tabBar}>
        {TABS.map((tab) => (
          <Button
            key={tab.id}
            type="button"
            variant="ghost"
            size="sm"
            className={`${styles.tabBtn} ${activeTab === tab.id ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeTab === "overview" ? (
        <div className={styles.panel}>
          <article className={styles.surface}>
            <h2>Collection Trend</h2>
            <div className={styles.chartList}>
              {monthlySeries.length === 0 ? <p className={styles.empty}>No billing data yet.</p> : null}
              {monthlySeries.map((item) => (
                <div key={item.month} className={styles.chartRow}>
                  <span>{toMonthLabel(item.month)}</span>
                  <div className={styles.track}>
                    <div style={{ width: `${Math.max(8, (item.credit / maxSeriesValue) * 100)}%` }} />
                  </div>
                  <strong>{formatCurrency(item.credit, state.property.currency)}</strong>
                </div>
              ))}
            </div>
          </article>
          <article className={styles.surface}>
            <h2>Due Reminders</h2>
            <div className={styles.list}>
              {reminders.length === 0 ? <p className={styles.empty}>No outstanding dues.</p> : null}
              {reminders.map((item) => (
                <div key={item.id} className={styles.row}>
                  <div>
                    <p>{item.name}</p>
                    <small>
                      Flat {item.flatNo || "-"} {item.phone ? ` | ${item.phone}` : ""}
                    </small>
                  </div>
                  <span className={`${styles.badge} ${styles.badgeDanger}`}>
                    {formatCurrency(item.balance, state.property.currency)}
                  </span>
                </div>
              ))}
            </div>
          </article>

          <article className={styles.surface}>
            <h2>Workspace Settings</h2>
            <form className={styles.formGrid} onSubmit={handlePropertySave}>
              <label>
                Currency
                <select
                  value={propertyForm.currency}
                  onChange={(event) =>
                    setPropertyForm((prev) => ({
                      ...prev,
                      currency: event.target.value,
                    }))
                  }
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>
              <label>
                Due Day
                <Input
                  type="number"
                  min="1"
                  max="28"
                  value={propertyForm.dueDay}
                  onChange={(event) =>
                    setPropertyForm((prev) => ({
                      ...prev,
                      dueDay: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Electricity Rate
                <Input
                  type="number"
                  min="1"
                  value={propertyForm.electricityRate}
                  onChange={(event) =>
                    setPropertyForm((prev) => ({
                      ...prev,
                      electricityRate: event.target.value,
                    }))
                  }
                />
              </label>
              <label className={styles.full}>
                Default UPI ID
                <Input
                  value={propertyForm.defaultUpi}
                  onChange={(event) =>
                    setPropertyForm((prev) => ({
                      ...prev,
                      defaultUpi: event.target.value,
                    }))
                  }
                  placeholder="example@upi"
                />
              </label>
              <Button type="submit" className={styles.primaryBtn}>
                Save Settings
              </Button>
            </form>
          </article>
        </div>
      ) : null}

      {activeTab === "tenants" ? (
        <div className={styles.panel}>
          <article className={styles.surface}>
            <h2>{tenantForm.id ? "Edit Tenant" : "Add Tenant"}</h2>
            <form className={styles.formGrid} onSubmit={handleTenantSave}>
              <label>
                Name
                <Input
                  value={tenantForm.name}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, name: event.target.value }))}
                  required
                />
              </label>
              <label>
                Flat
                <Input
                  value={tenantForm.flatNo}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, flatNo: event.target.value }))}
                />
              </label>
              <label>
                Phone
                <Input
                  value={tenantForm.phone}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, phone: event.target.value }))}
                />
              </label>
              <label>
                Rent
                <Input
                  type="number"
                  value={tenantForm.rent}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, rent: event.target.value }))}
                />
              </label>
              <label>
                UPI
                <Input
                  value={tenantForm.upi}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, upi: event.target.value }))}
                />
              </label>
              <label>
                Status
                <select
                  value={tenantForm.status}
                  onChange={(event) => setTenantForm((prev) => ({ ...prev, status: event.target.value }))}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Notice">Notice</option>
                </select>
              </label>
              <div className={styles.formActions}>
                <Button type="submit" className={styles.primaryBtn}>
                  {tenantForm.id ? "Update Tenant" : "Save Tenant"}
                </Button>
                {tenantForm.id ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={styles.secondaryBtn}
                    onClick={() =>
                      setTenantForm({
                        id: "",
                        name: "",
                        flatNo: "",
                        phone: "",
                        rent: "",
                        upi: "",
                        status: "Active",
                      })
                    }
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </form>
          </article>

          <article className={styles.surface}>
            <h2>Directory</h2>
            <div className={styles.sectionToolbar}>
              <Input
                className={styles.searchInput}
                placeholder="Search by name, flat, phone, UPI..."
                value={tenantQuery}
                onChange={(event) => setTenantQuery(event.target.value)}
              />
              <span className={styles.metaPill}>
                Showing {filteredTenants.length} of {state.tenants.length}
              </span>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Flat</th>
                    <th>Rent</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTenants.length === 0 ? (
                    <tr>
                      <td colSpan="5" className={styles.emptyCell}>
                        {state.tenants.length === 0 ? "No tenant profiles." : "No tenants match your search."}
                      </td>
                    </tr>
                  ) : null}
                  {filteredTenants.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>
                        <small>{item.phone}</small>
                      </td>
                      <td>{item.flatNo || "-"}</td>
                      <td>{formatCurrency(item.rent, state.property.currency)}</td>
                      <td>{item.status}</td>
                      <td className={styles.cellBtns}>
                        <Button type="button" variant="outline" size="sm" onClick={() => editTenant(item.id)}>
                          Edit
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => deleteTenant(item.id)}>
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : null}

      {activeTab === "billing" ? (
        <div className={styles.panel}>
          <div className={styles.modeTabs}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={`${styles.modeBtn} ${billingMode === "invoice" ? styles.modeBtnActive : ""}`}
              onClick={() => setBillingMode("invoice")}
            >
              Invoice
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={`${styles.modeBtn} ${billingMode === "receipt" ? styles.modeBtnActive : ""}`}
              onClick={() => setBillingMode("receipt")}
            >
              Receipt
            </Button>
          </div>

          <div className={styles.split}>
            <article className={styles.surface}>
              {billingMode === "invoice" ? (
                <form className={styles.formGrid} onSubmit={generateInvoice}>
                  <h2>Invoice Generator</h2>
                  <label>
                    Tenant
                    <select value={invoiceForm.tenantId} onChange={(event) => selectInvoiceTenant(event.target.value)}>
                      <option value="">Select tenant</option>
                      {state.tenants.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Tenant Name
                    <Input
                      value={invoiceForm.tenantName}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, tenantName: event.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Flat
                    <Input
                      value={invoiceForm.flatNo}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, flatNo: event.target.value }))}
                    />
                  </label>
                  <label>
                    From
                    <Input
                      type="date"
                      value={invoiceForm.fromDate}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, fromDate: event.target.value }))}
                    />
                  </label>
                  <label>
                    To
                    <Input
                      type="date"
                      value={invoiceForm.toDate}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, toDate: event.target.value }))}
                    />
                  </label>
                  <label>
                    Prev Meter
                    <Input
                      type="number"
                      value={invoiceForm.meterPrev}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, meterPrev: event.target.value }))}
                    />
                  </label>
                  <label>
                    Current Meter
                    <Input
                      type="number"
                      value={invoiceForm.meterCurrent}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, meterCurrent: event.target.value }))}
                    />
                  </label>
                  <label>
                    Rent
                    <Input
                      type="number"
                      value={invoiceForm.rent}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, rent: event.target.value }))}
                    />
                  </label>
                  <label>
                    UPI
                    <Input
                      value={invoiceForm.upi}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, upi: event.target.value }))}
                    />
                  </label>
                  <label className={styles.full}>
                    Note
                    <Textarea
                      value={invoiceForm.note}
                      onChange={(event) => setInvoiceForm((prev) => ({ ...prev, note: event.target.value }))}
                    />
                  </label>
                  <Button type="submit" className={styles.primaryBtn}>
                    Generate Preview
                  </Button>
                </form>
              ) : (
                <form className={styles.formGrid} onSubmit={generateReceipt}>
                  <h2>Quick Receipt</h2>
                  <label>
                    Tenant
                    <select value={receiptForm.tenantId} onChange={(event) => selectReceiptTenant(event.target.value)}>
                      <option value="">Select tenant</option>
                      {state.tenants.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Tenant Name
                    <Input
                      value={receiptForm.tenantName}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, tenantName: event.target.value }))}
                      required
                    />
                  </label>
                  <label>
                    Flat
                    <Input
                      value={receiptForm.flatNo}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, flatNo: event.target.value }))}
                    />
                  </label>
                  <label>
                    From
                    <Input
                      type="date"
                      value={receiptForm.fromDate}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, fromDate: event.target.value }))}
                    />
                  </label>
                  <label>
                    To
                    <Input
                      type="date"
                      value={receiptForm.toDate}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, toDate: event.target.value }))}
                    />
                  </label>
                  <label>
                    Amount
                    <Input
                      type="number"
                      value={receiptForm.amount}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, amount: event.target.value }))}
                    />
                  </label>
                  <label>
                    UPI
                    <Input
                      value={receiptForm.upi}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, upi: event.target.value }))}
                    />
                  </label>
                  <label className={styles.full}>
                    Note
                    <Textarea
                      value={receiptForm.note}
                      onChange={(event) => setReceiptForm((prev) => ({ ...prev, note: event.target.value }))}
                    />
                  </label>
                  <Button type="submit" className={styles.primaryBtn}>
                    Generate Preview
                  </Button>
                </form>
              )}
            </article>

            <article className={styles.surface}>
              <h2>Preview</h2>
              {!preview ? <p className={styles.empty}>Generate preview first.</p> : null}
              {preview ? (
                <>
                  <div className={styles.preview} ref={previewRef}>
                    <div className={styles.previewTop}>
                      <div>
                        <p className={styles.previewLabel}>
                          {preview.type === "invoice" ? "Rent Invoice" : "Quick Receipt"}
                        </p>
                        <h3>{state.property.name}</h3>
                        <small>
                          {preview.fromDate} to {preview.toDate}
                        </small>
                      </div>
                      <canvas ref={qrCanvasRef} />
                    </div>
                    <div className={styles.previewBody}>
                      <p>
                        Tenant <strong>{preview.tenantName}</strong>
                      </p>
                      <p>
                        Flat <strong>{preview.flatNo || "-"}</strong>
                      </p>
                      <p>
                        Amount{" "}
                        <strong>
                          {formatCurrency(
                            preview.type === "invoice" ? preview.total : preview.amount,
                            state.property.currency,
                          )}
                        </strong>
                      </p>
                      {preview.type === "invoice" ? (
                        <p>
                          Meter Units <strong>{preview.units}</strong>
                        </p>
                      ) : null}
                    </div>
                    {preview.note ? <p className={styles.previewNote}>{preview.note}</p> : null}
                  </div>
                  <div className={styles.formActions}>
                    <Button type="button" className={styles.primaryBtn} onClick={savePreview}>
                      Save
                    </Button>
                    <Button type="button" variant="outline" className={styles.secondaryBtn} onClick={exportPreviewAsImage}>
                      PNG
                    </Button>
                    <Button type="button" variant="outline" className={styles.secondaryBtn} onClick={exportPreviewAsPdf}>
                      PDF
                    </Button>
                    <Button type="button" variant="outline" className={styles.secondaryBtn} onClick={sharePreviewWhatsApp}>
                      WhatsApp
                    </Button>
                  </div>
                </>
              ) : null}
            </article>
          </div>
        </div>
      ) : null}

      {activeTab === "operations" ? (
        <div className={styles.panel}>
          <div className={styles.split}>
            <article className={styles.surface}>
              <h2>{maintenanceForm.id ? "Edit Maintenance" : "Add Maintenance"}</h2>
              <form className={styles.formGrid} onSubmit={addMaintenance}>
                <label>
                  Date
                  <Input
                    type="date"
                    value={maintenanceForm.date}
                    onChange={(event) => setMaintenanceForm((prev) => ({ ...prev, date: event.target.value }))}
                  />
                </label>
                <label>
                  Work
                  <Input
                    value={maintenanceForm.work}
                    onChange={(event) => setMaintenanceForm((prev) => ({ ...prev, work: event.target.value }))}
                    required
                  />
                </label>
                <label className={styles.full}>
                  Description
                  <Textarea
                    value={maintenanceForm.description}
                    onChange={(event) =>
                      setMaintenanceForm((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </label>
                <label>
                  Cost
                  <Input
                    type="number"
                    value={maintenanceForm.cost}
                    onChange={(event) => setMaintenanceForm((prev) => ({ ...prev, cost: event.target.value }))}
                  />
                </label>
                <label>
                  Bill No
                  <Input
                    value={maintenanceForm.billNo}
                    onChange={(event) => setMaintenanceForm((prev) => ({ ...prev, billNo: event.target.value }))}
                  />
                </label>
                <div className={styles.formActions}>
                  <Button type="submit" className={styles.primaryBtn}>
                    {maintenanceForm.id ? "Update Entry" : "Add Entry"}
                  </Button>
                  {maintenanceForm.id ? (
                    <Button
                      type="button"
                      variant="outline"
                      className={styles.secondaryBtn}
                      onClick={() =>
                        setMaintenanceForm({
                          id: "",
                          date: nowDateInput(),
                          work: "",
                          description: "",
                          cost: "",
                          billNo: "",
                        })
                      }
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>
            </article>

            <article className={styles.surface}>
              <h2>Maintenance History</h2>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Month</th>
                      <th>Details</th>
                      <th>Amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {maintenanceHistory.slice(0, 8).map((item) => (
                      <tr key={item.id}>
                        <td>{item.date || "-"}</td>
                        <td>{toMonthLabel(item.monthKey)}</td>
                        <td>
                          {item.work}
                          {item.description ? <small>{item.description}</small> : null}
                        </td>
                        <td>{formatCurrency(item.cost, state.property.currency)}</td>
                        <td className={styles.cellBtns}>
                          <Button type="button" variant="outline" size="sm" onClick={() => editMaintenance(item.id)}>
                            Edit
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={() => deleteMaintenance(item.id)}>
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {maintenanceHistory.length === 0 ? (
                      <tr>
                        <td colSpan="5" className={styles.emptyCell}>
                          No maintenance data.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </article>
          </div>
        </div>
      ) : null}

      {activeTab === "reports" ? (
        <ReportsPanel
          state={state}
          onEditInvoice={openInvoiceForEdit}
          onDeleteInvoice={deleteInvoiceRecord}
          onEditReceipt={openReceiptForEdit}
          onDeleteReceipt={deleteReceiptRecord}
        />
      ) : null}

      {toast ? (
        <div className={`${styles.toast} ${styles[`toast${toast.tone[0].toUpperCase()}${toast.tone.slice(1)}`]}`}>
          {toast.message}
        </div>
      ) : null}
    </section>
  );
}
