"use client";

import { useMemo, useState } from "react";
import { toMonthKey } from "@/lib/rentflow-defaults";
import {
  getMonthlySeries,
  getTenantBalance,
  getTotalDues,
  getTotalRevenue,
} from "@/lib/ledger-utils";
import SummaryTab from "@/components/reports/SummaryTab";
import TenantLedgerTab from "@/components/reports/TenantLedgerTab";
import MonthlyTab from "@/components/reports/MonthlyTab";
import ExportTab from "@/components/reports/ExportTab";
import styles from "@/components/reports/ReportsPanel.module.css";

const REPORT_TABS = [
  { id: "summary", label: "Summary" },
  { id: "tenant-ledger", label: "Tenant Ledger" },
  { id: "monthly", label: "Monthly" },
  { id: "export", label: "Export" },
];

export default function ReportsPanel({
  state,
  onEditInvoice,
  onDeleteInvoice,
  onEditReceipt,
  onDeleteReceipt,
}) {
  const [activeTab, setActiveTab] = useState("summary");
  const tenants = useMemo(() => (Array.isArray(state?.tenants) ? state.tenants : []), [state?.tenants]);
  const ledger = useMemo(() => (Array.isArray(state?.ledger) ? state.ledger : []), [state?.ledger]);
  const currency = state?.property?.currency || "INR";

  const monthlySeries = useMemo(() => getMonthlySeries(state), [state]);
  const totalRevenue = useMemo(() => getTotalRevenue(state), [state]);
  const totalDues = useMemo(() => getTotalDues(state), [state]);
  const currentMonth = toMonthKey(new Date().toISOString());
  const thisMonthRevenue = useMemo(
    () =>
      ledger
        .filter((entry) => entry.type === "CREDIT" && entry.month === currentMonth)
        .reduce((sum, entry) => sum + Number(entry.amount || 0), 0),
    [currentMonth, ledger],
  );

  const occupancy = useMemo(() => {
    const total = tenants.length;
    const active = tenants.filter((item) => item.status !== "Inactive").length;
    return { active, total };
  }, [tenants]);

  const topTenants = useMemo(() => {
    const creditsByTenant = new Map();
    ledger
      .filter((entry) => entry.type === "CREDIT")
      .forEach((entry) => {
        if (!entry.tenantId) return;
        creditsByTenant.set(entry.tenantId, (creditsByTenant.get(entry.tenantId) || 0) + Number(entry.amount || 0));
      });
    return Array.from(creditsByTenant.entries())
      .map(([tenantId, amount]) => ({
        tenantId,
        name: tenants.find((item) => item.id === tenantId)?.name || "Unknown",
        amount,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [ledger, tenants]);

  const dueAlerts = useMemo(
    () =>
      tenants
        .map((tenant) => ({
          tenantId: tenant.id,
          name: tenant.name,
          flatNo: tenant.flatNo,
          balance: getTenantBalance(state, tenant.id),
        }))
        .filter((item) => item.balance > 0)
        .sort((a, b) => b.balance - a.balance),
    [state, tenants],
  );

  const monthOptions = useMemo(() => {
    const set = new Set(ledger.map((item) => item.month).filter(Boolean));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [ledger]);

  return (
    <section className={styles.reportsShell}>
      <div className={styles.tabs}>
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`${styles.tabButton} ${activeTab === tab.id ? styles.tabButtonActive : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "summary" ? (
        <SummaryTab
          currency={currency}
          totalRevenue={totalRevenue}
          totalDues={totalDues}
          thisMonthRevenue={thisMonthRevenue}
          occupancy={occupancy}
          monthlySeries={monthlySeries}
          topTenants={topTenants}
          dueAlerts={dueAlerts}
        />
      ) : null}

      {activeTab === "tenant-ledger" ? (
        <TenantLedgerTab
          state={state}
          currency={currency}
          monthOptions={monthOptions}
          tenants={tenants}
          onEditInvoice={onEditInvoice}
          onDeleteInvoice={onDeleteInvoice}
          onEditReceipt={onEditReceipt}
          onDeleteReceipt={onDeleteReceipt}
        />
      ) : null}

      {activeTab === "monthly" ? (
        <MonthlyTab state={state} currency={currency} monthOptions={monthOptions} tenants={tenants} />
      ) : null}

      {activeTab === "export" ? (
        <ExportTab
          state={state}
          currency={currency}
          totalRevenue={totalRevenue}
          totalDues={totalDues}
          monthlySeries={monthlySeries}
          occupancy={occupancy}
        />
      ) : null}
    </section>
  );
}
