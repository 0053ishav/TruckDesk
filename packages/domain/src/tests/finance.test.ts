import { describe, expect, it } from "vitest";
import { calculateTripFinancials } from "../finance";

describe("calculateTripFinancials", () => {
  it("calculates collections, expenses and trip contribution", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 1_000_000,
      collections: [
        { amountPaise: 200_000, type: "advance" },
        { amountPaise: 300_000, type: "subsequent" },
      ],
      expenses: [
        { amountPaise: 150_000, category: "diesel" },
        { amountPaise: 50_000, category: "toll" },
      ],
      driverPaymentDuePaise: 100_000,
    });

    expect(result.totalCollectedPaise).toBe(500_000);
    expect(result.remainingFreightPaise).toBe(500_000);
    expect(result.totalOperatingExpensesPaise).toBe(200_000);
    expect(result.driverPaymentDuePaise).toBe(100_000);
    expect(result.tripContributionPaise).toBe(700_000);
  });

  it("does not show a negative remaining freight balance when over-collected", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 500_000,
      collections: [{ amountPaise: 600_000, type: "advance" }],
      expenses: [],
    });

    expect(result.totalCollectedPaise).toBe(600_000);
    expect(result.remainingFreightPaise).toBe(0);
  });

  it("keeps expenses and driver payment obligation separate", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 1_000_000,
      collections: [],
      expenses: [{ amountPaise: 80_000, category: "driver_allowance" }],
      driverPaymentDuePaise: 120_000,
    });

    expect(result.totalOperatingExpensesPaise).toBe(80_000);
    expect(result.driverPaymentDuePaise).toBe(120_000);
    expect(result.tripContributionPaise).toBe(800_000);
  });

  it("allows a negative trip contribution without calling it net profit", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 100_000,
      collections: [],
      expenses: [{ amountPaise: 150_000, category: "diesel" }],
      driverPaymentDuePaise: 25_000,
    });

    expect(result.tripContributionPaise).toBe(-75_000);
  });

  it("handles zero freight and empty financial records", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 0,
      collections: [],
      expenses: [],
    });

    expect(result.totalCollectedPaise).toBe(0);
    expect(result.remainingFreightPaise).toBe(0);
    expect(result.totalOperatingExpensesPaise).toBe(0);
    expect(result.driverPaymentDuePaise).toBe(0);
    expect(result.tripContributionPaise).toBe(0);
  });
});
