import { Redirect } from "expo-router";
import { useAuth } from "@/lib/auth";

export default function IndexRoute() {
  const { isLoading, isSignedIn, session } = useAuth();

  if (isLoading || (isSignedIn && !session)) {
    return <Redirect href="/loading" />;
  }

  return isSignedIn
    ? <Redirect href="/(tabs)" />
    : <Redirect href="/login" />;
}
