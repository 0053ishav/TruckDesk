import type { SQLiteDatabase } from 'expo-sqlite';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@truck-desk/domain';
import { useCallback } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useAuth } from '@/lib/auth';
import { getSupabaseClient } from '@/lib/supabase';
import { runAutomaticWorkspaceSync } from '@/lib/automatic-sync';

type SyncResult = Awaited<ReturnType<typeof runAutomaticWorkspaceSync>>;

// Share one in-flight sync between the root foreground worker and manual refresh.
const activeSyncs = new Map<string, Promise<SyncResult>>();

export function runWorkspaceSync(
  database: SQLiteDatabase,
  supabase: SupabaseClient<Database>,
  userId: string,
  workspaceId: string,
): Promise<SyncResult> {
  const key = userId + ':' + workspaceId;
  const existing = activeSyncs.get(key);
  if (existing) return existing;

  const task = runAutomaticWorkspaceSync(database, supabase, userId, workspaceId)
    .finally(() => { activeSyncs.delete(key); });
  activeSyncs.set(key, task);
  return task;
}

/** Run the existing authenticated workspace sync for a screen's pull gesture. */
export function useWorkspaceSync(): () => Promise<SyncResult> {
  const database = useSQLiteContext();
  const { session, workspaceId } = useAuth();
  return useCallback(async () => {
    if (!session || !workspaceId) {
      throw new Error('Cloud sync is not available for this account yet.');
    }
    return runWorkspaceSync(database, getSupabaseClient(), session.user.id, workspaceId);
  }, [database, session, workspaceId]);
}
