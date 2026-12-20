import { useCallback } from 'react';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import {
  listDriverSettlementPayments,
  listDriverSettlements,
  listTripCollections,
  listTripExpenses,
  type DriverSettlementPaymentRecord,
  type DriverSettlementRecord,
  type TripCollectionRecord,
  type TripExpenseRecord,
} from '@/lib/database';

const TRIP_FINANCE_TABLES = [
  'trip_collections',
  'trip_expenses',
  'driver_settlements',
  'driver_settlement_payments',
] as const;

export interface TripFinanceData {
  collections: TripCollectionRecord[];
  expenses: TripExpenseRecord[];
  settlements: DriverSettlementRecord[];
  settlementPayments: DriverSettlementPaymentRecord[];
}

/**
 * Shared read model for trip-level money movements.
 * SQLite remains the source of truth; screens own only their presentation state.
 */
export function useTripFinanceQuery() {
  const query = useCallback(async (database: Parameters<typeof listTripCollections>[0]): Promise<TripFinanceData> => {
    const [collections, expenses, settlements, settlementPayments] = await Promise.all([
      listTripCollections(database),
      listTripExpenses(database),
      listDriverSettlements(database),
      listDriverSettlementPayments(database),
    ]);

    return { collections, expenses, settlements, settlementPayments };
  }, []);

  return useSQLiteQuery(query, TRIP_FINANCE_TABLES);
}
