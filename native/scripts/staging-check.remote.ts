/**
 * @jest-environment node
 */
// Signs in to the STAGING Supabase project and exercises every save through the app's own functions, reading each one back.
// It changes data (and cleans up after itself), so it must never run against the prod project. Not part of `npm test` or CI.
//   npm run staging:check          needs ../.secrets/staging.env and ../.secrets/staging.trial-logins.md (made by scripts/staging-setup.mjs)
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { LOGIN_OFF, loadMe, signIn } from '@/auth/auth';
import { loadMemberData, markWorkout as memberMarkWorkout, saveGoal, saveWeight, setMeal } from '@/data/member';
import { createMember, loadMemberDetail, logWeight, recordPayment, removeUser, resetPassword, saveBody, saveMemberEdits, sendPaymentNotice, setLoginActive, type MemberDetailsInput } from '@/data/memberDetail';
import { copyDay, markMeal, markWorkout, removeAssignment, saveDay } from '@/data/memberPlan';
import { createNotice, createTrainer, deleteEvent, deleteFacility, deleteFeePlan, deleteNotice, deleteWorkout, loadEvents, loadFacilities, loadNotices, saveEvent, saveFacility, saveFeePlan, saveGym, saveTrainer, saveWorkout } from '@/data/settings';
import { applyTemplates, deleteDietTemplate, saveDietTemplate } from '@/data/templates';
import { loadPeople, loadWorkouts } from '@/data/staff';
import type { Me } from '@/data/types';
import { addDays, key, monday, today } from '@/lib/dates';
import { setClient } from '@/lib/supabase';
import { send } from './nodeFetch';

const PROD_REF = 'yyrxjsqhmfoncunjurga';
const fs = jest.requireActual('node:fs') as { readFileSync(p: string, e: string): string };
const secrets = (name: string) => fs.readFileSync(expect.getState().testPath!.replace(/native\/scripts\/[^/]+$/, '.secrets/' + name), 'utf8');
const env = Object.fromEntries(secrets('staging.env').split('\n').map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter((m): m is RegExpMatchArray => !!m).map((m) => [m[1], m[2]]));
const URL_ = env.SUPABASE_URL ?? '', ANON = env.SUPABASE_ANON_KEY ?? '';
if (!URL_ || !ANON || URL_.includes(PROD_REF) || env.SUPABASE_PROJECT_REF === PROD_REF) throw new Error('.secrets/staging.env must name the STAGING project, never prod');
const ORIGIN = new URL(URL_).origin;

const guarded: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== ORIGIN) throw new Error('Refused: only the staging project may be contacted, not ' + url.origin);
  return send(url, init);
};
const testRunnerFetch = globalThis.fetch;
beforeAll(() => { globalThis.fetch = guarded; process.stdout.write('Target project: ' + ORIGIN + '\n'); });
afterAll(async () => { for (const s of sessions.values()) await s.sb.auth.signOut({ scope: 'local' }); globalThis.fetch = testRunnerFetch; setClient(null); });

const client = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: guarded } });
const PHONES = { owner: '9000000001', trainer: '9000000011', member: '9000000101' } as const;
const passwordOf = (mobile: string) => secrets('staging.trial-logins.md').split('\n').map((l) => l.split('|').map((c) => c.trim())).find((c) => c[3] === mobile)![4];
const sessions = new Map<string, { sb: SupabaseClient; me: Me }>();
// act as this role from now on (signs in the first time)
async function as(role: keyof typeof PHONES) {
  let s = sessions.get(role);
  if (!s) {
    const sb = client(); setClient(sb);
    await signIn(PHONES[role], passwordOf(PHONES[role]));
    s = { sb, me: (await loadMe())! }; sessions.set(role, s);
  }
  setClient(s.sb);
  return { ...s, gym: s.me.profile.gym_id, uid: s.me.user.id };
}
const day = (n: number) => key(addDays(today(), n));
const TAG = 'Staging check';

test('refuses to contact any other project', async () => {
  await expect(guarded('https://' + PROD_REF + '.supabase.co/rest/v1/fq_gyms')).rejects.toThrow('only the staging project');
});

describe('sign-in and access', () => {
  test.each([['owner', 'admin'], ['trainer', 'trainer'], ['member', 'member']] as const)('%s signs in', async (who, role) => {
    expect((await as(who)).me.profile.role).toBe(role);
  });
  test('a wrong password is refused with the app’s message', async () => {
    setClient(client());
    await expect(signIn(PHONES.member, 'not-the-password')).rejects.toThrow('Mobile number or password is wrong.');
  });
  test('a member sees only their own records and cannot change fees or add events', async () => {
    const m = await as('member');
    expect((await m.sb.from('fq_members').select('profile_id')).data).toEqual([{ profile_id: m.uid }]);
    expect((await m.sb.from('fq_payments').select('member_id')).data!.every((p) => p.member_id === m.uid)).toBe(true);
    const before = (await m.sb.from('fq_members').select('fee_paise').single()).data;
    await m.sb.from('fq_members').update({ fee_paise: 1 }).eq('profile_id', m.uid);
    expect((await m.sb.from('fq_members').select('fee_paise').single()).data).toEqual(before);
    expect((await m.sb.from('fq_events').insert({ gym_id: m.gym, title: TAG, starts_on: day(1) })).error).toBeTruthy();
  });
});

describe('member saves', () => {
  test('meal tick and untick, weight, and goal', async () => {
    const m = await as('member');
    const start = await loadMemberData(m.me);
    const had = (S: typeof start) => S.logs.find((l) => l.on_date === day(0) && l.meal === 'breakfast')?.status;
    let S = await setMeal({ ...start, logs: start.logs.filter((l) => !(l.on_date === day(0) && l.meal === 'breakfast')) }, day(0), 'breakfast', 'done');
    expect(had(await loadMemberData(m.me))).toBe('done');
    await setMeal(S, day(0), 'breakfast', 'done');
    expect(had(await loadMemberData(m.me))).toBeUndefined();
    S = await saveWeight(start, 83.3);
    expect(Number((await loadMemberData(m.me)).m.current_weight)).toBe(83.3);
    await saveGoal(S, { diet: start.m.diet_type, target: '71', height: '', goal: start.m.goal });
    expect(Number((await loadMemberData(m.me)).m.target_weight)).toBe(71);
    await saveGoal(S, { diet: start.m.diet_type, target: String(start.m.target_weight ?? ''), height: '', goal: start.m.goal });
    if (start.m.current_weight) await saveWeight(S, Number(start.m.current_weight));
  });
  test('marking their own workout', async () => {
    const t = await as('trainer'), m = await as('member');
    await as('trainer');
    const id = (await t.sb.from('fq_workout_assignments').insert({ gym_id: t.gym, member_id: m.uid, on_date: day(0), title: TAG, exercises: [], assigned_by: t.uid }).select('id').single()).data!.id;
    try {
      await as('member');
      await memberMarkWorkout(await loadMemberData(m.me), id, 'done');
      expect((await loadMemberData(m.me)).wa.find((w) => w.id === id)?.status).toBe('done');
    } finally { await as('trainer'); await removeAssignment(id); }
  });
});

describe('trainer saves', () => {
  const read = async (memberId: string) => (await loadMemberDetail(await loadPeople(), memberId, false))!;
  test('a day’s plan, marks, copy to another day, and clearing it', async () => {
    const m = await as('member'), t = await as('trainer');
    const who = { gymId: t.gym, memberId: m.uid, by: t.uid }, a = day(8), b = day(9);
    const form = { meals: { breakfast: { items: TAG, kcal: 111, protein: 11 } }, title: TAG, ex: 'Squat 3 × 10', note: '', workoutId: '' };
    await saveDay(who, a, form, await read(m.uid));
    let D = await read(m.uid);
    expect(D.meals.find((x) => x.on_date === a && x.meal === 'breakfast')?.items).toBe(TAG);
    const w = D.wa.find((x) => x.on_date === a && x.title === TAG)!;
    expect(await markWorkout(t.uid, w, 'done')).toBe('done');
    await markMeal(who, a, 'breakfast', 'skipped');
    expect((await read(m.uid)).logs.find((l) => l.on_date === a)?.status).toBe('skipped');
    await markMeal(who, a, 'breakfast', null);
    await copyDay(who, [b], D.meals.filter((x) => x.on_date === a), [w]);
    D = await read(m.uid);
    expect(D.wa.some((x) => x.on_date === b && x.title === TAG)).toBe(true);
    for (const d of [a, b]) await saveDay(who, d, { meals: Object.fromEntries(['breakfast', 'snack1', 'lunch', 'snack2', 'dinner'].map((k) => [k, { items: '', kcal: null, protein: null }])), title: '', ex: '', note: '', workoutId: '' }, await read(m.uid));
    expect((await read(m.uid)).wa.some((x) => x.title === TAG)).toBe(false);
  });
  test('diet template, filling a week from it, workout library, weigh-in and message', async () => {
    const m = await as('member'), t = await as('trainer');
    const week = key(addDays(monday(today()), 70));
    const tpl = await saveDietTemplate(t.gym, t.uid, { name: TAG, meals: Array.from({ length: 7 }, (_, d) => ({ diet_type: 'veg' as const, day: d, meal: 'lunch', items: TAG, kcal: 400, protein_g: null })) });
    expect((await applyTemplates({ memberId: m.uid, from: week, days: 7, replace: false, diet: tpl, dietType: 'veg', workout: null })).meal_days).toBe(7);
    await t.sb.from('fq_member_meals').delete().eq('member_id', m.uid).gte('on_date', week);
    await deleteDietTemplate(tpl);
    await saveWorkout(t.gym, t.uid, { name: TAG, focus: null, duration_min: 30, exercises: [] });
    const id = (await loadWorkouts()).find((w) => w.name === TAG)!.id;
    await saveWorkout(t.gym, t.uid, { name: TAG, focus: 'edited', duration_min: 30, exercises: [] }, id);
    expect((await loadWorkouts()).find((w) => w.id === id)?.focus).toBe('edited');
    await deleteWorkout(id);
    await logWeight(t.gym, m.uid, t.uid, day(-60), 90);
    expect((await read(m.uid)).weights.some((x) => x.on_date === day(-60))).toBe(true);
    await t.sb.from('fq_weight_logs').delete().eq('member_id', m.uid).eq('on_date', day(-60));
    await createNotice(t.gym, t.uid, { member_id: m.uid, title: TAG, body: null });
    const n = (await loadNotices()).find((x) => x.title === TAG)!;
    await deleteNotice(n.id);
  });
});

describe('owner saves', () => {
  test('fee plan, facility, event with its message, and gym details', async () => {
    const o = await as('owner');
    const plans = async () => (await loadPeople()).plans;
    await saveFeePlan(o.gym, { name: TAG, months: 2, fee_paise: 100000, details: null, active: true });
    const plan = (await plans()).find((p) => p.name === TAG)!;
    await saveFeePlan(o.gym, { name: TAG, months: 3, fee_paise: 100000, details: null, active: true }, plan.id);
    expect((await plans()).find((p) => p.id === plan.id)?.months).toBe(3);
    await deleteFeePlan(plan.id);
    await saveFacility(o.gym, { name: TAG, category: 'Cardio', quantity: 2, status: 'new', note: null });
    const f = (await loadFacilities()).find((x) => x.name === TAG)!;
    await deleteFacility(f.id);
    await saveEvent(o.gym, o.uid, { title: TAG, starts_on: day(20), starts_at: '07:00', details: null }, undefined, true);
    const ev = (await loadEvents()).find((x) => x.title === TAG)!, note = (await loadNotices()).find((x) => x.title.startsWith(TAG))!;
    expect(note.kind).toBe('event');
    await deleteEvent(ev.id); await deleteNotice(note.id);
    const g = (await o.sb.from('fq_gyms').select('*').eq('id', o.gym).single()).data!;
    const row = { name: g.name, address: g.address, phone: g.phone, about: TAG, schedule: g.schedule, hours: g.hours };
    await saveGym(o.gym, row);
    expect((await o.sb.from('fq_gyms').select('about').eq('id', o.gym).single()).data!.about).toBe(TAG);
    await saveGym(o.gym, { ...row, about: g.about });
  });
  test('payment moves "paid until", and body details', async () => {
    const m = await as('member'), o = await as('owner');
    const row = async () => (await o.sb.from('fq_members').select('*').eq('profile_id', m.uid).single()).data!;
    const before = await row(), until = day(400);
    await recordPayment(o.gym, m.uid, o.uid, { amount: 12.5, on: day(0), until, method: 'cash', note: TAG });
    expect((await row()).paid_until).toBe(until);
    await sendPaymentNotice(o.gym, m.uid, o.uid, false, TAG);
    await o.sb.from('fq_payments').delete().eq('note', TAG);
    await o.sb.from('fq_notices').delete().eq('body', TAG);
    await saveBody(m.uid, { height_cm: 180, goal: before.goal, start_weight: before.start_weight, target_weight: before.target_weight, ideal_weight: 72, diet_type: before.diet_type });
    expect(Number((await row()).ideal_weight)).toBe(72);
    await o.sb.from('fq_members').update({ paid_until: before.paid_until, height_cm: before.height_cm, ideal_weight: before.ideal_weight }).eq('profile_id', m.uid);
  });
});

describe('owner’s login actions (the admin function)', () => {
  const MEMBER = '9000000999', TRAINER = '9000000998', MEMBER2 = '9000000996', PASS = 'Check-' + Math.random().toString(36).slice(2, 10);
  const profile = async (phone: string) => (await (await as('owner')).sb.from('fq_profiles').select('*').eq('phone', phone).maybeSingle()).data;
  const canSignIn = async (phone: string, pass: string) => {
    const sb = client(); setClient(sb);
    try { await signIn(phone, pass); const me = await loadMe(); await sb.auth.signOut({ scope: 'local' }); return !!me; } catch { return false; } finally { await as('owner'); }
  };
  beforeAll(async () => { for (const p of [MEMBER, TRAINER, '9000000997', MEMBER2]) { const old = await profile(p); if (old) await removeUser(old.id); } });

  test('add, rename, reset password, switch off and on, and remove a member', async () => {
    await as('owner');
    const details: MemberDetailsInput = { trainer_id: null, diet_type: 'veg', goal: 'fit', height_cm: 170, start_weight: 70, target_weight: 68, fee_plan_id: null, plan_name: null, fee_paise: null, paid_until: null };
    const id = await createMember({ full_name: TAG, phone: MEMBER, password: PASS, details, fee: '' });
    expect(await canSignIn(MEMBER, PASS)).toBe(true);
    await saveMemberEdits(id, { ...details, height_cm: 171 }, { full_name: TAG + ' renamed', phone: '9000000997' });
    expect((await profile('9000000997'))?.full_name).toBe(TAG + ' renamed');
    await resetPassword(id, PASS + 'x');
    expect(await canSignIn('9000000997', PASS)).toBe(false);
    expect(await canSignIn('9000000997', PASS + 'x')).toBe(true);
    await setLoginActive(id, false);
    expect(await canSignIn('9000000997', PASS + 'x')).toBe(false);
    await setLoginActive(id, true);
    expect(await canSignIn('9000000997', PASS + 'x')).toBe(true);
    await removeUser(id);
    expect(await profile('9000000997')).toBeNull();
  });
  test('add, edit and remove a trainer', async () => {
    const o = await as('owner');
    const details = { speciality: 'Strength', experience_years: 3, certifications: null, slots: null, bio: null };
    await createTrainer({ full_name: TAG, phone: TRAINER, password: PASS, details });
    const id = (await profile(TRAINER))!.id;
    await saveTrainer(o.gym, id, { ...details, speciality: 'Mobility' });
    expect((await o.sb.from('fq_trainers').select('speciality').eq('profile_id', id).single()).data!.speciality).toBe('Mobility');
    await removeUser(id);
    expect(await profile(TRAINER)).toBeNull();
  });
  test('login hardening: the owner can still correct a name, but not a login’s number, on/off, role, or create or delete a profile directly', async () => {
    const o = await as('owner');
    const details = { speciality: 'Strength', experience_years: 3, certifications: null, slots: null, bio: null };
    await createTrainer({ full_name: TAG, phone: TRAINER, password: PASS, details });
    const t = (await profile(TRAINER))!;
    try {
      for (const change of [{ phone: '9000000995' }, { active: false }, { role: 'member' }]) {
        const r = await o.sb.from('fq_profiles').update(change).eq('id', t.id).select('id');
        expect(r.error?.message ?? 'allowed').toMatch(/permission denied/i);
      }
      const after = (await profile(TRAINER))!;
      expect([after.phone, after.active, after.role]).toEqual([TRAINER, true, 'trainer']);
      expect((await o.sb.from('fq_profiles').update({ full_name: TAG + ' fixed' }).eq('id', t.id).select('full_name').single()).data?.full_name).toBe(TAG + ' fixed');
      expect((await o.sb.from('fq_profiles').insert({ id: crypto.randomUUID(), gym_id: o.gym, role: 'member', full_name: 'X', phone: '9000000994' })).error?.message ?? 'allowed').toMatch(/permission denied/i);
      expect((await o.sb.from('fq_profiles').delete().eq('id', t.id)).error?.message ?? 'allowed').toMatch(/permission denied/i);
      expect(await canSignIn(TRAINER, PASS)).toBe(true);                       // the login still works after all those attempts
    } finally { await removeUser(t.id); }
  });
  test('start-up check against the real server: switched off and removed people get the switched-off message, switching back on restores sign-in', async () => {
    await as('owner');
    const details: MemberDetailsInput = { trainer_id: null, diet_type: 'veg', goal: 'fit', height_cm: 170, start_weight: 70, target_weight: 68, fee_plan_id: null, plan_name: null, fee_paise: null, paid_until: null };
    const id = await createMember({ full_name: TAG, phone: MEMBER2, password: PASS, details, fee: '' });
    const open = async () => { const sb = client(); setClient(sb); await signIn(MEMBER2, PASS); return sb; };
    try {
      const saved = await open();                                              // a person with a saved session, as the app has after a restart
      expect((await loadMe())?.profile.role).toBe('member');
      await as('owner'); await setLoginActive(id, false);
      setClient(saved);
      await expect(loadMe()).rejects.toThrow(LOGIN_OFF);                       // opening the app now
      setClient(client());
      await expect(signIn(MEMBER2, PASS)).rejects.toThrow(LOGIN_OFF);          // and signing in again
      await as('owner'); await setLoginActive(id, true);
      const back = await open();
      expect((await loadMe())?.profile.role).toBe('member');
      await as('owner'); await removeUser(id);
      setClient(back);
      await expect(loadMe()).rejects.toThrow(LOGIN_OFF);                       // removed while holding a saved session
      setClient(client());
      await expect(signIn(MEMBER2, PASS)).rejects.toThrow('Mobile number or password is wrong.');
    } finally { await as('owner'); const left = await profile(MEMBER2); if (left) await removeUser(left.id); }
  });
  test('the shared trial logins are protected', async () => {
    await as('owner');
    const trainer = (await profile(PHONES.trainer))!;
    await expect(resetPassword(trainer.id, PASS)).rejects.toThrow();
    await expect(removeUser(trainer.id)).rejects.toThrow();
  });
});
