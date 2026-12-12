import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@truck-desk/domain";
import { env } from "@/lib/env";
type GetToken = () => Promise<string | null>;
/** Browser Supabase client authenticated with the active Clerk session. */
export function createClient(getToken: GetToken) {
  if (!env.supabaseUrl || !env.supabasePublishableKey) throw new Error("Configure Supabase URL and publishable key in apps/web/.env.");
  return createSupabaseClient<Database>(env.supabaseUrl, env.supabasePublishableKey, { accessToken: getToken });
}
