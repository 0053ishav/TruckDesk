import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { ClerkLoadingGate } from "@/components/auth/clerk-loading";
import { truckDeskClerkAppearance } from "@/components/auth/clerk-appearance";

export default function LoginPage() {
  return (
    <AuthScreen mode="signin">
      <ClerkLoadingGate>
        <Suspense fallback={<div className="td-auth-loading" role="status" aria-live="polite">Loading secure access…</div>}>
        <SignIn
          path="/login"
          routing="path"
          signUpUrl="/sign-up"
          forceRedirectUrl="/dashboard"
          fallbackRedirectUrl="/dashboard"
          appearance={truckDeskClerkAppearance}
        />
        </Suspense>
      </ClerkLoadingGate>
    </AuthScreen>
  );
}
