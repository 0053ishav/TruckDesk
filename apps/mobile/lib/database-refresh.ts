import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import * as SQLite from 'expo-sqlite';

/**
 * Re-query a focused screen after relevant local SQLite writes, including
 * rows applied by cloud sync. Events are debounced so a multi-row sync batch
 * results in one screen refresh rather than a burst of queries.
 */
export function useDatabaseChangeRefresh(
  refresh: () => Promise<unknown>,
  tableNames: readonly string[],
): void {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  const tableKey = tableNames.join('|');
  useFocusEffect(useCallback(() => {
    const watchedTables = new Set(tableKey.split('|'));
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const subscription = SQLite.addDatabaseChangeListener((event) => {
      if (!watchedTables.has(event.tableName)) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void refreshRef.current().catch(() => {
          // Keep the last good screen state; pull-to-refresh remains available.
        });
      }, 180);
    });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      subscription.remove();
    };
  }, [tableKey]));
}
