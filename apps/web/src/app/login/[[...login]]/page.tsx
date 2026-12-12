import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";
import { AuthScreen } from "@/components/auth/auth-screen";
import { truckDeskClerkAppearance } from "@/components/auth/clerk-appearance";

export default function LoginPage() {
  return (
    <AuthScreen mode="signin">
      <Suspense>
        <SignIn
          path="/login"
          routing="path"
          signUpUrl="/sign-up"
          fallbackRedirectUrl="/dashboard"
          forceRedirectUrl="/dashboard"
          fallbackRedirectUrl="/dashboard"
          appearance={truckDeskClerkAppearance}
        />
      </Suspense>
    </AuthScreen>
  );
}
