import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from "expo-router";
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
import { WorkspaceProvider } from "@/lib/workspace";
import { getSupabaseClient } from "@/lib/supabase";
import { runWorkspaceSync } from "@/lib/workspace-sync";
import { configureBackgroundSync, clearBackgroundSync } from "@/lib/background-sync";
import { WorkspaceBindingConflictError } from "@/lib/sync-inbox";

export { ErrorBoundary } from "expo-router";
// The root index is always available and acts as the deep-link fallback while Clerk initializes.
export const unstable_settings = { anchor: "index" };
SplashScreen.preventAutoHideAsync();

const FOREGROUND_SYNC_INTERVAL_MS = 30_000;

type DatabaseSelection = {
  identity: string;
  databaseName: string;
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
    return { identity, databaseName: scopedName };
  }

  let legacy: SQLite.SQLiteDatabase | null = null;
  try {
    legacy = await SQLite.openDatabaseAsync("truck-desk.db");
    const state = await legacy.getFirstAsync<{ user_id: string }>(
      "SELECT user_id FROM cloud_backup_state WHERE id = 1",
    ).catch(() => null);

    if (state?.user_id === userId) {
      return { identity, databaseName: "truck-desk.db" };
    }

    return { identity, databaseName: scopedName };
  } catch {
    // If ownership cannot be proven, fail closed: never attach the legacy DB
    // to a new account. Keep the old file intact for a later recovery flow.
    return { identity, databaseName: scopedName };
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
        <WorkspaceProvider>
          <PreferencesProvider>
            <AppAlertProvider>
              <RootLayoutNav />
            </AppAlertProvider>
          </PreferencesProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </ClerkProvider>
  );
}

function AccountDatabaseGate({ children }: PropsWithChildren) {
  const { session, isLoading } = useAuth();
  const identity = isLoading ? "auth-loading" : session?.user.id ?? "signed-out";
  const [selection, setSelection] = useState<DatabaseSelection | null>(null);
  const [selectionError, setSelectionError] = useState<{ identity: string } | null>(null);
  const [selectionAttempt, setSelectionAttempt] = useState(0);
  const [databaseInitError, setDatabaseInitError] = useState<{ databaseName: string } | null>(null);
  const [databaseInitAttempt, setDatabaseInitAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    if (isLoading) return () => { active = false; };

    void selectAccountDatabase(session?.user.id ?? null, identity)
      .then((next) => {
        if (active) {
          setSelectionError(null);
          setSelection(next);
        }
      })
      .catch((cause: unknown) => {
        console.error("Truck Desk could not select the local account database:", cause);
        if (active) {
          setSelectionError({ identity });
        }
      });
    return () => { active = false; };
  }, [identity, isLoading, session?.user.id, selectionAttempt]);

  const selectedDatabaseName = selection?.identity === identity ? selection.databaseName : null;
  const initializeSelectedDatabase = useCallback(async (database: SQLite.SQLiteDatabase) => {
    if (!selectedDatabaseName) return;
    try {
      await initializeDatabase(database);
      setDatabaseInitError(null);
    } catch (cause) {
      console.error("Truck Desk local database initialization failed:", cause);
      setDatabaseInitError({ databaseName: selectedDatabaseName });
      // Resolve onInit so SQLiteProvider can expose its context; the gate below
      // keeps application screens hidden until the user retries successfully.
    }
  }, [selectedDatabaseName]);

  if (selectionError?.identity === identity) {
    return (
      <StartupRecoveryScreen
        title="Couldn’t prepare local storage."
        message="Truck Desk could not select the local database for this account."
        onRetry={() => {
          setSelectionError(null);
          setSelection(null);
          setSelectionAttempt((attempt) => attempt + 1);
        }}
      />
    );
  }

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
      key={`${selection.databaseName}:${databaseInitAttempt}`}
      databaseName={selection.databaseName}
      options={{ enableChangeListener: true }}
      onInit={initializeSelectedDatabase}
    >
      {databaseInitError?.databaseName === selection.databaseName ? (
        <StartupRecoveryScreen
          title="Truck Desk couldn’t prepare its local database."
          message="Your account is still signed in. Retry the local database setup; your existing data has not been intentionally deleted."
          onRetry={() => {
            setDatabaseInitError(null);
            setDatabaseInitAttempt((attempt) => attempt + 1);
          }}
        />
      ) : children}
    </SQLiteProvider>
  );
}

function StartupRecoveryScreen({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 28, backgroundColor: "#F4F7FA" }}>
      <Text style={{ color: "#173B5E", fontSize: 20, fontWeight: "800", textAlign: "center" }}>
        {title}
      </Text>
      <Text style={{ color: "#647588", fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 12 }}>
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={{ alignSelf: "center", marginTop: 22, paddingHorizontal: 22, paddingVertical: 13, borderRadius: 10, backgroundColor: "#173B5E" }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "800" }}>Try again</Text>
      </Pressable>
    </View>
  );
}

function RootLayoutNav() {
  const {
    isSignedIn,
    hasWorkspace,
    workspaceStatus,
    workspaceId,
    session,
  } = useAuth();
  const canOpenOperationalApp = isSignedIn && !!session
    && workspaceStatus === "ready" && hasWorkspace === true && !!workspaceId;

  // Clerk and workspace routing must work without opening any local database.
  // The account database is mounted only after the workspace is confirmed.
  if (canOpenOperationalApp) {
    return (
      <AccountDatabaseGate>
        <OperationalRootLayoutNav />
      </AccountDatabaseGate>
    );
  }

  return <AuthRootLayoutNav />;
}

function AuthRootLayoutNav() {
  const colorScheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <View style={{ flex: 1 }}>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          <Stack>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="loading" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            {/* Never mount operational routes from the auth navigator: they require the account SQLiteProvider. */}
            <Stack.Protected guard={false}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="truck-profile" options={{ headerShown: false }} />
              <Stack.Screen name="trip-create" options={{ headerShown: false }} />
              <Stack.Screen name="trip-details" options={{ headerShown: false }} />
              <Stack.Screen name="earnings" options={{ headerShown: false }} />
              <Stack.Screen name="modal" options={{ presentation: "modal" }} />
            </Stack.Protected>
          </Stack>
        </View>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function OperationalRootLayoutNav() {
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const {
    session,
    isSignedIn,
    isLoading,
    hasWorkspace,
    workspaceStatus,
    isConfigured,
    workspaceId,
  } = useAuth();
  const database = useSQLiteContext();
  const syncRunning = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryAttempt = useRef(0);
  const retrySync = useRef<() => void>(() => {});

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
  }, [hasWorkspace, isLoading, session, workspaceId]);

  const runSync = useCallback(async () => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    if (retryTimer.current) {
      clearTimeout(retryTimer.current);
      retryTimer.current = null;
    }
    try {
      const result = await runWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId);
      if (result.pendingUploads > 0) {
        console.warn(
          "Truck Desk automatic sync has pending uploads:",
          result.pendingUploadIssues.map((issue) => ({
            entity: issue.entityType,
            attempts: issue.attempts,
            error: issue.lastError,
          })),
        );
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
      }
    } catch (error) {
      if (error instanceof WorkspaceBindingConflictError) {
        // A workspace mismatch is an ownership boundary, not a prompt to move
        // pending financial records. Leave local data untouched and pause sync.
        console.warn("Truck Desk sync paused because the account is bound to another workspace.");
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
  }, [database, session, workspaceId]);

  useEffect(() => {
    retrySync.current = () => { void runSync(); };
    const initialSync = setTimeout(() => { void runSync(); }, 0);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void runSync();
    });
    // Keep an open screen current when another device changes cloud records.
    // SQLite change listeners then refresh the visible screen after the pull applies locally.
    const foregroundPoll = setInterval(() => {
      if (AppState.currentState === "active") void runSync();
    }, FOREGROUND_SYNC_INTERVAL_MS);
    return () => {
      clearTimeout(initialSync);
      clearInterval(foregroundPoll);
      if (retryTimer.current) {
        clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      subscription.remove();
    };
  }, [runSync, pathname]);

  const authLoading = !isConfigured || isLoading;
  const workspaceLoading = isSignedIn && workspaceStatus === "loading";
  // Keep the loading route available until both Clerk and workspace checks finish.
  const canAccessLoading = authLoading || workspaceLoading;
  // Only users with a confirmed missing workspace may enter owner onboarding.
  const canAccessAuth = !authLoading && (!isSignedIn || (!!session && workspaceStatus === "missing"));
  // Operational screens require a confirmed workspace and its resolved ID.
  const canAccessApp = !authLoading && isSignedIn && !!session
    && workspaceStatus === "ready" && hasWorkspace === true && !!workspaceId;

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <View style={{ flex: 1 }}>
          <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
          <Stack>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Protected guard={canAccessLoading}>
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
              <Stack.Screen name="earnings" options={{ headerShown: false }} />
              <Stack.Screen name="modal" options={{ presentation: "modal" }} />
            </Stack.Protected>
          </Stack>
        </View>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
