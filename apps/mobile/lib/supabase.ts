import "react-native-url-polyfill/auto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@truck-desk/domain";
import { env } from "@/config/env";
type TokenProvider = () => Promise<string | null>;
let client: SupabaseClient<Database> | undefined;
let tokenProvider: TokenProvider = async () => null;
/** Clerk owns sessions; Supabase receives the current Clerk JWT on each request. */
export function setSupabaseAccessTokenProvider(provider: TokenProvider | null) {
  tokenProvider = provider ?? (async () => null);
}
export function isSupabaseConfigured() {
  return Boolean(env.supabaseUrl && env.supabasePublishableKey);
}
export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) return client;
  if (!env.supabaseUrl || !env.supabasePublishableKey) throw new Error("Configure Supabase URL and publishable key in apps/mobile/.env.");
  client = createClient<Database>(env.supabaseUrl, env.supabasePublishableKey, {
    accessToken: async () => tokenProvider(),
  });
  return client;
}
