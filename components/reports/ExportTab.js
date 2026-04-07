"use client";

import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { formatCurrency, toMonthLabel } from "@/lib/rentflow-defaults";
import styles from "@/components/reports/ReportsPanel.module.css";

function asDateTime(value) {
  const date = new Date(Number(value) || value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-IN");
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function ExportTab({ state, currency, totalRevenue, totalDues, monthlySeries, occupancy }) {
  const tenants = Array.isArray(state?.tenants) ? state.tenants : [];
  const ledger = Array.isArray(state?.ledger) ? state.ledger : [];
  const propertyName = state?.property?.name || "RentFlow Property";

  const tenantNameMap = new Map(tenants.map((item) => [item.id, item.name]));
  const sortedLedger = [...ledger].sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));

  const ledgerRows = sortedLedger.map((entry) => ({
    Date: asDateTime(entry.createdAt),
    Type: entry.type,
    Category: entry.category,
    Tenant: tenantNameMap.get(entry.tenantId) || entry.tenantId || "-",
    TenantId: entry.tenantId || "",
    RefType: entry.refType,
    RefId: entry.refId,
    Amount: Number(entry.amount || 0),
    Month: entry.month ? toMonthLabel(entry.month) : "",
    PaymentMode: entry.paymentMode || "",
    TransactionId: entry.transactionId || "",
    Note: entry.note || "",
  }));

  function handleExportCsv() {
    if (ledgerRows.length === 0) return;
    const headers = Object.keys(ledgerRows[0]);
    const rows = ledgerRows.map((row) =>
      headers
        .map((header) => {
          const value = row[header] ?? "";
          const escaped = String(value).replace(/"/g, '""');
          return `"${escaped}"`;
        })
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    triggerDownload(csv, `rentflow-ledger-${Date.now()}.csv`, "text/csv;charset=utf-8;");
  }

  function handleExportExcel() {
    const workbook = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.json_to_sheet([
      { Metric: "Property", Value: propertyName },
      { Metric: "Total Revenue", Value: totalRevenue },
      { Metric: "Total Dues", Value: totalDues },
      { Metric: "Occupancy", Value: `${occupancy.active}/${occupancy.total || 0}` },
      { Metric: "Generated At", Value: asDateTime(Date.now()) },
    ]);
    const monthlySheet = XLSX.utils.json_to_sheet(
      monthlySeries.map((item) => ({
        Month: toMonthLabel(item.month),
        Debit: Number(item.debit || 0),
        Credit: Number(item.credit || 0),
        Net: Number(item.net || 0),
      })),
    );
    const ledgerSheet = XLSX.utils.json_to_sheet(ledgerRows);

    XLSX.utils.book_append_sheet(workbook, summarySheet, "Summary");
    XLSX.utils.book_append_sheet(workbook, ledgerSheet, "Ledger");
    XLSX.utils.book_append_sheet(workbook, monthlySheet, "Monthly");
    XLSX.writeFile(workbook, `rentflow-report-${Date.now()}.xlsx`);
  }

  function handleExportPdf() {
    const doc = new jsPDF("p", "pt", "a4");
    doc.setFontSize(16);
    doc.text(propertyName, 40, 42);
    doc.setFontSize(11);
    doc.text(`Generated: ${asDateTime(Date.now())}`, 40, 62);

    doc.setFontSize(12);
    doc.text(`Total Revenue: ${formatCurrency(totalRevenue, currency)}`, 40, 88);
    doc.text(`Total Dues: ${formatCurrency(totalDues, currency)}`, 40, 106);
    doc.text(`Occupancy: ${occupancy.active}/${occupancy.total || 0}`, 40, 124);

    doc.setFontSize(12);
    doc.text("Ledger Snapshot", 40, 154);

    const headers = ["Date", "Type", "Tenant", "Ref", "Amount"];
    const columns = [40, 150, 220, 340, 470];
    let y = 176;
    headers.forEach((header, index) => doc.text(header, columns[index], y));
    y += 12;

    const lines = ledgerRows.slice(-18).reverse();
    lines.forEach((row) => {
      if (y > 760) {
        doc.addPage();
        y = 60;
      }
      doc.text(String(row.Date).slice(0, 18), columns[0], y);
      doc.text(String(row.Type), columns[1], y);
      doc.text(String(row.Tenant).slice(0, 18), columns[2], y);
      doc.text(`${row.RefType}/${row.RefId}`.slice(0, 18), columns[3], y);
      doc.text(formatCurrency(row.Amount, currency), columns[4], y);
      y += 14;
    });

    doc.save(`rentflow-report-${Date.now()}.pdf`);
  }

  return (
    <div className={styles.panelCard}>
      <h2>Export Center</h2>
      <div className={styles.exportGrid}>
        <article className={styles.exportCard}>
          <h3>CSV Export</h3>
          <p>Full ledger raw data for analysis and imports.</p>
          <Button type="button" onClick={handleExportCsv} disabled={ledgerRows.length === 0}>
            Download CSV
          </Button>
        </article>

        <article className={styles.exportCard}>
          <h3>Excel Export (.xlsx)</h3>
          <p>Multi-sheet workbook with Summary, Ledger and Monthly tabs.</p>
          <Button type="button" onClick={handleExportExcel} disabled={ledgerRows.length === 0}>
            Download Excel
          </Button>
        </article>

        <article className={styles.exportCard}>
          <h3>PDF Export</h3>
          <p>Formatted report with summary metrics and ledger snapshot.</p>
          <Button type="button" onClick={handleExportPdf} disabled={ledgerRows.length === 0}>
            Download PDF
          </Button>
        </article>
      </div>
    </div>
  );
}
