import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { getClerkInstance } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { env } from '@/config/env';
import { getAccountDatabaseName } from '@/lib/account-database';
import { initializeDatabase } from '@/lib/database';
import { runAutomaticWorkspaceSync } from '@/lib/automatic-sync';
import { getSupabaseClient, setSupabaseAccessTokenProvider } from '@/lib/supabase';

export const BACKGROUND_SYNC_TASK = 'truck-desk-automatic-sync';
const IDENTITY_KEY = `truck-desk.background-sync.identity.${env.appVariant}`;
const MINIMUM_INTERVAL_MINUTES = 15;

type BackgroundSyncIdentity = {
  userId: string;
  workspaceId: string;
  appVariant: string;
  supabaseUrl: string;
  clerkPublishableKey: string;
};

function readIdentity(value: string | null): BackgroundSyncIdentity | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<BackgroundSyncIdentity>;
    if (
      typeof parsed.userId !== 'string' || !parsed.userId ||
      typeof parsed.workspaceId !== 'string' || !parsed.workspaceId ||
      parsed.appVariant !== env.appVariant ||
      parsed.supabaseUrl !== env.supabaseUrl ||
      parsed.clerkPublishableKey !== env.clerkPublishableKey
    ) return null;
    return parsed as BackgroundSyncIdentity;
  } catch {
    return null;
  }
}

/**
 * Headless WorkManager entry point. Clerk remains the only identity provider:
 * no long-lived JWT or refresh credential is copied into background storage.
 * If Clerk has not hydrated a valid session in this headless runtime, fail
 * closed and let WorkManager retry / the foreground sync resume later.
 */
TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
  let database: SQLite.SQLiteDatabase | null = null;
  try {
    if (Platform.OS !== 'android') return BackgroundTask.BackgroundTaskResult.Success;

    const identity = readIdentity(await SecureStore.getItemAsync(IDENTITY_KEY));
    if (!identity) return BackgroundTask.BackgroundTaskResult.Success;

    const clerk = getClerkInstance({
      publishableKey: env.clerkPublishableKey,
      tokenCache,
    });
    if (!clerk.loaded) await clerk.load();
    const session = clerk.session;
    if (!session || session.user.id !== identity.userId) {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }

    // Fetch a fresh Clerk token for every Supabase request. Re-check the
    // account each time so an account switch cannot leak one account's rows.
    setSupabaseAccessTokenProvider(async () => {
      const activeSession = getClerkInstance({
        publishableKey: env.clerkPublishableKey,
        tokenCache,
      }).session;
      if (!activeSession || activeSession.user.id !== identity.userId) return null;
      return activeSession.getToken();
    });

    const databaseName = getAccountDatabaseName(
      identity.userId,
      env.appVariant,
      env.supabaseUrl,
      env.clerkPublishableKey,
    );
    database = await SQLite.openDatabaseAsync(databaseName);
    await initializeDatabase(database);

    const result = await runAutomaticWorkspaceSync(
      database,
      getSupabaseClient(),
      identity.userId,
      identity.workspaceId,
    );
    const pendingInbox = await database.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) AS count FROM sync_inbox WHERE workspace_id = ? AND applied_at IS NULL',
      identity.workspaceId,
    );

    return result.pendingUploads === 0 && (pendingInbox?.count ?? 0) === 0
      ? BackgroundTask.BackgroundTaskResult.Success
      : BackgroundTask.BackgroundTaskResult.Failed;
  } catch (error) {
    // A headless task can start before the interactive Clerk provider has
    // initialized. Never fall back to a cached/expired token or another user.
    console.warn('Truck Desk background sync will retry:', error);
    return BackgroundTask.BackgroundTaskResult.Failed;
  } finally {
    await database?.closeAsync().catch(() => {});
  }
});

export async function configureBackgroundSync(identity: {
  userId: string;
  workspaceId: string;
}): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!env.supabaseUrl || !env.supabasePublishableKey || !env.clerkPublishableKey) {
    throw new Error('Background sync cannot register without complete cloud configuration.');
  }

  const value: BackgroundSyncIdentity = {
    ...identity,
    appVariant: env.appVariant,
    supabaseUrl: env.supabaseUrl,
    clerkPublishableKey: env.clerkPublishableKey,
  };
  await SecureStore.setItemAsync(IDENTITY_KEY, JSON.stringify(value));

  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
    throw new Error('Android background work is unavailable on this device.');
  }

  const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
  if (!registered) {
    await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, {
      minimumInterval: MINIMUM_INTERVAL_MINUTES,
    });
  }
}

export async function clearBackgroundSync(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await SecureStore.deleteItemAsync(IDENTITY_KEY);
  const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK);
  if (registered) await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK);
}
