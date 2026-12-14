import { AuthScreen } from "@/components/auth/auth-screen";
import { AuthErrorContent } from "@/components/auth/auth-error-content";

export const instant = false;

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const params = await searchParams;
  const message =
    params.message ||
    "Truck Desk could not verify your profile. Please sign in again or contact support.";

  return (
    <AuthScreen mode="onboarding">
      <AuthErrorContent message={message} />
    </AuthScreen>
  );
}
