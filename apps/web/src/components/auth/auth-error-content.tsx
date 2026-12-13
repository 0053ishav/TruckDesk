"use client";

import { useState, type FormEvent } from "react";
import { useClerk } from "@clerk/nextjs";

export function AuthErrorContent({ message }: { message: string }) {
  const { signOut } = useClerk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSignOut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await signOut({ redirectUrl: "/login" });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not sign out. Please try again.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="td-onboarding">
      <div className="td-onboarding-heading">
        <p className="td-auth-form-kicker">ACCOUNT VERIFICATION</p>
        <h1>We couldn’t verify this account.</h1>
        <p>{message}</p>
        <p>
          Your existing profile and workspace have not been merged or changed.
          If you have used Truck Desk before, sign in with that original account
          or contact support for an account review.
        </p>
      </div>
      <form onSubmit={handleSignOut} className="td-onboarding-form">
        {error ? <p role="alert" className="td-onboarding-error">{error}</p> : null}
        <button type="submit" disabled={busy}>
          {busy ? "Signing out…" : "Sign out and use another account"}
        </button>
      </form>
    </div>
  );
}
