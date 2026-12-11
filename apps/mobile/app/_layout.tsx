import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { useEffect } from 'react';
import 'react-native-reanimated';

import { initializeDatabase } from '@/lib/database';
import { useColorScheme } from '@/components/useColorScheme';
import { AppAlertProvider } from '@/components/alert-dialog/AppAlertProvider';
import { AuthProvider, useAuth } from '@/lib/auth';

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
  const { session, isLoading, hasWorkspace, isConfigured } = useAuth();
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
