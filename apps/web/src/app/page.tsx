import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "@/components/sign-out-button";

export const dynamic = "force-dynamic";

export default async function Home() {
  const supabase = await createClient();
  const { data: { claims }, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError || !claims?.sub) redirect("/login");

  const { data: membership, error: membershipError } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f7fa] px-6 text-[#142b40]">
        <section className="max-w-lg rounded-2xl border border-[#e1e8ef] bg-white p-8">
          <h1 className="text-xl font-extrabold">We could not load your workspace.</h1>
          <p className="mt-3 text-sm leading-6 text-[#68798a]">Your session is active, but workspace access could not be checked. Try refreshing. If the problem continues, contact support.</p>
        </section>
      </main>
    );
  }

  if (!membership) redirect("/onboarding");

  const [{ data: profile }, { count: vehicleCount, error: vehicleError }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", claims.sub).maybeSingle(),
    supabase.from("vehicles").select("id", { count: "exact", head: true })
      .eq("workspace_id", membership.workspace_id).is("archived_at", null),
  ]);

  return (
    <main className="min-h-screen bg-[#f4f7fa] px-5 py-12 text-[#142b40]">
      <div className="mx-auto max-w-4xl">
        <header className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-black tracking-[.2em] text-[#52718e]">TRUCK DESK</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Welcome{profile?.display_name ? `, ${profile.display_name}` : ""}.</h1>
          </div>
          <SignOutButton />
        </header>
        <section className="mt-9 rounded-2xl border border-[#e1e8ef] bg-white p-7">
          <p className="text-sm font-extrabold text-[#173b5e]">Your owner account is active.</p>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#68798a]">Your workspace is ready. Start by adding your truck and driver details. Trip records currently remain on the Android device and are not synced to this web portal yet.</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a href="/vehicles" className="inline-flex min-h-11 items-center rounded-xl bg-[#244c75] px-5 text-sm font-bold text-white hover:bg-[#1c3d60]">Manage vehicles & drivers</a>
            <a href="/vehicles" className="inline-flex min-h-11 items-center rounded-xl border border-[#cbd8e5] px-5 text-sm font-bold text-[#315f91] hover:bg-[#f7f9fc]">Open vehicle register →</a>
          </div>
          <div className="mt-7 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-[#f7f9fc] p-4">
              <p className="text-xs font-semibold text-[#718096]">Active vehicles</p>
              <p className="mt-2 text-2xl font-extrabold">{vehicleError ? "—" : vehicleCount ?? 0}</p>
            </div>
            <div className="rounded-xl bg-[#f7f9fc] p-4">
              <p className="text-xs font-semibold text-[#718096]">Workspace access</p>
              <p className="mt-2 text-sm font-extrabold text-[#23734f]">Verified owner membership</p>
            </div>
          </div>
          {vehicleError ? <p className="mt-3 text-xs text-[#9b493e]">Vehicle count is temporarily unavailable.</p> : null}
        </section>
        <p className="mt-6 text-xs text-[#8794a2]">Owner access · Private records are protected by Supabase Row Level Security.</p>
      </div>
    </main>
  );
}
