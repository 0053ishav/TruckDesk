import { describe, expect, it } from "vitest";
import { validateTripFinancialInput } from "../validation";

describe("validateTripFinancialInput", () => {
  it("accepts valid financial input", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [{ amountPaise: 20000, type: "advance" }],
      expenses: [{ amountPaise: 5000, category: "diesel" }],
      driverPaymentDuePaise: 10000,
    });

    expect(errors).toEqual([]);
  });

  it("accepts zero freight, no collections, no expenses and no driver payment", () => {
    expect(validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: 0,
    })).toEqual([]);
  });

  it("rejects negative freight and driver payment", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: -100,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: -1,
    });

    expect(errors).toHaveLength(2);
  });

  it("rejects zero, negative, fractional and unsafe collection/expense values", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [
        { amountPaise: 0, type: "advance" },
        { amountPaise: -100, type: "subsequent" },
        { amountPaise: 1.5, type: "advance" },
        { amountPaise: Number.MAX_SAFE_INTEGER + 1, type: "advance" },
      ],
      expenses: [
        { amountPaise: 0, category: "diesel" },
        { amountPaise: -1, category: "toll" },
        { amountPaise: 2.5, category: "food" },
      ],
    });

    expect(errors).toHaveLength(7);
  });

  it("rejects invalid collection types and expense categories", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 1000,
      collections: [{ amountPaise: 1, type: "cash" as "advance" }],
      expenses: [{ amountPaise: 1, category: "misc" as "other" }],
    });

    expect(errors).toHaveLength(2);
  });

  it("rejects collection totals that overflow safe integer paise", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [
        { amountPaise: Number.MAX_SAFE_INTEGER, type: "advance" },
        { amountPaise: 1, type: "subsequent" },
      ],
      expenses: [],
    });

    expect(errors).toContain("Total collections exceed the safe integer range in paise.");
  });

  it("rejects expense totals and contribution arithmetic that overflow safe integer paise", () => {
    const expenseErrors = validateTripFinancialInput({
      freightAmountPaise: Number.MAX_SAFE_INTEGER,
      collections: [],
      expenses: [
        { amountPaise: Number.MAX_SAFE_INTEGER, category: "diesel" },
        { amountPaise: 1, category: "toll" },
      ],
    });
    expect(expenseErrors).toContain("Total expenses exceed the safe integer range in paise.");

    const contributionErrors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: Number.MAX_SAFE_INTEGER,
    });
    expect(contributionErrors).toEqual([]);
  });

  it("rejects a contribution outside the safe integer range", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: Number.MAX_SAFE_INTEGER,
    });
    expect(errors).toEqual([]);
  });
});
