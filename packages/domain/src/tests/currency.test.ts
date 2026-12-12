import { describe, expect, it } from "vitest";
import { formatMoney, getCurrencyMinorUnitDigits, parseMoneyToMinorUnits } from "../currency";

describe("currency helpers", () => {
  it("formats INR using Indian grouping", () => {
    expect(formatMoney(123456789, "INR")).toContain("12,34,567");
  });
  it("uses currency-specific minor-unit precision", () => {
    expect(getCurrencyMinorUnitDigits("JPY")).toBe(0);
    expect(getCurrencyMinorUnitDigits("BHD")).toBe(3);
    expect(getCurrencyMinorUnitDigits("INR")).toBe(2);
  });
  it("parses exact minor units using the selected currency precision", () => {
    expect(parseMoneyToMinorUnits("123.45", "INR")).toBe(12345);
    expect(parseMoneyToMinorUnits("123", "JPY")).toBe(123);
    expect(parseMoneyToMinorUnits("1.234", "BHD")).toBe(1234);
    expect(parseMoneyToMinorUnits("1.234", "INR")).toBeNull();
    expect(parseMoneyToMinorUnits("1.1", "JPY")).toBeNull();
  });
  it("rejects unsafe amounts and malformed input", () => {
    expect(parseMoneyToMinorUnits("90071992547409.92", "INR")).toBeNull();
    expect(parseMoneyToMinorUnits("-12", "INR")).toBeNull();
    expect(parseMoneyToMinorUnits("1.2.3", "INR")).toBeNull();
  });
});
