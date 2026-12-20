import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type PropsWithChildren,
} from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/expo";
import { env } from "@/config/env";
import { getSupabaseClient, setSupabaseAccessTokenProvider } from "@/lib/supabase";
import { clearBackgroundSync } from "@/lib/background-sync";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase-function-error";

type AppSession = { user: { id: string; email?: string } };
type WorkspaceCheck = {
  userId: string; hasWorkspace: boolean; workspaceId: string | null; role: string | null;
};
export type WorkspaceStatus = "signed-out" | "loading" | "missing" | "ready" | "error";
export type WorkspaceRefreshResult = "signed-out" | "missing" | "ready" | "error" | "stale";

type AuthContextValue = {
  session: AppSession | null; isSignedIn: boolean; isLoading: boolean; hasWorkspace: boolean | null;
  workspaceStatus: WorkspaceStatus;
  workspaceId: string | null; isWorkspaceOwner: boolean | null; isConfigured: boolean;
  workspaceError: string | null; refreshWorkspace: () => Promise<WorkspaceRefreshResult>; signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn: clerkIsSignedIn, userId, getToken, signOut: clerkSignOut } = useClerkAuth();
  const { user: clerkUser } = useUser();
  const isConfigured = Boolean(env.clerkPublishableKey);
  const isSignedIn = Boolean(isLoaded && clerkIsSignedIn);
  // Clerk readiness is the navigation gate. Supabase readiness is deliberately not.
  const isLoading = !isLoaded || Boolean(clerkIsSignedIn && !userId);
  const session = useMemo<AppSession | null>(() => (
    isSignedIn && userId
      ? { user: { id: userId, email: clerkUser?.id === userId ? clerkUser.primaryEmailAddress?.emailAddress : undefined } }
      : null
  ), [isSignedIn, userId, clerkUser]);

  const [workspaceCheck, setWorkspaceCheck] = useState<WorkspaceCheck | null>(null);
  const [workspaceErrorState, setWorkspaceErrorState] = useState<{ userId: string; message: string } | null>(null);
  const workspaceRequest = useRef(0);
  // Clerk may replace its user object while hydrating the signed-in session.
  // Keep the latest profile details without changing refreshWorkspace identity.
  const clerkUserRef = useRef(clerkUser);
  clerkUserRef.current = clerkUser;

  useEffect(() => {
    setSupabaseAccessTokenProvider(() => getToken());
    return () => setSupabaseAccessTokenProvider(null);
  }, [getToken]);

  // A stalled network/function request must never leave the owner on the
  // "Securing your Truck Desk session" screen indefinitely.
  useEffect(() => {
    if (!isLoaded || !clerkIsSignedIn || !userId) return;
    if (workspaceCheck?.userId === userId || workspaceErrorState?.userId === userId) return;

    const pendingUserId = userId;
    const timeout = setTimeout(() => {
      workspaceRequest.current += 1;
      setWorkspaceErrorState({
        userId: pendingUserId,
        message: "Truck Desk couldn't finish checking your workspace. Check your internet connection and tap Try again. Your account is still signed in.",
      });
    }, 30_000);

    return () => clearTimeout(timeout);
  }, [isLoaded, clerkIsSignedIn, userId, workspaceCheck, workspaceErrorState]);

  const refreshWorkspace = useCallback(async (): Promise<WorkspaceRefreshResult> => {
    if (!clerkIsSignedIn || !userId) {
      workspaceRequest.current += 1;
      return "signed-out";
    }

    const clerkUserId = userId;

    const requestId = ++workspaceRequest.current;
    setWorkspaceCheck(null);
    setWorkspaceErrorState(null);

    try {
      const supabase = getSupabaseClient();
      const { data: profile, error: profileError } = await supabase
        .from("profiles").select("id, email").eq("id", clerkUserId).maybeSingle();
      if (profileError) throw profileError;

      if (!profile?.email) {
        const { data: identity, error: identityError } =
          await supabase.functions.invoke("sync-clerk-user");
        if (identityError) {
          throw new Error(await getSupabaseFunctionErrorMessage(
            identityError,
            "Could not sync your Truck Desk profile. Cloud features may be unavailable until this is resolved.",
          ));
        }
        if (identity?.userId !== clerkUserId) {
          throw new Error("Truck Desk returned an unexpected user identity. Cloud access is unavailable until this is resolved.");
        }
      }

      let { data, error } = await getSupabaseClient().from("workspace_members")
        .select("workspace_id, role").eq("user_id", clerkUserId).limit(1).maybeSingle();
      if (error) throw error;

      if (workspaceRequest.current !== requestId) return "stale";

      // Every authenticated account gets its own owner workspace automatically.
      // Use the verified Clerk profile for sensible defaults; owners can edit them later.
      if (!data) {
        const currentClerkUser = clerkUserRef.current;
        const email = currentClerkUser?.primaryEmailAddress?.emailAddress?.trim() ?? "";
        const inferredName = currentClerkUser?.fullName?.trim()
          || [currentClerkUser?.firstName, currentClerkUser?.lastName].filter(Boolean).join(" ").trim()
          || email.split("@")[0]?.replace(/[._-]+/g, " ").trim()
          || "Truck Desk Owner";
        const displayName = inferredName.slice(0, 120);
        const workspaceName = `${displayName}'s Transport`.slice(0, 120);

        const { error: bootstrapError } = await supabase.functions.invoke("bootstrap-owner", {
          body: { displayName, workspaceName },
        });
        if (bootstrapError) {
          throw new Error(await getSupabaseFunctionErrorMessage(
            bootstrapError,
            "Truck Desk couldn't create your workspace. Check your connection and try again.",
          ));
        }

        if (workspaceRequest.current !== requestId) return "stale";
        const membership = await supabase.from("workspace_members")
          .select("workspace_id, role").eq("user_id", clerkUserId).limit(1).maybeSingle();
        data = membership.data;
        error = membership.error;
        if (error) throw error;
        if (!data) {
          throw new Error("Your workspace was created, but its owner membership could not be confirmed. Please retry.");
        }
      }

      if (workspaceRequest.current !== requestId) return "stale";
      setWorkspaceCheck({
        userId: clerkUserId, hasWorkspace: true,
        workspaceId: data.workspace_id, role: data.role,
      });
      return "ready";
    } catch (cause) {
      // A Supabase/workspace failure must not erase a valid Clerk session.
      if (workspaceRequest.current !== requestId) return "stale";
      setWorkspaceCheck(null);
      setWorkspaceErrorState({
        userId: clerkUserId,
        message: cause instanceof Error
          ? cause.message
          : "Could not check your workspace. Cloud features may be unavailable until this is resolved.",
      });
      return "error";
    }
  }, [clerkIsSignedIn, userId]);

  useEffect(() => {
    if (!isLoaded || (clerkIsSignedIn && !userId)) return;
    if (!clerkIsSignedIn) {
      workspaceRequest.current += 1;
      setWorkspaceCheck(null);
      setWorkspaceErrorState(null);
      return;
    }

    let active = true;
    // Defer the async workspace probe until after the auth-state effect commits.
    void Promise.resolve().then(() => {
      if (active) void refreshWorkspace();
    });
    return () => {
      active = false;
      workspaceRequest.current += 1;
    };
  }, [isLoaded, clerkIsSignedIn, userId, refreshWorkspace]);

  const signOut = useCallback(async () => {
    // Remove the persisted worker identity before ending the Clerk session.
    // Even if Android wakes the worker immediately afterwards, it has no
    // account/workspace context to sync.
    await clearBackgroundSync().catch((error) => {
      console.warn("Could not unregister background sync during sign-out:", error);
    });
    await clerkSignOut();
  }, [clerkSignOut]);

  const current = session && workspaceCheck?.userId === session.user.id ? workspaceCheck : null;
  const hasWorkspace = current?.hasWorkspace ?? (session ? null : false);
  const workspaceId = current?.workspaceId ?? null;
  const workspaceError = session && workspaceErrorState?.userId === session.user.id
    ? workspaceErrorState.message
    : null;
  const isWorkspaceOwner = current ? current.hasWorkspace && current.role === "owner" : null;
  const workspaceStatus: WorkspaceStatus = !session
    ? "signed-out"
    : current?.hasWorkspace
      ? "ready"
      : current && !current.hasWorkspace
        ? "missing"
        : workspaceError
          ? "error"
          : "loading";
  const value = useMemo(() => ({
    session, isSignedIn, isLoading, hasWorkspace, workspaceStatus, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut,
  }), [session, isSignedIn, isLoading, hasWorkspace, workspaceStatus, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider.");
  return value;
}
