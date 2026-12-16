// Tests for gym onboarding (scripts/lib/onboard.mjs) against a small fake Supabase client, with failures injected at each step.
// Run: npm run test:onboard
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { LOGIN_DOMAIN, generatePassword, loginMessage, onboardOwner, resetOwnerPassword, validate } from '../scripts/lib/onboard.mjs';

let db, authUsers, calls, fail;
beforeEach(() => { db = { fq_gyms: [], fq_profiles: [] }; authUsers = new Map(); calls = []; fail = {}; });

// a fake with the few calls the script makes: from(table).select/insert/delete/eq/maybeSingle/single, auth.admin.createUser/deleteUser/updateUserById
function table(name) {
  let op = 'select', filter = null, row = null, wantsRow = false;
  const run = () => {
    if (fail[name + '.' + op]) return { data: null, error: { message: 'injected ' + name + '.' + op } };
    if (op === 'insert') { const r = { id: row.id ?? 'id-' + name + '-' + (db[name].length + 1), ...row }; db[name].push(r); calls.push('insert ' + name); return { data: wantsRow ? r : null, error: null }; }
    if (op === 'delete') { db[name] = db[name].filter((r) => r[filter[0]] !== filter[1]); calls.push('delete ' + name); return { data: null, error: null }; }
    return { data: db[name].filter((r) => !filter || r[filter[0]] === filter[1]), error: null };
  };
  const b = {
    select() { wantsRow = true; return b; }, insert(r) { op = 'insert'; row = r; wantsRow = false; return b; }, delete() { op = 'delete'; return b; }, eq(c, v) { filter = [c, v]; return b; },
    maybeSingle() { const r = run(); return Promise.resolve(r.error ? r : { data: r.data[0] ?? null, error: null }); }, single() { const r = run(); return Promise.resolve(r.error ? r : { data: Array.isArray(r.data) ? r.data[0] : r.data, error: null }); },
    then(ok, no) { return Promise.resolve(run()).then(ok, no); },
  };
  return b;
}
const sb = {
  from: table,
  auth: { admin: {
    createUser: async (a) => { if (fail.createUser) return { data: null, error: { message: fail.createUser } }; const id = 'user-' + (authUsers.size + 1); authUsers.set(id, a); calls.push('createUser'); return { data: { user: { id } }, error: null }; },
    deleteUser: async (id) => { authUsers.delete(id); calls.push('deleteUser'); return { error: null }; },
    updateUserById: async (id, a) => { if (!authUsers.has(id)) return { error: { message: 'not found' } }; Object.assign(authUsers.get(id), a); return { error: null }; },
  } },
};
const GOOD = { gymName: 'Iron Works', ownerName: 'Ravi Kumar', ownerPhone: '98765 43210', address: 'Madurai', password: 'Fit-abcd-2345' };
const OPTS = { appUrl: 'https://app.example' };

test('creates the gym, the owner’s login and an admin profile in that gym, and returns the message to give them', async () => {
  const r = await onboardOwner(sb, GOOD, OPTS);
  assert.equal(db.fq_gyms.length, 1); assert.deepEqual({ name: db.fq_gyms[0].name, address: db.fq_gyms[0].address }, { name: 'Iron Works', address: 'Madurai' });
  const [auth] = authUsers.values();
  assert.equal(auth.email, '9876543210@' + LOGIN_DOMAIN); assert.equal(auth.password, 'Fit-abcd-2345'); assert.equal(auth.email_confirm, true);
  assert.deepEqual(db.fq_profiles[0], { id: r.ownerId, gym_id: r.gymId, role: 'admin', full_name: 'Ravi Kumar', phone: '9876543210' });
  assert.equal(r.message, 'Hi Ravi, your Fitcheq app login for Iron Works is ready.\nOpen: https://app.example\nMobile: 9876543210\nPassword: Fit-abcd-2345\nPlease change the password after signing in.');
});

test('a dry run checks everything but writes nothing', async () => {
  const r = await onboardOwner(sb, GOOD, { ...OPTS, dryRun: true });
  assert.equal(r.dryRun, true); assert.deepEqual(calls, []); assert.equal(db.fq_gyms.length, 0); assert.equal(authUsers.size, 0);
});

test('a generated password has the app’s shape and differs each time', () => {
  const a = generatePassword(), b = generatePassword();
  assert.match(a, /^Fit-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}$/); assert.notEqual(a, b);
  assert.match(validate({ gymName: 'G', ownerName: 'O', ownerPhone: '9876543210' }).password, /^Fit-/);
});

test('refuses bad input before touching anything', async () => {
  for (const [bad, msg] of [[{ gymName: ' ' }, 'gym name'], [{ ownerName: '' }, 'owner’s name'], [{ ownerPhone: '12345' }, '10-digit'], [{ password: 'short' }, 'at least 8']])
    await assert.rejects(onboardOwner(sb, { ...GOOD, ...bad }, OPTS), new RegExp(msg));
  assert.deepEqual(calls, []);
});

test('refuses a mobile number that already has a login, and a gym name that is already taken (unless allowed)', async () => {
  await onboardOwner(sb, GOOD, OPTS); calls.length = 0;
  await assert.rejects(onboardOwner(sb, { ...GOOD, gymName: 'Other Gym' }, OPTS), /already has a login/);
  await assert.rejects(onboardOwner(sb, { ...GOOD, ownerPhone: '9123456789' }, OPTS), /already exists/);
  assert.deepEqual(calls, []);
  await onboardOwner(sb, { ...GOOD, ownerPhone: '9123456789', allowDuplicateName: true }, OPTS);
  assert.equal(db.fq_gyms.length, 2);
});

test('if the login cannot be created, nothing else is created', async () => {
  fail.createUser = 'A user with this email address has already been registered';
  await assert.rejects(onboardOwner(sb, GOOD, OPTS), /already has a login/);
  assert.equal(db.fq_gyms.length, 0); assert.equal(db.fq_profiles.length, 0);
});

test('if the gym cannot be created, the login is removed again', async () => {
  fail['fq_gyms.insert'] = true;
  await assert.rejects(onboardOwner(sb, GOOD, OPTS), /Could not create the gym/);
  assert.equal(authUsers.size, 0); assert.equal(db.fq_gyms.length, 0);
});

test('if the profile cannot be saved, the gym and the login are both removed again', async () => {
  fail['fq_profiles.insert'] = true;
  await assert.rejects(onboardOwner(sb, GOOD, OPTS), /Could not save the owner/);
  assert.equal(authUsers.size, 0); assert.equal(db.fq_gyms.length, 0); assert.equal(db.fq_profiles.length, 0);
});

test('resetting an owner’s password works for owners only', async () => {
  const r = await onboardOwner(sb, GOOD, OPTS);
  const out = await resetOwnerPassword(sb, { phone: '98765 43210', password: 'Fit-new1-pass' });
  assert.equal(out.ownerId, r.ownerId); assert.equal(authUsers.get(r.ownerId).password, 'Fit-new1-pass');
  await assert.rejects(resetOwnerPassword(sb, { phone: '9000000000' }), /No login/);
  db.fq_profiles.push({ id: 'user-x', role: 'member', phone: '9111111111' });
  await assert.rejects(resetOwnerPassword(sb, { phone: '9111111111' }), /not an owner/);
  await assert.rejects(resetOwnerPassword(sb, { phone: '9876543210', password: 'short' }), /at least 8/);
});

test('loginMessage uses the first name only', () => {
  assert.match(loginMessage({ owner: '  Ravi   Kumar ', gym: 'G', appUrl: 'u', phone: '1', password: 'p' }), /^Hi Ravi, your Fitcheq app login for G/);
});
