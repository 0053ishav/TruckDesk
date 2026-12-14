"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useClerk } from "@clerk/nextjs";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase/function-error";
import { AuthScreen } from "@/components/auth/auth-screen";
import { AuthLoading } from "@/components/auth/clerk-loading";

export default function OnboardingPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const [displayName, setDisplayName] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function switchAccount() {
    setBusy(true);
    setError("");
    try {
      await signOut({ redirectUrl: "/login" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not switch accounts. Please try again.");
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!isLoaded || !isSignedIn) {
      setError("Sign in before setting up your workspace.");
      return;
    }
    if (displayName.trim().length < 2 || workspaceName.trim().length < 2) {
      setError("Both names must contain at least 2 characters.");
      return;
    }

    setBusy(true);
    try {
      const { error: invokeError } = await createClient(getToken).functions.invoke(
        "bootstrap-owner",
        { body: { displayName: displayName.trim(), workspaceName: workspaceName.trim() } },
      );
      if (invokeError) {
        throw new Error(
          await getSupabaseFunctionErrorMessage(
            invokeError,
            "Owner setup failed. Please try again.",
          ),
        );
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Owner setup failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthScreen mode="onboarding">
      {!isLoaded ? (
        <AuthLoading label="Checking your secure session…" />
      ) : (
      <div className="td-onboarding">
        <div className="td-onboarding-heading">
          <p className="td-auth-form-kicker">FIRST-TIME SETUP</p>
          <h1>Set up your workspace.</h1>
          <p>This creates the first owner workspace for the private Truck Desk pilot.</p>
        </div>
        <form onSubmit={submit} className="td-onboarding-form">
          <label>
            <span>Your name</span>
            <input required minLength={2} maxLength={120} autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Owner name" disabled={busy} />
          </label>
          <label>
            <span>Business / fleet name</span>
            <input required minLength={2} maxLength={120} autoComplete="organization" value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} placeholder="e.g. Sharma Transport" disabled={busy} />
          </label>
          {error ? <p role="alert" className="td-onboarding-error">{error}</p> : null}
          <button type="submit" disabled={busy}>{busy ? "Creating workspace…" : "Create owner workspace"}</button>
          <button type="button" className="td-onboarding-secondary-button" onClick={switchAccount} disabled={busy}>Use another account</button>
        </form>
        <p className="td-onboarding-note">Only the configured pilot owner email can complete this step. Owner access is assigned by the server, not the browser.</p>
      </div>
      )}
    </AuthScreen>
  );
}
