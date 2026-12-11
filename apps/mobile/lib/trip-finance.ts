import {
  calculateTripFinancials,
  validateTripFinancialInput,
} from "@truck-desk/domain";
import type {
  TripFinancialInput,
  TripFinancialSummary,
} from "@truck-desk/domain";

export type {
  CollectionType,
  ExpenseCategory,
  MoneyPaise,
  TripCollection,
  TripExpense,
  TripFinancialInput,
  TripFinancialSummary,
  TripDriverPayment,
  TripStatus,
} from "@truck-desk/domain";

export { calculateTripFinancials, validateTripFinancialInput };

export type TripFinancialResult =
  | { valid: true; summary: TripFinancialSummary }
  | { valid: false; errors: string[] };

/**
 * Mobile-facing entry point for trip financial calculations.
 *
 * Keep screens dependent on this validated function rather than reimplementing
 * freight, collection, expense, or driver-payment calculations in components.
 */
export function calculateValidatedTripFinancials(
  input: TripFinancialInput,
): TripFinancialResult {
  const errors = validateTripFinancialInput(input);

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    summary: calculateTripFinancials(input),
  };
}
