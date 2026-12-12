import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm } from "./settings-form";
import { SUPPORTED_CURRENCIES, type CurrencyCode, type ThemePreference } from "@truck-desk/domain";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { userId } = await auth();
  if (!userId) redirect("/login?redirect_url=%2Fsettings");
  const supabase = await createClient();
  const [{ data: profile }, { data: membership }] = await Promise.all([
    supabase.from("profiles").select("theme_preference, display_currency").eq("id", userId).maybeSingle(),
    supabase.from("workspace_members").select("workspace_id").eq("user_id", userId).eq("role", "owner").limit(1).maybeSingle(),
  ]);
  if (!membership) redirect("/onboarding");
  const { data: workspace } = await supabase.from("workspaces").select("business_currency").eq("id", membership.workspace_id).maybeSingle();
  const theme = (["light", "dark", "system"].includes(profile?.theme_preference ?? "") ? profile?.theme_preference : "system") as ThemePreference;
  const displayCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(profile?.display_currency ?? "") ? profile!.display_currency as CurrencyCode : "INR";
  const businessCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(workspace?.business_currency ?? "") ? workspace!.business_currency as CurrencyCode : "INR";

  return <main className="min-h-screen bg-[var(--td-page)] px-4 py-8 text-[var(--td-text)] sm:px-6">
    <div className="mx-auto max-w-3xl">
      <a href="/dashboard" className="text-sm font-bold text-[#47719a] hover:underline">← Back to overview</a>
      <header className="mt-6 mb-7"><p className="text-[10px] font-black tracking-[.18em] text-[var(--td-muted)]">WORKSPACE CONTROL</p><h1 className="mt-2 text-3xl font-black tracking-tight">Settings</h1><p className="mt-2 text-sm text-[var(--td-muted)]">Manage appearance and currency preferences across Truck Desk.</p></header>
      <SettingsForm initialTheme={theme} initialDisplayCurrency={displayCurrency} initialBusinessCurrency={businessCurrency} />
    </div>
  </main>;
}
