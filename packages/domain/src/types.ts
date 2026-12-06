export type MoneyPaise = number;

export type TripStatus =
  | "in_progress"
  | "completed"
  | "cancelled";

export type CollectionType =
  | "advance"
  | "subsequent";

export type ExpenseCategory =
  | "diesel"
  | "toll"
  | "driver_allowance"
  | "food"
  | "loading_unloading"
  | "repair_maintenance"
  | "other";

export interface TripCollection {
  amountPaise: MoneyPaise;
  type: CollectionType;
}

export interface TripExpense {
  amountPaise: MoneyPaise;
  category: ExpenseCategory;
}

export interface TripFinancialInput {
  freightAmountPaise: MoneyPaise;
  collections: TripCollection[];
  expenses: TripExpense[];
  driverPaymentDuePaise?: MoneyPaise;
}

export interface TripFinancialSummary {
  totalCollectedPaise: MoneyPaise;
  remainingFreightPaise: MoneyPaise;
  totalOperatingExpensesPaise: MoneyPaise;
  driverPaymentDuePaise: MoneyPaise;
  tripContributionPaise: MoneyPaise;
}