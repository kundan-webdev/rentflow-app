"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency, toMonthLabel } from "@/lib/rentflow-defaults";
import styles from "@/components/reports/ReportsPanel.module.css";

export default function SummaryTab({
  currency,
  totalRevenue,
  totalDues,
  thisMonthRevenue,
  occupancy,
  monthlySeries,
  topTenants,
  dueAlerts,
}) {
  return (
    <div className={styles.panelCard}>
      <h2>Reports Summary</h2>

      <div className={styles.statsGrid}>
        <article className={`${styles.statCard} ${styles.toneCredit}`}>
          <p>Total Revenue</p>
          <strong>{formatCurrency(totalRevenue, currency)}</strong>
        </article>
        <article className={`${styles.statCard} ${styles.toneDue}`}>
          <p>Total Dues</p>
          <strong>{formatCurrency(totalDues, currency)}</strong>
        </article>
        <article className={styles.statCard}>
          <p>This Month Revenue</p>
          <strong>{formatCurrency(thisMonthRevenue, currency)}</strong>
        </article>
        <article className={`${styles.statCard} ${styles.tonePartial}`}>
          <p>Occupancy</p>
          <strong>
            {occupancy.active}/{occupancy.total || 0}
          </strong>
        </article>
      </div>

      <div className={styles.split}>
        <article className={styles.panelCard}>
          <h3>Monthly Trend</h3>
          {monthlySeries.length === 0 ? <p className={styles.empty}>No ledger activity yet.</p> : null}
          {monthlySeries.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="month" tickFormatter={toMonthLabel} tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
                <YAxis tick={{ fill: "var(--ink-3)", fontSize: 11 }} />
                <Tooltip
                  formatter={(value) => formatCurrency(value, currency)}
                  labelFormatter={(label) => toMonthLabel(label)}
                />
                <Line type="monotone" dataKey="credit" stroke="#169c48" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="debit" stroke="#d03535" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : null}
        </article>

        <article className={styles.panelCard}>
          <h3>Top Tenants (Payments)</h3>
          <div className={styles.list}>
            {topTenants.length === 0 ? <p className={styles.empty}>No payment records.</p> : null}
            {topTenants.map((item) => (
              <div key={item.tenantId} className={styles.listRow}>
                <span>{item.name}</span>
                <strong className={styles.creditText}>{formatCurrency(item.amount, currency)}</strong>
              </div>
            ))}
          </div>

          <h3>Due Alerts</h3>
          <div className={styles.list}>
            {dueAlerts.length === 0 ? <p className={styles.empty}>No outstanding dues.</p> : null}
            {dueAlerts.slice(0, 6).map((item) => (
              <div key={item.tenantId} className={styles.listRow}>
                <span>
                  {item.name}
                  {item.flatNo ? ` (${item.flatNo})` : ""}
                </span>
                <span className={styles.dueBadge}>{formatCurrency(item.balance, currency)}</span>
              </div>
            ))}
          </div>
        </article>
      </div>
    </div>
  );
}
