import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import "react-native-reanimated";
import { env } from "@/config/env";
import { initializeDatabase } from "@/lib/database";
import { useColorScheme } from "@/components/useColorScheme";
import { AppAlertProvider } from "@/components/alert-dialog/AppAlertProvider";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PreferencesProvider } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";
import { runAutomaticWorkspaceSync } from "@/lib/automatic-sync";

export { ErrorBoundary } from "expo-router";
export const unstable_settings = { anchor: "(tabs)" };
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
            <RootLayoutNav />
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
    signOut,
  } = useAuth();
  const database = useSQLiteContext();
  const syncRunning = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const retrySync = useRef<() => void>(() => {});

  const runSync = useCallback(async () => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    try {
      await runAutomaticWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId);
      retryAttempt.current = 0;
    } catch (error) {
      console.warn("Truck Desk automatic sync will retry:", error);
      if (AppState.currentState === "active") {
        const delay = Math.min(15_000 * (2 ** Math.min(retryAttempt.current, 5)), 5 * 60_000);
        retryAttempt.current += 1;
        retryTimer.current = setTimeout(() => {
          retryTimer.current = null;
          if (AppState.currentState === "active") retrySync.current();
        }, delay);
      }
    } finally {
      syncRunning.current = false;
    }
  }, [database, session, workspaceId]);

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

  const authFailed =
    isConfigured && !isLoading && isSignedIn && !session && Boolean(workspaceError);
  const authLoading =
    !isConfigured ||
    isLoading ||
    (isSignedIn && !session && !workspaceError) ||
    (!!session && hasWorkspace === null);

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <AppAlertProvider>
        <View style={{ flex: 1 }}>
          {authFailed ? (
            <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#F4F7FA" }}>
              <View style={{ width: "100%", maxWidth: 480, alignSelf: "center", padding: 24, borderRadius: 18, borderWidth: 1, borderColor: "#E1E8EF", backgroundColor: "#FFFFFF" }}>
                <Text style={{ color: "#52718E", fontSize: 10, fontWeight: "900", letterSpacing: 1.6 }}>
                  ACCOUNT VERIFICATION
                </Text>
                <Text style={{ color: "#142B40", fontSize: 25, lineHeight: 32, fontWeight: "800", marginTop: 10 }}>
                  We couldn’t verify this account.
                </Text>
                <Text accessibilityRole="alert" style={{ color: "#8F2D25", fontSize: 13, lineHeight: 20, marginTop: 12 }}>
                  {workspaceError}
                </Text>
                <Text style={{ color: "#68798A", fontSize: 12, lineHeight: 19, marginTop: 12 }}>
                  Your existing profile and workspace have not been merged or changed. If you have used Truck Desk before, sign in with that original account or contact support for an account review.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { void refreshWorkspace(); }}
                  style={{ minHeight: 48, alignItems: "center", justifyContent: "center", backgroundColor: "#173B5E", borderRadius: 10, marginTop: 20 }}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Try again</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => { void signOut(); }}
                  style={{ minHeight: 46, alignItems: "center", justifyContent: "center", marginTop: 8 }}
                >
                  <Text style={{ color: "#526579", fontWeight: "700" }}>Sign out and use another account</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Stack>
              <Stack.Protected guard={authLoading}>
                <Stack.Screen name="loading" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={isConfigured && !isLoading && !isSignedIn}>
                <Stack.Screen name="login" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={isConfigured && !isLoading && isSignedIn && !!session && hasWorkspace === false}>
                <Stack.Screen name="onboarding" options={{ headerShown: false }} />
              </Stack.Protected>
              <Stack.Protected guard={isConfigured && !isLoading && isSignedIn && !!session && hasWorkspace === true}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="truck-profile" options={{ headerShown: false }} />
                <Stack.Screen name="trip-create" options={{ headerShown: false }} />
                <Stack.Screen name="trip-details" options={{ headerShown: false }} />
                <Stack.Screen name="modal" options={{ presentation: "modal" }} />
              </Stack.Protected>
            </Stack>
          )}
        </View>
      </AppAlertProvider>
    </ThemeProvider>
  );
}
