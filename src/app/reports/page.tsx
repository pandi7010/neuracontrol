import { Suspense } from "react";
import { ReportsView } from "@/components/reports-view";

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<{ machineId?: string }>;
}) {
  const sp = await searchParams;
  return <ReportsView initialMachineId={sp.machineId || "all"} />;
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ machineId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-xs text-slate-500">
          Loading production reports...
        </div>
      }
    >
      <ReportsContent searchParams={searchParams} />
    </Suspense>
  );
}
