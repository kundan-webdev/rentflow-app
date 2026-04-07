"use client";

import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency, toMonthLabel } from "@/lib/rentflow-defaults";
import styles from "@/components/reports/ReportsPanel.module.css";

export default function MonthlyTab({ state, currency, monthOptions, tenants }) {
  const [month, setMonth] = useState(monthOptions[0] || "");
  const ledger = useMemo(() => (Array.isArray(state?.ledger) ? state.ledger : []), [state?.ledger]);

  useEffect(() => {
    if (month && monthOptions.includes(month)) return;
    setMonth(monthOptions[0] || "");
  }, [month, monthOptions]);

  const monthEntries = useMemo(() => ledger.filter((entry) => entry.month === month), [ledger, month]);

  const billed = useMemo(
    () =>
      monthEntries
        .filter((entry) => entry.type === "DEBIT")
        .reduce((sum, entry) => sum + Number(entry.amount || 0), 0),
    [monthEntries],
  );

  const collected = useMemo(
    () =>
      monthEntries
        .filter((entry) => entry.type === "CREDIT")
        .reduce((sum, entry) => sum + Number(entry.amount || 0), 0),
    [monthEntries],
  );

  const pending = Math.max(0, billed - collected);

  const tenantStatusRows = useMemo(() => {
    return tenants
      .map((tenant) => {
        const entries = monthEntries.filter((entry) => entry.tenantId === tenant.id);
        const debit = entries
          .filter((entry) => entry.type === "DEBIT")
          .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
        const credit = entries
          .filter((entry) => entry.type === "CREDIT")
          .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
        if (debit <= 0 && credit <= 0) return null;

        let status = "Pending";
        if (credit >= debit && debit > 0) status = "Paid";
        if (credit > 0 && credit < debit) status = "Partial";
        if (debit <= 0 && credit > 0) status = "Paid";

        return {
          tenantId: tenant.id,
          name: tenant.name,
          debit,
          credit,
          status,
        };
      })
      .filter(Boolean);
  }, [monthEntries, tenants]);

  const statusCounts = useMemo(() => {
    return tenantStatusRows.reduce(
      (acc, row) => {
        if (row.status === "Paid") acc.paid += 1;
        else if (row.status === "Partial") acc.partial += 1;
        else acc.pending += 1;
        return acc;
      },
      { paid: 0, partial: 0, pending: 0 },
    );
  }, [tenantStatusRows]);

  const chartData = useMemo(
    () => [{ label: month ? toMonthLabel(month) : "Month", billed, collected, pending }],
    [billed, collected, month, pending],
  );

  return (
    <div className={styles.panelCard}>
      <h2>Monthly Report</h2>

      <div className={styles.filterRow}>
        <select value={month} onChange={(event) => setMonth(event.target.value)}>
          {monthOptions.length === 0 ? <option value="">No months</option> : null}
          {monthOptions.map((value) => (
            <option key={value} value={value}>
              {toMonthLabel(value)}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.statsGrid}>
        <article className={`${styles.statCard} ${styles.debitText}`}>
          <p>Billed (Debit)</p>
          <strong>{formatCurrency(billed, currency)}</strong>
        </article>
        <article className={`${styles.statCard} ${styles.creditText}`}>
          <p>Collected (Credit)</p>
          <strong>{formatCurrency(collected, currency)}</strong>
        </article>
        <article className={`${styles.statCard} ${styles.toneDue}`}>
          <p>Pending</p>
          <strong>{formatCurrency(pending, currency)}</strong>
        </article>
      </div>

      <div className={styles.split}>
        <article className={styles.panelCard}>
          <h3>Billed vs Collected</h3>
          {monthOptions.length === 0 ? <p className={styles.empty}>No monthly ledger data.</p> : null}
          {monthOptions.length > 0 ? (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
                <Tooltip formatter={(value) => formatCurrency(value, currency)} />
                <Bar dataKey="billed" fill="#d03535" radius={[6, 6, 0, 0]} />
                <Bar dataKey="collected" fill="#169c48" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : null}
        </article>

        <article className={styles.panelCard}>
          <h3>Tenant Breakdown</h3>
          <div className={styles.statsGrid}>
            <article className={styles.statCard}>
              <p>Paid</p>
              <strong className={styles.creditText}>{statusCounts.paid}</strong>
            </article>
            <article className={styles.statCard}>
              <p>Partial</p>
              <strong className={styles.tonePartial}>{statusCounts.partial}</strong>
            </article>
            <article className={styles.statCard}>
              <p>Pending</p>
              <strong className={styles.debitText}>{statusCounts.pending}</strong>
            </article>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Billed</th>
                  <th>Collected</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {tenantStatusRows.length === 0 ? (
                  <tr>
                    <td colSpan="4">
                      <p className={styles.empty}>No tenant activity for selected month.</p>
                    </td>
                  </tr>
                ) : null}
                {tenantStatusRows.map((row) => (
                  <tr key={row.tenantId}>
                    <td>{row.name}</td>
                    <td className={styles.debitText}>{formatCurrency(row.debit, currency)}</td>
                    <td className={styles.creditText}>{formatCurrency(row.credit, currency)}</td>
                    <td>{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </div>
  );
}
