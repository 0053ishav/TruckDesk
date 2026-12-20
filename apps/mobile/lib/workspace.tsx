import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import {
  DEFAULT_WORKSPACE_PREFERENCES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
} from "@truck-desk/domain";
import { useAuth } from "@/lib/auth";
import { getSupabaseClient } from "@/lib/supabase";

export type WorkspaceDetails = {
  id: string;
  name: string;
  businessCurrency: CurrencyCode;
};

export type WorkspaceUpdate = Partial<Pick<WorkspaceDetails, "name" | "businessCurrency">>;

type WorkspaceContextValue = {
  workspace: WorkspaceDetails | null;
  businessCurrency: CurrencyCode;
  isLoading: boolean;
  error: string | null;
  refreshWorkspace: () => Promise<WorkspaceDetails | null>;
  updateWorkspace: (updates: WorkspaceUpdate) => Promise<WorkspaceDetails>;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function isCurrencyCode(value: string): value is CurrencyCode {
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(value);
}

export function WorkspaceProvider({ children }: PropsWithChildren) {
  const { session, workspaceId, isWorkspaceOwner } = useAuth();
  const userId = session?.user.id ?? null;
  const requestId = useRef(0);
  const [workspace, setWorkspace] = useState<WorkspaceDetails | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshWorkspace = useCallback(async (): Promise<WorkspaceDetails | null> => {
    if (!userId || !workspaceId) {
      requestId.current += 1;
      setWorkspace(null);
      setError(null);
      setIsLoading(false);
      return null;
    }

    const currentRequest = ++requestId.current;
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: queryError } = await getSupabaseClient()
        .from("workspaces")
        .select("id, name, business_currency")
        .eq("id", workspaceId)
        .maybeSingle();

      if (queryError) throw queryError;
      if (!data) throw new Error("The current workspace could not be found.");

      const nextWorkspace: WorkspaceDetails = {
        id: data.id,
        name: data.name?.trim() ?? "",
        businessCurrency: isCurrencyCode(data.business_currency)
          ? data.business_currency
          : DEFAULT_WORKSPACE_PREFERENCES.businessCurrency,
      };

      if (requestId.current === currentRequest) {
        setWorkspace(nextWorkspace);
      }
      return nextWorkspace;
    } catch (cause) {
      if (requestId.current === currentRequest) {
        setWorkspace(null);
        setError(cause instanceof Error ? cause.message : "Could not load workspace details.");
      }
      return null;
    } finally {
      if (requestId.current === currentRequest) {
        setIsLoading(false);
      }
    }
  }, [userId, workspaceId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return refreshWorkspace();
      return null;
    });
    return () => {
      active = false;
      requestId.current += 1;
    };
  }, [refreshWorkspace]);

  const updateWorkspace = useCallback(async (updates: WorkspaceUpdate): Promise<WorkspaceDetails> => {
    if (!userId || !workspaceId) {
      throw new Error("Workspace details are not available for this account.");
    }
    if (!isWorkspaceOwner) {
      throw new Error("Only the workspace owner can update workspace details.");
    }

    const payload: {
      name?: string;
      business_currency?: CurrencyCode;
      updated_at: string;
    } = { updated_at: new Date().toISOString() };

    if (updates.name !== undefined) {
      const name = updates.name.trim();
      if (!name || name.length > 120) {
        throw new Error("Workspace name must be between 1 and 120 characters.");
      }
      payload.name = name;
    }

    if (updates.businessCurrency !== undefined) {
      if (!isCurrencyCode(updates.businessCurrency)) {
        throw new Error("Choose a supported business currency.");
      }
      payload.business_currency = updates.businessCurrency;
    }

    if (Object.keys(payload).length === 1) {
      if (workspace) return workspace;
      throw new Error("There are no workspace changes to save.");
    }

    const currentRequest = ++requestId.current;
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: updateError } = await getSupabaseClient()
        .from("workspaces")
        .update(payload)
        .eq("id", workspaceId)
        .select("id, name, business_currency")
        .single();

      if (updateError) throw updateError;

      const nextWorkspace: WorkspaceDetails = {
        id: data.id,
        name: data.name?.trim() ?? "",
        businessCurrency: isCurrencyCode(data.business_currency)
          ? data.business_currency
          : DEFAULT_WORKSPACE_PREFERENCES.businessCurrency,
      };

      if (requestId.current === currentRequest) {
        setWorkspace(nextWorkspace);
      }
      return nextWorkspace;
    } catch (cause) {
      if (requestId.current === currentRequest) {
        setError(cause instanceof Error ? cause.message : "Could not update workspace details.");
      }
      throw cause instanceof Error ? cause : new Error("Could not update workspace details.");
    } finally {
      if (requestId.current === currentRequest) {
        setIsLoading(false);
      }
    }
  }, [userId, workspaceId, workspace, isWorkspaceOwner]);

  const currentWorkspace = workspace?.id === workspaceId ? workspace : null;
  const value = useMemo<WorkspaceContextValue>(() => ({
    workspace: currentWorkspace,
    businessCurrency: currentWorkspace?.businessCurrency ?? DEFAULT_WORKSPACE_PREFERENCES.businessCurrency,
    isLoading,
    error,
    refreshWorkspace,
    updateWorkspace,
  }), [currentWorkspace, isLoading, error, refreshWorkspace, updateWorkspace]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used within WorkspaceProvider.");
  return value;
}
