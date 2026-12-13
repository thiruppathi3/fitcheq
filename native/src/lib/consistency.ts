// Workout and meal consistency, and fee status, ported from js/core.js.
import { addDays, fmt, key, parse, today } from './dates';

export interface WorkoutRow { on_date: string; status: string }
export interface MealLogRow { on_date: string; status: string }
export interface ConsistencyDay { dk: string; had: number; skipped: number; wo: 'done' | 'skipped' | 'assigned' | null }
export interface Consistency {
  days: ConsistencyDay[]; woDone: number; woPlanned: number; mealPct: number | null; lastDone: string | null; daysSince: number | null; streak: number;
}

// workouts done and meals had over the last `days` days (default 14)
export function consistency(wa: WorkoutRow[], logs: MealLogRow[], days = 14): Consistency {
  const t = today(), tk = key(t), out: ConsistencyDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dk = key(addDays(t, -i)), w = wa.filter((x) => x.on_date === dk), l = logs.filter((x) => x.on_date === dk);
    out.push({
      dk, had: l.filter((x) => x.status === 'done').length, skipped: l.filter((x) => x.status === 'skipped').length,
      wo: w.length ? (w.some((x) => x.status === 'done') ? 'done' : w.some((x) => x.status === 'skipped') ? 'skipped' : 'assigned') : null,
    });
  }
  const planned = out.filter((d) => d.wo && (d.dk < tk || d.wo !== 'assigned'));
  const done = planned.filter((d) => d.wo === 'done').length;
  const had = out.reduce((s, d) => s + d.had, 0), logged = out.reduce((s, d) => s + d.had + d.skipped, 0);
  const lastDone = wa.filter((x) => x.status === 'done' && x.on_date <= tk).map((x) => x.on_date).sort().pop() || null;
  let streak = 0;
  for (const d of planned.slice().reverse()) { if (d.wo === 'done') streak++; else break; }
  return {
    days: out, woDone: done, woPlanned: planned.length, mealPct: logged ? had / logged : null, lastDone,
    daysSince: lastDone ? Math.round((t.getTime() - parse(lastDone).getTime()) / 864e5) : null, streak,
  };
}

export interface PaidState { cls: 'ok' | 'wa' | 'no'; label: string; days: number | null }

/** @step Work out paid, due soon or overdue  @layer business   Not paid · overdue by N days · due in N days (7 or fewer) · paid till a date. */
export function paidState(m: { paid_until?: string | null }): PaidState {
  if (!m.paid_until) return { cls: 'no', label: 'Not paid', days: null };
  const d = Math.round((parse(m.paid_until).getTime() - today().getTime()) / 864e5);
  if (d < 0) return { cls: 'no', label: 'Overdue ' + -d + 'd', days: d };
  if (d <= 7) return { cls: 'wa', label: 'Due in ' + d + 'd', days: d };
  return { cls: 'ok', label: 'Paid till ' + fmt(m.paid_until), days: d };
}
