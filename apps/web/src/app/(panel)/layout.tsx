import { redirect } from "next/navigation";
import { PanelShell } from "@/components/panel-shell";
import { checkSetupComplete } from "@/lib/check-setup";
import { requireSessionOrRedirect } from "@/lib/require-session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const complete = await checkSetupComplete();
  if (!complete) redirect("/setup");

  await requireSessionOrRedirect();

  return (
    <div className="h-svh overflow-hidden">
      <PanelShell>{children}</PanelShell>
    </div>
  );
}
