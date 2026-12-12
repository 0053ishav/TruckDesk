"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@clerk/nextjs/server";
import { SUPPORTED_CURRENCIES, type CurrencyCode, type ThemePreference } from "@truck-desk/domain";
import { createClient } from "@/lib/supabase/server";

export async function savePreferences(input: {
  theme: string;
  displayCurrency: string;
  businessCurrency: string;
}) {
  const { userId } = await auth();
  if (!userId) return { ok: false, error: "Your session has expired. Sign in again." };
  if (!["light", "dark", "system"].includes(input.theme)) return { ok: false, error: "Choose a valid theme." };
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(input.displayCurrency) ||
      !(SUPPORTED_CURRENCIES as readonly string[]).includes(input.businessCurrency)) {
    return { ok: false, error: "Choose a supported currency." };
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase.from("profiles").update({
    theme_preference: input.theme as ThemePreference,
    display_currency: input.displayCurrency as CurrencyCode,
    updated_at: new Date().toISOString(),
  }).eq("id", userId);
  if (profileError) return { ok: false, error: "Could not save personal preferences." };

  const { data: membership, error: membershipError } = await supabase.from("workspace_members")
    .select("workspace_id, role").eq("user_id", userId).eq("role", "owner").limit(1).maybeSingle();
  if (membershipError || !membership) return { ok: false, error: "Owner workspace not found." };
  const { error: workspaceError } = await supabase.from("workspaces")
    .update({ business_currency: input.businessCurrency as CurrencyCode, updated_at: new Date().toISOString() })
    .eq("id", membership.workspace_id);
  if (workspaceError) return { ok: false, error: "Could not save the workspace currency." };

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function getThemePreference() {
  const { userId } = await auth();
  if (!userId) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("profiles").select("theme_preference").eq("id", userId).maybeSingle();
  if (error) return null;
  return data?.theme_preference === "light" || data?.theme_preference === "dark" || data?.theme_preference === "system"
    ? data.theme_preference as ThemePreference
    : null;
}
