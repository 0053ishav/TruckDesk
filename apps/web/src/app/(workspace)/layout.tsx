/* eslint-disable @typescript-eslint/no-explicit-any */
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/layout/workspace-shell";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userId } = await auth();
  if (!userId) redirect("/login?redirect_url=%2Fdashboard");

  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
  } catch (cause) {
    const message =
      cause instanceof Error
        ? cause.message
        : "Could not verify your Truck Desk identity. Please try again.";
    redirect("/auth-error?message=" + encodeURIComponent(message));
  }

  const db = supabase as any;
  const { data: membership, error } = await db
    .from("workspace_members")
    .select("workspace_id,role")
    .eq("user_id", userId)
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (error) throw new Error("Workspace access could not be verified.");
  if (!membership) redirect("/onboarding");

  const [{ data: workspace }, { data: profile }, { count }, { data: vehicles }] =
    await Promise.all([
      db.from("workspaces").select("name").eq("id", membership.workspace_id).maybeSingle(),
      db.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
      db.from("reminders").select("id", { count: "exact", head: true })
        .eq("workspace_id", membership.workspace_id).eq("status", "upcoming")
        .gte("due_date", new Date().toISOString().slice(0, 10)),
      db.from("vehicles").select("id,registration_number_display,nickname")
        .eq("workspace_id", membership.workspace_id).is("archived_at", null)
        .order("registration_number_display"),
    ]);

  const trucks = (vehicles ?? []).map((vehicle: any) => ({
    id: String(vehicle.id),
    registration: String(vehicle.registration_number_display),
    nickname: vehicle.nickname ? String(vehicle.nickname) : null,
  }));

  return (
    <WorkspaceShell
      workspaceName={workspace?.name || "Owner workspace"}
      profileName={profile?.display_name || "Owner"}
      reminderCount={count || 0}
      trucks={trucks}
    >
      {children}
    </WorkspaceShell>
  );
}
