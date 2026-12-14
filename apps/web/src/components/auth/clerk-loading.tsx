"use client";

import { useAuth } from "@clerk/nextjs";
import type { ReactNode } from "react";

export function AuthLoading({ label = "Loading secure access…" }: { label?: string }) {
  return (
    <div className="td-auth-loading" role="status" aria-live="polite" aria-label={label}>
      <span className="td-auth-loading-label">{label}</span>
      <span className="td-auth-loading-action" />
      <span className="td-auth-loading-divider" />
      <span className="td-auth-loading-field-label" />
      <span className="td-auth-loading-field" />
      <span className="td-auth-loading-submit" />
      <span className="td-auth-loading-footer" />
    </div>
  );
}

export function ClerkLoadingGate({ children }: { children: ReactNode }) {
  const { isLoaded } = useAuth();

  if (!isLoaded) {
    return <AuthLoading />;
  }

  return <>{children}</>;
}
