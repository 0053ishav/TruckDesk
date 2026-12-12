import { describe, expect, it } from "vitest";
import { validateTripFinancialInput } from "../validation";

describe("validateTripFinancialInput", () => {
  it("accepts valid financial input", () => {
    expect(validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [{ amountPaise: 20000, type: "advance" }],
      expenses: [{ amountPaise: 5000, category: "diesel" }],
      driverPaymentDuePaise: 10000,
    })).toEqual([]);
  });

  it("accepts zero freight and empty financial records", () => {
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

  it("rejects expense totals that overflow safe integer paise", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [
        { amountPaise: Number.MAX_SAFE_INTEGER, category: "diesel" },
        { amountPaise: 1, category: "toll" },
      ],
    });
    expect(errors).toContain("Total expenses exceed the safe integer range in paise.");
  });

  it("rejects trip contribution arithmetic outside the safe integer range", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [{ amountPaise: Number.MAX_SAFE_INTEGER, category: "diesel" }],
      driverPaymentDuePaise: 1,
    });
    expect(errors).toContain("Trip contribution exceeds the safe integer range in paise.");
  });
  it("accepts driver payments up to the agreed amount due", () => {
    expect(validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: 10000,
      driverPayments: [{ amountPaise: 4000 }, { amountPaise: 6000 }],
    })).toEqual([]);
  });

  it("rejects invalid, excessive and overflowing driver payments", () => {
    const invalid = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: 10000,
      driverPayments: [{ amountPaise: 0 }],
    });
    expect(invalid).toContain("Driver payment 1 must be a positive safe integer amount in paise.");

    const excessive = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: 10000,
      driverPayments: [{ amountPaise: 10001 }],
    });
    expect(excessive).toContain("Actual driver payments cannot exceed the agreed driver payment due.");

    const overflow = validateTripFinancialInput({
      freightAmountPaise: 100000,
      collections: [],
      expenses: [],
      driverPaymentDuePaise: Number.MAX_SAFE_INTEGER,
      driverPayments: [
        { amountPaise: Number.MAX_SAFE_INTEGER },
        { amountPaise: 1 },
      ],
    });
    expect(overflow).toContain("Total driver payments exceed the safe integer range in paise.");
  });

  it("rejects recorded cash position arithmetic outside the safe integer range", () => {
    const errors = validateTripFinancialInput({
      freightAmountPaise: 0,
      collections: [],
      expenses: [{ amountPaise: Number.MAX_SAFE_INTEGER, category: "diesel" }],
      driverPaymentDuePaise: 0,
      driverPayments: [{ amountPaise: 1 }],
    });
    expect(errors).toContain("Recorded cash position exceeds the safe integer range in paise.");
  });

});
