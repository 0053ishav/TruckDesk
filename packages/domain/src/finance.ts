import type {
  TripFinancialInput,
  TripFinancialSummary,
} from "./types";

export function calculateTripFinancials(
  input: TripFinancialInput
): TripFinancialSummary {
  const totalCollectedPaise = input.collections.reduce(
    (total, collection) => total + collection.amountPaise,
    0
  );

  const totalOperatingExpensesPaise = input.expenses.reduce(
    (total, expense) => total + expense.amountPaise,
    0
  );

  const driverPaymentDuePaise =
    input.driverPaymentDuePaise ?? 0;

  const remainingFreightPaise = Math.max(
    0,
    input.freightAmountPaise - totalCollectedPaise
  );

  const tripContributionPaise =
    input.freightAmountPaise -
    totalOperatingExpensesPaise -
    driverPaymentDuePaise;

  return {
    totalCollectedPaise,
    remainingFreightPaise,
    totalOperatingExpensesPaise,
    driverPaymentDuePaise,
    tripContributionPaise,
  };
}