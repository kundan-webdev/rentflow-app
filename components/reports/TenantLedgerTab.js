"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency, toMonthLabel } from "@/lib/rentflow-defaults";
import { getTenantRunningLedger } from "@/lib/ledger-utils";
import styles from "@/components/reports/ReportsPanel.module.css";

function asDateLabel(value) {
  const date = new Date(Number(value) || value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-IN");
}

export default function TenantLedgerTab({
  state,
  currency,
  monthOptions,
  tenants,
  onEditInvoice,
  onDeleteInvoice,
  onEditReceipt,
  onDeleteReceipt,
}) {
  const [tenantId, setTenantId] = useState("");
  const [month, setMonth] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (tenantId) return;
    const firstTenant = tenants[0]?.id || "";
    if (firstTenant) setTenantId(firstTenant);
  }, [tenantId, tenants]);

  useEffect(() => {
    if (month === "all") return;
    if (monthOptions.includes(month)) return;
    setMonth("all");
  }, [month, monthOptions]);

  const rows = useMemo(
    () => getTenantRunningLedger(state, tenantId, month, search),
    [month, search, state, tenantId],
  );

  return (
    <div className={styles.panelCard}>
      <h2>Tenant Ledger</h2>

      <div className={styles.filterRow}>
        <select value={tenantId} onChange={(event) => setTenantId(event.target.value)}>
          <option value="">All tenants</option>
          {tenants.map((tenant) => (
            <option key={tenant.id} value={tenant.id}>
              {tenant.name}
            </option>
          ))}
        </select>
        <select value={month} onChange={(event) => setMonth(event.target.value)}>
          <option value="all">All months</option>
          {monthOptions.map((value) => (
            <option key={value} value={value}>
              {toMonthLabel(value)}
            </option>
          ))}
        </select>
        <input
          className={styles.filterGrow}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search ref, note, transaction id..."
        />
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Ref</th>
              <th>Debit</th>
              <th>Credit</th>
              <th>Balance</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan="7">
                  <p className={styles.empty}>No ledger entries found for selected filters.</p>
                </td>
              </tr>
            ) : null}
            {rows.map((entry) => (
              <tr key={entry.id}>
                <td>{asDateLabel(entry.createdAt)}</td>
                <td>{entry.type}</td>
                <td>
                  {entry.refType} / {entry.refId}
                  {entry.note ? <small>{entry.note}</small> : null}
                </td>
                <td className={entry.type === "DEBIT" ? styles.debitText : ""}>
                  {entry.type === "DEBIT" ? formatCurrency(entry.amount, currency) : "-"}
                </td>
                <td className={entry.type === "CREDIT" ? styles.creditText : ""}>
                  {entry.type === "CREDIT" ? formatCurrency(entry.amount, currency) : "-"}
                </td>
                <td className={entry.runningBalance > 0 ? styles.debitText : styles.creditText}>
                  {formatCurrency(entry.runningBalance, currency)}
                </td>
                <td>
                  {entry.refType === "INVOICE" ? (
                    <div className={styles.actionRow}>
                      <Button type="button" size="sm" variant="outline" onClick={() => onEditInvoice?.(entry.refId)}>
                        Edit
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => onDeleteInvoice?.(entry.refId)}>
                        Delete
                      </Button>
                    </div>
                  ) : null}
                  {entry.refType === "RECEIPT" ? (
                    <div className={styles.actionRow}>
                      <Button type="button" size="sm" variant="outline" onClick={() => onEditReceipt?.(entry.refId)}>
                        Edit
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => onDeleteReceipt?.(entry.refId)}>
                        Delete
                      </Button>
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
