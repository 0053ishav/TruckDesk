import type { ExpenseCategory, TripFinancialInput } from "./types";

const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "diesel",
  "toll",
  "driver_allowance",
  "food",
  "loading_unloading",
  "repair_maintenance",
  "other",
];

function isNonNegativeSafePaise(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafePaise(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function sumIsSafe(values: number[]): boolean {
  let total = 0;

  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) return false;
  }

  return true;
}

export function validateTripFinancialInput(
  input: TripFinancialInput
): string[] {
  const errors: string[] = [];

  if (!isNonNegativeSafePaise(input.freightAmountPaise)) {
    errors.push("Freight must be a non-negative integer amount in paise.");
  }

  const driverPaymentDuePaise = input.driverPaymentDuePaise ?? 0;
  if (!isNonNegativeSafePaise(driverPaymentDuePaise)) {
    errors.push("Driver payment must be a non-negative integer amount in paise.");
  }

  const driverPayments = input.driverPayments ?? [];
  driverPayments.forEach((payment, index) => {
    if (!isPositiveSafePaise(payment.amountPaise)) {
      errors.push(`Driver payment ${index + 1} must be a positive safe integer amount in paise.`);
    }
  });
  const validDriverPayments = driverPayments
    .map((payment) => payment.amountPaise)
    .filter(isPositiveSafePaise);
  if (
    validDriverPayments.length === driverPayments.length &&
    !sumIsSafe(validDriverPayments)
  ) {
    errors.push("Total driver payments exceed the safe integer range in paise.");
  }
  if (
    isNonNegativeSafePaise(driverPaymentDuePaise) &&
    validDriverPayments.length === driverPayments.length &&
    sumIsSafe(validDriverPayments) &&
    validDriverPayments.reduce((total, amount) => total + amount, 0) > driverPaymentDuePaise
  ) {
    errors.push("Actual driver payments cannot exceed the agreed driver payment due.");
  }

  input.collections.forEach((collection, index) => {
    if (!isPositiveSafePaise(collection.amountPaise)) {
      errors.push(`Collection ${index + 1} must be a positive safe integer amount in paise.`);
    }
    if (collection.type !== "advance" && collection.type !== "subsequent") {
      errors.push(`Collection ${index + 1} has an invalid collection type.`);
    }
  });

  input.expenses.forEach((expense, index) => {
    if (!isPositiveSafePaise(expense.amountPaise)) {
      errors.push(`Expense ${index + 1} must be a positive safe integer amount in paise.`);
    }
    if (!EXPENSE_CATEGORIES.includes(expense.category)) {
      errors.push(`Expense ${index + 1} has an invalid category.`);
    }
  });

  const validCollectionAmounts = input.collections
    .map((collection) => collection.amountPaise)
    .filter(isPositiveSafePaise);
  if (
    validCollectionAmounts.length === input.collections.length &&
    !sumIsSafe(validCollectionAmounts)
  ) {
    errors.push("Total collections exceed the safe integer range in paise.");
  }

  const validExpenseAmounts = input.expenses
    .map((expense) => expense.amountPaise)
    .filter(isPositiveSafePaise);
  if (
    validExpenseAmounts.length === input.expenses.length &&
    !sumIsSafe(validExpenseAmounts)
  ) {
    errors.push("Total expenses exceed the safe integer range in paise.");
  }

  if (
    isNonNegativeSafePaise(input.freightAmountPaise) &&
    isNonNegativeSafePaise(driverPaymentDuePaise) &&
    validExpenseAmounts.length === input.expenses.length &&
    sumIsSafe(validExpenseAmounts)
  ) {
    const contribution = input.freightAmountPaise -
      validExpenseAmounts.reduce((total, amount) => total + amount, 0) -
      driverPaymentDuePaise;
    if (!Number.isSafeInteger(contribution)) {
      errors.push("Trip contribution exceeds the safe integer range in paise.");
    }
  }

  const validCollections = input.collections
    .map((collection) => collection.amountPaise)
    .filter(isPositiveSafePaise);
  if (
    validCollections.length === input.collections.length &&
    validExpenseAmounts.length === input.expenses.length &&
    validDriverPayments.length === driverPayments.length &&
    sumIsSafe(validCollections) &&
    sumIsSafe(validExpenseAmounts) &&
    sumIsSafe(validDriverPayments)
  ) {
    const cashPosition =
      validCollections.reduce((total, amount) => total + amount, 0) -
      validExpenseAmounts.reduce((total, amount) => total + amount, 0) -
      validDriverPayments.reduce((total, amount) => total + amount, 0);
    if (!Number.isSafeInteger(cashPosition)) {
      errors.push("Recorded cash position exceeds the safe integer range in paise.");
    }
  }

  return errors;
}
