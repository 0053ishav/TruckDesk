import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@truck-desk/domain";
import { env } from "@/lib/env";
type GetToken = () => Promise<string | null>;
/** Browser Supabase client authenticated with the active Clerk session. */
export function createClient(getToken: GetToken) {
  return createSupabaseClient<Database>(env.supabaseUrl, env.supabasePublishableKey, { accessToken: getToken });
}
