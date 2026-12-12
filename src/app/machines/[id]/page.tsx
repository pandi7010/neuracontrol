import { Suspense } from "react";
import { MachineDetailView } from "@/components/machine-detail-view";

async function MachineDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MachineDetailView machineId={decodeURIComponent(id)} />;
}

export default function MachineDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-16 text-center text-sm text-slate-500">
          Loading machine telemetry dashboard...
        </div>
      }
    >
      <MachineDetailContent params={params} />
    </Suspense>
  );
}
