import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type PropsWithChildren,
} from "react";
import { useAuth as useClerkAuth, useUser } from "@clerk/expo";
import { env } from "@/config/env";
import { getSupabaseClient, setSupabaseAccessTokenProvider } from "@/lib/supabase";
import { getSupabaseFunctionErrorMessage } from "@/lib/supabase-function-error";

type AppSession = { user: { id: string; email?: string } };
type WorkspaceCheck = {
  userId: string; hasWorkspace: boolean; workspaceId: string | null; role: string | null;
};
type AuthContextValue = {
  session: AppSession | null; isSignedIn: boolean; isLoading: boolean; hasWorkspace: boolean | null;
  workspaceId: string | null; isWorkspaceOwner: boolean | null; isConfigured: boolean;
  workspaceError: string | null; refreshWorkspace: () => Promise<void>; signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn: clerkIsSignedIn, getToken, signOut: clerkSignOut } = useClerkAuth();
  const { isLoaded: isUserLoaded, user: clerkUser } = useUser();
  const isConfigured = Boolean(env.clerkPublishableKey);
  const isSignedIn = Boolean(isLoaded && clerkIsSignedIn);
  // Clerk readiness is the navigation gate. Supabase readiness is deliberately not.
  const isLoading = !isLoaded || Boolean(clerkIsSignedIn && (!isUserLoaded || !clerkUser?.id));
  const session = useMemo<AppSession | null>(() => (
    isSignedIn && clerkUser?.id
      ? { user: { id: clerkUser.id, email: clerkUser.primaryEmailAddress?.emailAddress } }
      : null
  ), [isSignedIn, clerkUser]);

  const [workspaceCheck, setWorkspaceCheck] = useState<WorkspaceCheck | null>(null);
  const [workspaceErrorState, setWorkspaceErrorState] = useState<{ userId: string; message: string } | null>(null);
  const workspaceRequest = useRef(0);

  useEffect(() => {
    setSupabaseAccessTokenProvider(() => getToken());
    return () => setSupabaseAccessTokenProvider(null);
  }, [getToken]);

  const refreshWorkspace = useCallback(async () => {
    if (!clerkIsSignedIn) {
      workspaceRequest.current += 1;
      setWorkspaceCheck(null);
      return;
    }

    const clerkUserId = clerkUser?.id;
    if (!clerkUserId) return;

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

      const { data, error } = await getSupabaseClient().from("workspace_members")
        .select("workspace_id, role").eq("user_id", clerkUserId).limit(1).maybeSingle();
      if (error) throw error;

      if (workspaceRequest.current !== requestId) return;
      setWorkspaceCheck({
        userId: clerkUserId, hasWorkspace: Boolean(data),
        workspaceId: data?.workspace_id ?? null, role: data?.role ?? null,
      });
    } catch (cause) {
      // A Supabase/workspace failure must not erase a valid Clerk session.
      if (workspaceRequest.current !== requestId) return;
      setWorkspaceCheck(null);
      setWorkspaceErrorState({
        userId: clerkUserId,
        message: cause instanceof Error
          ? cause.message
          : "Could not check your workspace. Cloud features may be unavailable until this is resolved.",
      });
    }
  }, [clerkIsSignedIn, clerkUser]);

  useEffect(() => {
    if (!isLoaded || (clerkIsSignedIn && (!isUserLoaded || !clerkUser?.id))) return;
    if (!clerkIsSignedIn) {
      workspaceRequest.current += 1;
      return;
    }
    void refreshWorkspace();
  }, [isLoaded, clerkIsSignedIn, isUserLoaded, clerkUser, refreshWorkspace]);

  const signOut = useCallback(async () => {
    await clerkSignOut();
  }, [clerkSignOut]);

  const current = session && workspaceCheck?.userId === session.user.id ? workspaceCheck : null;
  const hasWorkspace = current?.hasWorkspace ?? (session ? null : false);
  const workspaceId = current?.workspaceId ?? null;
  const workspaceError = session && workspaceErrorState?.userId === session.user.id
    ? workspaceErrorState.message
    : null;
  const isWorkspaceOwner = current ? current.hasWorkspace && current.role === "owner" : null;
  const value = useMemo(() => ({
    session, isSignedIn, isLoading, hasWorkspace, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut,
  }), [session, isSignedIn, isLoading, hasWorkspace, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider.");
  return value;
}
