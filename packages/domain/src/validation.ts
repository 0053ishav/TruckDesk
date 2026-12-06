import type { TripFinancialInput } from "./types";

export function validateTripFinancialInput(
  input: TripFinancialInput
): string[] {
  const errors: string[] = [];

  if (
    !Number.isSafeInteger(input.freightAmountPaise) ||
    input.freightAmountPaise < 0
  ) {
    errors.push("Freight must be a non-negative integer amount in paise.");
  }

  if (
    input.driverPaymentDuePaise !== undefined &&
    (
      !Number.isSafeInteger(input.driverPaymentDuePaise) ||
      input.driverPaymentDuePaise < 0
    )
  ) {
    errors.push("Driver payment must be a non-negative integer amount in paise.");
  }

  input.collections.forEach((collection, index) => {
    if (
      !Number.isSafeInteger(collection.amountPaise) ||
      collection.amountPaise <= 0
    ) {
      errors.push(`Collection ${index + 1} must be greater than zero.`);
    }
  });

  input.expenses.forEach((expense, index) => {
    if (
      !Number.isSafeInteger(expense.amountPaise) ||
      expense.amountPaise <= 0
    ) {
      errors.push(`Expense ${index + 1} must be greater than zero.`);
    }
  });

  return errors;
}