import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef } from "react";
import { AppState, Text, View } from "react-native";
import "react-native-reanimated";
import { env } from "@/config/env";
import { initializeDatabase } from "@/lib/database";
import { useColorScheme } from "@/components/useColorScheme";
import { AppAlertProvider } from "@/components/alert-dialog/AppAlertProvider";
import { AuthProvider, useAuth } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase";
import { runAutomaticWorkspaceSync } from "@/lib/automatic-sync";
export { ErrorBoundary } from "expo-router";
export const unstable_settings = { anchor: "(tabs)" };
SplashScreen.preventAutoHideAsync();
export default function RootLayout() {
  const [loaded, error] = useFonts({ SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf") });
  useEffect(() => { if (error) throw error; }, [error]);
  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
  if (!loaded) return null;
  if (!env.clerkPublishableKey) return <View style={{ flex: 1, justifyContent: "center", padding: 28, backgroundColor: "#F4F7FA" }}>
    <Text style={{ color: "#173B5E", fontWeight: "800", textAlign: "center" }}>Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Configure apps/mobile/.env and restart Expo.</Text>
  </View>;
  return <ClerkProvider publishableKey={env.clerkPublishableKey} tokenCache={tokenCache}>
    <SQLiteProvider databaseName="truck-desk.db" onInit={initializeDatabase}>
      <AuthProvider><RootLayoutNav /></AuthProvider>
    </SQLiteProvider>
  </ClerkProvider>;
}
function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const { session, isSignedIn, isLoading, hasWorkspace, isConfigured, workspaceId } = useAuth();
  const database = useSQLiteContext();
  const syncRunning = useRef(false);
  const runSync = useCallback(async () => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    try { await runAutomaticWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId); }
    catch (error) { console.warn("Truck Desk automatic sync will retry:", error); }
    finally { syncRunning.current = false; }
  }, [database, session, workspaceId]);
  useEffect(() => {
    void runSync();
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void runSync(); });
    return () => subscription.remove();
  }, [runSync, pathname]);
  const authLoading = !isConfigured || isLoading || (isSignedIn && !session) || (!!session && hasWorkspace === null);
  return <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
    <AppAlertProvider><Stack>
      <Stack.Protected guard={authLoading}><Stack.Screen name="loading" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={isConfigured && !isLoading && !isSignedIn}><Stack.Screen name="login" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={isConfigured && !isLoading && isSignedIn && !!session && hasWorkspace === false}><Stack.Screen name="onboarding" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={isConfigured && !isLoading && isSignedIn && !!session && hasWorkspace === true}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="truck-profile" options={{ headerShown: false }} />
        <Stack.Screen name="local-restore" options={{ headerShown: false }} />
        <Stack.Screen name="trip-create" options={{ headerShown: false }} />
        <Stack.Screen name="trip-details" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ presentation: "modal" }} />
      </Stack.Protected>
    </Stack></AppAlertProvider>
  </ThemeProvider>;
}
