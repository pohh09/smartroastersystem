import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { OperatingPattern, Weekday } from '@/lib/domain/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

export const OPERATING_PATTERN_LABELS: Record<OperatingPattern, string> = {
  '365_DAYS': '365 Days (Incl. Sun & Holidays)',
  PUBLIC_HOLIDAYS_OFF: 'Daily (Public Holidays Off)',
  SUNDAYS_AND_HOLIDAYS_OFF: 'Sundays & Public Holidays Off',
};

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function formatDateISO(year: number, month: number, day: number): string {
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

export function parseDateISO(dateStr: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthDates(year: number, month: number): string[] {
  const count = getDaysInMonth(year, month);
  const dates: string[] = [];
  for (let d = 1; d <= count; d++) {
    dates.push(formatDateISO(year, month, d));
  }
  return dates;
}

export function getWeekdayFromISO(dateStr: string): Weekday {
  const { year, month, day } = parseDateISO(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() as Weekday;
}

export function addDaysISO(dateStr: string, deltaDays: number): string {
  const { year, month, day } = parseDateISO(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatDateISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function getPreviousMonthYear(month: number, year: number): { month: number; year: number } {
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

export function countInclusiveDays(startDate: string, endDate: string): number {
  const start = parseDateISO(startDate);
  const end = parseDateISO(endDate);
  const startMs = Date.UTC(start.year, start.month - 1, start.day);
  const endMs = Date.UTC(end.year, end.month - 1, end.day);
  if (endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / 86400000) + 1;
}

export function isDateInRange(date: string, start: string, end?: string): boolean {
  if (!end) return date >= start;
  return date >= start && date <= end;
}

export function formatDisplayDate(dateStr: string): string {
  const { year, month, day } = parseDateISO(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36).slice(-4);
  return `${prefix}-${time}${rand}`;
}
