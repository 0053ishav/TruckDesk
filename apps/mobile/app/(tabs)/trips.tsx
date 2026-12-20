import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { SymbolView } from 'expo-symbols';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '@/components/navigation/ScreenHeader';
import { useSQLiteQuery } from '@/lib/sqlite-query';
import { useTripFinanceQuery } from '@/lib/trip-finance-query';
import { useWorkspaceSync } from '@/lib/workspace-sync';
import { formatMoney as formatCurrency, parseMoneyToMinorUnits, getCurrencyMinorUnitDigits } from '@truck-desk/domain';

import { DateField } from '@/components/DateField';
import { useAppAlert } from '@/components/alert-dialog/AppAlertProvider';
import { useAuth } from '@/lib/auth';
import { useAppTheme } from '@/lib/theme';
import { calculateValidatedTripFinancials } from '@/lib/trip-finance';
import {
  countCompletedTrips,
  softDeleteTrip,
  formatTripNumber,
  listTrips,
  type CreateTripCollectionInput,
  type TripCollectionRecord,
  type DriverSettlementRecord,
  type DriverSettlementPaymentRecord,
  type TripExpenseRecord,
  type TripRecord,
} from '@/lib/database';

const TRIP_HISTORY_PAGE_SIZE = 10;
const ACTIVE_TRIP_PREVIEW_COUNT = 3;

function localDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatMoney(amountMinorUnits: number, currency: import('@truck-desk/domain').CurrencyCode): string {
  return formatCurrency(amountMinorUnits, currency);
}


function formatTripDate(value: string): string {
  return new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'decimal-pad';
  multiline?: boolean;
}) {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const themed = {
    fieldLabel: { color: theme.muted },
    input: { color: theme.text, backgroundColor: theme.input, borderColor: theme.line },
  };
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, themed.fieldLabel]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        returnKeyType="done"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.faint}
        keyboardType={keyboardType}
        autoCapitalize="sentences"
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        maxLength={multiline ? 300 : 100}
        style={[styles.input, themed.input, multiline && styles.multiline]}
      />
    </View>
  );
}

export function TripCard({
  trip,
  tripNumber,
  expanded,
  onToggle,
  collections,
  expenses,
  settlement,
  settlementPayments,
  onComplete,
  onAddCollection,
  onUpdateCollection,
  onSaveSettlement,
  onAddSettlementPayment,
  onDeleteTrip,
  onDeleteCollection,
  onDeleteSettlement,
  onDeleteSettlementPayment,
}: {
  trip: TripRecord;
  tripNumber: string;
  expanded: boolean;
  onToggle: () => void;
  collections: TripCollectionRecord[];
  expenses: TripExpenseRecord[];
  settlement: DriverSettlementRecord | undefined;
  settlementPayments: DriverSettlementPaymentRecord[];
  onComplete: (trip: TripRecord) => void;
  onAddCollection: (tripId: string, input: CreateTripCollectionInput) => Promise<void>;
  onUpdateCollection: (collectionId: string, input: CreateTripCollectionInput) => Promise<void>;
  onSaveSettlement: (tripId: string, amountDuePaise: number, note: string) => Promise<void>;
  onAddSettlementPayment: (settlementId: string, amountPaise: number, paidDate: string, note: string) => Promise<void>;
  onDeleteTrip: (trip: TripRecord) => void;
  onDeleteCollection: (item: TripCollectionRecord) => void;
  onDeleteSettlement: (item: DriverSettlementRecord) => void;
  onDeleteSettlementPayment: (item: DriverSettlementPaymentRecord) => void;
}) {
  const { showAlert } = useAppAlert();
  const { isWorkspaceOwner } = useAuth();
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const active = trip.status === 'in_progress';
  const scheduled = trip.status === 'scheduled';
  const themed = {
    tripNumberWrap: { backgroundColor: theme.subtle },
    activePill: { backgroundColor: theme.subtle },
    completedPill: { backgroundColor: theme.subtle },
    activeText: { color: theme.success },
    completedText: { color: theme.muted },
    tripNumber: { color: theme.primary },
    tripSummaryPlace: { color: theme.text },
    routePanel: { backgroundColor: theme.subtle, borderColor: theme.line },
    routeRailLine: { backgroundColor: theme.line },
    routeEndpointLabel: { color: theme.faint },
    tripDriverLine: { color: theme.muted },
    tripDateTile: { backgroundColor: theme.subtle },
    tripFreightTile: { backgroundColor: theme.subtle },
    tripBalanceDue: { backgroundColor: theme.subtle },
    tripBalanceClear: { backgroundColor: theme.subtle },
    tripSummaryLabel: { color: theme.muted },
    tripSummaryDate: { color: theme.text },
    tripSummaryFreight: { color: theme.text },
    tripSummaryBalance: { color: theme.warning },
    tripBalanceSettled: { color: theme.success },
    tripSummaryAction: { color: theme.primary },
    tripSummaryFooter: { borderTopColor: theme.line },
    tripDetails: { borderTopColor: theme.line },
    freightLabel: { color: theme.muted },
    collectionSummary: { backgroundColor: theme.subtle },
    collectionType: { color: theme.text },
    collectionDate: { color: theme.faint },
    collectionNote: { color: theme.faint },
    collectionAmount: { color: theme.success },
    noCollections: { color: theme.muted },
    collectionToggle: { backgroundColor: theme.subtle },
    collectionToggleText: { color: theme.primary },
    collectionForm: { backgroundColor: theme.subtle, borderColor: theme.line },
    formTitle: { color: theme.text },
    collectionTypeChoice: { backgroundColor: theme.input, borderColor: theme.line },
    collectionTypeChoiceText: { color: theme.muted },
  tripEconomicsCard: { backgroundColor: theme.subtle, borderColor: theme.line },
    tripEconomicsHeading: { color: theme.muted },
    tripEconomicsLabel: { color: theme.muted },
    tripEconomicsValue: { color: theme.text },
    tripEconomicsDivider: { backgroundColor: theme.line },
    tripEconomicsContributionLabel: { color: theme.text },
    tripEconomicsContributionValue: { color: theme.success },
    tripEconomicsNote: { color: theme.faint },
    financialError: { color: theme.danger },
    financialErrorValue: { color: theme.danger },
    settlementCard: { backgroundColor: theme.subtle, borderColor: theme.line },
    settlementTitle: { color: theme.text },
    settlementSubTitle: { color: theme.faint },
    settlementOutstanding: { color: theme.warning },
    settlementStat: { color: theme.muted },
    paymentRow: { borderTopColor: theme.line },
    paymentDate: { color: theme.muted },
    paymentAmount: { color: theme.success },
    paymentForm: { backgroundColor: theme.subtle, borderColor: theme.line },
    settledNote: { color: theme.success },
    freightValue: { color: theme.text },
    completeButton: { backgroundColor: theme.subtle },
    completeButtonText: { color: theme.primary },
    completedNote: { color: theme.faint },
    tripNotes: { color: theme.faint },
  };
  const [showTripMoneyInfo, setShowTripMoneyInfo] = useState(false);
  const [showCollectionForm, setShowCollectionForm] = useState(false);
  const [collectionAmount, setCollectionAmount] = useState('');
  const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
  const [collectionDate, setCollectionDate] = useState(localDateString());
  const [collectionType, setCollectionType] = useState<'advance' | 'subsequent'>('advance');
  const [collectionNote, setCollectionNote] = useState('');
  const [savingCollection, setSavingCollection] = useState(false);
  const [showSettlementForm, setShowSettlementForm] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [dueAmount, setDueAmount] = useState(settlement ? (settlement.amountDuePaise / (10 ** (trip.currencyCode === 'JPY' ? 0 : trip.currencyCode === 'BHD' || trip.currencyCode === 'KWD' ? 3 : 2))).toFixed(trip.currencyCode === 'JPY' ? 0 : trip.currencyCode === 'BHD' || trip.currencyCode === 'KWD' ? 3 : 2) : '');
  const [settlementNote, setSettlementNote] = useState(settlement?.note ?? '');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(localDateString());
  const [paymentNote, setPaymentNote] = useState('');
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const financialResult = calculateValidatedTripFinancials({
    freightAmountPaise: trip.agreedFreightPaise,
    collections: collections.map((item) => ({
      amountPaise: item.amountPaise,
      type: item.collectionType,
    })),
    expenses: expenses.map((item) => ({
      amountPaise: item.amountPaise,
      category: item.category,
    })),
    driverPaymentDuePaise: settlement?.amountDuePaise ?? 0,
    driverPayments: settlementPayments.map((item) => ({
      amountPaise: item.amountPaise,
    })),
  });
  const totalCollectedPaise = financialResult.valid
    ? financialResult.summary.totalCollectedPaise
    : 0;
  const remainingFreightPaise = financialResult.valid
    ? financialResult.summary.remainingFreightPaise
    : 0;

  async function handleSaveCollection() {
    const amountPaise = parseMoneyToMinorUnits(collectionAmount, trip.currencyCode);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check collection amount', message: 'Enter an amount greater than zero, using the selected currency precision.' });
      return;
    }
    setSavingCollection(true);
    try {
      const input = { amountPaise, collectionType, collectionDate, note: collectionNote };
      if (editingCollectionId) {
        await onUpdateCollection(editingCollectionId, input);
      } else {
        await onAddCollection(trip.id, input);
      }
      setEditingCollectionId(null);
      setCollectionAmount('');
      setCollectionNote('');
      setCollectionDate(localDateString());
      setCollectionType('advance');
      setShowCollectionForm(false);
    } catch (error) {
      showAlert({ title: 'Could not save collection', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingCollection(false);
    }
  }
  async function handleSaveSettlementForm() {
    const amountDuePaise = parseMoneyToMinorUnits(dueAmount, trip.currencyCode);
    if (amountDuePaise === null) {
      showAlert({ title: 'Check driver payment due', message: 'Enter zero or a positive amount in the selected trip currency, using its supported precision.' });
      return;
    }
    setSavingSettlement(true);
    try {
      await onSaveSettlement(trip.id, amountDuePaise, settlementNote);
      setShowSettlementForm(false);
    } catch (error) {
      showAlert({ title: 'Could not save driver payment due', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingSettlement(false);
    }
  }

  async function handleAddSettlementPaymentForm() {
    if (!settlement) return;
    const amountPaise = parseMoneyToMinorUnits(paymentAmount, trip.currencyCode);
    if (amountPaise === null || amountPaise <= 0) {
      showAlert({ title: 'Check payment amount', message: 'Enter an amount greater than zero, using the selected currency precision.' });
      return;
    }
    setSavingPayment(true);
    try {
      await onAddSettlementPayment(settlement.id, amountPaise, paymentDate, paymentNote);
      setPaymentAmount('');
      setPaymentDate(localDateString());
      setPaymentNote('');
      setShowPaymentForm(false);
    } catch (error) {
      showAlert({ title: 'Could not record driver payment', message: error instanceof Error ? error.message : 'Please try again.' });
    } finally {
      setSavingPayment(false);
    }
  }

  return (
    <View style={[styles.tripCard, active ? styles.activeTripCard : styles.completedTripCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Trip ${tripNumber}, ${trip.origin} to ${trip.destination}. ${expanded ? 'Trip details' : 'Open trip details'}`}
        disabled={expanded}
        onPress={onToggle}
        style={styles.tripSummary}
      >
        <View style={styles.tripSummaryTop}>
          <View style={[styles.tripNumberWrap, themed.tripNumberWrap]}>
            <SymbolView name={{ ios: 'number', android: 'tag', web: 'tag' }} tintColor={theme.primary} size={13} />
            <Text style={[styles.tripNumber, themed.tripNumber]}>TRIP {tripNumber}</Text>
          </View>
          <View style={styles.tripStatusActions}>
          <View style={[styles.statusPill, active ? styles.activePill : styles.completedPill, active ? themed.activePill : themed.completedPill]}>
            <SymbolView
              name={{ ios: active ? 'arrow.trianglehead.2.clockwise.rotate.90' : scheduled ? 'calendar' : 'checkmark.circle.fill', android: active ? 'local_shipping' : scheduled ? 'event' : 'check_circle', web: active ? 'local_shipping' : scheduled ? 'event' : 'check_circle' }}
              tintColor={active ? theme.success : scheduled ? theme.primary : theme.muted}
              size={12}
            />
            <Text style={[styles.statusText, active ? styles.activeText : styles.completedText, active ? themed.activeText : themed.completedText]}>
              {active ? 'IN PROGRESS' : scheduled ? 'SCHEDULED' : 'COMPLETED'}
            </Text>
          </View>
          {isWorkspaceOwner ? <Pressable accessibilityRole="button" accessibilityLabel="Delete trip" hitSlop={8}
            onPress={(event) => { event.stopPropagation(); onDeleteTrip(trip); }}
            style={[styles.iconEditButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}>
            <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={15} />
          </Pressable> : null}
          {active || scheduled || trip.status === 'completed' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit trip"
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation();
                router.push({ pathname: '/trip-create', params: { tripId: trip.id } });
              }}
              style={[styles.iconEditButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
            >
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={theme.primary} size={15} />
            </Pressable>
          ) : null}
          </View>
        </View>
        <View style={[styles.routePanel, themed.routePanel]}>
          <View style={styles.routeIconRail}>
            <SymbolView name={{ ios: 'circle.fill', android: 'radio_button_checked', web: 'circle' }} tintColor={theme.success} size={11} />
            <View style={[styles.routeRailLine, themed.routeRailLine]} />
            <SymbolView name={{ ios: 'mappin.and.ellipse', android: 'location_on', web: 'place' }} tintColor={theme.primary} size={15} />
          </View>
          <View style={styles.tripSummaryRoute}>
            <Text numberOfLines={1} style={[styles.tripSummaryPlace, themed.tripSummaryPlace]}>{trip.origin}</Text>
            <Text numberOfLines={1} style={[styles.tripSummaryPlace, themed.tripSummaryPlace]}>{trip.destination}</Text>
          </View>
          <View style={styles.routeLabelColumn}>
            <Text style={[styles.routeEndpointLabel, themed.routeEndpointLabel]}>FROM</Text>
            <Text style={[styles.routeEndpointLabel, themed.routeEndpointLabel]}>TO</Text>
          </View>
        </View>
        <Text style={[styles.tripDriverLine, themed.tripDriverLine]}>Driver: {trip.driverName}</Text>
        <View style={styles.tripSummaryBottom}>
          <View style={[styles.tripMetricTile, styles.tripDateTile, themed.tripDateTile]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'calendar', android: 'event' }} tintColor={theme.muted} size={14} />
              <Text style={[styles.tripSummaryLabel, themed.tripSummaryLabel]}>TRIP DATE</Text>
            </View>
            <Text style={[styles.tripSummaryDate, themed.tripSummaryDate]}>{formatTripDate(trip.tripDate)}</Text>
          </View>
          <View style={[styles.tripMetricTile, styles.tripFreightTile, themed.tripFreightTile]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'indianrupeesign.circle', android: 'payments', web: 'payments' }} tintColor={theme.primary} size={14} />
              <Text style={[styles.tripSummaryLabel, themed.tripSummaryLabel]}>AGREED FREIGHT</Text>
            </View>
            <Text style={[styles.tripSummaryFreight, themed.tripSummaryFreight]}>{formatMoney(trip.agreedFreightPaise, trip.currencyCode)}</Text>
          </View>
          <View style={[styles.tripMetricTile, styles.tripBalanceTile, remainingFreightPaise > 0 ? styles.tripBalanceDue : styles.tripBalanceClear, remainingFreightPaise > 0 ? themed.tripBalanceDue : themed.tripBalanceClear]}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'wallet.bifold', android: 'account_balance_wallet', web: 'account_balance_wallet' }} tintColor={remainingFreightPaise > 0 ? theme.warning : theme.success} size={14} />
              <Text style={[styles.tripSummaryLabel, themed.tripSummaryLabel]}>TO COLLECT</Text>
            </View>
            <Text style={[styles.tripSummaryBalance, themed.tripSummaryBalance, remainingFreightPaise === 0 && styles.tripBalanceSettled, remainingFreightPaise === 0 && themed.tripBalanceSettled]}>{formatMoney(remainingFreightPaise, trip.currencyCode)}</Text>
          </View>
        </View>
        {!expanded ? (
          <View style={[styles.tripSummaryFooter, themed.tripSummaryFooter]}>
            <Text style={[styles.tripSummaryAction, themed.tripSummaryAction]}>View trip details</Text>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={theme.primary} size={17} />
          </View>
        ) : null}
      </Pressable>
      {expanded ? (
      <View style={[styles.tripDetails, themed.tripDetails]}>
      <View style={[styles.collectionSummary, themed.collectionSummary]}>
        <View style={styles.financialSummaryMetric}>
          <View style={styles.metricIconRow}>
            <SymbolView name={{ ios: 'arrow.down.left.circle.fill', android: 'south_west', web: 'south_west' }} tintColor={theme.success} size={15} />
            <Text style={[styles.freightLabel, themed.freightLabel]}>FREIGHT COLLECTED</Text>
          </View>
          <Text style={styles.collectionTotal}>{formatMoney(totalCollectedPaise, trip.currencyCode)}</Text>
        </View>
        <View style={[styles.financialSummaryMetric, styles.remainingBlock]}>
          <View style={styles.metricIconRow}>
            <SymbolView name={{ ios: 'hourglass', android: 'hourglass_bottom', web: 'hourglass_bottom' }} tintColor={theme.primary} size={14} />
            <Text style={[styles.freightLabel, themed.freightLabel]}>REMAINING FREIGHT</Text>
          </View>
          <Text style={styles.remainingValue}>{formatMoney(remainingFreightPaise, trip.currencyCode)}</Text>
        </View>
      </View>
      {collections.length ? (
        <View style={styles.collectionList}>
          {collections.map((item) => (
            <View key={item.id} style={styles.collectionRow}>
              <View style={styles.collectionDetails}>
                <Text style={[styles.collectionType, themed.collectionType]}>{item.collectionType === 'advance' ? 'Advance' : 'Subsequent collection'}</Text>
                <Text style={[styles.collectionDate, themed.collectionDate]}>{formatTripDate(item.collectionDate)}</Text>
                {item.note ? <Text style={[styles.collectionNote, themed.collectionNote]}>{item.note}</Text> : null}
              </View>
              <View style={styles.collectionRowActions}>
                <Text style={[styles.collectionAmount, themed.collectionAmount]}>{formatMoney(item.amountPaise, trip.currencyCode)}</Text>
                {isWorkspaceOwner ? <Pressable accessibilityRole="button" accessibilityLabel="Delete collection" hitSlop={8}
                  onPress={() => onDeleteCollection(item)}
                  style={[styles.iconEditButton, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                  <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={14} />
                </Pressable> : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Edit collection" hitSlop={8}
                  onPress={() => {
                    setEditingCollectionId(item.id);
                    setCollectionAmount((item.amountPaise / (10 ** getCurrencyMinorUnitDigits(trip.currencyCode))).toFixed(getCurrencyMinorUnitDigits(trip.currencyCode)));
                    setCollectionDate(item.collectionDate);
                    setCollectionType(item.collectionType);
                    setCollectionNote(item.note ?? '');
                    setShowCollectionForm(true);
                  }}
                  style={[styles.iconEditButton, { backgroundColor: theme.surface, borderColor: theme.line }]}
                >
                  <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={theme.primary} size={14} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.noCollections, themed.noCollections]}>No freight collections recorded yet.</Text>
      )}
      <View style={styles.tripActionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowCollectionForm((visible) => !visible)}
          style={[styles.collectionToggle, styles.tripActionButton, themed.collectionToggle]}
        >
          <Text style={[styles.collectionToggleText, themed.collectionToggleText]}>{showCollectionForm ? 'Close collection form' : '+ Record collection'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add expense to this trip"
          onPress={() => router.push({ pathname: '/(tabs)/expense-form', params: { tripId: trip.id, returnTo: 'trip-details', returnTripId: trip.id } })}
          style={[styles.collectionToggle, styles.tripActionButton, { backgroundColor: theme.primary }]}
        >
          <Text style={[styles.collectionToggleText, { color: theme.primaryText }]}>+ Add expense</Text>
        </Pressable>
      </View>
      {showCollectionForm ? (
        <View style={[styles.collectionForm, themed.collectionForm]}>
          <Text style={[styles.formTitle, themed.formTitle]}>{editingCollectionId ? 'Edit freight collection' : 'New freight collection'}</Text>
          <View style={styles.collectionTypeChoices}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: collectionType === 'advance' }}
              onPress={() => setCollectionType('advance')}
              style={[styles.collectionTypeChoice, themed.collectionTypeChoice, collectionType === 'advance' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
            >
              <Text style={[styles.collectionTypeChoiceText, themed.collectionTypeChoiceText, collectionType === 'advance' && { color: theme.primaryText }]}>Advance</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: collectionType === 'subsequent' }}
              onPress={() => setCollectionType('subsequent')}
              style={[styles.collectionTypeChoice, themed.collectionTypeChoice, collectionType === 'subsequent' && { backgroundColor: theme.primary, borderColor: theme.primary }]}
            >
              <Text style={[styles.collectionTypeChoiceText, themed.collectionTypeChoiceText, collectionType === 'subsequent' && { color: theme.primaryText }]}>Subsequent</Text>
            </Pressable>
          </View>
          <FormField label={`AMOUNT RECEIVED (${trip.currencyCode})`} value={collectionAmount} onChangeText={setCollectionAmount} placeholder={trip.currencyCode === "JPY" ? "e.g. 15000" : trip.currencyCode === "BHD" || trip.currencyCode === "KWD" ? "e.g. 15000.125" : "e.g. 15000.00"} keyboardType="decimal-pad" />
          <DateField label="COLLECTION DATE" value={collectionDate} onChange={setCollectionDate} />
          <FormField label="NOTE · OPTIONAL" value={collectionNote} onChangeText={setCollectionNote} placeholder="Who paid or any reference" />
          <Pressable
            accessibilityRole="button"
            disabled={savingCollection}
            onPress={() => void handleSaveCollection()}
            style={[styles.saveButton, { backgroundColor: theme.success }, savingCollection && styles.disabledButton]}
          >
            <Text style={styles.saveButtonText}>{savingCollection ? 'Saving collection…' : editingCollectionId ? 'Update collection' : 'Save collection'}</Text>
          </Pressable>
        </View>
      ) : null}
      {financialResult.valid ? (
        <View style={[styles.tripEconomicsCard, themed.tripEconomicsCard]}>
          <View style={styles.tripEconomicsHeader}>
            <Text style={[styles.tripEconomicsHeading, themed.tripEconomicsHeading]}>TRIP MONEY SUMMARY</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="How trip money calculations work" hitSlop={8}
              onPress={() => setShowTripMoneyInfo(true)}
              style={[styles.tripEconomicsInfoButton, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <Text style={[styles.tripEconomicsInfoText, { color: theme.primary }]}>i</Text>
            </Pressable>
          </View>
          <Text style={[styles.tripEconomicsIntro, themed.tripEconomicsNote]}>A simple breakdown of the freight, money received, trip costs and driver obligation.</Text>

          <Text style={[styles.tripEconomicsSubheading, themed.tripEconomicsHeading]}>1. FREIGHT</Text>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Agreed freight</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{formatMoney(trip.agreedFreightPaise, trip.currencyCode)}</Text>
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Money received</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{formatMoney(financialResult.summary.totalCollectedPaise, trip.currencyCode)}</Text>
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Still to collect</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{formatMoney(financialResult.summary.remainingFreightPaise, trip.currencyCode)}</Text>
          </View>

          <View style={[styles.tripEconomicsDivider, themed.tripEconomicsDivider]} />
          <Text style={[styles.tripEconomicsSubheading, themed.tripEconomicsHeading]}>2. TRIP COSTS</Text>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Operating expenses</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{formatMoney(financialResult.summary.totalOperatingExpensesPaise, trip.currencyCode)}</Text>
          </View>

          <View style={[styles.tripEconomicsDivider, themed.tripEconomicsDivider]} />
          <Text style={[styles.tripEconomicsSubheading, themed.tripEconomicsHeading]}>3. DRIVER PAYMENT</Text>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Agreed driver payment</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{settlement ? formatMoney(financialResult.summary.driverPaymentDuePaise, trip.currencyCode) : 'Not recorded'}</Text>
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Actually paid</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{formatMoney(financialResult.summary.totalDriverPaidPaise, trip.currencyCode)}</Text>
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsLabel, themed.tripEconomicsLabel]}>Still payable</Text>
            <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>{settlement ? formatMoney(financialResult.summary.remainingDriverPaymentPaise, trip.currencyCode) : 'Not recorded'}</Text>
          </View>

          <View style={[styles.tripEconomicsDivider, themed.tripEconomicsDivider]} />
          <Text style={[styles.tripEconomicsSubheading, themed.tripEconomicsHeading]}>4. RESULT</Text>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsContributionLabel, themed.tripEconomicsContributionLabel]}>Estimated trip contribution</Text>
            {settlement ? (
              <Text style={[styles.tripEconomicsContributionValue, themed.tripEconomicsContributionValue]}>{formatMoney(financialResult.summary.tripContributionPaise, trip.currencyCode)}</Text>
            ) : (
              <Text style={[styles.tripEconomicsValue, themed.tripEconomicsValue]}>Driver payment needed</Text>
            )}
          </View>
          <View style={styles.tripEconomicsRow}>
            <Text style={[styles.tripEconomicsContributionLabel, themed.tripEconomicsContributionLabel]}>Recorded cash position</Text>
            <Text style={[styles.tripEconomicsContributionValue, financialResult.summary.recordedCashPositionPaise < 0 && styles.financialErrorValue]}>{formatMoney(financialResult.summary.recordedCashPositionPaise, trip.currencyCode)}</Text>
          </View>
          
        </View>
      ) : (
        <Text style={[styles.financialError, themed.financialError]}>Trip financial summary unavailable: {financialResult.errors.join(' ')}</Text>
      )}
      <Modal
        visible={showTripMoneyInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTripMoneyInfo(false)}
      >
        <View style={styles.tripMoneyInfoOverlay}>
          <View style={[styles.tripMoneyInfoModal, { backgroundColor: theme.surface, borderColor: theme.line }]}>
            <View style={styles.tripMoneyInfoModalHeader}>
              <View style={styles.tripMoneyInfoTitleWrap}>
                <Text style={[styles.tripMoneyInfoTitle, { color: theme.text }]}>Understanding trip money</Text>
                <Text style={[styles.tripMoneyInfoSubtitle, { color: theme.muted }]}>What each figure means</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close explanation" onPress={() => setShowTripMoneyInfo(false)}
                style={[styles.tripMoneyInfoClose, { backgroundColor: theme.subtle }]}>
                <Text style={[styles.tripMoneyInfoCloseText, { color: theme.text }]}>×</Text>
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.tripMoneyInfoContent}>
              <View style={[styles.tripMoneyInfoSection, { backgroundColor: theme.subtle }]}>
                <Text style={[styles.tripMoneyInfoSectionTitle, { color: theme.primary }]}>1. Estimated trip contribution</Text>
                <Text style={[styles.tripMoneyInfoBody, { color: theme.text }]}>What the trip is expected to contribute after its recorded operating costs and the full agreed driver payment.</Text>
                <Text style={[styles.tripMoneyInfoFormula, { color: theme.text }]}>Agreed freight − operating expenses − agreed driver payment</Text>
                <Text style={[styles.tripMoneyInfoFootnote, { color: theme.muted }]}>Shown only after an agreed driver payment has been recorded.</Text>
              </View>
              <View style={[styles.tripMoneyInfoSection, { backgroundColor: theme.subtle }]}>
                <Text style={[styles.tripMoneyInfoSectionTitle, { color: theme.primary }]}>2. Recorded cash position</Text>
                <Text style={[styles.tripMoneyInfoBody, { color: theme.text }]}>The money movement recorded so far. It uses payments actually received and paid, not the full amount still owed.</Text>
                <Text style={[styles.tripMoneyInfoFormula, { color: theme.text }]}>Collections received − operating expenses − driver payments made</Text>
              </View>
              <View style={[styles.tripMoneyInfoSection, { backgroundColor: theme.subtle }]}>
                <Text style={[styles.tripMoneyInfoSectionTitle, { color: theme.warning }]}>Important to remember</Text>
                <Text style={[styles.tripMoneyInfoBody, { color: theme.text }]}>These are trip-level operating figures, not net business profit. They do not include every vehicle cost, business overhead or tax.</Text>
                <Text style={[styles.tripMoneyInfoBody, { color: theme.text }]}>If driver allowance is already entered as an expense, keep it separate from the agreed driver trip payment. Do not record the same payment twice.</Text>
              </View>
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setShowTripMoneyInfo(false)}
              style={[styles.tripMoneyInfoDone, { backgroundColor: theme.primary }]}>
              <Text style={[styles.tripMoneyInfoDoneText, { color: theme.primaryText }]}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <View style={[styles.settlementCard, themed.settlementCard]}>
        <View style={styles.settlementHeader}>
          <View style={styles.settlementHeaderText}>
            <View style={styles.metricIconRow}>
              <SymbolView name={{ ios: 'steeringwheel', android: 'person', web: 'person' }} tintColor={theme.muted} size={15} />
              <Text style={[styles.settlementTitle, themed.settlementTitle]}>DRIVER SETTLEMENT</Text>
            </View>
            <Text style={[styles.settlementSubTitle, themed.settlementSubTitle]}>Separate from driver allowance and trip expenses</Text>
          </View>
          <View style={styles.settlementHeaderActions}>
            <View style={styles.settlementAmounts}>
              <Text style={[styles.settlementOutstanding, themed.settlementOutstanding]}>{settlement ? formatMoney(settlement.outstandingPaise, trip.currencyCode) : 'Not set'}</Text>
              {settlement ? <Text style={[styles.settlementSubTitle, themed.settlementSubTitle]}>Outstanding</Text> : null}
            </View>
            {settlement && isWorkspaceOwner ? <Pressable accessibilityRole="button" accessibilityLabel="Delete driver settlement" hitSlop={8}
              onPress={() => onDeleteSettlement(settlement)}
              style={[styles.iconEditButton, { backgroundColor: theme.surface, borderColor: theme.line }]}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={14} />
            </Pressable> : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Edit driver settlement" hitSlop={8}
              onPress={() => {
                setDueAmount(settlement ? (settlement.amountDuePaise / (10 ** getCurrencyMinorUnitDigits(trip.currencyCode))).toFixed(getCurrencyMinorUnitDigits(trip.currencyCode)) : '');
                setSettlementNote(settlement?.note ?? '');
                setShowSettlementForm(true);
              }}
              style={[styles.iconEditButton, { backgroundColor: theme.surface, borderColor: theme.line }]}
            >
              <SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} tintColor={theme.primary} size={15} />
            </Pressable>
          </View>
        </View>
        {settlement ? (
          <>
            <View style={styles.settlementStats}>
              <Text style={[styles.settlementStat, themed.settlementStat]}>Agreed: {formatMoney(settlement.amountDuePaise, trip.currencyCode)}</Text>
              <Text style={[styles.settlementStat, themed.settlementStat]}>Paid: {formatMoney(settlement.totalPaidPaise, trip.currencyCode)}</Text>
            </View>
            {settlementPayments.map((payment) => (
              <View key={payment.id} style={[styles.paymentRow, themed.paymentRow]}>
                <View style={styles.collectionDetails}>
                  <Text style={[styles.paymentDate, themed.paymentDate]}>{formatTripDate(payment.paidDate)}</Text>
                  {payment.note ? <Text style={[styles.collectionNote, themed.collectionNote]}>{payment.note}</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Text style={[styles.paymentAmount, themed.paymentAmount]}>{formatMoney(payment.amountPaise, trip.currencyCode)}</Text>
                  {isWorkspaceOwner ? <Pressable accessibilityRole="button" accessibilityLabel="Delete driver payment" hitSlop={8}
                    onPress={() => onDeleteSettlementPayment(payment)}
                    style={[styles.iconEditButton, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                    <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={theme.danger} size={13} />
                  </Pressable> : null}
                </View>
              </View>
            ))}
            {settlement.outstandingPaise > 0 ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPaymentForm }}
                  onPress={() => setShowPaymentForm((visible) => !visible)}
                  style={[styles.collectionToggle, themed.collectionToggle]}
                >
                  <Text style={[styles.collectionToggleText, themed.collectionToggleText]}>{showPaymentForm ? 'Close payment form' : '+ Record a payment'}</Text>
                </Pressable>
                {showPaymentForm ? (
                  <View style={[styles.paymentForm, themed.paymentForm]}>
                    <Text style={[styles.formTitle, themed.formTitle]}>Record a payment</Text>
                    <FormField label={`AMOUNT PAID (${trip.currencyCode})`} value={paymentAmount} onChangeText={setPaymentAmount} placeholder={trip.currencyCode === "JPY" ? "e.g. 5000" : trip.currencyCode === "BHD" || trip.currencyCode === "KWD" ? "e.g. 5000.125" : "e.g. 5000.00"} keyboardType="decimal-pad" />
                    <DateField label="PAYMENT DATE" value={paymentDate} onChange={setPaymentDate} />
                    <FormField label="NOTE · OPTIONAL" value={paymentNote} onChangeText={setPaymentNote} placeholder="Cash, bank transfer reference, etc." />
                    <Pressable accessibilityRole="button" disabled={savingPayment} onPress={() => void handleAddSettlementPaymentForm()} style={[styles.saveButton, { backgroundColor: theme.success }, savingPayment && styles.disabledButton]}>
                      <Text style={styles.saveButtonText}>{savingPayment ? 'Saving payment…' : 'Save driver payment'}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : <Text style={[styles.settledNote, themed.settledNote]}>Driver payment fully settled.</Text>}
          </>
        ) : <Text style={[styles.noCollections, themed.noCollections]}>No driver trip payment due recorded yet.</Text>}
        {!settlement ? (
          <Pressable accessibilityRole="button" onPress={() => {
            setDueAmount('');
            setSettlementNote('');
            setShowSettlementForm((visible) => !visible);
          }} style={[styles.collectionToggle, themed.collectionToggle]}>
            <Text style={[styles.collectionToggleText, themed.collectionToggleText]}>{showSettlementForm ? 'Close settlement form' : '+ Set driver payment due'}</Text>
          </Pressable>
        ) : null}
        {showSettlementForm ? (
          <View style={[styles.paymentForm, themed.paymentForm]}>
            <Text style={[styles.formTitle, themed.formTitle]}>{settlement ? 'Update agreed payment' : 'Agreed driver trip payment'}</Text>
            <FormField label={`AMOUNT DUE (${trip.currencyCode})`} value={dueAmount} onChangeText={setDueAmount} placeholder={trip.currencyCode === "JPY" ? "e.g. 8000" : trip.currencyCode === "BHD" || trip.currencyCode === "KWD" ? "e.g. 8000.125" : "e.g. 8000.00"} keyboardType="decimal-pad" />
            <FormField label="NOTE · OPTIONAL" value={settlementNote} onChangeText={setSettlementNote} placeholder="Agreed trip payment details" />
            <Pressable accessibilityRole="button" disabled={savingSettlement} onPress={() => void handleSaveSettlementForm()} style={[styles.saveButton, { backgroundColor: theme.success }, savingSettlement && styles.disabledButton]}>
              <Text style={styles.saveButtonText}>{savingSettlement ? 'Saving…' : 'Save amount due'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
      <View style={styles.tripFooter}>
        <View>
          <Text style={[styles.freightLabel, themed.freightLabel]}>AGREED FREIGHT</Text>
          <Text style={[styles.freightValue, themed.freightValue]}>{formatMoney(trip.agreedFreightPaise, trip.currencyCode)}</Text>
        </View>
        {active ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onComplete(trip)}
            style={[styles.completeButton, themed.completeButton]}
          >
            <Text style={[styles.completeButtonText, themed.completeButtonText]}>Complete trip</Text>
          </Pressable>
        ) : scheduled ? (
          <Text style={[styles.completedNote, themed.completedNote]}>Starts {formatTripDate(trip.tripDate)}</Text>
        ) : (
          <Text style={[styles.completedNote, themed.completedNote]}>History saved</Text>
        )}
      </View>
      {trip.notes ? <Text style={[styles.tripNotes, themed.tripNotes]}>{trip.notes}</Text> : null}
      </View>
      ) : null}
    </View>
  );
}

export default function TripsScreen() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const themed = {
    eyebrow: { color: theme.faint },
    subtitle: { color: theme.muted },
    loadingText: { color: theme.muted },
    sectionTitle: { color: theme.text },
    sectionCount: { color: theme.muted },
    emptyCard: { backgroundColor: theme.surface, borderColor: theme.line },
    emptyTitle: { color: theme.text },
    emptyDescription: { color: theme.muted },
    historyHint: { color: theme.faint },
    errorText: { color: theme.danger },
  };
  const database = useSQLiteContext();
  const { showAlert } = useAppAlert();
  const [additionalCompletedTrips, setAdditionalCompletedTrips] = useState<TripRecord[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const syncNow = useWorkspaceSync();
  const [loadingMore, setLoadingMore] = useState(false);
  const [showAllActiveTrips, setShowAllActiveTrips] = useState(false);
  const [showTripHistory, setShowTripHistory] = useState(false);

  const tripListQuery = useCallback(async (db: Parameters<typeof listTrips>[0]) => {
    const [tripRecords, completedCount] = await Promise.all([
      listTrips(db, TRIP_HISTORY_PAGE_SIZE, 0),
      countCompletedTrips(db),
    ]);
    return { trips: tripRecords, completedTripCount: completedCount };
  }, []);
  const {
    data: tripListData,
    loading: tripsLoading,
    error: tripsQueryError,
    refresh: refreshTrips,
  } = useSQLiteQuery(tripListQuery, ['trips', 'drivers']);
  const {
    data: financeData,
    loading: financeLoading,
    error: financeQueryError,
    refresh: refreshFinance,
  } = useTripFinanceQuery();
  const collections = financeData?.collections ?? [];
  const expenses = financeData?.expenses ?? [];
  const settlements = financeData?.settlements ?? [];
  const completedTripCount = tripListData?.completedTripCount ?? 0;
  const trips = useMemo(() => {
    const firstPage = tripListData?.trips ?? [];
    const firstPageIds = new Set(firstPage.map((trip) => trip.id));
    return [...firstPage, ...additionalCompletedTrips.filter((trip) => !firstPageIds.has(trip.id))];
  }, [tripListData, additionalCompletedTrips]);
  const loading = tripsLoading || financeLoading;
  const queryError = tripsQueryError || financeQueryError;
  const refresh = useCallback(async () => {
    const [tripResult, financeResult] = await Promise.all([refreshTrips(), refreshFinance()]);
    return tripResult && financeResult ? true : null;
  }, [refreshTrips, refreshFinance]);
  const visibleLoadError = loadError || queryError || '';

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await syncNow();
      await refresh();
      setLoadError('');
    } catch {
      await refresh().catch(() => undefined);
      setLoadError('Could not check for cloud updates. Showing the latest saved trips on this device.');
    } finally {
      setRefreshing(false);
    }
  }, [refresh, syncNow]);

  const activeTrips = trips.filter((trip) => trip.status === 'in_progress');
  const scheduledTrips = trips.filter((trip) => trip.status === 'scheduled');
  const completedTrips = trips.filter((trip) => trip.status === 'completed');
  const visibleActiveTrips = showAllActiveTrips
    ? activeTrips
    : activeTrips.slice(0, ACTIVE_TRIP_PREVIEW_COUNT);

  async function handleLoadMoreTrips() {
    if (loadingMore || completedTrips.length >= completedTripCount) return;
    setLoadingMore(true);
    try {
      const [nextTrips, nextCount] = await Promise.all([
        listTrips(database, TRIP_HISTORY_PAGE_SIZE, completedTrips.length),
        countCompletedTrips(database),
      ]);
      setAdditionalCompletedTrips((currentTrips) => {
        const existingIds = new Set([
          ...(tripListData?.trips ?? []).map((trip) => trip.id),          ...currentTrips.map((trip) => trip.id),
        ]);
        return [...currentTrips, ...nextTrips.filter(
          (trip) => trip.status === 'completed' && !existingIds.has(trip.id),
        )];
      });
      if (nextCount !== completedTripCount) await refreshTrips();
      setLoadError('');
    } catch {
      setLoadError('Could not load more trip history. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  }

  function renderTripCard(trip: TripRecord) {
    const settlement = settlements.find((item) => item.tripId === trip.id);
    return (
      <TripCard
        key={trip.id}
        trip={trip}
        tripNumber={formatTripNumber(trip.sequenceNumber)}
        expanded={false}
        onToggle={() => router.push({ pathname: '/trip-details', params: { tripId: trip.id } })}
        collections={collections.filter((item) => item.tripId === trip.id)}
        expenses={expenses.filter((item) => item.tripId === trip.id)}
        settlement={settlement}
        settlementPayments={[]}
        onComplete={() => undefined}
        onAddCollection={async () => undefined}
        onUpdateCollection={async () => undefined}
        onSaveSettlement={async () => undefined}
        onAddSettlementPayment={async () => undefined}
        onDeleteTrip={(item) => showAlert({ title: 'Delete this trip?', message: 'The trip and its linked collections, expenses, driver settlement and payments will move to Deleted Items together.', actions: [
          { label: 'Cancel', style: 'cancel' },
          { label: 'Move to Deleted Items', style: 'destructive', onPress: () => {
            void softDeleteTrip(database, item.id).then(async () => {
              setAdditionalCompletedTrips((current) => current.filter((trip) => trip.id !== item.id));
              await refreshTrips();
              showAlert({ title: 'Trip moved to Deleted Items', message: 'You can restore it from Settings → Deleted Items.' });
            }).catch((error: unknown) => showAlert({ title: 'Could not delete trip', message: error instanceof Error ? error.message : 'Please try again.' }));
          }},
        ]})}
        onDeleteCollection={() => undefined}
        onDeleteSettlement={() => undefined}
        onDeleteSettlementPayment={() => undefined}
      />
    );
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: theme.page }]}>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}>
        <ScreenHeader eyebrow="OPERATIONS" title="Trips" subtitle="Your active journeys and completed trip history."
          rightContent={<Pressable accessibilityRole="button" accessibilityLabel="Create a new trip" onPress={() => router.push('/trip-create')} style={[styles.newTripButton, { backgroundColor: theme.primary }]}><Text numberOfLines={1} style={[styles.newTripButtonText, { color: theme.primaryText }]}>+ New trip</Text></Pressable>}
        />

        {visibleLoadError ? <Text style={[styles.errorText, themed.errorText]}>{visibleLoadError}</Text> : null}
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.primary} />
            <Text style={[styles.loadingText, themed.loadingText]}>Loading trips…</Text>
          </View>
        ) : (
          <>
            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>In progress</Text>
              <Text style={[styles.sectionCount, themed.sectionCount]}>{activeTrips.length}</Text>
            </View>
            {activeTrips.length ? visibleActiveTrips.map(renderTripCard) : (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>🛣️</Text>
                <Text style={[styles.emptyTitle, themed.emptyTitle]}>No active trips</Text>
                <Text style={[styles.emptyDescription, themed.emptyDescription]}>Create a trip when the truck starts a new journey.</Text>
              </View>
            )}
            {activeTrips.length > ACTIVE_TRIP_PREVIEW_COUNT ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showAllActiveTrips }}
                onPress={() => setShowAllActiveTrips((visible) => !visible)}
                style={[styles.loadMoreButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
              >
                <Text style={[styles.loadMoreButtonText, { color: theme.primary }]}>
                  {showAllActiveTrips
                    ? 'Show fewer active trips'
                    : `View all active trips (${activeTrips.length})`}
                </Text>
              </Pressable>
            ) : null}

            {scheduledTrips.length ? (
              <>
                <View style={styles.sectionHeading}>
                  <Text style={[styles.sectionTitle, themed.sectionTitle]}>Scheduled</Text>
                  <Text style={[styles.sectionCount, themed.sectionCount]}>{scheduledTrips.length}</Text>
                </View>
                {scheduledTrips.map(renderTripCard)}
              </>
            ) : null}

            <View style={styles.sectionHeading}>
              <Text style={[styles.sectionTitle, themed.sectionTitle]}>Trip history</Text>
              <Text style={[styles.sectionCount, themed.sectionCount]}>{completedTripCount}</Text>
            </View>
            {completedTripCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showTripHistory }}
                onPress={() => setShowTripHistory((visible) => !visible)}
                style={[styles.loadMoreButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
              >
                <Text style={[styles.loadMoreButtonText, { color: theme.primary }]}>
                  {showTripHistory
                    ? 'Hide trip history'
                    : `View completed trips (${Math.min(completedTripCount, TRIP_HISTORY_PAGE_SIZE)} of ${completedTripCount})`}
                </Text>
              </Pressable>
            ) : (
              <Text style={[styles.historyHint, themed.historyHint]}>Completed trips will stay here for future reference.</Text>
            )}
            {showTripHistory ? (
              <>
                {completedTrips.map(renderTripCard)}
                <Text style={[styles.historyHint, themed.historyHint]}>
                  Showing {completedTrips.length} of {completedTripCount} completed trips
                </Text>
                {completedTrips.length < completedTripCount ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ disabled: loadingMore }}
                    disabled={loadingMore}
                    onPress={handleLoadMoreTrips}
                    style={[styles.loadMoreButton, { backgroundColor: theme.subtle, borderColor: theme.line }]}
                  >
                    {loadingMore ? <ActivityIndicator color={theme.primary} /> : null}
                    <Text style={[styles.loadMoreButtonText, { color: theme.primary }]}>
                      {loadingMore ? 'Loading trips…' : 'See more trips'}
                    </Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
          </>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: ReturnType<typeof useAppTheme>) { return StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingTop: 24, paddingBottom: 36, gap: 12 },
  eyebrow: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.5 },
  title: { color: theme.heading, fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: theme.muted, fontSize: 13, lineHeight: 20, marginBottom: 5 },
  newTripButton: { minHeight: 44, minWidth: 112, flexShrink: 0, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 0 },
  newTripButtonText: { color: theme.primaryText, fontSize: 12, fontWeight: '900', includeFontPadding: false },
  formCard: { backgroundColor: theme.surface, borderRadius: 17, borderWidth: 1, borderColor: theme.line, padding: 15, gap: 13 },
  formTitle: { color: theme.text, fontSize: 16, fontWeight: '900' },
  field: { gap: 6 },
  fieldLabel: { color: theme.muted, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  input: { minHeight: 48, borderWidth: 1, borderColor: theme.line, borderRadius: 11, paddingHorizontal: 12, color: theme.text, backgroundColor: theme.input, fontSize: 13 },
  multiline: { minHeight: 76, paddingTop: 12 },
  formHint: { color: theme.faint, fontSize: 10, lineHeight: 15 },
  driverDropdown: { minHeight: 48, borderWidth: 1, borderColor: theme.line, borderRadius: 11, paddingHorizontal: 12, backgroundColor: theme.input, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  driverDropdownValue: { color: theme.text, fontSize: 13, fontWeight: '700' },
  driverDropdownPlaceholder: { color: theme.faint, fontSize: 13 },
  driverOptions: { borderWidth: 1, borderColor: theme.line, borderRadius: 11, backgroundColor: theme.surface, overflow: 'hidden' },
  driverOption: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 9, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: theme.line, gap: 2 },
  driverOptionSelected: { backgroundColor: theme.subtle },
  driverOptionName: { color: theme.text, fontSize: 12, fontWeight: '800' },
  driverOptionNameSelected: { color: theme.primary },
  driverOptionPhone: { color: theme.muted, fontSize: 10 },
  tripDriverLine: { color: theme.muted, fontSize: 11, fontWeight: '800' },
  saveButton: { minHeight: 48, justifyContent: 'center', backgroundColor: theme.success, paddingVertical: 15, borderRadius: 12, alignItems: 'center' },
  saveButtonText: { color: theme.primaryText, fontSize: 13, fontWeight: '900' },
  disabledButton: { opacity: 0.6 },
  errorText: { fontSize: 12, lineHeight: 18 },
  loading: { padding: 30, alignItems: 'center', gap: 10 },
  loadingText: { fontSize: 12 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9 },
  sectionTitle: { color: theme.heading, fontSize: 16, fontWeight: '900' },
  sectionCount: { color: theme.muted, fontSize: 11, fontWeight: '800' },
  tripCard: { backgroundColor: theme.surface, borderRadius: 18, borderWidth: 1, borderColor: theme.line, borderLeftWidth: 4, padding: 14, gap: 13, shadowColor: theme.heading, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 9, elevation: 2 },
  activeTripCard: { borderLeftColor: theme.success },
  completedTripCard: { borderLeftColor: theme.faint, backgroundColor: theme.surface },
  tripSummary: { gap: 11 },
  tripSummaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripStatusActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  iconEditButton: { width: 32, height: 32, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tripNumberWrap: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  tripNumber: { color: theme.primary, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  tripSummaryRoute: { flex: 1, justifyContent: 'space-between', gap: 10 },
  tripSummaryPlace: { fontSize: 14, fontWeight: '900' },
  routePanel: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, minHeight: 72 },
  routeIconRail: { width: 18, alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingVertical: 3 },
  routeRailLine: { width: 2, flex: 1, marginVertical: 3, borderRadius: 2 },
  routeLabelColumn: { justifyContent: 'space-between', alignSelf: 'stretch', alignItems: 'flex-end' },
  routeEndpointLabel: { color: theme.faint, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
  statusPill: { borderRadius: 20, paddingHorizontal: 9, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 5 },
  tripSummaryBottom: { flexDirection: 'row', gap: 7 },
  tripMetricTile: { flex: 1, minWidth: 0, borderRadius: 11, paddingHorizontal: 9, paddingVertical: 10, gap: 6 },
  tripDateTile: { backgroundColor: theme.subtle },
  tripFreightTile: { backgroundColor: theme.subtle },
  tripBalanceTile: { backgroundColor: theme.subtle },
  tripBalanceDue: { backgroundColor: theme.subtle },
  tripBalanceClear: { backgroundColor: theme.subtle },
  metricIconRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tripSummaryLabel: { color: theme.faint, fontSize: 8, fontWeight: '900', letterSpacing: 0.35 },
  tripSummaryDate: { fontSize: 10, fontWeight: '800' },
  tripSummaryFreight: { fontSize: 12, fontWeight: '900' },
  tripSummaryBalance: { fontSize: 12, fontWeight: '900' },
  tripBalanceSettled: { color: theme.success },
  tripSummaryFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8 },
  tripSummaryAction: { color: theme.primary, fontSize: 10, fontWeight: '900' },
  tripDetails: { gap: 13, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12 },
  tripTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tripDate: { color: theme.faint, fontSize: 11, fontWeight: '700' },
  activePill: {},
  completedPill: {},
  statusText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  activeText: {},
  completedText: {},
  route: { gap: 7 },
  routePoint: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  originDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.success },
  destinationDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.primary },
  routeLine: { height: 11, width: 1, backgroundColor: theme.line, marginLeft: 3 },
  routeText: { color: theme.text, fontSize: 15, fontWeight: '800' },
  settlementCard: { backgroundColor: theme.subtle, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 10 },
  settlementHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  settlementHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  settlementHeaderText: { flex: 1, gap: 3 },
  settlementTitle: { color: theme.text, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  settlementSubTitle: { color: theme.muted, fontSize: 9 },
  settlementAmounts: { alignItems: 'flex-end', gap: 2 },
  settlementOutstanding: { color: theme.warning, fontSize: 15, fontWeight: '900' },
  settlementStats: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  settlementStat: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 7 },
  paymentDate: { color: theme.muted, fontSize: 10, fontWeight: '800' },
  paymentAmount: { color: theme.success, fontSize: 11, fontWeight: '900' },
  paymentForm: { backgroundColor: theme.surface, borderRadius: 10, borderWidth: 1, borderColor: theme.line, padding: 10, gap: 9 },
  settledNote: { color: theme.success, fontSize: 10, fontWeight: '800' },
  tripEconomicsCard: { backgroundColor: theme.subtle, borderWidth: 1, borderColor: theme.line, borderRadius: 12, padding: 12, gap: 9 },
  tripEconomicsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tripEconomicsInfoButton: { width: 30, height: 30, flexGrow: 0, flexShrink: 0, alignSelf: 'flex-end', borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tripEconomicsInfoText: { fontSize: 15, fontWeight: '900' },
  tripMoneyInfoOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.48)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  tripMoneyInfoModal: { width: '100%', maxWidth: 440, maxHeight: '82%', borderRadius: 20, borderWidth: 1, padding: 18, gap: 14 },
  tripMoneyInfoModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  tripMoneyInfoTitleWrap: { flex: 1, gap: 3 },
  tripMoneyInfoTitle: { fontSize: 18, fontWeight: '900' },
  tripMoneyInfoSubtitle: { fontSize: 12 },
  tripMoneyInfoClose: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tripMoneyInfoCloseText: { fontSize: 22, lineHeight: 25 },
  tripMoneyInfoContent: { gap: 10, paddingBottom: 2 },
  tripMoneyInfoSection: { borderRadius: 13, padding: 13, gap: 7 },
  tripMoneyInfoSectionTitle: { fontSize: 12, fontWeight: '900' },
  tripMoneyInfoBody: { fontSize: 12, lineHeight: 18 },
  tripMoneyInfoFormula: { fontSize: 12, lineHeight: 18, fontWeight: '900' },
  tripMoneyInfoFootnote: { fontSize: 11, lineHeight: 16 },
  tripMoneyInfoDone: { minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  tripMoneyInfoDoneText: { fontSize: 13, fontWeight: '900' },
  tripEconomicsHeading: { color: theme.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  tripEconomicsSubheading: { color: theme.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.7, marginTop: 3 },
  tripEconomicsIntro: { color: theme.muted, fontSize: 10, lineHeight: 15 },
  tripEconomicsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tripEconomicsLabel: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  tripEconomicsValue: { color: theme.text, fontSize: 11, fontWeight: '800' },
  tripEconomicsDivider: { height: 1, backgroundColor: theme.line },
  tripEconomicsContributionLabel: { color: theme.text, fontSize: 11, fontWeight: '900', flex: 1 },
  tripEconomicsContributionValue: { color: theme.success, fontSize: 14, fontWeight: '900' },
  tripEconomicsNote: { color: theme.muted, fontSize: 9, lineHeight: 14 },
  financialError: { color: theme.danger, fontSize: 10, lineHeight: 15 },
  financialErrorValue: { color: theme.danger },
  collectionSummary: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4, backgroundColor: theme.subtle, borderRadius: 12, padding: 11 },
  financialSummaryMetric: { flex: 1, gap: 3 },
  collectionTotal: { color: theme.success, fontSize: 16, fontWeight: '900', marginTop: 3 },
  remainingBlock: { alignItems: 'flex-end' },
  remainingValue: { color: theme.primary, fontSize: 16, fontWeight: '900', marginTop: 3 },
  collectionList: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8, gap: 9 },
  collectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  collectionRowActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  collectionDetails: { flex: 1, gap: 2 },
  collectionType: { color: theme.text, fontSize: 11, fontWeight: '800' },
  collectionDate: { color: theme.muted, fontSize: 10 },
  collectionNote: { color: theme.muted, fontSize: 10 },
  collectionAmount: { color: theme.success, fontSize: 12, fontWeight: '900' },
  noCollections: { color: theme.faint, fontSize: 10, paddingVertical: 2 },
  tripActionRow: { flexDirection: 'row', gap: 8 },
  tripActionButton: { flex: 1 },
  collectionToggle: { minHeight: 44, justifyContent: 'center', backgroundColor: theme.subtle, borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  collectionToggleText: { color: theme.primary, fontSize: 11, fontWeight: '900' },
  collectionForm: { backgroundColor: theme.subtle, borderRadius: 12, borderWidth: 1, borderColor: theme.line, padding: 12, gap: 11 },
  collectionTypeChoices: { flexDirection: 'row', gap: 8 },
  collectionTypeChoice: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 9, borderWidth: 1, borderColor: theme.line, paddingVertical: 10, alignItems: 'center', backgroundColor: theme.surface },
  collectionTypeChoiceSelected: {},
  collectionTypeChoiceText: { color: theme.muted, fontSize: 11, fontWeight: '800' },
  collectionTypeChoiceTextSelected: {},
  tripFooter: { borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  freightLabel: { color: theme.faint, fontSize: 9, fontWeight: '900', letterSpacing: 0.7 },
  freightValue: { color: theme.heading, fontSize: 17, fontWeight: '900', marginTop: 3 },
  completeButton: { minHeight: 44, justifyContent: 'center', backgroundColor: theme.subtle, paddingHorizontal: 13, paddingVertical: 11, borderRadius: 10 },
  completeButtonText: { color: theme.primary, fontSize: 11, fontWeight: '900' },
  completedNote: { color: theme.muted, fontSize: 10, fontWeight: '700' },
  tripNotes: { color: theme.muted, fontSize: 11, lineHeight: 16 },
  emptyCard: { borderRadius: 16, borderWidth: 1, padding: 22, alignItems: 'center', gap: 8 },
  emptyIcon: { fontSize: 28 },
  emptyTitle: { fontSize: 14, fontWeight: '900' },
  emptyDescription: { fontSize: 11, lineHeight: 17, textAlign: 'center' },
  historyHint: { color: theme.faint, fontSize: 11, lineHeight: 17, paddingVertical: 6 },
  loadMoreButton: { minHeight: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadMoreButtonText: { fontSize: 12, fontWeight: '900' },
});
}