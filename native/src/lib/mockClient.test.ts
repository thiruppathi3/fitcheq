// The sample-data client must behave like the one in js/mock.js: same data, same role views, same writes.
import { createMockClient } from './mockClient';
import { loadMe } from '@/auth/auth';
import { setClient } from './supabase';

afterEach(() => setClient(null));
const run = async (p: any) => (await p).data;

test('each role signs in as the right sample person', async () => {
  for (const [role, name, kind] of [['owner', 'Sample Owner', 'admin'], ['trainer', 'Priya Raman', 'trainer'], ['member', 'Arjun Mehta', 'member']] as const) {
    setClient(createMockClient(role));
    const me = await loadMe();
    expect(me!.profile.full_name).toBe(name); expect(me!.profile.role).toBe(kind); expect(me!.gym.name).toBe('Sample Gym');
  }
});

test('the sample gym has the data the screens expect', async () => {
  const c = createMockClient('owner');
  expect(await run(c.from('fq_members').select('*'))).toHaveLength(5);
  expect(await run(c.from('fq_profiles').select('*').eq('role', 'trainer'))).toHaveLength(2);
  expect(await run(c.from('fq_fee_plans').select('*'))).toHaveLength(4);
  expect(await run(c.from('fq_facilities').select('*'))).toHaveLength(9);
  expect(await run(c.from('fq_workouts').select('*'))).toHaveLength(7);
  expect(await run(c.from('fq_events').select('*'))).toHaveLength(3);
});

test('a member sees only their own rows', async () => {
  const c = createMockClient('member');
  const mine = await run(c.from('fq_members').select('*'));
  expect(mine).toHaveLength(1);
  const profiles = await run(c.from('fq_profiles').select('*'));
  expect(profiles.filter((p: any) => p.role === 'member')).toHaveLength(1);
  const weights = await run(c.from('fq_weight_logs').select('*'));
  expect(weights.every((w: any) => w.member_id === mine[0].profile_id)).toBe(true);
});

test('query filters, ordering, limits and single()', async () => {
  const c = createMockClient('owner');
  const w = await run(c.from('fq_workouts').select('*').order('name').limit(2));
  expect(w).toHaveLength(2); expect(w[0].name <= w[1].name).toBe(true);
  const one = await run(c.from('fq_members').select('*').eq('plan_name', 'Quarterly').single());
  expect(one.plan_name).toBe('Quarterly');
  const missing = await c.from('fq_members').select('*').eq('plan_name', 'Nope').single();
  expect(missing.error!.message).toBe('Not found');
  expect((await c.from('fq_members').select('*').eq('plan_name', 'Nope').maybeSingle()).data).toBeNull();
});

test('embedded trainer details come with the profile', async () => {
  const c = createMockClient('member');
  const t = await run(c.from('fq_profiles').select('id, full_name, phone, role, fq_trainers(*)').in('role', ['trainer', 'admin']));
  const priya = t.find((x: any) => x.full_name === 'Priya Raman');
  expect(priya.fq_trainers.speciality).toBe('Fat loss and nutrition');
});

test('logging a weight updates the member’s current weight; a payment extends paid_until', async () => {
  const c = createMockClient('owner');
  const m = (await run(c.from('fq_members').select('*').eq('plan_name', 'Quarterly')))[0];
  await c.from('fq_weight_logs').upsert({ member_id: m.profile_id, gym_id: m.gym_id, on_date: '2099-01-01', weight: 70.5 });
  expect((await run(c.from('fq_members').select('*').eq('profile_id', m.profile_id).single())).current_weight).toBe(70.5);
  await c.from('fq_payments').insert({ gym_id: m.gym_id, member_id: m.profile_id, amount_paise: 1, paid_on: '2099-01-01', period_until: '2099-04-01' });
  expect((await run(c.from('fq_members').select('*').eq('profile_id', m.profile_id).single())).paid_until).toBe('2099-04-01');
});

test('marking a workout and updating the goal go through the rpc calls', async () => {
  const c = createMockClient('member');
  const wo = (await run(c.from('fq_workout_assignments').select('*').eq('status', 'assigned')))[0];
  expect((await c.rpc('fq_mark_my_workout', { p_id: wo.id, p_status: 'done' })).error).toBeNull();
  expect((await run(c.from('fq_workout_assignments').select('*').eq('id', wo.id).single())).status).toBe('done');
  await c.rpc('fq_update_my_goal', { p_diet_type: 'veg', p_target_weight: 78, p_goal: 'lose', p_height_cm: 177 });
  const m = await run(c.from('fq_members').select('*').single());
  expect([m.diet_type, m.target_weight, m.height_cm]).toEqual(['veg', 78, 177]);
  expect((await c.rpc('nope', {})).error!.message).toBe('Unknown');
});

test('the admin function stand-in creates, renames and removes people', async () => {
  const c = createMockClient('owner');
  const made = await c.functions.invoke('fitcheq-admin-users', { body: { action: 'create_user', role: 'member', full_name: 'New Person', phone: '+91 98765 43210', member: { start_weight: '80' } } });
  const id = made.data.id;
  expect((await run(c.from('fq_profiles').select('*').eq('id', id).single())).phone).toBe('9876543210');
  const dup = await c.functions.invoke('fitcheq-admin-users', { body: { action: 'update_user', user_id: id, full_name: 'X', phone: '9000000001' } });
  expect(dup.data.error).toBe('This mobile number already has a login');
  await c.functions.invoke('fitcheq-admin-users', { body: { action: 'remove_user', user_id: id } });
  expect(await run(c.from('fq_profiles').select('*').eq('id', id))).toHaveLength(0);
});

test('sample data is dated relative to today, so the same screens always have something to show', async () => {
  const c = createMockClient('member');
  const today = new Date(); const k = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const meals = await run(c.from('fq_member_meals').select('*').eq('on_date', k(today)));
  expect(meals).toHaveLength(5);
});

test('FIT-123: sample deletion requests exist only when asked for, and only the owner sees them', async () => {
  const asked = async (role: 'owner' | 'trainer' | 'member', requests?: boolean) => run(createMockClient(role, { requests }).from('fq_deletion_requests').select('*'));
  expect(await asked('owner')).toHaveLength(0);                                   // the default sample data has none
  const rows = await asked('owner', true);
  expect(rows.map((r: any) => r.role).sort()).toEqual(['member', 'member', 'trainer']);
  expect(rows.every((r: any) => r.status === 'pending')).toBe(true);
  expect(await asked('trainer', true)).toHaveLength(0);                           // a trainer sees only their own request
  expect(await asked('member', true)).toHaveLength(0);
});
