import { Redirect, Stack, usePathname } from "expo-router";
import { useAuth } from "@/lib/auth";

export default function AuthLayout() {
  const pathname = usePathname();
  const { isSignedIn, session, hasWorkspace } = useAuth();

  // Signed-in users without a workspace should continue to owner setup.
  if (isSignedIn && session && hasWorkspace === false && (pathname === "/login" || pathname === "/sign-up")) {
    return <Redirect href="/onboarding" />;
  }

  if (!isSignedIn && pathname === "/onboarding") {
    return <Redirect href="/login" />;
  }

  return (
    <Stack>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="sign-up" options={{ headerShown: false }} />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
    </Stack>
  );
}
