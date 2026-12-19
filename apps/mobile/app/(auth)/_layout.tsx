import { Redirect, Stack, usePathname } from "expo-router";
import { useAuth } from "@/lib/auth";

export default function AuthLayout() {
  const pathname = usePathname();
  const { isSignedIn, session, workspaceStatus } = useAuth();

  // A confirmed missing workspace always takes priority over the auth screens.
  if (
    isSignedIn &&
    session &&
    workspaceStatus === "missing" &&
    (pathname === "/login" || pathname === "/sign-up")
  ) {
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
