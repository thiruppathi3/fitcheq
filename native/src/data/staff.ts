// The staff app's shared data: everyone in the gym, the last two weeks of activity, and the workout library.
// Ported from loadPeople / loadActivity / loadWorkouts and the small helpers in js/staff.js.
import { addDays, key, today } from '@/lib/dates';
import { consistency, type Consistency } from '@/lib/consistency';
import { getClient } from '@/lib/supabase';
import { q } from '@/auth/auth';
import type { PerfData, PerfLog, PerfMeal, PerfNext, PerfNote, PerfWeight, PerfWorkout } from '@/lib/perf';
import type { Activity, ActivityLog, ActivityNote, ActivityWorkout, DeletionRequest, Facility, FeePlan, GymEvent, MemberRow, Notice, People, Profile, TrainerRow, WorkoutTemplate } from './types';

export async function loadPeople(): Promise<People> {
  const sb = getClient();
  const [profiles, members, trainers, plans, requests] = await Promise.all([
    q<Profile[]>(sb.from('fq_profiles').select('*').order('full_name')),
    q<MemberRow[]>(sb.from('fq_members').select('*')),
    q<TrainerRow[]>(sb.from('fq_trainers').select('*')),
    q<FeePlan[]>(sb.from('fq_fee_plans').select('*').order('months')),
    q<DeletionRequest[]>(sb.from('fq_deletion_requests').select('*').eq('status', 'pending')),   // only the owner gets rows
  ]);
  const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
  return {
    profiles, byId, plans, requests: Object.fromEntries(requests.map((r) => [r.profile_id, r])),
    members: members.map((m) => ({ ...m, p: byId[m.profile_id] })).filter((m) => m.p).sort((a, b) => a.p.full_name.localeCompare(b.p.full_name)),
    trainers: profiles.filter((p) => p.role !== 'member').map((p) => ({ p, t: trainers.find((t) => t.profile_id === p.id) || {} })),
  };
}

// what the Gym tab shows besides the opening hours: the gym's upcoming events, its messages to everyone, and its facilities (the same
// reads as the member app). Messages meant for one person (a payment reminder, "we missed you") are left out: the tab is about the gym.
export async function loadGymView(): Promise<{ events: GymEvent[]; notices: Notice[]; fac: Facility[] }> {
  const sb = getClient();
  const [notices, events, fac] = await Promise.all([
    q<Notice[]>(sb.from('fq_notices').select('*').order('created_at', { ascending: false }).limit(20)),
    q<GymEvent[]>(sb.from('fq_events').select('*').gte('starts_on', key(today())).order('starts_on').limit(10)),
    q<Facility[]>(sb.from('fq_facilities').select('*').order('category')),
  ]);
  return { events, notices: notices.filter((n) => !n.member_id), fac };
}

// workouts and meal ticks of the last 14 days for everyone, plus "we missed you" reminders of the last week
export async function loadActivity(): Promise<Activity> {
  const sb = getClient(), from = key(addDays(today(), -13)), t = key(today());
  const [wa, logs, notes] = await Promise.all([
    q<ActivityWorkout[]>(sb.from('fq_workout_assignments').select('member_id, on_date, status').gte('on_date', from).lte('on_date', t)),
    q<ActivityLog[]>(sb.from('fq_diet_logs').select('member_id, on_date, status').gte('on_date', from)),
    q<ActivityNote[]>(sb.from('fq_notices').select('member_id, created_at').eq('kind', 'attendance').gte('created_at', addDays(today(), -7).toISOString())),
  ]);
  return { wa, logs, notes };
}

export const loadWorkouts = (): Promise<WorkoutTemplate[]> => q<WorkoutTemplate[]>(getClient().from('fq_workouts').select('*').order('name'));

// ---------- small questions ----------
export interface Seen { cls: 'ok' | 'wa' | 'no'; label: string; rank: number }
// how recently a member came, from their consistency summary
export function seen(c: Consistency): Seen {
  if (c.lastDone == null) return { cls: 'no', label: 'No workout yet', rank: 99 };
  if (c.daysSince === 0) return { cls: 'ok', label: 'Today', rank: 0 };
  if (c.daysSince === 1) return { cls: 'ok', label: 'Yesterday', rank: 1 };
  return { cls: (c.daysSince as number) >= 4 ? 'no' : 'wa', label: c.daysSince + ' days ago', rank: c.daysSince as number };
}
export const first = (n: unknown): string => String(n || '').split(' ')[0];
export const trainerName = (P: People | undefined, id: string | null | undefined): string => (P && id && P.byId[id] ? P.byId[id].full_name : '—');
// the latest reminder sent to a member, or null
export const remindedOn = (A: Activity, id: string): string | null => A.notes.filter((n) => n.member_id === id).map((n) => n.created_at).sort().pop() || null;

// one load covers both performance screens: workouts, meal ticks, weigh-ins, reminders and plans for the window and the next 3 days
export async function loadPerf(days: number): Promise<PerfData> {
  const sb = getClient(), t = today(), from = key(addDays(t, -(days - 1))), tk = key(t), to3 = key(addDays(t, 3));
  const [wa, logs, weights, notes, meals, nextWa] = await Promise.all([
    q<PerfWorkout[]>(sb.from('fq_workout_assignments').select('member_id, on_date, status, assigned_by, created_at').gte('on_date', from).lte('on_date', tk)),
    q<PerfLog[]>(sb.from('fq_diet_logs').select('member_id, on_date, status').gte('on_date', from).lte('on_date', tk)),
    q<PerfWeight[]>(sb.from('fq_weight_logs').select('member_id, on_date, weight').gte('on_date', key(addDays(t, -(days + 30)))).order('on_date')),
    q<PerfNote[]>(sb.from('fq_notices').select('member_id, created_by, created_at').eq('kind', 'attendance').gte('created_at', addDays(t, -(days - 1)).toISOString())),
    q<PerfMeal[]>(sb.from('fq_member_meals').select('member_id, on_date, updated_by, updated_at').gte('on_date', from).lte('on_date', to3)),
    q<PerfNext[]>(sb.from('fq_workout_assignments').select('member_id, on_date, assigned_by, created_at').gte('on_date', key(addDays(t, 1))).lte('on_date', to3)),
  ]);
  return { days, from, wa, logs, weights, notes, meals, nextWa };
}

// what one member has marked so far today, in words: "workout done · 2 meals had, 1 skipped"
export function todayLine(A: Activity, id: string, t: string = key(today())): string {
  const w = A.wa.filter((x) => x.member_id === id && x.on_date === t).map((x) => x.status), l = A.logs.filter((x) => x.member_id === id && x.on_date === t);
  const wo = !w.length ? 'no workout planned' : w.includes('done') ? 'workout done' : w.includes('skipped') ? 'workout skipped' : 'workout not marked';
  const had = l.filter((x) => x.status === 'done').length, skip = l.filter((x) => x.status === 'skipped').length;
  const meals = !l.length ? 'no meals marked' : had + (had === 1 ? ' meal had' : ' meals had') + (skip ? ', ' + skip + ' skipped' : '');
  return 'Today: ' + wo + ' · ' + meals;
}

// workouts done and meals had over the last 14 days for one member (actOf in js/staff.js)
export const actOf = (A: Activity, id: string): Consistency => consistency(A.wa.filter((x) => x.member_id === id), A.logs.filter((x) => x.member_id === id));

// Business overview: payments for the last 6 months and the next 3 events (the two extra queries in vOverview())
export async function loadFinance(): Promise<{ pays: { amount_paise: number; paid_on: string }[]; events: GymEvent[] }> {
  const t = today(), from6 = new Date(t.getFullYear(), t.getMonth() - 5, 1), sb = getClient();
  const [pays, events] = await Promise.all([
    q<{ amount_paise: number; paid_on: string }[]>(sb.from('fq_payments').select('amount_paise, paid_on').gte('paid_on', key(from6))),
    q<GymEvent[]>(sb.from('fq_events').select('*').gte('starts_on', key(t)).order('starts_on').limit(3)),
  ]);
  return { pays, events };
}
