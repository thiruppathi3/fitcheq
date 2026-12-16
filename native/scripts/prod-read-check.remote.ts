/**
 * @jest-environment node
 */
// READ-ONLY check of the app's queries against the PROD Supabase project (shared with another product, so nothing may be written).
// Not part of `npm test` or CI. Run it by hand:
//   npm run prod:read                    without signing in: sends each of the app's read queries and checks the database accepts its shape
//   PROD_SIGN_IN=1 npm run prod:read     also signs in with the sample logins from .secrets/prod.trial-logins.md and reads as each role
// Signing in is the one thing that is not purely a read: Supabase records a session and a last-sign-in time. The session is closed afterwards.
//
// The guard below is the safety net: only GET/HEAD on fq_ tables can leave this process (plus, with PROD_SIGN_IN, password sign-in and
// closing that one session). Inserts, updates, deletes, database functions, Edge Functions and other products' tables are refused before sending.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require('node:fs') as { readFileSync(p: string, enc: string): string };
import { createClient } from '@supabase/supabase-js';
import { loadMe, signIn } from '@/auth/auth';
import { CONFIG } from '@/config';
import { loadMemberData } from '@/data/member';
import { loadMemberDetail } from '@/data/memberDetail';
import { loadDietTemplates, loadWeekTemplates } from '@/data/templates';
import { loadEvents, loadFacilities, loadNotices } from '@/data/settings';
import { loadActivity, loadFinance, loadPeople, loadPerf, loadWorkouts } from '@/data/staff';
import type { Me, People } from '@/data/types';
import { key } from '@/lib/dates';
import { setClient } from '@/lib/supabase';
import { send } from './nodeFetch';

const SIGN_IN = process.env.PROD_SIGN_IN === '1';
const ORIGIN = new URL(CONFIG.supabaseUrl).origin;
const testRunnerFetch = globalThis.fetch;

interface Call { method: string; path: string; status: number; code: string }
const calls: Call[] = [], blocked: string[] = [];

function allowed(method: string, url: URL): boolean {
  if (url.origin !== ORIGIN) return false;
  if ((method === 'GET' || method === 'HEAD') && url.pathname.startsWith('/rest/v1/fq_')) return true;
  if (!SIGN_IN || method !== 'POST') return false;
  if (url.pathname === '/auth/v1/token') return url.searchParams.get('grant_type') === 'password';
  return url.pathname === '/auth/v1/logout' && url.searchParams.get('scope') === 'local'; // never "global": that would end other people's trial sessions
}

const readOnlyFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (!allowed(method, url)) { blocked.push(method + ' ' + url.pathname + url.search); throw new Error('Refused by the read-only guard: ' + method + ' ' + url.pathname); }
  const res = await send(url, init);
  const body = res.ok ? null : await res.clone().json().catch(() => null) as { code?: string; error_code?: string } | null;
  calls.push({ method, path: decodeURIComponent(url.pathname + url.search), status: res.status, code: body?.code ?? body?.error_code ?? '' });
  return res;
};

const client = () => createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: readOnlyFetch },
});

const say = (line: string) => process.stdout.write(line + '\n');   // counts and codes only, never anyone's data
const table = (c: Call) => c.path.split('/rest/v1/')[1]?.split('?')[0] ?? c.path;
const NOBODY = '00000000-0000-0000-0000-000000000000';
const settle = () => new Promise((ok) => setTimeout(ok, 1500));     // let parallel requests finish after the first refusal

beforeAll(() => { globalThis.fetch = readOnlyFetch; say('Target project: ' + ORIGIN); });
afterAll(() => { globalThis.fetch = testRunnerFetch; setClient(null); });
beforeEach(() => { calls.length = 0; blocked.length = 0; });

test('the guard refuses every kind of write before it is sent', async () => {
  const sb = client();
  const tries = [
    sb.from('fq_events').insert({ title: 'x' }), sb.from('fq_events').update({ title: 'x' }).eq('id', NOBODY), sb.from('fq_events').delete().eq('id', NOBODY),
    sb.from('fq_events').upsert({ id: NOBODY }), sb.rpc('fq_mark_my_workout', { p_id: NOBODY, p_status: 'done' }), sb.from('some_other_table').select('*'),
  ];
  for (const t of tries) expect((await t).error?.message).toMatch(/Refused by the read-only guard/);
  expect((await sb.functions.invoke('fitcheq-admin-users', { body: {} })).error).toBeTruthy();
  expect([...new Set(blocked.map((b) => b.split('?')[0]))]).toEqual(['POST /rest/v1/fq_events', 'PATCH /rest/v1/fq_events', 'DELETE /rest/v1/fq_events', 'POST /rest/v1/rpc/fq_mark_my_workout', 'GET /rest/v1/some_other_table', 'POST /functions/v1/fitcheq-admin-users']);   // a refused read is retried, hence the set
  expect(calls).toHaveLength(0);                                       // nothing reached the network
});

test('without signing in: every read query matches the prod database, and no rows are visible', async () => {
  setClient(client());
  const sb = client();
  // a deliberately wrong column must be reported as such, otherwise this check could not spot a mistake
  await sb.from('fq_members').select('no_such_column').limit(1);
  expect(calls[0].code).toBe('42703');
  calls.length = 0;

  const me = { user: { id: NOBODY }, profile: { id: NOBODY, gym_id: NOBODY, role: 'member' }, gym: { id: NOBODY } } as unknown as Me;
  const people = { members: [{ profile_id: NOBODY }], profiles: [], byId: {}, plans: [], trainers: [] } as unknown as People;
  const reads = [
    () => loadMemberData(me), () => loadPeople(), () => loadActivity(), () => loadWorkouts(), () => loadPerf(14), () => loadFinance(),
    () => loadFacilities(), () => loadEvents(), () => loadNotices(), () => loadDietTemplates(), () => loadWeekTemplates(),
    () => loadMemberDetail(people, NOBODY, true),
    async () => { await sb.from('fq_profiles').select('*').eq('id', NOBODY).maybeSingle(); await sb.from('fq_gyms').select('*').eq('id', NOBODY).single(); }, // loadMe
  ];
  await Promise.all(reads.map((r) => r().catch(() => undefined)));
  await settle();

  const tally = new Map<string, number>();
  for (const c of calls) { const k = table(c) + ' → ' + c.status + (c.code ? ' ' + c.code : ''); tally.set(k, (tally.get(k) ?? 0) + 1); }
  say('\n' + calls.length + ' read requests, not signed in:');
  for (const [k, n] of [...tally].sort()) say('  ' + k + (n > 1 ? '  ×' + n : ''));
  // 42501 = "permission denied": the database understood the query and refused a stranger. PGRST116 = no such single row.
  expect(calls.length).toBeGreaterThanOrEqual(25);                       // the queries really were sent and answered
  const wrong = calls.filter((c) => !(c.status === 200 || c.code === '42501' || c.code === 'PGRST116'));
  expect(wrong.map((c) => c.status + ' ' + c.code + ' ' + c.path)).toEqual([]);
  expect(blocked).toEqual([]);
}, 60000);

test('without signing in: a stranger gets no rows from any table', async () => {
  const sb = client();
  const tables = ['fq_gyms', 'fq_profiles', 'fq_trainers', 'fq_members', 'fq_fee_plans', 'fq_payments', 'fq_notices', 'fq_events', 'fq_facilities', 'fq_workouts', 'fq_workout_assignments', 'fq_diet_plans', 'fq_diet_items', 'fq_diet_templates', 'fq_workout_templates', 'fq_member_meals', 'fq_diet_logs', 'fq_weight_logs'];
  const seen: string[] = [], unclear: string[] = [];
  say('\nrows a stranger can see:');
  for (const t of tables) {
    const { data, error } = await sb.from(t).select('*').limit(1);
    say('  ' + t.padEnd(24) + (error ? 'refused (' + error.code + ')' : data!.length + ' rows'));
    if (data?.length) seen.push(t);
    if (error && error.code !== '42501') unclear.push(t);             // a failed connection must not count as "refused"
  }
  expect(seen).toEqual([]);
  expect(unclear).toEqual([]);
  expect(calls).toHaveLength(tables.length);
}, 60000);

// The prod app has no sign-in shortcuts, so the sample logins come from .secrets/prod.trial-logins.md (git-ignored): the first owner, trainer and member rows.
function sampleLogins() {
  const rows = readFileSync(process.cwd() + '/../.secrets/prod.trial-logins.md', 'utf8').split('\n')           // run from native/, as npm run prod:read does
    .map((l: string) => l.split('|').map((c) => c.trim())).filter((c: string[]) => c.length >= 5 && /^\d{10}$/.test(c[3]));
  return (['owner', 'trainer', 'member'] as const).flatMap((as) => { const r = rows.find((c: string[]) => c[1].toLowerCase().startsWith(as)); return r ? [{ as, phone: r[3], password: r[4] }] : []; });
}

(SIGN_IN ? describe : describe.skip)('signed in with the trial logins (read only)', () => {
  test.each((SIGN_IN ? sampleLogins() : []).map((a) => [a.as, a] as const))('%s', async (role, account) => {
    const sb = client(); setClient(sb);
    try {
      await signIn(account.phone, account.password);
      const me = await loadMe();
      expect(me).toBeTruthy();
      say('\n' + role + ': signed in, role in database = ' + me!.profile.role);
      const count = (label: string, rows: unknown[]) => say('  ' + label.padEnd(26) + rows.length);
      if (me!.profile.role === 'member') {
        const S = await loadMemberData(me!);
        for (const k of ['trainers', 'meals', 'logs', 'wa', 'weights', 'notices', 'events', 'fac', 'fees'] as const) count(k, S[k]);
        // a member must only ever see their own records
        const others = await sb.from('fq_members').select('profile_id');
        count('member rows visible', others.data ?? []);
        expect(others.data).toHaveLength(1);
        expect((await sb.from('fq_payments').select('member_id')).data?.every((p) => p.member_id === me!.user.id) ?? true).toBe(true);
      } else {
        const P = await loadPeople();
        count('members', P.members); count('trainers', P.trainers); count('fee plans', P.plans);
        const a = await loadActivity(); count('workouts (2 weeks)', a.wa); count('meal logs (2 weeks)', a.logs);
        count('workout library', await loadWorkouts()); await loadPerf(14);
        count('facilities', await loadFacilities()); count('events', await loadEvents()); count('messages', await loadNotices()); count('diet templates', await loadDietTemplates()); count('week templates', await loadWeekTemplates());
        if (me!.profile.role === 'admin') count('payments', (await loadFinance()).pays);
        if (P.members[0]) expect(await loadMemberDetail(P, P.members[0].profile_id, me!.profile.role === 'admin')).toBeTruthy();
      }
      expect(calls.filter((c) => c.status >= 400).map((c) => c.status + ' ' + c.code + ' ' + c.path)).toEqual([]);
    } finally { await sb.auth.signOut({ scope: 'local' }); }
    expect(blocked).toEqual([]);
  }, 60000);
});
