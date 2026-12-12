import { NextResponse } from "next/server";
import { clearSampleSandbox, seedSampleSandbox } from "@/lib/db/repository";

export async function POST() {
  try {
    await seedSampleSandbox();
    return NextResponse.json({ ok: true, message: "Development sample sandbox loaded (is_sample=true)." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to seed sample sandbox";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await clearSampleSandbox();
    return NextResponse.json({ ok: true, message: "Development sample sandbox cleared." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to clear sample sandbox";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
