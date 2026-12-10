import "react-native-url-polyfill/auto";
import * as SecureStore from "expo-secure-store";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@truck-desk/domain";

const CHUNK_SIZE = 1800;
const PREFIX = "truckdesk.supabase.auth";

const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const storageKey = PREFIX + "." + key;
    const countText = await SecureStore.getItemAsync(storageKey + ".count");
    if (!countText) return null;
    const count = Number(countText);
    if (!Number.isSafeInteger(count) || count < 1 || count > 32) return null;
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(storageKey + "." + i)),
    );
    return chunks.some((chunk) => chunk === null) ? null : chunks.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    const storageKey = PREFIX + "." + key;
    const oldCount = Number((await SecureStore.getItemAsync(storageKey + ".count")) ?? "0");
    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push("");
    if (chunks.length > 32) throw new Error("Supabase session is too large for secure device storage.");
    await Promise.all(chunks.map((chunk, i) => SecureStore.setItemAsync(storageKey + "." + i, chunk)));
    await SecureStore.setItemAsync(storageKey + ".count", String(chunks.length));
    for (let i = chunks.length; i < oldCount; i += 1) {
      await SecureStore.deleteItemAsync(storageKey + "." + i);
    }
  },
  async removeItem(key: string): Promise<void> {
    const storageKey = PREFIX + "." + key;
    const count = Number((await SecureStore.getItemAsync(storageKey + ".count")) ?? "0");
    await SecureStore.deleteItemAsync(storageKey + ".count");
    if (Number.isSafeInteger(count) && count > 0 && count <= 32) {
      await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(storageKey + "." + i)));
    }
  },
};

let client: SupabaseClient<Database> | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

/** Lazy setup only; operational screens remain SQLite-first until cloud sync is implemented. */
export function getSupabaseClient(): SupabaseClient<Database> {
  if (client) return client;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  client = createClient<Database>(url, key, {
    auth: { flowType: "pkce", storage: secureSessionStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
  });
  return client;
}
