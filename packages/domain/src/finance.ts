import type {
  TripFinancialInput,
  TripFinancialSummary,
} from "./types";

/**
 * Calculates a trip's recorded operational position.
 *
 * Callers that accept untrusted or user-entered values must validate first with
 * validateTripFinancialInput (or the mobile validated wrapper). This function
 * deliberately does not silently clamp or repair invalid inputs.
 */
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

  const driverPaymentDuePaise = input.driverPaymentDuePaise ?? 0;
  const totalDriverPaidPaise = (input.driverPayments ?? []).reduce(
    (total, payment) => total + payment.amountPaise,
    0
  );

  const remainingFreightPaise = Math.max(
    0,
    input.freightAmountPaise - totalCollectedPaise
  );
  const remainingDriverPaymentPaise = Math.max(
    0,
    driverPaymentDuePaise - totalDriverPaidPaise
  );

  const recordedCashPositionPaise =
    totalCollectedPaise -
    totalOperatingExpensesPaise -
    totalDriverPaidPaise;

  const tripContributionPaise =
    input.freightAmountPaise -
    totalOperatingExpensesPaise -
    driverPaymentDuePaise;

  return {
    totalCollectedPaise,
    remainingFreightPaise,
    totalOperatingExpensesPaise,
    driverPaymentDuePaise,
    totalDriverPaidPaise,
    remainingDriverPaymentPaise,
    recordedCashPositionPaise,
    tripContributionPaise,
  };
}
