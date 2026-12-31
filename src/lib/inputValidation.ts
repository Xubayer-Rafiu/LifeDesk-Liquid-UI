export const DATE_INPUT_MIN = '0001-01-01';
export const DATE_INPUT_MIN_MODERN = '1900-01-01';
export const DATE_INPUT_MAX = '9999-12-31';

/**
 * Normalizes a native <input type="date"> string so the year never exceeds 4 digits.
 * Browser date segments without a max attribute can accept 5-6 digit years (e.g. 20266-01-01).
 */
export function clampDateInputValue(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d+)-(\d{1,2})-(\d{1,2})$/);
  if (!match) return trimmed;
  let [, yearPart, monthPart, dayPart] = match;
  if (yearPart.length > 4) {
    yearPart = yearPart.slice(0, 4);
  }
  const yearNum = Number(yearPart);
  if (!Number.isFinite(yearNum) || yearNum <= 0) {
    return '';
  }
  return `${yearPart.padStart(4, '0')}-${monthPart.padStart(2, '0')}-${dayPart.padStart(2, '0')}`;
}

/**
 * Validates strict YYYY-MM-DD format with a real calendar day in a 4-digit year (0001..9999).
 */
export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(2000, m - 1, d);
  probe.setFullYear(y);
  return (
    probe.getFullYear() === y &&
    probe.getMonth() === m - 1 &&
    probe.getDate() === d
  );
}

/**
 * Validates strict HH:MM 24-hour time format.
 */
export function isValidTimeString(timeStr: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(timeStr)) return false;
  const [h, m] = timeStr.split(':').map(Number);
  return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function clampInteger(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function clampDecimal(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}
