import { NextRequest, NextResponse } from "next/server";
import { getDashboardData } from "@/lib/db/repository";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = await getDashboardData({
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      includeSample: sp.get("includeSample") === "true",
    });
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load dashboard";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
