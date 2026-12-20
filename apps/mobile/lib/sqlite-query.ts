import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext, type SQLiteDatabase } from "expo-sqlite";
import { useDatabaseChangeRefresh } from "@/lib/database-refresh";

type SQLiteQuery<T> = (database: SQLiteDatabase) => Promise<T>;

export function useSQLiteQuery<T>(
  query: SQLiteQuery<T>,
  watchedTables: readonly string[] = [],
) {
  const database = useSQLiteContext();
  const queryRef = useRef(query);
  const requestId = useRef(0);
  const hasDataRef = useRef(false);
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const refresh = useCallback(async (): Promise<T | null> => {
    const currentRequest = ++requestId.current;
    if (!hasDataRef.current) setLoading(true);
    setError(null);

    try {
      const result = await queryRef.current(database);
      if (requestId.current === currentRequest) {
        hasDataRef.current = true;
        setData(result);
      }
      return result;
    } catch (cause) {
      if (requestId.current === currentRequest) {
        setError(cause instanceof Error ? cause.message : "Could not load saved information.");
      }
      return null;
    } finally {
      if (requestId.current === currentRequest) {
        setLoading(false);
      }
    }
  }, [database]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        requestId.current += 1;
      };
    }, [refresh]),
  );

  useDatabaseChangeRefresh(refresh, watchedTables);

  return { data, loading, error, refresh };
}
