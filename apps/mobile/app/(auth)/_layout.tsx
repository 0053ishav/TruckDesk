import { Redirect, Stack, usePathname } from "expo-router";
import { useAuth } from "@/lib/auth";

export default function AuthLayout() {
  const pathname = usePathname();
  const { isSignedIn, session, hasWorkspace } = useAuth();

  // Keep login and onboarding mutually exclusive while preserving their public paths.
  if (isSignedIn && session && hasWorkspace === false && pathname === "/login") {
    return <Redirect href="/onboarding" />;
  }

  if (!isSignedIn && pathname === "/onboarding") {
    return <Redirect href="/login" />;
  }

  return (
    <Stack>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
    </Stack>
  );
}
