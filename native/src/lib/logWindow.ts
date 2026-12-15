// How far back a member may still log a meal or mark a workout (today plus the 3 days before it). The database enforces the same rule.
import { addDays, parse, today } from '@/lib/dates';

export const LOG_DAYS_BACK = 3;
export const canLog = (d: Date | string, t: Date = today()): boolean => {
  const x = typeof d === 'string' ? parse(d) : d;
  return x <= t && x >= addDays(t, -LOG_DAYS_BACK);
};
