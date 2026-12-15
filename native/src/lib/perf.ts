// How each client is doing and how each trainer follows up. Ported from clientStats, trainerStats and the small helpers in js/staff.js.
import { addDays, key, parse, today } from './dates';
import { consistency, type Consistency } from './consistency';
import { goalStats, type GoalStats } from './body';
import type { Person } from '@/data/types';

export interface PerfWorkout { member_id: string; on_date: string; status: string; assigned_by: string | null; created_at: string | null }
export interface PerfLog { member_id: string; on_date: string; status: string }
export interface PerfWeight { member_id: string; on_date: string; weight: number | string }
export interface PerfNote { member_id: string; created_by: string | null; created_at: string }
export interface PerfMeal { member_id: string; on_date: string; updated_by: string | null; updated_at: string | null }
export interface PerfNext { member_id: string; on_date: string; assigned_by: string | null; created_at: string | null }
export interface PerfData { days: number; from: string; wa: PerfWorkout[]; logs: PerfLog[]; weights: PerfWeight[]; notes: PerfNote[]; meals: PerfMeal[]; nextWa: PerfNext[] }

export const SCORE_HELP = 'Follow-up score: plans set for the next 3 days (35%), away clients reminded by their trainer within 3 days (25%), client workouts done (25%), client meals had (15%).';
export const pctTxt = (v: number | null | undefined): string => (v == null ? '—' : Math.round(v * 100) + '%');
export const mean = (a: (number | null | undefined)[]): number | null => { const v = a.filter((x): x is number => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
// "today", "yesterday" or "3 days ago", for a timestamp
export const ago = (iso: string | null | undefined): string => {
  if (!iso) return 'never';
  const d = Math.round((today().getTime() - parse(key(new Date(iso))).getTime()) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
};

export type StatusTone = '' | 'ok' | 'wa' | 'no';
export interface ClientStatus { k: 0 | 1 | 2 | 3; cls: StatusTone; label: string }
export interface ClientStats { c: Consistency; att: number | null; change: number | null; rightWay: boolean | null; g: GoalStats | null; next3: number; st: ClientStatus }

export function clientStats(m: Person, D: PerfData): ClientStats {
  const id = m.profile_id, t = today();
  const c = consistency(D.wa.filter((x) => x.member_id === id), D.logs.filter((x) => x.member_id === id), D.days);
  const att = c.woPlanned ? c.woDone / c.woPlanned : null;
  const ws = D.weights.filter((x) => x.member_id === id), inWin = ws.filter((w) => w.on_date >= D.from);
  const before = ws.filter((w) => w.on_date < D.from).pop();
  const base = before || inWin[0], last = ws[ws.length - 1];
  const change = base && last && base !== last ? Number(last.weight) - Number(base.weight) : null;
  const g = goalStats(m, c.mealPct), gain = g ? g.gain : m.goal === 'gain';
  const rightWay = change == null ? null : gain ? change > 0 : change < 0;
  const next3 = [1, 2, 3].filter((i) => D.meals.some((x) => x.member_id === id && x.on_date === key(addDays(t, i)))).length;
  let st: ClientStatus;
  if (c.lastDone == null && !c.woPlanned) st = { k: 3, cls: '', label: 'Getting started' };
  else if (c.daysSince == null || c.daysSince >= 5 || (att != null && att < 0.4)) st = { k: 0, cls: 'no', label: 'At risk' };
  else if ((att == null || att >= 0.7) && (c.mealPct == null || c.mealPct >= 0.7) && c.daysSince <= 2) st = { k: 2, cls: 'ok', label: 'On track' };
  else st = { k: 1, cls: 'wa', label: 'Needs attention' };
  return { c, att, change, rightWay, g, next3, st };
}

export interface TrainerStats {
  mine: { m: Person; s: ClientStats }[]; away: number; followed: number; follow: number | null; planCov: number | null; avgAtt: number | null; avgMeals: number | null; avgGoal: number | null;
  reminders: number; lastPlan: string | null; onTrack: number; atRisk: number; score: number | null;
}

export function trainerStats(tid: string, members: Person[], D: PerfData): TrainerStats {
  const t = today(), mine = members.filter((m) => m.trainer_id === tid && m.p.active).map((m) => ({ m, s: clientStats(m, D) }));
  const away = mine.filter((x) => x.s.c.daysSince == null || x.s.c.daysSince >= 3);
  const reminded = (id: string) => D.notes.some((n) => n.member_id === id && n.created_by === tid && new Date(n.created_at) >= addDays(t, -3));
  const followed = away.filter((x) => reminded(x.m.profile_id)).length;
  const planCov = mine.length ? mine.filter((x) => x.s.next3 === 3).length / mine.length : null;
  const avgAtt = mean(mine.map((x) => x.s.att)), avgMeals = mean(mine.map((x) => x.s.c.mealPct)), avgGoal = mean(mine.map((x) => (x.s.g ? x.s.g.pct / 100 : null)));
  const follow = away.length ? followed / away.length : null;
  const stamps = D.meals.filter((x) => x.updated_by === tid).map((x) => x.updated_at).concat(D.wa.concat(D.nextWa as never).filter((x) => x.assigned_by === tid).map((x) => x.created_at)).filter((x): x is string => !!x).sort();
  const score = mine.length ? Math.round(100 * (0.35 * (planCov || 0) + 0.25 * (follow == null ? 1 : follow) + 0.25 * (avgAtt || 0) + 0.15 * (avgMeals || 0))) : null;
  return { mine, away: away.length, followed, follow, planCov, avgAtt, avgMeals, avgGoal, reminders: D.notes.filter((n) => n.created_by === tid).length, lastPlan: stamps.pop() || null,
    onTrack: mine.filter((x) => x.s.st.k === 2).length, atRisk: mine.filter((x) => x.s.st.k === 0).length, score };
}
// the colour of a follow-up score bar: 70 and up green, 45 and up amber, otherwise red
export const scoreTone = (v: number): 'green' | 'amber' | 'red' => (v >= 70 ? 'green' : v >= 45 ? 'amber' : 'red');
