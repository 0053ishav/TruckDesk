import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { ClerkLoadingGate } from "@/components/auth/clerk-loading";
import { truckDeskClerkAppearance } from "@/components/auth/clerk-appearance";

export default function SignUpPage() {
  return (
    <AuthScreen mode="signup">
      <ClerkLoadingGate>
        <Suspense fallback={<div className="td-auth-loading" role="status" aria-live="polite">Loading secure access…</div>}>
        <SignUp
          path="/sign-up"
          routing="path"
          signInUrl="/login"
          forceRedirectUrl="/onboarding"
          fallbackRedirectUrl="/onboarding"
          appearance={truckDeskClerkAppearance}
        />
        </Suspense>
      </ClerkLoadingGate>
    </AuthScreen>
  );
}
