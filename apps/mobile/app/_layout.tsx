import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import 'react-native-reanimated';

import { initializeDatabase } from '@/lib/database';
import { useColorScheme } from '@/components/useColorScheme';
import { AppAlertProvider } from '@/components/alert-dialog/AppAlertProvider';
import { AuthProvider, useAuth } from '@/lib/auth';
import { getSupabaseClient } from '@/lib/supabase';
import { runAutomaticWorkspaceSync } from '@/lib/automatic-sync';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  if (!loaded) return null;

  return (
    <SQLiteProvider databaseName="truck-desk.db" onInit={initializeDatabase}>
      <AuthProvider>
        <RootLayoutNav />
      </AuthProvider>
    </SQLiteProvider>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const pathname = usePathname();
  const { session, isLoading, hasWorkspace, isConfigured, workspaceId } = useAuth();
  const database = useSQLiteContext();
  const syncRunning = useRef(false);
  const runSync = useCallback(async () => {
    if (!session || !workspaceId || syncRunning.current) return;
    syncRunning.current = true;
    try {
      await runAutomaticWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId);
    } catch (error) {
      console.warn('Truck Desk automatic sync will retry:', error);
    } finally {
      syncRunning.current = false;
    }
  }, [database, session, workspaceId]);

  useEffect(() => {
    void runSync();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void runSync();
    });
    return () => subscription.remove();
  }, [runSync, pathname]);

  const authLoading = !isConfigured || isLoading || (!!session && hasWorkspace === null);

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AppAlertProvider>
        <Stack>
          <Stack.Protected guard={authLoading}>
            <Stack.Screen name="loading" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isConfigured && !isLoading && !session}>
            <Stack.Screen name="login" options={{ headerShown: false }} />
            <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isConfigured && !isLoading && !!session && hasWorkspace === false}>
            <Stack.Screen name="onboarding" options={{ headerShown: false }} />
          </Stack.Protected>
          <Stack.Protected guard={isConfigured && !isLoading && !!session && hasWorkspace === true}>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="truck-profile" options={{ headerShown: false }} />
            <Stack.Screen name="local-restore" options={{ headerShown: false }} />
            <Stack.Screen name="trip-create" options={{ headerShown: false }} />
            <Stack.Screen name="trip-details" options={{ headerShown: false }} />
            <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
          </Stack.Protected>
          <Stack.Protected guard={isConfigured && !isLoading && !!session}>
            <Stack.Screen name="reset-password" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </AppAlertProvider>
    </ThemeProvider>
  );
}
