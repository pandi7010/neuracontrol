import { NextRequest, NextResponse } from "next/server";
import { getReportData } from "@/lib/db/repository";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await getReportData({
      reportType: sp.get("reportType"),
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      machineId: sp.get("machineId"),
      includeSample: sp.get("includeSample") === "true",
    });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
