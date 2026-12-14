// Contract tests: the migrations, the schema file, and what the apps use must all agree. Runs offline (in-memory Postgres), so it is part of `npm test` and CI.
// The same schema file is compared with a real project by `npm run contract:check -- staging|prod` (see supabase/contract/check.mjs).
// Run: npm run test:contract
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appUsage, compare, expectedSchema, ROW_TYPES, rowTypeUsage, snapshotFromMigrations } from '../contract/lib.mjs';

const expected = expectedSchema(), clone = (x) => JSON.parse(JSON.stringify(x));

test('the migrations produce exactly the committed schema (run `npm run contract:update` after a migration and review the diff)', async () => {
  const { fails, warns } = compare(expected, await snapshotFromMigrations());
  assert.deepEqual([...fails, ...warns], []);
});

test('every table, column, function and admin-function action the apps use exists', () => {
  const { fails, used, functionActions, selects } = appUsage(expected);
  assert.deepEqual(fails, []);
  // guard against the scan quietly finding nothing
  assert.ok(used.tables.size >= 14, 'only ' + used.tables.size + ' tables found in the app code');
  assert.ok(selects >= 30, 'only ' + selects + ' selected columns checked');
  for (const a of ['create_user', 'reset_password', 'set_active', 'update_user', 'remove_user']) { assert.ok(used.actions.has(a), 'apps never call ' + a); assert.ok(functionActions.has(a), 'function lacks ' + a); }
});

test('the new app’s row types (native/src/data/types.ts) match the tables: real columns, matching kinds, null where the column can be null', () => {
  const { fails, checked } = rowTypeUsage(expected);
  assert.deepEqual(fails, []);
  assert.ok(checked >= 97, 'only ' + checked + ' fields checked');   // 97 includes the six fields of DeletionRequest (FIT-123)
  assert.equal(ROW_TYPES.DeletionRequest, 'fq_deletion_requests');
});

test('the login rules are part of the contract: signed-in users may change only a profile’s name, and anon reaches nothing', () => {
  const p = expected.tables.fq_profiles.access;
  assert.deepEqual(p.authenticated, { privileges: ['SELECT'], updatableColumns: ['full_name'] });
  for (const [t, v] of Object.entries(expected.tables)) { assert.equal(v.rls, true, t + ' must have row-level security'); assert.deepEqual(v.access.anon, { privileges: [], updatableColumns: [] }, t + ' must not be open to anon'); }
});

// the comparer must notice real drift, or the remote check proves nothing
test('the comparer reports drift: a missing column, a changed type, security switched off, extra access, a lost function', () => {
  const bad = clone(expected);
  bad.tables.fq_members.columns = bad.tables.fq_members.columns.filter((c) => c.name !== 'goal');
  bad.tables.fq_members.columns.find((c) => c.name === 'height_cm').type = 'text';
  bad.tables.fq_payments.rls = false;
  bad.tables.fq_profiles.access.authenticated.updatableColumns = ['active', 'full_name', 'phone', 'role'];
  bad.tables.fq_notices.access.anon.privileges = ['SELECT'];
  bad.tables.fq_gyms.policies = bad.tables.fq_gyms.policies.slice(1);
  delete bad.functions[Object.keys(bad.functions)[0]];
  const { fails } = compare(expected, bad), text = fails.join('\n');
  for (const needle of ['fq_members.goal is missing', 'fq_members.height_cm has type text', 'fq_payments: row-level security is OFF', 'fq_profiles: authenticated may update 4 columns',
    'fq_notices: anon may SELECT', 'fq_gyms: policies differ', 'is missing']) assert.ok(text.includes(needle), 'not reported: ' + needle + '\n' + text);
});
test('the comparer only warns about additions that cannot break the apps, and fails on a new required column', () => {
  const extra = clone(expected);
  extra.tables.fq_members.columns.push({ name: 'nickname', type: 'text', notNull: false, hasDefault: false });
  extra.tables.fq_new_thing = clone(expected.tables.fq_gyms);
  let r = compare(expected, extra); assert.deepEqual(r.fails, []); assert.equal(r.warns.length, 2);
  extra.tables.fq_members.columns.push({ name: 'must_have', type: 'text', notNull: true, hasDefault: false });
  r = compare(expected, extra); assert.ok(r.fails.some((f) => f.includes('must_have is new and NOT NULL')));
});
test('the usage scan notices an app asking for something that is not there', () => {
  const trimmed = clone(expected);
  trimmed.tables.fq_payments.columns = trimmed.tables.fq_payments.columns.filter((c) => c.name !== 'amount_paise');
  delete trimmed.tables.fq_notices;
  const { fails } = appUsage(trimmed);
  assert.ok(fails.some((f) => f.includes('fq_payments.amount_paise')) && fails.some((f) => f.includes('table fq_notices')), fails.join('\n'));
});
test('the row-type check notices a renamed column and a column that became nullable', () => {
  const trimmed = clone(expected);
  trimmed.tables.fq_members.columns = trimmed.tables.fq_members.columns.filter((c) => c.name !== 'diet_type');
  trimmed.tables.fq_profiles.columns.find((c) => c.name === 'full_name').notNull = false;
  const { fails } = rowTypeUsage(trimmed);
  assert.ok(fails.some((f) => f.includes('MemberRow.diet_type')) && fails.some((f) => f.includes('Profile.full_name') && f.includes('can be null')), fails.join('\n'));
});
