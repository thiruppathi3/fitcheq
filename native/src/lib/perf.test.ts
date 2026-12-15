// The follow-up maths from js/staff.js (clientStats, trainerStats, ago, pctTxt, mean), with the clock fixed to Sunday 6 Dec 2026, 10:00.
// Expected values are worked out by hand from the rules in the web app, not copied from this code's output.
import type { Person } from '@/data/types';
import { clientStats, trainerStats, ago, mean, pctTxt, scoreTone, type PerfData } from './perf';

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
beforeEach(() => { jest.useFakeTimers(FAKE); });
afterEach(() => { jest.useRealTimers(); });

// dates relative to Sunday 6 Dec 2026
const D = (n: number) => { const d = new Date(2026, 11, 6 + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const member = (id: string, extra: Partial<Person> = {}, active = true): Person => ({
  profile_id: id, gym_id: 'g', trainer_id: 't1', diet_type: 'veg', goal: 'lose', height_cm: 170, start_weight: 90, current_weight: 85, target_weight: 80, ideal_weight: null,
  plan_name: null, fee_plan_id: null, fee_paise: null, paid_until: null, joined_on: D(-60), p: { id, gym_id: 'g', role: 'member', full_name: id, phone: '9', active, created_at: '' },
  ...extra,
} as unknown as Person);
const data = (over: Partial<PerfData> = {}): PerfData => ({ days: 14, from: D(-13), wa: [], logs: [], weights: [], notes: [], meals: [], nextWa: [], ...over });
const wo = (id: string, n: number, status = 'done') => ({ member_id: id, on_date: D(n), status, assigned_by: 't1', created_at: D(n) + 'T08:00:00Z' });

describe('small helpers', () => {
  test('pctTxt rounds to a whole percent and shows a dash for nothing', () => {
    expect(pctTxt(0.666)).toBe('67%'); expect(pctTxt(1)).toBe('100%'); expect(pctTxt(0)).toBe('0%'); expect(pctTxt(null)).toBe('—'); expect(pctTxt(undefined)).toBe('—');
  });
  test('mean ignores missing values and gives null for nothing', () => {
    expect(mean([1, null, 3, undefined])).toBe(2); expect(mean([])).toBeNull(); expect(mean([null])).toBeNull();
  });
  test('ago says never, today, yesterday and N days ago', () => {
    expect(ago(null)).toBe('never');
    expect(ago(new Date(2026, 11, 6, 8, 0).toISOString())).toBe('today');
    expect(ago(new Date(2026, 11, 5, 23, 0).toISOString())).toBe('yesterday');
    expect(ago(new Date(2026, 11, 1, 12, 0).toISOString())).toBe('5 days ago');
  });
  test('the score bar colour: 70 and up green, 45 up to 69 amber, below 45 red', () => {
    expect([100, 70, 69, 45, 44, 0].map(scoreTone)).toEqual(['green', 'green', 'amber', 'amber', 'red', 'red']);
  });
});

describe('clientStats: the status of one client', () => {
  test('someone with no workouts planned and none done is just getting started', () => {
    const s = clientStats(member('a'), data());
    expect(s.st).toEqual({ k: 3, cls: '', label: 'Getting started' });
    expect(s.att).toBeNull(); expect(s.next3).toBe(0); expect(s.change).toBeNull();
  });
  test('on track: most workouts done, no meal log needed, last came yesterday', () => {
    // 4 planned days in the past, 3 done and 1 skipped = 75% >= 70%; last done 1 day ago
    const wa = [wo('a', -1), wo('a', -2), wo('a', -3), wo('a', -4, 'skipped')];
    const s = clientStats(member('a'), data({ wa }));
    expect(s.c.woDone).toBe(3); expect(s.c.woPlanned).toBe(4); expect(s.att).toBe(0.75);
    expect(s.st).toEqual({ k: 2, cls: 'ok', label: 'On track' });
  });
  test('on track needs meals at 70% or more when any are logged', () => {
    const wa = [wo('a', -1), wo('a', -2)];
    const logs = [1, 2, 3].map((i) => ({ member_id: 'a', on_date: D(-i), status: 'skipped' })).concat([{ member_id: 'a', on_date: D(-4), status: 'done' }]);   // 1 had of 4 logged = 25%
    expect(clientStats(member('a'), data({ wa, logs })).st.label).toBe('Needs attention');
  });
  test('at risk: last came 5 days ago or more', () => {
    expect(clientStats(member('a'), data({ wa: [wo('a', -5), wo('a', -6)] })).st).toEqual({ k: 0, cls: 'no', label: 'At risk' });
    expect(clientStats(member('a'), data({ wa: [wo('a', -4), wo('a', -5)] })).st.label).not.toBe('At risk');   // 4 days ago is not yet 5
  });
  test('at risk: under 40% of planned workouts done, even if they came yesterday', () => {
    // 5 planned, 1 done yesterday = 20%
    const wa = [wo('a', -1), wo('a', -2, 'skipped'), wo('a', -3, 'skipped'), wo('a', -4, 'skipped'), wo('a', -5, 'skipped')];
    expect(clientStats(member('a'), data({ wa })).st.label).toBe('At risk');
  });
  test('planned workouts that are still to come are not counted against them', () => {
    const s = clientStats(member('a'), data({ wa: [wo('a', -1), wo('a', 0, 'assigned')] }));
    expect(s.c.woPlanned).toBe(1); expect(s.att).toBe(1);
  });
  test('next3 counts the next three days that already have meals planned', () => {
    const meals = [1, 3].map((i) => ({ member_id: 'a', on_date: D(i), updated_by: 't1', updated_at: null })).concat([{ member_id: 'a', on_date: D(4), updated_by: 't1', updated_at: null }]);
    expect(clientStats(member('a'), data({ meals })).next3).toBe(2);   // day 4 is outside the 3-day window
  });
  test('weight change compares the last weigh-in with the one before the window, or the first inside it', () => {
    const weights = [{ member_id: 'a', on_date: D(-20), weight: 88 }, { member_id: 'a', on_date: D(-2), weight: 85.5 }];
    const s = clientStats(member('a'), data({ weights }));
    expect(s.change).toBe(-2.5); expect(s.rightWay).toBe(true);                      // losing is the right way for a lose goal
    // a gain is decided by the target being above the start weight, so the same 2.5 kg loss is the wrong way for someone aiming to reach 95 kg
    expect(clientStats(member('a', { target_weight: 95 } as never), data({ weights })).rightWay).toBe(false);
    // with no start or target weights there is no goal maths, so the goal field decides
    const bare: Partial<Person> = { start_weight: null, target_weight: null, current_weight: null };
    expect(clientStats(member('a', { ...bare, goal: 'gain' } as never), data({ weights })).rightWay).toBe(false);
    expect(clientStats(member('a', { ...bare, goal: 'lose' } as never), data({ weights })).rightWay).toBe(true);
    expect(clientStats(member('a'), data({ weights: [{ member_id: 'a', on_date: D(-3), weight: 86 }] })).change).toBeNull();   // a single weigh-in gives no change
  });
});

describe('trainerStats: the follow-up score', () => {
  test('a trainer with no active clients has no score', () => {
    const s = trainerStats('t1', [member('a', {}, false), member('b', { trainer_id: 't2' } as never)], data());
    expect(s.mine).toHaveLength(0); expect(s.score).toBeNull(); expect(s.planCov).toBeNull(); expect(s.avgAtt).toBeNull();
  });
  test('a perfect trainer scores 100: plans for every client, workouts all done, meals all had, nobody away', () => {
    const wa = [wo('a', -1), wo('a', -2)], logs = [{ member_id: 'a', on_date: D(-1), status: 'done' }];
    const meals = [1, 2, 3].map((i) => ({ member_id: 'a', on_date: D(i), updated_by: 't1', updated_at: D(-1) + 'T09:00:00Z' }));
    const s = trainerStats('t1', [member('a')], data({ wa, logs, meals }));
    expect(s.planCov).toBe(1); expect(s.avgAtt).toBe(1); expect(s.avgMeals).toBe(1); expect(s.follow).toBeNull();   // nobody away: follow-up counts in full
    expect(s.score).toBe(100);   // 100 x (0.35 + 0.25 + 0.25 + 0.15)
    expect(s.onTrack).toBe(1); expect(s.atRisk).toBe(0);
  });
  test('the score weights: 35% plans, 25% follow-up, 25% workouts, 15% meals', () => {
    // no plans (0), nobody away so follow-up counts as 1 (25), 50% workouts (12.5), 50% meals (7.5) = 45
    const wa = [wo('a', -1), wo('a', -2, 'skipped')], logs = [{ member_id: 'a', on_date: D(-1), status: 'done' }, { member_id: 'a', on_date: D(-2), status: 'skipped' }];
    expect(trainerStats('t1', [member('a')], data({ wa, logs })).score).toBe(45);
  });
  test('FIT-144: a reminder from someone else does not count for this trainer', () => {
    const s = trainerStats('t1', [member('a')], data({ notes: [{ member_id: 'a', created_by: 'owner', created_at: new Date(2026, 11, 4, 9).toISOString() }] }));
    expect(s.away).toBe(1); expect(s.followed).toBe(0); expect(s.reminders).toBe(0);  // "reminded" and "reminders sent" agree
  });
  test('clients who have been away 3+ days count, and a reminder in the last 3 days counts as following up', () => {
    const away = member('a'), here = member('b');
    const wa = [wo('b', -1), wo('b', -2)];                                           // b came; a has no workout done at all (away)
    const noReminder = trainerStats('t1', [away, here], data({ wa }));
    expect(noReminder.away).toBe(1); expect(noReminder.followed).toBe(0); expect(noReminder.follow).toBe(0);
    const reminded = trainerStats('t1', [away, here], data({ wa, notes: [{ member_id: 'a', created_by: 't1', created_at: new Date(2026, 11, 4, 9).toISOString() }] }));
    expect(reminded.followed).toBe(1); expect(reminded.follow).toBe(1); expect(reminded.reminders).toBe(1);
    const old = trainerStats('t1', [away, here], data({ wa, notes: [{ member_id: 'a', created_by: 't1', created_at: new Date(2026, 11, 2, 9).toISOString() }] }));
    expect(old.followed).toBe(0);                                                    // a reminder 4 days ago is too old
  });
  test('reminders sent counts only this trainer’s, and lastPlan is the newest thing they planned', () => {
    const meals = [{ member_id: 'a', on_date: D(1), updated_by: 't1', updated_at: '2026-12-04T10:00:00Z' }, { member_id: 'a', on_date: D(2), updated_by: 't2', updated_at: '2026-12-05T10:00:00Z' }];
    const notes = [{ member_id: 'a', created_by: 't1', created_at: '2026-12-05T10:00:00Z' }, { member_id: 'a', created_by: 't2', created_at: '2026-12-05T10:00:00Z' }];
    const s = trainerStats('t1', [member('a')], data({ meals, notes, wa: [{ ...wo('a', -3), created_at: '2026-12-03T10:00:00Z' }] }));
    expect(s.reminders).toBe(1); expect(s.lastPlan).toBe('2026-12-04T10:00:00Z');
  });
});
