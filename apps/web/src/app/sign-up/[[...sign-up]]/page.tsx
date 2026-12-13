import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { truckDeskClerkAppearance } from "@/components/auth/clerk-appearance";

export default function SignUpPage() {
  return (
    <AuthScreen mode="signup">
      <Suspense>
        <SignUp
          path="/sign-up"
          routing="path"
          signInUrl="/login"
          forceRedirectUrl="/onboarding"
          fallbackRedirectUrl="/onboarding"
          appearance={truckDeskClerkAppearance}
        />
      </Suspense>
    </AuthScreen>
  );
}
