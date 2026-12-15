import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import "react-native-reanimated";
import { env } from "@/config/env";
import { initializeDatabase } from "@/lib/database";
import { useColorScheme } from "@/components/useColorScheme";
import { AppAlertProvider, useAppAlert } from "@/components/alert-dialog/AppAlertProvider";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PreferencesProvider } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";
import { runAutomaticWorkspaceSync } from "@/lib/automatic-sync";
import { WorkspaceBindingConflictError } from "@/lib/sync-inbox";

export { ErrorBoundary } from "expo-router";
// The root index is always available and acts as the deep-link fallback while Clerk initializes.
export const unstable_settings = { anchor: "index" };
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;
  if (!env.clerkPublishableKey) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 28, backgroundColor: "#F4F7FA" }}>
        <Text style={{ color: "#173B5E", fontWeight: "800", textAlign: "center" }}>
          Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY. Configure apps/mobile/.env and restart Expo.
        </Text>
      </View>
    );
  }

  return (
    <ClerkProvider publishableKey={env.clerkPublishableKey} tokenCache={tokenCache}>
      <SQLiteProvider databaseName="truck-desk.db" onInit={initializeDatabase}>
        <AuthProvider>
          <PreferencesProvider>
            <AppAlertProvider>
              <RootLayoutNav />
            </AppAlertProvider>
          </PreferencesProvider>
        </AuthProvider>
      </SQLiteProvider>
    </ClerkProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const {
    session,
    isSignedIn,
    isLoading,
    hasWorkspace,
    isConfigured,
    workspaceId,
    workspaceError,
    refreshWorkspace,
  } = useAuth();
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const syncRunning = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const retrySync = useRef<() => void>(() => {});
  const bindingPromptShown = useRef(false);
  const bindingPromptDismissed = useRef(false);

  useEffect(() => {
    bindingPromptShown.current = false;
    bindingPromptDismissed.current = false;
  }, [session?.user.id, workspaceId]);

  const runSync = useCallback(async (allowWorkspaceRebind = false) => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    try {
      await runAutomaticWorkspaceSync(
        database, getSupabaseClient(), session.user.id, workspaceId,
        { allowWorkspaceRebind },
      );
      retryAttempt.current = 0;
      bindingPromptDismissed.current = false;
    } catch (error) {
      if (error instanceof WorkspaceBindingConflictError) {
        if (!bindingPromptShown.current && !bindingPromptDismissed.current) {
          bindingPromptShown.current = true;
          showAlert({
            title: "Move local records to this workspace?",
            message: "This device has records linked to a different workspace or sign-in identity. If you continue, Truck Desk will keep the records on this device and upload them to your current workspace. It will preserve the old local sync mappings and will not delete records from the previous cloud workspace. Continue only if these records belong in the currently signed-in account.",
            actions: [
              {
                label: "Not now",
                style: "cancel",
                onPress: () => {
                  bindingPromptShown.current = false;
                  bindingPromptDismissed.current = true;
                },
              },
              {
                label: "Move & sync",
                style: "destructive",
                onPress: () => {
                  bindingPromptShown.current = false;
                  void runSync(true);
                },
              },
            ],
          });
        }
      } else {
        console.warn("Truck Desk automatic sync will retry:", error);
        if (AppState.currentState === "active") {
          const delay = Math.min(15_000 * (2 ** Math.min(retryAttempt.current, 5)), 5 * 60_000);
          retryAttempt.current += 1;
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            if (AppState.currentState === "active") retrySync.current();
          }, delay);
        }
      }
    } finally {
      syncRunning.current = false;
    }
  }, [database, session, workspaceId, showAlert]);

  useEffect(() => {
    retrySync.current = () => { void runSync(); };
    const initialSync = setTimeout(() => { void runSync(); }, 0);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void runSync();
    });
    return () => {
      clearTimeout(initialSync);
      if (retryTimer.current) {
        clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      subscription.remove();
    };
  }, [runSync, pathname]);

  const authLoading = !isConfigured || isLoading;
  // A signed-in user with a confirmed missing workspace can still open owner onboarding.
  const canAccessAuth = !authLoading && (!isSignedIn || (!!session && hasWorkspace === false));
  const canAccessApp = !authLoading && isSignedIn && !!session;
  const workspaceNeedsAttention = canAccessApp && pathname !== "/onboarding" && (Boolean(workspaceError) || hasWorkspace === false);

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <View style={{ flex: 1 }}>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          {workspaceNeedsAttention ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#FFF4E5", borderBottomWidth: 1, borderBottomColor: "#F0D7B5" }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: "#754719", fontSize: 12, fontWeight: "800" }}>
                  {hasWorkspace === false ? "Workspace setup required" : "Cloud connection unavailable"}
                </Text>
                <Text style={{ color: "#805A35", fontSize: 10, lineHeight: 15, marginTop: 2 }}>
                  {hasWorkspace === false
                    ? "You can use your device records now. Set up a workspace to enable cloud features."
                    : "Your Truck Desk session is active. Device records remain available; cloud features will retry when the connection is restored."}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (hasWorkspace === false) router.push("/onboarding");
                  else void refreshWorkspace();
                }}
                style={{ minHeight: 38, justifyContent: "center", paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#754719" }}
              >
                <Text style={{ color: "#FFFFFF", fontSize: 10, fontWeight: "800" }}>
                  {hasWorkspace === false ? "Set up" : "Retry"}
                </Text>
              </Pressable>
            </View>
          ) : null}
          <Stack>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Protected guard={authLoading}>
              <Stack.Screen name="loading" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={canAccessAuth}>
              <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            </Stack.Protected>
            <Stack.Protected guard={canAccessApp}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="truck-profile" options={{ headerShown: false }} />
              <Stack.Screen name="trip-create" options={{ headerShown: false }} />
              <Stack.Screen name="trip-details" options={{ headerShown: false }} />
              <Stack.Screen name="modal" options={{ presentation: "modal" }} />
            </Stack.Protected>
          </Stack>
        </View>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
