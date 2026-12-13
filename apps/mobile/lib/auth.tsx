import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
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
  const { user: clerkUser } = useUser();
  const isConfigured = Boolean(env.clerkPublishableKey && env.supabaseUrl && env.supabasePublishableKey);
  const isSignedIn = Boolean(isLoaded && clerkIsSignedIn);
  const [session, setSession] = useState<AppSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [workspaceCheck, setWorkspaceCheck] = useState<WorkspaceCheck | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    setSupabaseAccessTokenProvider(() => getToken());
    return () => setSupabaseAccessTokenProvider(null);
  }, [getToken]);

  const refreshWorkspace = useCallback(async () => {
    if (!clerkIsSignedIn) {
      setSession(null);
      setWorkspaceCheck(null);
      setWorkspaceError(null);
      return;
    }

    setWorkspaceError(null);
    try {
      const clerkUserId = clerkUser?.id;
      if (!clerkUserId) throw new Error("The signed-in Clerk user ID is unavailable.");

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
            "Could not verify your Truck Desk identity. Please try again.",
          ));
        }
        if (identity?.userId !== clerkUserId) {
          throw new Error("Truck Desk returned an unexpected user identity.");
        }
      }

      setSession({
        user: { id: clerkUserId, email: clerkUser?.primaryEmailAddress?.emailAddress },
      });

      const { data, error } = await getSupabaseClient().from("workspace_members")
        .select("workspace_id, role").eq("user_id", clerkUserId).limit(1).maybeSingle();
      if (error) throw error;

      setWorkspaceCheck({
        userId: clerkUserId, hasWorkspace: Boolean(data),
        workspaceId: data?.workspace_id ?? null, role: data?.role ?? null,
      });
    } catch (cause) {
      setSession(null);
      setWorkspaceCheck(null);
      setWorkspaceError(cause instanceof Error ? cause.message : "Could not verify your Truck Desk identity.");
    }
  }, [clerkIsSignedIn, clerkUser]);

  useEffect(() => {
    if (!isLoaded) return;
    let active = true;
    async function initialize() {
      setIsLoading(true);
      if (!clerkIsSignedIn) {
        setSession(null); setWorkspaceCheck(null); setWorkspaceError(null); setIsLoading(false);
        return;
      }
      await refreshWorkspace();
      if (active) setIsLoading(false);
    }
    void initialize();
    return () => { active = false; };
  }, [isLoaded, clerkIsSignedIn, refreshWorkspace]);

  const signOut = useCallback(async () => {
    await clerkSignOut();
    setSession(null); setWorkspaceCheck(null); setWorkspaceError(null);
  }, [clerkSignOut]);

  const current = session && workspaceCheck?.userId === session.user.id ? workspaceCheck : null;
  const hasWorkspace = current?.hasWorkspace ?? (session ? null : false);
  const workspaceId = current?.workspaceId ?? null;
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
