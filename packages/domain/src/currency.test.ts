import { describe, expect, it } from "vitest";
import { formatMoney } from "./currency";

describe("formatMoney", () => {
  it("formats bigint values larger than Number.MAX_SAFE_INTEGER without losing paise", () => {
    expect(formatMoney(123456789012345n, "INR")).toBe("₹12,34,56,78,90,123.45");
  });

  it("preserves western grouping and exact minor units for large values", () => {
    expect(formatMoney(123456789012345n, "USD")).toBe("$1,234,567,890,123.45");
  });

  it("formats negative bigint values", () => {
    expect(formatMoney(-12345n, "INR")).toBe("-₹123.45");
  });

  it("supports currencies with no minor units", () => {
    expect(formatMoney(123456789012345n, "JPY")).toBe("¥123,456,789,012,345");
  });

  it("continues to accept safe integer number inputs", () => {
    expect(formatMoney(12345, "INR")).toBe("₹123.45");
  });

  it("rejects unsafe number inputs rather than silently rounding", () => {
    expect(() => formatMoney(Number.MAX_SAFE_INTEGER + 1, "INR")).toThrow(
      "Money must be supplied as a safe integer number of minor units or as bigint."
    );
  });
});
