import { describe, expect, it } from "vitest";
import { convertMinorUnits, formatMoney, getCurrencyMinorUnitDigits } from "../currency";

describe("currency helpers", () => {
  it("formats INR using Indian grouping", () => {
    expect(formatMoney(123456789, "INR")).toContain("12,34,567");
  });
  it("uses currency-specific minor-unit precision", () => {
    expect(getCurrencyMinorUnitDigits("JPY")).toBe(0);
    expect(getCurrencyMinorUnitDigits("BHD")).toBe(3);
    expect(getCurrencyMinorUnitDigits("INR")).toBe(2);
  });
  it("converts only when an explicit rate is supplied", () => {
    expect(convertMinorUnits(10000n, "INR", "USD", "0.012").toString()).toBe("120");
    expect(() => convertMinorUnits(100n, "INR", "USD", "")).toThrow();
  });
  it("does not mutate the source amount", () => {
    const original = 25000n;
    convertMinorUnits(original, "INR", "AED", "0.044");
    expect(original).toBe(25000n);
  });
});
