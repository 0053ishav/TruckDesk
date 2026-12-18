import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { useDatabaseChangeRefresh } from '@/lib/database-refresh';
import { useWorkspaceSync } from '@/lib/workspace-sync';

import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAppTheme } from '@/lib/theme';
import { TripCard } from './(tabs)/trips';
import {
  completeTrip,
  softDeleteTrip,
  softDeleteTripCollection,
  softDeleteDriverSettlement,
  softDeleteDriverSettlementPayment,
  createDriverSettlementPayment,
  createTripCollection,
  updateTripCollection,
  listDriverSettlementPayments,
  listDriverSettlements,
  listTripCollections,
  listTripExpenses,
  listTrips,
  saveDriverSettlement,
  type CreateTripCollectionInput,
  type DriverSettlementPaymentRecord,
  type DriverSettlementRecord,
  type TripCollectionRecord,
  type TripExpenseRecord,
  type TripRecord,
} from '@/lib/database';

const TRIP_DETAILS_TABLES = ['trips', 'trip_collections', 'trip_expenses', 'driver_settlements', 'driver_settlement_payments'] as const;

export default function TripDetailsScreen() {
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ tripId: string }>();
  const tripId = Array.isArray(params.tripId) ? params.tripId[0] : params.tripId;
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [collections, setCollections] = useState<TripCollectionRecord[]>([]);
  const [expenses, setExpenses] = useState<TripExpenseRecord[]>([]);
  const [settlements, setSettlements] = useState<DriverSettlementRecord[]>([]);
  const [settlementPayments, setSettlementPayments] = useState<DriverSettlementPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const syncNow = useWorkspaceSync();

  const refreshTrip = useCallback(async () => {
    const [tripRecords, collectionRecords, expenseRecords, settlementRecords, paymentRecords] = await Promise.all([
      listTrips(database),
      listTripCollections(database),
      listTripExpenses(database),
      listDriverSettlements(database),
      listDriverSettlementPayments(database),
    ]);
    setTrips(tripRecords);
    setCollections(collectionRecords);
    setExpenses(expenseRecords);
    setSettlements(settlementRecords);
    setSettlementPayments(paymentRecords);
    setLoadError('');
  }, [database]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    refreshTrip()
      .then(() => { if (active) setLoadError(''); })
      .catch(() => { if (active) setLoadError('Could not load trip details. Please go back and try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshTrip]));
  useDatabaseChangeRefresh(refreshTrip, TRIP_DETAILS_TABLES);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await refreshTrip();
      setLoadError('');
    } catch {
      await refreshTrip().catch(() => undefined);
      setLoadError('Could not check for cloud updates. Showing the latest saved trip details on this device.');
    } finally {
      setRefreshing(false);
    }
  }, [refreshTrip, syncNow]);

  const trip = trips.find((item) => item.id === tripId);
  const tripNumber = useMemo(() => {
    const ordered = [...trips].sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id));
    const index = ordered.findIndex((item) => item.id === tripId);
    return index >= 0 ? `#${String(index + 1).padStart(3, '0')}` : '#---';
  }, [trips, tripId]);

  async function handleAddCollection(selectedTripId: string, input: CreateTripCollectionInput) {
    await createTripCollection(database, selectedTripId, input);
    await refreshTrip();
  }

  async function handleUpdateCollection(collectionId: string, input: CreateTripCollectionInput) {
    await updateTripCollection(database, collectionId, input);
    await refreshTrip();
  }

  async function handleSaveSettlement(selectedTripId: string, amountDuePaise: number, note: string) {
    await saveDriverSettlement(database, selectedTripId, { amountDuePaise, note });
    await refreshTrip();
  }

  async function handleAddSettlementPayment(settlementId: string, amountPaise: number, paidDate: string, note: string) {
    await createDriverSettlementPayment(database, settlementId, { amountPaise, paidDate, note });
    await refreshTrip();
  }

  function confirmDeleteTrip(item: TripRecord) {
    showAlert({ title: 'Delete this trip?', message: 'The trip and its linked financial records will move to Deleted Items together.',
      actions: [{ label: 'Cancel', style: 'cancel' }, { label: 'Move to Deleted Items', style: 'destructive', onPress: () => {
        void softDeleteTrip(database, item.id).then(() => router.replace('/(tabs)/trips'))
          .catch((error: unknown) => showAlert({ title: 'Could not delete trip', message: error instanceof Error ? error.message : 'Please try again.' }));
      }}] });
  }
  function confirmDeleteCollection(item: TripCollectionRecord) {
    showAlert({ title: 'Delete collection?', message: 'This entry will be removed from active totals and moved to Deleted Items.',
      actions: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete', style: 'destructive', onPress: () => {
        void softDeleteTripCollection(database, item.id).then(refreshTrip)
          .catch((error: unknown) => showAlert({ title: 'Could not delete collection', message: error instanceof Error ? error.message : 'Please try again.' }));
      }}] });
  }
  function confirmDeleteSettlement(item: DriverSettlementRecord) {
    showAlert({ title: 'Delete driver settlement?', message: 'The agreement and its actual payment history will move to Deleted Items together.',
      actions: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete settlement', style: 'destructive', onPress: () => {
        void softDeleteDriverSettlement(database, item.id).then(refreshTrip)
          .catch((error: unknown) => showAlert({ title: 'Could not delete settlement', message: error instanceof Error ? error.message : 'Please try again.' }));
      }}] });
  }
  function confirmDeletePayment(item: DriverSettlementPaymentRecord) {
    showAlert({ title: 'Delete driver payment?', message: 'This payment will be removed from active totals and can be restored from Deleted Items.',
      actions: [{ label: 'Cancel', style: 'cancel' }, { label: 'Delete payment', style: 'destructive', onPress: () => {
        void softDeleteDriverSettlementPayment(database, item.id).then(refreshTrip)
          .catch((error: unknown) => showAlert({ title: 'Could not delete payment', message: error instanceof Error ? error.message : 'Please try again.' }));
      }}] });
  }

  function confirmComplete(selectedTrip: TripRecord) {
    showAlert({
      title: 'Complete this trip?',
      message: 'The trip will move to history. Freight collection and driver settlement will remain separate and can still be recorded.',
      actions: [
        { label: 'Keep in progress', style: 'cancel' },
        {
          label: 'Complete trip',
          onPress: () => {
            void completeTrip(database, selectedTrip.id)
              .then(refreshTrip)
              .then(() => showAlert({ title: 'Trip completed', message: 'This trip is now in your trip history.' }))
              .catch((error: unknown) => {
                showAlert({
                  title: 'Could not complete trip',
                  message: error instanceof Error ? error.message : 'Refresh and try again.',
                });
              });
          },
        },
      ],
    });
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}>
        <ScreenHeader backHref="/(tabs)/trips" backLabel="Trips" eyebrow="OPERATIONS" title="Trip details" />
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.primary} />
            <Text style={styles.loadingText}>Loading trip details…</Text>
          </View>
        ) : loadError ? (
          <Text style={styles.errorText}>{loadError}</Text>
        ) : !trip ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Trip not found</Text>
            <Text style={styles.loadingText}>This trip may have been removed or is no longer available.</Text>
          </View>
        ) : (
          <>
          <TripCard
            trip={trip}
            tripNumber={tripNumber}
            expanded
            onToggle={() => undefined}
            collections={collections.filter((item) => item.tripId === trip.id)}
            expenses={expenses.filter((item) => item.tripId === trip.id)}
            settlement={settlements.find((item) => item.tripId === trip.id)}
            settlementPayments={settlementPayments.filter((item) => item.settlementId === settlements.find((item) => item.tripId === trip.id)?.id)}
            onComplete={confirmComplete}
            onAddCollection={handleAddCollection}
            onUpdateCollection={handleUpdateCollection}
            onSaveSettlement={handleSaveSettlement}
            onAddSettlementPayment={handleAddSettlementPayment}
            onDeleteTrip={confirmDeleteTrip}
            onDeleteCollection={confirmDeleteCollection}
            onDeleteSettlement={confirmDeleteSettlement}
            onDeleteSettlementPayment={confirmDeletePayment}
          />
          </>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.page },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 12 },
  backButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 },
  backText: { color: theme.primary, fontSize: 12, fontWeight: '800' },
  eyebrow: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: theme.heading, fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { color: theme.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  errorText: { color: theme.danger, fontSize: 12, lineHeight: 18 },
  emptyCard: { backgroundColor: theme.surface, borderRadius: 16, padding: 22, alignItems: 'center', gap: 8 },
  emptyTitle: { color: theme.text, fontSize: 14, fontWeight: '900' },
});
}
