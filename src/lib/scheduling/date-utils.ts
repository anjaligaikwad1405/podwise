import type { DayOfWeek } from "./types";

const dayMap: DayOfWeek[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

export function toDateKeyUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function dayOfWeekFromDateKey(dateKey: string): DayOfWeek {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  return dayMap[d.getUTCDay()];
}

export function getMonthDateKeys(month: number, year: number): string[] {
  const keys: string[] = [];
  const cursor = new Date(Date.UTC(year, month - 1, 1));
  const last = new Date(Date.UTC(year, month, 0));
  while (cursor <= last) {
    keys.push(toDateKeyUTC(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

export function isWithin(dateKey: string, start?: string | null, end?: string | null): boolean {
  if (start && dateKey < start) return false;
  if (end && dateKey > end) return false;
  return true;
}
