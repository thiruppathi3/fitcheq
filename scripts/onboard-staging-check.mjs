// End-to-end check of gym onboarding on the STAGING project (never prod): onboards a throwaway gym, then signs in as its new owner and exercises the
// whole path the way real people would, and cleans everything up afterwards.
//   npm run onboard:check
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { onboardOwner } from './lib/onboard.mjs';
import { loadEnv, secretsFile, serviceKey } from './lib/secrets.mjs';

const vars = loadEnv('staging'), key = await serviceKey(vars), URL_ = vars.SUPABASE_URL, ANON = vars.SUPABASE_ANON_KEY;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(URL_, key, opts), anon = () => createClient(URL_, ANON, opts);
const DOMAIN = 'login.fitcheq.inraasolution.com', OWNER = '9000000990', MEMBER = '9000000991', GYM = 'Onboarding Check Gym';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const signIn = async (phone, password) => { const c = anon(), { error } = await c.auth.signInWithPassword({ email: phone + '@' + DOMAIN, password }); return { c, error }; };
const callFn = async (c, body) => { const { data: { session } } = await c.auth.getSession(); const r = await fetch(URL_ + '/functions/v1/fitcheq-admin-users', { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token, apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };

async function cleanup() {
  for (const phone of [OWNER, MEMBER]) {
    const p = (await admin.from('fq_profiles').select('id, gym_id').eq('phone', phone).maybeSingle()).data;
    if (p) { await admin.from('fq_gyms').delete().eq('id', p.gym_id); await admin.auth.admin.deleteUser(p.id); }
  }
  await admin.from('fq_gyms').delete().eq('name', GYM);
  for (const phone of [OWNER, MEMBER]) { const { data } = await admin.auth.admin.listUsers({ perPage: 1000 }); const u = data.users.find((x) => x.email === phone + '@' + DOMAIN); if (u) await admin.auth.admin.deleteUser(u.id); }
}

await cleanup();
try {
  const PASS = 'Fit-onb1-pass', r = await onboardOwner(admin, { gymName: GYM, ownerName: 'Onboarding Owner', ownerPhone: OWNER, password: PASS }, { appUrl: 'http://localhost:8081' });
  ok(!!r.gymId && !!r.ownerId, 'the gym and its owner are created');

  const { c: owner, error: e1 } = await signIn(OWNER, PASS); ok(!e1, 'the new owner signs in with the password they were given');
  const prof = (await owner.from('fq_profiles').select('role, gym_id, active').eq('id', r.ownerId).single()).data;
  ok(prof?.role === 'admin' && prof.gym_id === r.gymId && prof.active === true, 'their profile is an active admin of the new gym');

  const made = await callFn(owner, { action: 'create_user', role: 'member', full_name: 'Onboarding Member', phone: MEMBER, password: 'Fit-mem1-pass', member: { diet_type: 'veg', goal: 'fit' } });
  ok(made.status === 200 && !!made.body.id, 'the new owner adds a member through the admin function');
  const memberId = made.body.id;

  const { c: m, error: e2 } = await signIn(MEMBER, 'Fit-mem1-pass'); ok(!e2, 'the member signs in with the password the owner set');
  const { error: e3 } = await m.auth.updateUser({ password: 'Fit-mem2-pass' }); ok(!e3, 'the member changes their own password');
  ok(!!(await signIn(MEMBER, 'Fit-mem1-pass')).error && !(await signIn(MEMBER, 'Fit-mem2-pass')).error, 'the old password stops working and the new one works');

  const reset = await callFn(owner, { action: 'reset_password', user_id: memberId, password: 'Fit-mem3-pass' });
  ok(reset.status === 200 && !(await signIn(MEMBER, 'Fit-mem3-pass')).error, 'the owner can still reset the member’s password afterwards');

  // each gym sees only its own data
  const seen = async (c) => ({ gyms: (await c.from('fq_gyms').select('name')).data?.map((g) => g.name) ?? [], profiles: (await c.from('fq_profiles').select('phone')).data?.map((p) => p.phone) ?? [] });
  const mine = await seen(owner);
  ok(mine.gyms.length === 1 && mine.gyms[0] === GYM && mine.profiles.sort().join() === [OWNER, MEMBER].sort().join(), 'the new owner sees only their own gym and its two people');
  const rows = readFileSync(secretsFile('staging', 'logins'), 'utf8').split('\n').map((l) => l.split('|').map((c) => c.trim()));
  const samplePw = rows.find((c) => c[3] === '9000000001')?.[4];
  const { c: sample, error: e4 } = await signIn('9000000001', samplePw); ok(!e4, 'the sample gym owner signs in');
  const theirs = await seen(sample);
  ok(!theirs.gyms.includes(GYM) && !theirs.profiles.includes(OWNER) && !theirs.profiles.includes(MEMBER), 'the sample gym owner sees nothing of the new gym');
  const cross = await callFn(sample, { action: 'reset_password', user_id: memberId, password: 'Fit-hack-pass' });
  ok(cross.status === 404 && !!(await signIn(MEMBER, 'Fit-hack-pass')).error, 'the sample gym owner cannot reset a password in the new gym');

  ok((await onboardOwner(admin, { gymName: GYM + ' 2', ownerName: 'X', ownerPhone: OWNER, password: PASS }, {}).then(() => false, (e) => /already has a login/.test(e.message))), 'onboarding the same mobile number again is refused');
} catch (e) { ok(false, 'unexpected error: ' + e.message); } finally {
  await cleanup();
  const left = (await admin.from('fq_gyms').select('id').eq('name', GYM)).data.length + (await admin.from('fq_profiles').select('id').in('phone', [OWNER, MEMBER])).data.length;
  ok(left === 0, 'everything the check made is removed again');
}
console.log(fails ? '\n' + fails + ' check(s) failed' : '\nAll onboarding checks passed');
process.exit(fails ? 1 : 0);
