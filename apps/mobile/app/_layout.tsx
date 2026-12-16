import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SQLite from "expo-sqlite";
import { SQLiteProvider, useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";
import { ActivityIndicator, AppState, Pressable, Text, View } from "react-native";
import "react-native-reanimated";
import { env } from "@/config/env";
import { initializeDatabase } from "@/lib/database";
import { getAccountDatabaseName } from "@/lib/account-database";
import { useColorScheme } from "@/components/useColorScheme";
import { AppAlertProvider } from "@/components/alert-dialog/AppAlertProvider";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PreferencesProvider } from "@/lib/preferences";
import { getSupabaseClient } from "@/lib/supabase";
import { runAutomaticWorkspaceSync } from "@/lib/automatic-sync";
import { configureBackgroundSync, clearBackgroundSync } from "@/lib/background-sync";
import "@/lib/background-sync";
import { WorkspaceBindingConflictError } from "@/lib/sync-inbox";

export { ErrorBoundary } from "expo-router";
// The root index is always available and acts as the deep-link fallback while Clerk initializes.
export const unstable_settings = { anchor: "index" };
SplashScreen.preventAutoHideAsync();

type DatabaseSelection = {
  identity: string;
  databaseName: string;
  legacyDataNeedsRecovery: boolean;
};

/**
 * The old app used one installation-wide database. Reuse it only when its
 * recorded Clerk owner matches the current account. Otherwise leave it
 * untouched as a quarantined legacy database and open a fresh account DB.
 */
async function selectAccountDatabase(userId: string | null, identity: string): Promise<DatabaseSelection> {
  const scopedName = getAccountDatabaseName(
    userId,
    env.appVariant,
    env.supabaseUrl,
    env.clerkPublishableKey,
  );
  if (!userId) {
    return { identity, databaseName: scopedName, legacyDataNeedsRecovery: false };
  }

  let legacy: SQLite.SQLiteDatabase | null = null;
  try {
    legacy = await SQLite.openDatabaseAsync("truck-desk.db");
    const state = await legacy.getFirstAsync<{ user_id: string }>(
      "SELECT user_id FROM cloud_backup_state WHERE id = 1",
    ).catch(() => null);

    if (state?.user_id === userId) {
      return { identity, databaseName: "truck-desk.db", legacyDataNeedsRecovery: false };
    }

    const tables = await legacy.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (" +
      "'trucks','drivers','truck_driver_assignments','trips','trip_collections'," +
      "'trip_expenses','driver_settlements','driver_settlement_payments')",
    );
    let legacyRows = 0;
    for (const { name } of tables) {
      const row = await legacy.getFirstAsync<{ count: number }>(`SELECT COUNT(*) AS count FROM ${name}`);
      legacyRows += row?.count ?? 0;
    }
    return {
      identity,
      databaseName: scopedName,
      legacyDataNeedsRecovery: legacyRows > 0,
    };
  } catch {
    // If ownership cannot be proven, fail closed: never attach the legacy DB
    // to a new account. Keep the old file intact for a later recovery flow.
    return { identity, databaseName: scopedName, legacyDataNeedsRecovery: true };
  } finally {
    await legacy?.closeAsync().catch(() => {});
  }
}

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
      <AuthProvider>
        <AccountDatabaseGate>
          <PreferencesProvider>
            <AppAlertProvider>
              <RootLayoutNav />
            </AppAlertProvider>
          </PreferencesProvider>
        </AccountDatabaseGate>
      </AuthProvider>
    </ClerkProvider>
  );
}

function AccountDatabaseGate({ children }: PropsWithChildren) {
  const { session, isLoading } = useAuth();
  const identity = isLoading ? "auth-loading" : session?.user.id ?? "signed-out";
  const [selection, setSelection] = useState<DatabaseSelection | null>(null);

  useEffect(() => {
    let active = true;
    setSelection(null);
    if (isLoading) return () => { active = false; };

    void selectAccountDatabase(session?.user.id ?? null, identity).then((next) => {
      if (active) setSelection(next);
    });
    return () => { active = false; };
  }, [identity, isLoading, session?.user.id]);

  // Do not render the previous account's screens/database during an account switch.
  if (!selection || selection.identity !== identity) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F4F7FA" }}>
        <ActivityIndicator color="#173B5E" />
      </View>
    );
  }

  return (
    <SQLiteProvider
      key={selection.databaseName}
      databaseName={selection.databaseName}
      onInit={initializeDatabase}
    >
      <DatabaseWarnings legacyDataNeedsRecovery={selection.legacyDataNeedsRecovery}>
        {children}
      </DatabaseWarnings>
    </SQLiteProvider>
  );
}

function DatabaseWarnings({ children, legacyDataNeedsRecovery }: PropsWithChildren<{ legacyDataNeedsRecovery: boolean }>) {
  // The warning is passed through context-free composition by rendering it
  // above navigation; account data remains isolated in its own SQLite file.
  return (
    <View style={{ flex: 1 }}>
      {legacyDataNeedsRecovery ? (
        <View style={{ paddingHorizontal: 14, paddingVertical: 9, backgroundColor: "#FFF4E5", borderBottomWidth: 1, borderBottomColor: "#F0D7B5" }}>
          <Text style={{ color: "#754719", fontSize: 11, lineHeight: 16, fontWeight: "700" }}>
            Older local records are safely isolated. Their account ownership must be verified before they can be restored or synced.
          </Text>
        </View>
      ) : null}
      {children}
    </View>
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
  const syncRunning = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const retrySync = useRef<() => void>(() => {});
  const [syncIssue, setSyncIssue] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;

    if (!session || hasWorkspace === false) {
      void clearBackgroundSync().catch((error) => {
        console.warn("Could not clear Truck Desk background sync registration:", error);
      });
      return;
    }

    if (session && hasWorkspace === true && workspaceId) {
      void configureBackgroundSync({
        userId: session.user.id,
        workspaceId,
      }).catch((error) => {
        // Foreground sync remains available if the OS restricts background work.
        console.warn("Could not register Truck Desk background sync:", error);
      });
    }
  }, [hasWorkspace, isLoading, session?.user.id, workspaceId]);

  const runSync = useCallback(async () => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    try {
      const result = await runAutomaticWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId);
      if (result.pendingUploads > 0) {
        setSyncIssue(`${result.pendingUploads} local change(s) are waiting to sync. Truck Desk will retry automatically.`);
        if (AppState.currentState === "active") {
          const delay = Math.min(15_000 * (2 ** Math.min(retryAttempt.current, 5)), 5 * 60_000);
          retryAttempt.current += 1;
          retryTimer.current = setTimeout(() => {
            retryTimer.current = null;
            if (AppState.currentState === "active") retrySync.current();
          }, delay);
        }
      } else {
        retryAttempt.current = 0;
        setSyncIssue(null);
      }
    } catch (error) {
      if (error instanceof WorkspaceBindingConflictError) {
        // A workspace mismatch is an ownership boundary, not a prompt to move
        // pending financial records. Leave local data untouched and pause sync.
        setSyncIssue("Cloud sync is paused because this account's local records are linked to another workspace. No records were moved.");
      } else {
        console.warn("Truck Desk automatic sync will retry:", error);
        setSyncIssue("Cloud sync is temporarily unavailable. Your local records remain available and sync will retry.");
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
          {syncIssue ? (
            <View style={{ paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#FFF4E5", borderBottomWidth: 1, borderBottomColor: "#F0D7B5" }}>
              <Text style={{ color: "#754719", fontSize: 10, lineHeight: 15 }}>{syncIssue}</Text>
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
