import Constants from "expo-constants";
type AppVariant = "development" | "preview" | "production";
type Extra = { appVariant?: AppVariant; clerkPublishableKey?: string; supabaseUrl?: string; supabasePublishableKey?: string };
const extra = (Constants.expoConfig?.extra ?? {}) as Extra;
function resolve(name: string, direct?: string, configured?: string) {
  const value = direct ?? configured ?? "";
  if (!value) console.warn("Missing mobile environment variable: " + name);
  return value;
}
/** Public mobile config only. Never place server secrets here. */
export const env = Object.freeze({
  appVariant: extra.appVariant ?? "development",
  clerkPublishableKey: resolve("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY, extra.clerkPublishableKey),
  supabaseUrl: resolve("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL, extra.supabaseUrl),
  supabasePublishableKey: resolve("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, extra.supabasePublishableKey),
});
