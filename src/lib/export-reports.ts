import { kg } from "@/lib/utils";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { ReportPayload } from "@/lib/db/repository";

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getReportTitle(reportType: string): string {
  const map: Record<string, string> = {
    daily: "Daily Production Report",
    hourly: "Hourly Production Report",
    weekly: "Weekly Production Report",
    monthly: "Monthly Production Report",
    custom: "Custom Date Production Report",
    grade: "Grade-Wise Production Report",
    machine: "Machine-Wise Production Report",
    weight: "Processed Weight Report",
    running_hours: "Machine Running Hours & Downtime Report",
  };
  return map[reportType] ?? "Production Report";
}

export function buildCsvReport(report: ReportPayload): Buffer {
  const lines: string[] = [];
  const title = getReportTitle(report.reportType);
  const gradeCodes = report.gradeBreakdown.map((g) => g.code);

  lines.push([csvEscape("NeuraControl — NeuraGlobal Industrial Production Report")].join(","));
  lines.push([csvEscape("Report Type"), csvEscape(title)].join(","));
  lines.push([csvEscape("Machine Name"), csvEscape(report.machineName)].join(","));
  lines.push([csvEscape("Reporting Period"), csvEscape(report.reportingPeriod)].join(","));
  lines.push([csvEscape("Generated Timestamp (UTC)"), csvEscape(report.generatedAt)].join(","));
  lines.push("");

  // Summary block
  lines.push([csvEscape("Summary Metric"), csvEscape("Value")].join(","));
  lines.push([csvEscape("Total Detected"), csvEscape(report.summary.total_detected)].join(","));
  lines.push([csvEscape("Good Cashews"), csvEscape(report.summary.good_count)].join(","));
  lines.push([csvEscape("Undefined Cashews"), csvEscape(report.summary.undefined_count)].join(","));
  lines.push([csvEscape("Rejected Cashews"), csvEscape(report.summary.rejected_count)].join(","));
  lines.push([csvEscape("Good Weight (kg)"), csvEscape(kg(report.summary.good_weight_kg))].join(","));
  lines.push([csvEscape("Undefined Weight (kg)"), csvEscape(kg(report.summary.undefined_weight_kg))].join(","));
  lines.push([csvEscape("Rejected Weight (kg)"), csvEscape(kg(report.summary.rejected_weight_kg))].join(","));
  lines.push([csvEscape("Total Weight (kg)"), csvEscape(kg(report.summary.total_weight_kg))].join(","));
  lines.push([csvEscape("Running Hours"), csvEscape(report.summary.running_hours.toFixed(2))].join(","));
  lines.push([csvEscape("Downtime Hours"), csvEscape(report.summary.downtime_hours.toFixed(2))].join(","));
  lines.push([csvEscape("Idle Hours"), csvEscape(report.summary.idle_hours.toFixed(2))].join(","));
  lines.push("");

  if (report.reportType === "grade") {
    lines.push(
      [
        "Grade Code",
        "Grade Name",
        "Category",
        "Detected Count",
        "Share (%)",
      ]
        .map(csvEscape)
        .join(",")
    );
    for (const g of report.gradeBreakdown) {
      lines.push(
        [g.code, g.name, g.category, g.count, g.percentage.toFixed(2)]
          .map(csvEscape)
          .join(",")
      );
    }
  } else if (report.reportType === "machine") {
    lines.push(
      [
        "Machine Name",
        "Machine ID",
        "Factory",
        "Online Status",
        "Operating Status",
        "Running Hours",
        "Downtime Hours",
        "Total Detected",
        "Good Count",
        "Undefined Count",
        "Rejected Count",
        "Good Weight (kg)",
        "Undefined Weight (kg)",
        "Rejected Weight (kg)",
        "Total Weight (kg)",
      ]
        .map(csvEscape)
        .join(",")
    );
    for (const m of report.machineBreakdown) {
      lines.push(
        [
          m.name,
          m.machine_id,
          m.factory_name ?? "-",
          m.online_status,
          m.operating_status,
          m.running_hours.toFixed(2),
          m.downtime_hours.toFixed(2),
          m.total_detected,
          m.good_count,
          m.undefined_count,
          m.rejected_count,
          kg(m.good_weight_kg),
          kg(m.undefined_weight_kg),
          kg(m.rejected_weight_kg),
          kg(m.total_weight_kg),
        ]
          .map(csvEscape)
          .join(",")
      );
    }
  } else {
    lines.push(
      [
        "Period Bucket (UTC)",
        "Total Detected",
        "Good Cashews",
        "Undefined Cashews",
        "Rejected Cashews",
        "Good Weight (kg)",
        "Undefined Weight (kg)",
        "Rejected Weight (kg)",
        "Total Weight (kg)",
        "Running Hours",
        "Downtime Hours",
        ...gradeCodes,
      ]
        .map(csvEscape)
        .join(",")
    );
    for (const row of report.timeSeries) {
      lines.push(
        [
          row.label,
          row.total_detected,
          row.good_count,
          row.undefined_count,
          row.rejected_count,
          kg(row.good_weight_kg),
          kg(row.undefined_weight_kg),
          kg(row.rejected_weight_kg),
          kg(row.total_weight_kg),
          row.running_hours.toFixed(2),
          row.downtime_hours.toFixed(2),
          ...gradeCodes.map((c) => row.grade_counts[c] ?? 0),
        ]
          .map(csvEscape)
          .join(",")
      );
    }
  }

  return Buffer.from(lines.join("\r\n"), "utf8");
}

export async function buildExcelReport(report: ReportPayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NeuraControl — NeuraGlobal";
  workbook.created = new Date(report.generatedAt);

  const title = getReportTitle(report.reportType);
  const gradeCodes = report.gradeBreakdown.map((g) => g.code);

  const summarySheet = workbook.addWorksheet("Summary & Time Series");
  summarySheet.addRow(["NeuraControl — NeuraGlobal Industrial Production Report"]);
  summarySheet.getRow(1).font = { bold: true, size: 14, color: { argb: "FF0F172A" } };
  summarySheet.addRow(["Report Type", title]);
  summarySheet.addRow(["Machine Name", report.machineName]);
  summarySheet.addRow(["Reporting Period", report.reportingPeriod]);
  summarySheet.addRow(["Generated Timestamp (UTC)", report.generatedAt]);
  summarySheet.addRow([]);

  summarySheet.addRow([
    "Total Detected",
    "Good Cashews",
    "Undefined Cashews",
    "Rejected Cashews",
    "Good Weight (kg)",
    "Undefined Weight (kg)",
    "Rejected Weight (kg)",
    "Total Weight (kg)",
    "Running Hours",
    "Downtime Hours",
  ]);
  const kpiHeader = summarySheet.getRow(7);
  kpiHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
  kpiHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };

  summarySheet.addRow([
    report.summary.total_detected,
    report.summary.good_count,
    report.summary.undefined_count,
    report.summary.rejected_count,
    (report.summary.good_weight_kg === null ? "N/A" : Number(report.summary.good_weight_kg.toFixed(3))),
    (report.summary.undefined_weight_kg === null ? "N/A" : Number(report.summary.undefined_weight_kg.toFixed(3))),
    (report.summary.rejected_weight_kg === null ? "N/A" : Number(report.summary.rejected_weight_kg.toFixed(3))),
    (report.summary.total_weight_kg === null ? "N/A" : Number(report.summary.total_weight_kg.toFixed(3))),
    Number(report.summary.running_hours.toFixed(2)),
    Number(report.summary.downtime_hours.toFixed(2)),
  ]);
  summarySheet.addRow([]);

  const tsHeaders = [
    "Period Bucket (UTC)",
    "Total Detected",
    "Good",
    "Undefined",
    "Rejected",
    "Good Weight (kg)",
    "Undefined Weight (kg)",
    "Rejected Weight (kg)",
    "Total Weight (kg)",
    "Running Hours",
    "Downtime Hours",
    ...gradeCodes,
  ];
  const tsHeaderRow = summarySheet.addRow(tsHeaders);
  tsHeaderRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  tsHeaderRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };

  for (const row of report.timeSeries) {
    summarySheet.addRow([
      row.label,
      row.total_detected,
      row.good_count,
      row.undefined_count,
      row.rejected_count,
      (row.good_weight_kg === null ? "N/A" : Number(row.good_weight_kg.toFixed(3))),
      (row.undefined_weight_kg === null ? "N/A" : Number(row.undefined_weight_kg.toFixed(3))),
      (row.rejected_weight_kg === null ? "N/A" : Number(row.rejected_weight_kg.toFixed(3))),
      (row.total_weight_kg === null ? "N/A" : Number(row.total_weight_kg.toFixed(3))),
      Number(row.running_hours.toFixed(2)),
      Number(row.downtime_hours.toFixed(2)),
      ...gradeCodes.map((c) => row.grade_counts[c] ?? 0),
    ]);
  }

  summarySheet.columns.forEach((col) => {
    col.width = 18;
  });

  // Grade Breakdown Sheet
  const gradeSheet = workbook.addWorksheet("Grade Breakdown");
  gradeSheet.addRow(["Machine Name", report.machineName]);
  gradeSheet.addRow(["Reporting Period", report.reportingPeriod]);
  gradeSheet.addRow(["Generated Timestamp (UTC)", report.generatedAt]);
  gradeSheet.addRow([]);
  const gHeader = gradeSheet.addRow(["Grade Code", "Grade Name", "Category", "Count", "Share (%)"]);
  gHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
  gHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  for (const g of report.gradeBreakdown) {
    gradeSheet.addRow([g.code, g.name, g.category, g.count, Number(g.percentage.toFixed(2))]);
  }
  gradeSheet.columns.forEach((col) => {
    col.width = 22;
  });

  // Machine Breakdown Sheet
  const machineSheet = workbook.addWorksheet("Machine Breakdown");
  machineSheet.addRow(["Reporting Period", report.reportingPeriod]);
  machineSheet.addRow(["Generated Timestamp (UTC)", report.generatedAt]);
  machineSheet.addRow([]);
  const mHeader = machineSheet.addRow([
    "Machine Name",
    "Machine ID",
    "Factory",
    "Online Status",
    "Operating Status",
    "Running Hours",
    "Downtime Hours",
    "Total Detected",
    "Good",
    "Undefined",
    "Rejected",
    "Total Weight (kg)",
  ]);
  mHeader.font = { bold: true, color: { argb: "FFFFFFFF" } };
  mHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D4ED8" } };
  for (const m of report.machineBreakdown) {
    machineSheet.addRow([
      m.name,
      m.machine_id,
      m.factory_name ?? "-",
      m.online_status,
      m.operating_status,
      Number(m.running_hours.toFixed(2)),
      Number(m.downtime_hours.toFixed(2)),
      m.total_detected,
      m.good_count,
      m.undefined_count,
      m.rejected_count,
      (m.total_weight_kg === null ? "N/A" : Number(m.total_weight_kg.toFixed(3))),
    ]);
  }
  machineSheet.columns.forEach((col) => {
    col.width = 18;
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildPdfReport(report: ReportPayload): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const title = getReportTitle(report.reportType);

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text("NeuraControl — Production Analytics Report", 40, 40);

  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`NeuraGlobal | Intelligent Monitoring. Complete Machine Visibility.`, 40, 56);

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Report Type: ${title}`, 40, 80);
  doc.text(`Machine Name: ${report.machineName}`, 40, 95);
  doc.text(`Reporting Period: ${report.reportingPeriod}`, 40, 110);
  doc.text(`Generated Timestamp (UTC): ${report.generatedAt}`, 40, 125);

  autoTable(doc, {
    startY: 142,
    head: [
      [
        "Total Detected",
        "Good",
        "Undefined",
        "Rejected",
        "Good Wt (kg)",
        "Undef Wt (kg)",
        "Rej Wt (kg)",
        "Total Wt (kg)",
        "Running Hrs",
        "Downtime Hrs",
      ],
    ],
    body: [
      [
        report.summary.total_detected.toLocaleString(),
        report.summary.good_count.toLocaleString(),
        report.summary.undefined_count.toLocaleString(),
        report.summary.rejected_count.toLocaleString(),
        kg(report.summary.good_weight_kg),
        kg(report.summary.undefined_weight_kg),
        kg(report.summary.rejected_weight_kg),
        kg(report.summary.total_weight_kg),
        report.summary.running_hours.toFixed(2),
        report.summary.downtime_hours.toFixed(2),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
  });

  const afterSummaryY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 210;

  if (report.reportType === "grade") {
    autoTable(doc, {
      startY: afterSummaryY + 18,
      head: [["Grade Code", "Grade Name", "Category", "Count", "Share (%)"]],
      body: report.gradeBreakdown.map((g) => [
        g.code,
        g.name,
        g.category,
        g.count.toLocaleString(),
        `${g.percentage.toFixed(2)}%`,
      ]),
      theme: "striped",
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
    });
  } else if (report.reportType === "machine") {
    autoTable(doc, {
      startY: afterSummaryY + 18,
      head: [
        [
          "Machine Name",
          "Machine ID",
          "Factory",
          "Status",
          "Running Hrs",
          "Downtime Hrs",
          "Total Detected",
          "Good",
          "Rejected",
          "Total Wt (kg)",
        ],
      ],
      body: report.machineBreakdown.map((m) => [
        m.name,
        m.machine_id,
        m.factory_name ?? "-",
        `${m.online_status} / ${m.operating_status}`,
        m.running_hours.toFixed(2),
        m.downtime_hours.toFixed(2),
        m.total_detected.toLocaleString(),
        m.good_count.toLocaleString(),
        m.rejected_count.toLocaleString(),
        kg(m.total_weight_kg),
      ]),
      theme: "striped",
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
    });
  } else {
    autoTable(doc, {
      startY: afterSummaryY + 18,
      head: [
        [
          "Period (UTC)",
          "Detected",
          "Good",
          "Undefined",
          "Rejected",
          "Good Wt (kg)",
          "Undef Wt (kg)",
          "Rej Wt (kg)",
          "Total Wt (kg)",
          "Run Hrs",
        ],
      ],
      body: report.timeSeries.map((r) => [
        r.label,
        r.total_detected.toLocaleString(),
        r.good_count.toLocaleString(),
        r.undefined_count.toLocaleString(),
        r.rejected_count.toLocaleString(),
        kg(r.good_weight_kg),
        kg(r.undefined_weight_kg),
        kg(r.rejected_weight_kg),
        kg(r.total_weight_kg),
        r.running_hours.toFixed(2),
      ]),
      theme: "striped",
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
    });
  }

  const arrayBuffer = doc.output("arraybuffer");
  return Buffer.from(arrayBuffer);
}
