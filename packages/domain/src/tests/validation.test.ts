import { describe, expect, it } from "vitest";
import { validateTripFinancialInput } from "../validation";

describe("validateTripFinancialInput", () => {
  it("accepts valid financial input", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [
        { amountPaise: 20000, type: "advance" },
      ],
      expenses: [
        { amountPaise: 5000, category: "diesel" },
      ],
      driverPaymentDuePaise: 10000,
    });

    expect(errors).toEqual([]);
  });

  it("rejects negative freight", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: -100,
      collections: [],
      expenses: [],
    });

    expect(errors.length).toBeGreaterThan(0);
  });

  it("rejects negative collections and zero expenses", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [
        { amountPaise: -100, type: "advance" },
      ],
      expenses: [
        { amountPaise: 0, category: "diesel" },
      ],
    });

    expect(errors).toHaveLength(2);
  });
});