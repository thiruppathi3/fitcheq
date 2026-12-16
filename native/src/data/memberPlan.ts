// Reads and writes behind the "Diet and workouts" tab, ported from saveDay, copySheet and the mark handlers in js/staff.js.
import { q } from '@/auth/auth';
import { exParse } from '@/lib/plan';
import { getClient } from '@/lib/supabase';
import type { DetailWorkout, DietLog, MealStatus, MemberMeal, WorkoutStatus } from './types';

interface Who { gymId: string; memberId: string; by: string }
const sb = getClient;

export interface DayForm { meals: Record<string, { items: string; kcal: number | null; protein: number | null }>; title: string; ex: string; note: string; workoutId: string }
// Saves one day: meals with text are written, emptied meals are deleted, and the workout is created, changed or removed.
export async function saveDay(who: Who, dk: string, form: DayForm, have: { meals: MemberMeal[]; wa: DetailWorkout[] }) {
  const ups: Record<string, unknown>[] = [], dels: string[] = [];
  for (const [mid, f] of Object.entries(form.meals)) {
    if (f.items) ups.push({ gym_id: who.gymId, member_id: who.memberId, on_date: dk, meal: mid, items: f.items, kcal: f.kcal, protein_g: f.protein, updated_by: who.by, updated_at: new Date().toISOString() });
    else if (have.meals.some((r) => r.on_date === dk && r.meal === mid)) dels.push(mid);
  }
  const w = have.wa.find((r) => r.on_date === dk);
  if (ups.length) await q(sb().from('fq_member_meals').upsert(ups, { onConflict: 'member_id,on_date,meal' }));
  for (const mid of dels) await q(sb().from('fq_member_meals').delete().eq('member_id', who.memberId).eq('on_date', dk).eq('meal', mid));
  const row = { title: form.title, exercises: exParse(form.ex), note: form.note || null, workout_id: form.workoutId || (w ? w.workout_id : null) };
  if (form.title && w) await q(sb().from('fq_workout_assignments').update(row).eq('id', w.id));
  else if (form.title) await q(sb().from('fq_workout_assignments').insert({ ...row, gym_id: who.gymId, member_id: who.memberId, on_date: dk, assigned_by: who.by }));
  else if (w) await q(sb().from('fq_workout_assignments').delete().eq('id', w.id));
}

// the Had / Skipped / Not marked button next to a meal: done, then skipped, then cleared
export const nextMealStatus = (cur: MealStatus | undefined): MealStatus | null => (cur === 'done' ? 'skipped' : cur === 'skipped' ? null : 'done');
export async function markMeal(who: Who, dk: string, meal: string, next: MealStatus | null) {
  if (next) await q(sb().from('fq_diet_logs').upsert({ member_id: who.memberId, gym_id: who.gymId, on_date: dk, meal, status: next, updated_at: new Date().toISOString() }));
  else await q(sb().from('fq_diet_logs').delete().eq('member_id', who.memberId).eq('on_date', dk).eq('meal', meal));
}
export const logOf = (logs: DietLog[], dk: string, meal: string) => logs.find((x) => x.on_date === dk && x.meal === meal)?.status;

// pressing the status that is already set clears it back to "assigned"
export async function markWorkout(by: string, w: DetailWorkout, v: 'done' | 'skipped'): Promise<WorkoutStatus> {
  const next: WorkoutStatus = w.status === v ? 'assigned' : v;
  await q(sb().from('fq_workout_assignments').update({ status: next, marked_by: by, marked_at: new Date().toISOString() }).eq('id', w.id));
  return next;
}
export const removeAssignment = (id: string) => q(sb().from('fq_workout_assignments').delete().eq('id', id));

// Copies a day's meals and/or workout onto other days. The target days' meals are replaced; only workouts not yet marked are replaced.
export async function copyDay(who: Who, dates: string[], meals: MemberMeal[], wa: DetailWorkout[]) {
  if (meals.length) {
    for (const d of dates) await q(sb().from('fq_member_meals').delete().eq('member_id', who.memberId).eq('on_date', d));
    await q(sb().from('fq_member_meals').insert(dates.flatMap((d) => meals.map((r) => ({ gym_id: who.gymId, member_id: who.memberId, on_date: d, meal: r.meal, items: r.items, kcal: r.kcal, protein_g: r.protein_g, updated_by: who.by })))));
  }
  if (wa.length) {
    for (const d of dates) await q(sb().from('fq_workout_assignments').delete().eq('member_id', who.memberId).eq('on_date', d).eq('status', 'assigned'));
    await q(sb().from('fq_workout_assignments').insert(dates.flatMap((d) => wa.map((w) => ({ gym_id: who.gymId, member_id: who.memberId, on_date: d, workout_id: w.workout_id, title: w.title, exercises: w.exercises, note: w.note, assigned_by: who.by })))));
  }
}
