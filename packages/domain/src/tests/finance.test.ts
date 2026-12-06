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

  it("does not show a negative remaining freight balance", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 500_000,
      collections: [
        { amountPaise: 600_000, type: "advance" },
      ],
      expenses: [],
    });

    expect(result.totalCollectedPaise).toBe(600_000);
    expect(result.remainingFreightPaise).toBe(0);
  });

  it("does not treat trip completion as financial settlement", () => {
    const result = calculateTripFinancials({
      freightAmountPaise: 1_000_000,
      collections: [
        { amountPaise: 400_000, type: "advance" },
      ],
      expenses: [],
    });

    expect(result.remainingFreightPaise).toBe(600_000);
  });
});