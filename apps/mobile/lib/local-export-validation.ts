import type { TruckDeskLocalExport } from './database';

const TABLE_KEYS = [
  'trucks',
  'drivers',
  'truckDriverAssignments',
  'trips',
  'tripCollections',
  'tripExpenses',
  'driverSettlements',
  'driverSettlementPayments',
] as const;

type Row = Record<string, unknown>;

function fail(message: string): never {
  throw new Error(`Local restore file rejected: ${message}`);
}

function isObject(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(value: Row, keys: readonly string[], label: string): void {
  const expected = new Set(keys);
  for (const key of Object.keys(value)) {
    if (!expected.has(key)) fail(`${label} contains unsupported field "${key}".`);
  }
  for (const key of keys) {
    if (!(key in value)) fail(`${label} is missing required field "${key}".`);
  }
}

function text(value: unknown, label: string, nullable = false): void {
  if (nullable && (value === null || value === undefined)) return;
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`${label} must be a non-empty string${nullable ? ' or null' : ''}.`);
  }
}

function validDatePart(value: string): boolean {
  const datePart = value.slice(0, 10);
  const parsed = new Date(`${datePart}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === datePart;
}

function timestamp(value: unknown, label: string, nullable = false): void {
  if (nullable && (value === null || value === undefined)) return;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value) ||
      (!Number.isFinite(Date.parse(value)) || !validDatePart(value))) {
    fail(`${label} must be a valid ISO timestamp${nullable ? ' or null' : ''}.`);
  }
}

function date(value: unknown, label: string): void {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !validDatePart(value)) {
    fail(`${label} must be a valid YYYY-MM-DD date.`);
  }
}

function money(value: unknown, label: string, allowZero: boolean): asserts value is number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    fail(`${label} must be a ${allowZero ? 'non-negative' : 'positive'} safe integer number of minor units.`);
  }
}

function rows(data: Row, key: typeof TABLE_KEYS[number], fields: readonly string[]): Row[] {
  const value = data[key];
  if (!Array.isArray(value)) fail(`data.${key} must be an array.`);
  const ids = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const row = value[index];
    if (!isObject(row)) fail(`data.${key}[${index}] must be an object.`);
    exactKeys(row, fields, `data.${key}[${index}]`);
    text(row.id, `data.${key}[${index}].id`);
    if (ids.has(row.id as string)) fail(`data.${key} contains duplicate id "${row.id}".`);
    ids.add(row.id as string);
  }
  return value;
}

function validateCommon(row: Row, label: string, fields: { text?: string[]; nullableText?: string[]; timestamps?: string[]; nullableTimestamps?: string[] } = {}): void {
  for (const key of fields.text ?? []) text(row[key], `${label}.${key}`);
  for (const key of fields.nullableText ?? []) text(row[key], `${label}.${key}`, true);
  for (const key of fields.timestamps ?? []) timestamp(row[key], `${label}.${key}`);
  for (const key of fields.nullableTimestamps ?? []) timestamp(row[key], `${label}.${key}`, true);
}

export function validateTruckDeskLocalExport(value: unknown): asserts value is TruckDeskLocalExport {
  if (!isObject(value)) fail('the top-level value must be an object.');
  if (value.format !== 'truck-desk-local-export') fail('unknown export format.');
  if (value.formatVersion === 1) {
    exactKeys(value, ['format', 'formatVersion', 'exportedAt', 'databaseSchemaVersion', 'moneyUnit', 'source', 'data'], 'export envelope');
    if (value.databaseSchemaVersion !== 11) fail('format version 1 requires database schema version 11.');
  } else if (value.formatVersion === 2) {
    exactKeys(value, ['format', 'formatVersion', 'sourceDeviceId', 'exportedAt', 'databaseSchemaVersion', 'moneyUnit', 'source', 'data'], 'export envelope');
    if (![12, 13, 14, 15, 16].includes(value.databaseSchemaVersion as number)) fail('format version 2 requires database schema version 12 through 16.');
    if (value.sourceDeviceId !== null &&
        (typeof value.sourceDeviceId !== 'string' ||
         !/^[A-Za-z0-9._:-]{1,180}$/.test(value.sourceDeviceId))) {
      fail('sourceDeviceId must be a valid device identifier or null.');
    }
  } else if (value.formatVersion === 3) {
    exactKeys(value, ['format', 'formatVersion', 'sourceDeviceId', 'exportedAt', 'databaseSchemaVersion', 'moneyUnit', 'source', 'data'], 'export envelope');
    if (![17, 18, 19, 20, 21].includes(value.databaseSchemaVersion as number)) fail('format version 3 requires database schema version 17 through 21.');
    if (value.sourceDeviceId !== null &&
        (typeof value.sourceDeviceId !== 'string' ||
         !/^[A-Za-z0-9._:-]{1,180}$/.test(value.sourceDeviceId))) {
      fail('sourceDeviceId must be a valid device identifier or null.');
    }
  } else {
    fail('unsupported export format version.');
  }
  const expectedMoneyUnit = value.formatVersion === 3 ? 'currency-specific minor units' : 'INR paise';
  if (value.moneyUnit !== expectedMoneyUnit || value.source !== 'local-device-sqlite') fail('export metadata is not supported.');
  timestamp(value.exportedAt, 'exportedAt');
  if (!isObject(value.data)) fail('data must be an object.');
  exactKeys(value.data, TABLE_KEYS, 'data');

  const hasFinancialVoids = Number(value.databaseSchemaVersion) >= 15;
  const hasVehicleArchiveState = Number(value.databaseSchemaVersion) >= 16;
  const hasTripCurrency = Number(value.databaseSchemaVersion) >= 17;
  const hasTripStatusOverride = Number(value.databaseSchemaVersion) >= 19;
  const hasRecoverableDeletion = Number(value.databaseSchemaVersion) >= 20;
  const trucks = rows(value.data, 'trucks', hasVehicleArchiveState
    ? ['id', 'registration_number', 'nickname', 'notes', 'created_at', 'updated_at', 'is_active']
    : ['id', 'registration_number', 'nickname', 'notes', 'created_at', 'updated_at']);
  const drivers = rows(value.data, 'drivers', ['id', 'name', 'phone', 'notes', 'is_active', 'created_at', 'updated_at']);
  const assignments = rows(value.data, 'truckDriverAssignments', ['id', 'truck_id', 'driver_id', 'assigned_at', 'ended_at']);
  const tripFields = ['id', 'truck_id', 'driver_id', 'origin', 'destination', 'trip_date', 'agreed_freight_paise'];
  if (hasTripCurrency) tripFields.push('currency_code');
  tripFields.push('status');
  if (hasTripStatusOverride) tripFields.push('status_override');
  tripFields.push('notes', 'completed_at', 'created_at', 'updated_at');
  if (hasRecoverableDeletion) tripFields.push('deleted_at');
  const trips = rows(value.data, 'trips', tripFields);
  const collectionFields = hasFinancialVoids ? ['id', 'trip_id', 'amount_paise', 'collection_type', 'collected_at', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason'] : ['id', 'trip_id', 'amount_paise', 'collection_type', 'collected_at', 'note', 'created_at', 'updated_at'];
  if (hasRecoverableDeletion) collectionFields.push('deleted_at');
  const collections = rows(value.data, 'tripCollections', collectionFields);
  const expenseFields = hasFinancialVoids ? ['id', 'trip_id', 'amount_paise', 'category', 'incurred_at', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason'] : ['id', 'trip_id', 'amount_paise', 'category', 'incurred_at', 'note', 'created_at', 'updated_at'];
  if (hasRecoverableDeletion) expenseFields.push('deleted_at');
  const expenses = rows(value.data, 'tripExpenses', expenseFields);
  const settlementFields = hasFinancialVoids ? ['id', 'trip_id', 'amount_due_paise', 'note', 'created_at', 'updated_at', 'voided_at', 'void_reason'] : ['id', 'trip_id', 'amount_due_paise', 'note', 'created_at', 'updated_at'];
  if (hasRecoverableDeletion) settlementFields.push('deleted_at');
  const settlements = rows(value.data, 'driverSettlements', settlementFields);
  const paymentFields = hasFinancialVoids ? ['id', 'settlement_id', 'amount_paise', 'paid_at', 'note', 'created_at', 'voided_at', 'void_reason'] : ['id', 'settlement_id', 'amount_paise', 'paid_at', 'note', 'created_at'];
  if (hasRecoverableDeletion) paymentFields.push('deleted_at');
  const payments = rows(value.data, 'driverSettlementPayments', paymentFields);

  const truckIds = new Set(trucks.map((row) => row.id as string));
  const driverIds = new Set(drivers.map((row) => row.id as string));
  const tripIds = new Set(trips.map((row) => row.id as string));
  const settlementIds = new Set(settlements.map((row) => row.id as string));
  const settlementTrips = new Set<string>();

  trucks.forEach((row, i) => {
    validateCommon(row, `trucks[${i}]`, { text: ['registration_number'], nullableText: ['nickname', 'notes'], timestamps: ['created_at', 'updated_at'] });
    if (hasVehicleArchiveState && row.is_active !== 0 && row.is_active !== 1) fail(`trucks[${i}].is_active must be 0 or 1.`);
  });
  drivers.forEach((row, i) => {
    validateCommon(row, `drivers[${i}]`, { text: ['name'], nullableText: ['phone', 'notes'], timestamps: ['created_at', 'updated_at'] });
    if (row.is_active !== 0 && row.is_active !== 1) fail(`drivers[${i}].is_active must be 0 or 1.`);
  });
  assignments.forEach((row, i) => {
    validateCommon(row, `truckDriverAssignments[${i}]`, { text: ['truck_id', 'driver_id'], timestamps: ['assigned_at'], nullableTimestamps: ['ended_at'] });
    if (!truckIds.has(row.truck_id as string) || !driverIds.has(row.driver_id as string)) fail(`truckDriverAssignments[${i}] references a missing truck or driver.`);
    if (row.ended_at !== null && Date.parse(row.ended_at as string) < Date.parse(row.assigned_at as string)) fail(`truckDriverAssignments[${i}] ends before it starts.`);
  });
  trips.forEach((row, i) => {
    validateCommon(row, `trips[${i}]`, { text: ['truck_id', 'driver_id', 'origin', 'destination'], nullableText: ['notes'], timestamps: ['created_at', 'updated_at'], nullableTimestamps: hasRecoverableDeletion ? ['completed_at', 'deleted_at'] : ['completed_at'] });
    date(row.trip_date, `trips[${i}].trip_date`);
    money(row.agreed_freight_paise, `trips[${i}].agreed_freight_paise`, true);
    if (!truckIds.has(row.truck_id as string) || !driverIds.has(row.driver_id as string)) fail(`trips[${i}] references a missing truck or driver.`);
    if (hasTripCurrency && !['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'AUD', 'JPY', 'BHD', 'KWD'].includes(row.currency_code as string)) fail(`trips[${i}].currency_code is invalid.`);
    if (!['in_progress', 'completed', 'cancelled'].includes(row.status as string)) fail(`trips[${i}].status is invalid.`);
  });
  collections.forEach((row, i) => {
    validateCommon(row, `tripCollections[${i}]`, { text: ['trip_id'], nullableText: hasFinancialVoids ? ['note', 'void_reason'] : ['note'], timestamps: ['created_at', 'updated_at'], nullableTimestamps: [...(hasFinancialVoids ? ['voided_at'] : []), ...(hasRecoverableDeletion ? ['deleted_at'] : [])] });
    date(row.collected_at, `tripCollections[${i}].collected_at`);
    money(row.amount_paise, `tripCollections[${i}].amount_paise`, false);
    if (!tripIds.has(row.trip_id as string)) fail(`tripCollections[${i}] references a missing trip.`);
    if (!['advance', 'subsequent'].includes(row.collection_type as string)) fail(`tripCollections[${i}].collection_type is invalid.`);
  });
  expenses.forEach((row, i) => {
    validateCommon(row, `tripExpenses[${i}]`, { text: ['trip_id'], nullableText: hasFinancialVoids ? ['note', 'void_reason'] : ['note'], timestamps: ['created_at', 'updated_at'], nullableTimestamps: [...(hasFinancialVoids ? ['voided_at'] : []), ...(hasRecoverableDeletion ? ['deleted_at'] : [])] });
    date(row.incurred_at, `tripExpenses[${i}].incurred_at`);
    money(row.amount_paise, `tripExpenses[${i}].amount_paise`, false);
    if (!tripIds.has(row.trip_id as string)) fail(`tripExpenses[${i}] references a missing trip.`);
    if (!['diesel', 'toll', 'driver_allowance', 'food', 'loading_unloading', 'repair_maintenance', 'other'].includes(row.category as string)) fail(`tripExpenses[${i}].category is invalid.`);
  });
  settlements.forEach((row, i) => {
    validateCommon(row, `driverSettlements[${i}]`, { text: ['trip_id'], nullableText: hasFinancialVoids ? ['note', 'void_reason'] : ['note'], timestamps: ['created_at', 'updated_at'], nullableTimestamps: [...(hasFinancialVoids ? ['voided_at'] : []), ...(hasRecoverableDeletion ? ['deleted_at'] : [])] });
    money(row.amount_due_paise, `driverSettlements[${i}].amount_due_paise`, true);
    if (!tripIds.has(row.trip_id as string)) fail(`driverSettlements[${i}] references a missing trip.`);
    if ((!hasFinancialVoids || !row.voided_at) && (!hasRecoverableDeletion || !row.deleted_at)) {
      if (settlementTrips.has(row.trip_id as string)) fail(`multiple active driver settlements reference trip "${row.trip_id}".`);
      settlementTrips.add(row.trip_id as string);
    }
  });
  const paymentTotals = new Map<string, number>();
  payments.forEach((row, i) => {
    validateCommon(row, `driverSettlementPayments[${i}]`, { text: ['settlement_id'], nullableText: hasFinancialVoids ? ['note', 'void_reason'] : ['note'], timestamps: ['created_at'], nullableTimestamps: [...(hasFinancialVoids ? ['voided_at'] : []), ...(hasRecoverableDeletion ? ['deleted_at'] : [])] });
    date(row.paid_at, `driverSettlementPayments[${i}].paid_at`);
    money(row.amount_paise, `driverSettlementPayments[${i}].amount_paise`, false);
    if (!settlementIds.has(row.settlement_id as string)) fail(`driverSettlementPayments[${i}] references a missing settlement.`);
    const excluded = (hasFinancialVoids && row.voided_at) || (hasRecoverableDeletion && row.deleted_at);
    const next = (paymentTotals.get(row.settlement_id as string) ?? 0) + (excluded ? 0 : row.amount_paise as number);
    if (!Number.isSafeInteger(next)) fail(`payments for settlement "${row.settlement_id}" exceed safe integer minor units.`);
    paymentTotals.set(row.settlement_id as string, next);
  });
  for (const settlement of settlements) {
    if ((paymentTotals.get(settlement.id as string) ?? 0) > (settlement.amount_due_paise as number)) {
      fail(`payments exceed the due amount for settlement "${settlement.id}".`);
    }
  }
}
