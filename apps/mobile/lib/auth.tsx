import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { AppState } from "react-native";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type AuthContextValue = {
  session: Session | null;
  isLoading: boolean;
  hasWorkspace: boolean | null;
  workspaceId: string | null;
  isWorkspaceOwner: boolean | null;
  isConfigured: boolean;
  workspaceError: string | null;
  refreshWorkspace: () => Promise<void>;
  signOut: () => Promise<void>;
};

type WorkspaceCheck = {
  userId: string;
  hasWorkspace: boolean;
  workspaceId: string | null;
  role: string | null;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const isConfigured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(isConfigured);
  const [workspaceCheck, setWorkspaceCheck] = useState<WorkspaceCheck | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) return;

    const supabase = getSupabaseClient();
    let mounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setWorkspaceError(null);
      if (!nextSession) setWorkspaceCheck(null);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) setWorkspaceError(error.message);
      setSession(data.session);
      setIsLoading(false);
    });

    if (AppState.currentState === "active") void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      appStateSubscription.remove();
    };
  }, [isConfigured]);

  const refreshWorkspace = useCallback(async () => {
    if (!session) return;
    setWorkspaceError(null);
    const { data, error } = await getSupabaseClient()
      .from("workspace_members")
      .select("workspace_id, role")
      .limit(1)
      .maybeSingle();
    if (error) {
      setWorkspaceCheck(null);
      setWorkspaceError(error.message);
      return;
    }
    setWorkspaceCheck({
      userId: session.user.id,
      hasWorkspace: Boolean(data),
      workspaceId: data?.workspace_id ?? null,
      role: data?.role ?? null,
    });
  }, [session]);

  useEffect(() => {
    if (!session) return;
    // Defer the refresh outside the synchronous effect body; the async
    // request updates React state only after the membership query resolves.
    void Promise.resolve().then(() => refreshWorkspace());
  }, [session, refreshWorkspace]);

  const signOut = useCallback(async () => {
    if (!isConfigured) return;
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) throw error;
  }, [isConfigured]);

  const currentWorkspaceCheck = session && workspaceCheck?.userId === session.user.id
    ? workspaceCheck
    : null;
  const hasWorkspace = currentWorkspaceCheck?.hasWorkspace ?? (session ? null : false);
  const workspaceId = currentWorkspaceCheck?.workspaceId ?? null;
  const isWorkspaceOwner = currentWorkspaceCheck
    ? currentWorkspaceCheck.hasWorkspace && currentWorkspaceCheck.role === "owner"
    : null;

  const value = useMemo(() => ({
    session, isLoading, hasWorkspace, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut,
  }), [
    session, isLoading, hasWorkspace, workspaceId, isWorkspaceOwner,
    isConfigured, workspaceError, refreshWorkspace, signOut,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider.");
  return value;
}
