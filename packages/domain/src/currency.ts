/** ISO-4217 helpers. Money values are integer minor units, never floating-point ledger values. */
export const SUPPORTED_CURRENCIES = ["INR", "USD", "EUR", "GBP", "AED", "SAR", "CAD", "AUD", "JPY", "BHD", "KWD"] as const;
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number];

export const CURRENCY_LABELS: Record<CurrencyCode, string> = {
  INR: "Indian Rupee (INR)", USD: "US Dollar (USD)", EUR: "Euro (EUR)",
  GBP: "Pound Sterling (GBP)", AED: "UAE Dirham (AED)", SAR: "Saudi Riyal (SAR)",
  CAD: "Canadian Dollar (CAD)", AUD: "Australian Dollar (AUD)",
  JPY: "Japanese Yen (JPY)", BHD: "Bahraini Dinar (BHD)", KWD: "Kuwaiti Dinar (KWD)",
};

const fractionDigits = (currency: CurrencyCode) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;

export function formatMoney(
  amountMinorUnits: number | bigint,
  currency: CurrencyCode,
  locale = currency === "INR" ? "en-IN" : "en"
): string {
  if (typeof amountMinorUnits === "number" && !Number.isSafeInteger(amountMinorUnits)) {
    throw new Error("Money must be supplied as a safe integer number of minor units or as bigint.");
  }
  const amount = typeof amountMinorUnits === "bigint" ? amountMinorUnits : BigInt(amountMinorUnits);
  const digits = fractionDigits(currency);
  const divisor = BigInt(10) ** BigInt(digits);
  const whole = amount / divisor;
  const remainder = amount % divisor;
  const negative = amount < BigInt(0);
  const absoluteWhole = whole < BigInt(0) ? -whole : whole;
  const absoluteRemainder = remainder < BigInt(0) ? -remainder : remainder;

  // Format the integer portion as bigint, then add the exact minor-unit fraction.
  // This avoids rounding or losing paise for large ledger values.
  const integer = new Intl.NumberFormat(locale, { useGrouping: true, maximumFractionDigits: 0 }).format(absoluteWhole);
  const template = new Intl.NumberFormat(locale, {
    style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).formatToParts(negative ? -1 : 1);
  const integerIndex = template.findIndex(part => part.type === "integer");
  const fractionIndex = template.findIndex(part => part.type === "fraction");
  const prefix = template.slice(0, integerIndex).map(part => part.value).join("");
  const suffix = template.slice((fractionIndex >= 0 ? fractionIndex : integerIndex) + 1).map(part => part.value).join("");
  const decimal = template.find(part => part.type === "decimal")?.value ?? ".";
  const fraction = digits ? decimal + absoluteRemainder.toString().padStart(digits, "0") : "";
  return prefix + integer + fraction + suffix;
}

export function getCurrencyMinorUnitDigits(currency: CurrencyCode): number {
  return fractionDigits(currency);
}

/**
 * Convert using an explicit caller-supplied snapshot rate.
 * Rate means target major units per one source major unit, e.g. "83.25".
 * No network lookup or implicit rate is performed.
 */
export function convertMinorUnits(amount: bigint, from: CurrencyCode, to: CurrencyCode, rate: string): bigint {
  if (from === to) return amount;
  if (!/^\d+(?:\.\d{1,10})?$/.test(rate)) throw new Error("A positive decimal exchange rate is required.");
  const [whole, decimal = ""] = rate.split(".");
  const rateScale = BigInt(10) ** BigInt(decimal.length);
  const rateNumerator = BigInt(whole) * rateScale + BigInt(decimal || "0");
  if (rateNumerator <= BigInt(0)) throw new Error("Exchange rate must be greater than zero.");
  const sourceScale = BigInt(10) ** BigInt(fractionDigits(from));
  const targetScale = BigInt(10) ** BigInt(fractionDigits(to));
  const numerator = amount * rateNumerator * targetScale;
  const denominator = rateScale * sourceScale;
  const sign = numerator < BigInt(0) ? -BigInt(1) : BigInt(1);
  const absolute = numerator < BigInt(0) ? -numerator : numerator;
  return sign * ((absolute + denominator / BigInt(2)) / denominator);
}
