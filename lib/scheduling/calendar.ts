import type { OperatingPattern, PublicHoliday, WorkingRule } from '@/lib/domain/types';
import { getWeekdayFromISO } from '@/lib/utils';

export function getHolidayOnDate(
  dateStr: string,
  holidays: PublicHoliday[]
): PublicHoliday | undefined {
  return holidays.find((h) => h.date === dateStr);
}

export function isOperatingDay(
  dateStr: string,
  pattern: OperatingPattern,
  holidays: PublicHoliday[]
): boolean {
  if (pattern === '365_DAYS') {
    return true;
  }

  const isHoliday = Boolean(getHolidayOnDate(dateStr, holidays));
  if (isHoliday) {
    return false;
  }

  if (pattern === 'SUNDAYS_AND_HOLIDAYS_OFF') {
    const weekday = getWeekdayFromISO(dateStr);
    if (weekday === 0) {
      return false;
    }
  }

  return true;
}

export function getRequiredStaffingForDate(
  dateStr: string,
  rule: Pick<WorkingRule, 'operatingPattern' | 'minDailyStaffing' | 'daySpecificStaffing'>,
  holidays: PublicHoliday[]
): number {
  if (!isOperatingDay(dateStr, rule.operatingPattern, holidays)) {
    return 0;
  }
  const weekday = getWeekdayFromISO(dateStr);
  const override = rule.daySpecificStaffing?.[weekday];
  if (typeof override === 'number' && override >= 0) {
    return override;
  }
  return Math.max(1, rule.minDailyStaffing);
}
