import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { auth } from "@clerk/nextjs/server";
import type { Database } from "@truck-desk/domain";
import { env } from "@/lib/env";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase/function-error";

/** Server client authenticated by Clerk; missing profiles are provisioned with the Clerk user ID. */
export async function createClient() {
  if (!env.supabaseUrl || !env.supabasePublishableKey) {
    throw new Error("Configure Supabase URL and publishable key in apps/web/.env.");
  }

  const { userId, getToken } = await auth();
  const supabase = createSupabaseClient<Database>(
    env.supabaseUrl,
    env.supabasePublishableKey,
    { accessToken: async () => getToken() },
  );

  if (userId) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, email")
      .eq("id", userId)
      .maybeSingle();

    if (profileError) {
      throw new Error("Could not check your Truck Desk profile: " + profileError.message);
    }

    if (!profile?.email) {
      const { data, error } = await supabase.functions.invoke("sync-clerk-user");
      if (error) {
        throw new Error(
          await getSupabaseFunctionErrorMessage(
            error,
            "Could not provision your Clerk identity in Truck Desk. Please try again.",
          ),
        );
      }
      if (data?.userId !== userId) {
        throw new Error("Truck Desk returned an unexpected user identity.");
      }
    }
  }

  return supabase;
}
