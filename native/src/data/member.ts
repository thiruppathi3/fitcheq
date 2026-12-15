// The member app's data: one loader, the small questions every screen asks about it, and the writes (meal ticks, workouts, weight, goal).
// Ported from js/member.js with the same queries, columns and rules.
import { MEALS, num, numberProblem } from '@/lib/format';
import { addDays, key, monday, today } from '@/lib/dates';
import { goalStats } from '@/lib/body';
import { consistency } from '@/lib/consistency';
import { getClient } from '@/lib/supabase';
import { q } from '@/auth/auth';
import type { DietLog, Facility, FeePlan, GymEvent, Me, MemberData, MemberMeal, MemberRow, Notice, StaffProfile, WeightLog, WorkoutAssignment, WorkoutStatus, MealStatus, DietType, Goal } from './types';

export async function loadMemberData(me: Me): Promise<MemberData> {
  const sb = getClient(), uid = me.user.id, t0 = today();
  const from = key(addDays(t0, -35)), to = key(addDays(t0, 14));
  const [m, trainers, meals, logs, wa, weights, notices, events, fac, fees] = await Promise.all([
    q<MemberRow>(sb.from('fq_members').select('*').eq('profile_id', uid).single()),
    q<StaffProfile[]>(sb.from('fq_profiles').select('id, full_name, phone, role, fq_trainers(*)').in('role', ['trainer', 'admin'])),
    q<MemberMeal[]>(sb.from('fq_member_meals').select('*').eq('member_id', uid).gte('on_date', from).lte('on_date', to)),
    q<DietLog[]>(sb.from('fq_diet_logs').select('*').eq('member_id', uid).gte('on_date', from)),
    q<WorkoutAssignment[]>(sb.from('fq_workout_assignments').select('*').eq('member_id', uid).gte('on_date', from).lte('on_date', to).order('on_date')),
    q<WeightLog[]>(sb.from('fq_weight_logs').select('*').eq('member_id', uid).order('on_date')),
    q<Notice[]>(sb.from('fq_notices').select('*').order('created_at', { ascending: false }).limit(20)),
    q<GymEvent[]>(sb.from('fq_events').select('*').gte('starts_on', key(t0)).order('starts_on').limit(10)),
    q<Facility[]>(sb.from('fq_facilities').select('*').order('category')),
    q<FeePlan[]>(sb.from('fq_fee_plans').select('*').eq('active', true).order('months')),
  ]);
  return { me, m, trainers, meals, logs, wa, weights, notices, events, fac, fees };
}

// ---------- questions about the loaded data ----------
export const coachOf = (S: MemberData): StaffProfile | undefined => S.trainers.find((t) => t.id === S.m.trainer_id);
export const logOf = (S: MemberData, d: Date, meal: string): MealStatus | undefined => S.logs.find((l) => l.on_date === key(d) && l.meal === meal)?.status;

export interface PlannedMeal extends MemberMeal { id: string; name: string; time: string }
// the meals this member's trainer set for that date, in meal order
export function mealsFor(S: MemberData, d: Date): PlannedMeal[] {
  const dk = key(d), out: PlannedMeal[] = [];
  for (const [id, name, time] of MEALS) {
    const it = S.meals.find((x) => x.on_date === dk && x.meal === id);
    if (it) out.push({ ...it, id, name, time });
  }
  return out;
}

// Meals on a planned basis: every meal the trainer planned from `fromKey` up to `toKey`, plus any meal the member marked on a day where no plan row exists.
// A planned meal nobody marked counts as not had. Returns how many were had out of how many there were.
export function mealTally(S: MemberData, fromKey: string, toKey: string): { had: number; total: number } {
  const all = new Set<string>(), had = new Set<string>();
  for (const m of S.meals) if (m.on_date >= fromKey && m.on_date <= toKey) all.add(m.on_date + '|' + m.meal);
  for (const l of S.logs) if (l.on_date >= fromKey && l.on_date <= toKey) { all.add(l.on_date + '|' + l.meal); if (l.status === 'done') had.add(l.on_date + '|' + l.meal); }
  return { had: had.size, total: all.size };
}

// share of planned meals that were had over the last `days` days, today included; null when nothing was planned or marked
export function adherence(S: MemberData, days = 14): number | null {
  const { had, total } = mealTally(S, key(addDays(today(), -days)), key(today()));
  return total ? had / total : null;
}

export interface Period { done: number; planned: number; meals: number | null; change: number | null }
// workouts, meals and weight change from `fromKey` up to today. Workouts and meals are counted against what was planned, today's included, so a workout or meal not yet marked is still in the total.
export function period(S: MemberData, fromKey: string): Period {
  const tk = key(today());
  const wa = S.wa.filter((w) => w.on_date >= fromKey && w.on_date <= tk);
  const { had, total } = mealTally(S, fromKey, tk);
  const before = S.weights.filter((w) => w.on_date < fromKey).pop() || S.weights.find((w) => w.on_date >= fromKey), last = S.weights[S.weights.length - 1];
  return { done: wa.filter((w) => w.status === 'done').length, planned: wa.length, meals: total ? had / total : null, change: before && last && before !== last ? Number(last.weight) - Number(before.weight) : null };
}
export const weekPeriod = (S: MemberData): Period => period(S, key(monday(today())));
export const monthPeriod = (S: MemberData): Period => period(S, key(new Date(today().getFullYear(), today().getMonth(), 1)));
export const goalOf = (S: MemberData) => goalStats(S.m, adherence(S));
export const consistencyOf = (S: MemberData, days: number) => consistency(S.wa, S.logs, days);

// ---------- writes: each returns the updated data, so the screen can show it straight away ----------
// A member marks a meal or workout Done or Skipped and can change their mind between the two, but a mark is never taken back to "not marked".
export async function setMeal(S: MemberData, d: string, meal: string, v: MealStatus): Promise<MemberData> {
  const sb = getClient(), uid = S.me.user.id;
  const cur = S.logs.find((l) => l.on_date === d && l.meal === meal)?.status;
  if (cur === v) return S;   // a marked meal can be switched between had and skipped, but never cleared
  const row: DietLog = { member_id: uid, gym_id: S.me.profile.gym_id, on_date: d, meal, status: v, updated_at: new Date().toISOString() };
  await q(sb.from('fq_diet_logs').upsert(row));
  return { ...S, logs: S.logs.filter((l) => !(l.on_date === d && l.meal === meal)).concat(row) };
}

export async function markWorkout(S: MemberData, id: string, v: WorkoutStatus): Promise<MemberData> {
  if (S.wa.find((w) => w.id === id)?.status === v) return S;
  await q(getClient().rpc('fq_mark_my_workout', { p_id: id, p_status: v }));
  return { ...S, wa: S.wa.map((w) => (w.id === id ? { ...w, status: v } : w)) };
}

export async function saveWeight(S: MemberData, weight: number): Promise<MemberData> {
  if (!weight || numberProblem(weight, 20, 350, 0.1) === 'range') throw new Error('Enter your weight in kg');
  if (numberProblem(weight, 20, 350, 0.1)) throw new Error('Weight can have one decimal place');
  const tk = key(today());
  await q(getClient().from('fq_weight_logs').upsert({ member_id: S.me.user.id, gym_id: S.me.profile.gym_id, on_date: tk, weight, recorded_by: S.me.user.id }, { onConflict: 'member_id,on_date' }));
  return { ...S, m: { ...S.m, current_weight: weight, start_weight: S.m.start_weight ?? weight }, weights: S.weights.filter((x) => x.on_date !== tk).concat({ on_date: tk, weight }) };
}

export async function saveGoal(S: MemberData, f: { diet: DietType; target: string; height: string; goal: Goal }): Promise<MemberData> {
  const tw = num(f.target), h = num(f.height);
  const target = numberProblem(f.target, 20, 350, 0.1);
  if (target) throw new Error(target === 'range' ? 'Target weight looks wrong' : 'Target weight can have one decimal place');
  if (numberProblem(f.height, 100, 230)) throw new Error('Height should be in cm, between 100 and 230');
  await q(getClient().rpc('fq_update_my_goal', { p_diet_type: f.diet, p_target_weight: tw, p_goal: f.goal, p_height_cm: h }));
  return { ...S, m: { ...S.m, diet_type: f.diet, target_weight: tw ?? S.m.target_weight, goal: f.goal, height_cm: h ?? S.m.height_cm } };
}
