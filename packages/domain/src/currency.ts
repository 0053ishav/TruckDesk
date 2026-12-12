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


/** Parse a major-unit input into exact integer minor units for the selected currency. */
export function parseMoneyToMinorUnits(value: string, currency: CurrencyCode): number | null {
  const normalized = value.trim().replace(/,/g, "");
  const digits = fractionDigits(currency);
  const parts = normalized.split(".");
  if (parts.length > 2 || (digits === 0 && parts.length > 1)) return null;
  const [whole, fraction = ""] = parts;
  if (!/^[0-9]+$/.test(whole) || (fraction && !/^[0-9]+$/.test(fraction)) || fraction.length > digits) return null;
  const amount = BigInt(whole) * (BigInt(10) ** BigInt(digits)) +
    BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(amount);
}
