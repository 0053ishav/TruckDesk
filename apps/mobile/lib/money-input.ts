/**
 * Format a rupee amount as it is typed, using Indian digit grouping.
 * Keeps a trailing decimal point so users can enter paise naturally.
 */
export function formatRupeeInput(value: string): string {
  const cleaned = value.replace(/[^\d.]/g, '');
  const decimalIndex = cleaned.indexOf('.');
  const whole = decimalIndex === -1 ? cleaned : cleaned.slice(0, decimalIndex);
  const fraction = decimalIndex === -1
    ? ''
    : cleaned.slice(decimalIndex + 1).replace(/\./g, '').slice(0, 2);

  const digits = whole || (decimalIndex !== -1 ? '0' : '');
  let grouped = digits;
  if (digits.length > 3) {
    const firstGroupLength = (digits.length - 3) % 2 || 2;
    const groups = [digits.slice(0, firstGroupLength)];
    for (let index = firstGroupLength; index < digits.length - 3; index += 2) {
      groups.push(digits.slice(index, index + 2));
    }
    groups.push(digits.slice(-3));
    grouped = groups.join(',');
  }

  return decimalIndex === -1 ? grouped : `${grouped}.${fraction}`;
}
