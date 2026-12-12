import { NextRequest, NextResponse } from "next/server";
import { getReportData } from "@/lib/db/repository";
import {
  buildCsvReport,
  buildExcelReport,
  buildPdfReport,
} from "@/lib/export-reports";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const format = (sp.get("format") || "csv").toLowerCase();

    const report = await getReportData({
      reportType: sp.get("reportType"),
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      machineId: sp.get("machineId"),
      includeSample: sp.get("includeSample") === "true",
    });

    const safeSlug = report.machineName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const stamp = report.generatedAt.slice(0, 10);
    const baseFilename = `neuracontrol-${report.reportType}-${safeSlug || "all"}-${stamp}`;

    if (format === "xlsx" || format === "excel") {
      const buf = await buildExcelReport(report);
      return new Response(new Uint8Array(buf), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${baseFilename}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "pdf") {
      const buf = buildPdfReport(report);
      return new Response(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${baseFilename}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const csvBuf = buildCsvReport(report);
    return new Response(new Uint8Array(csvBuf), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${baseFilename}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
