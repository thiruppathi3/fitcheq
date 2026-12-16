// Applies the migrations to an in-memory Postgres (PGlite), checks the access rules for each role,
// rolls back, and applies again.  Run: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const MIG = new URL('../migrations/', import.meta.url), RB = new URL('../rollbacks/', import.meta.url);
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users(id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated;
`);
const files = readdirSync(MIG).filter((n) => n.endsWith('.sql')).sort();
const up = async () => { for (const f of files) await db.exec(readFileSync(new URL(f, MIG), 'utf8').replace(/^create extension.*$/gm, '')); };
const down = async () => { for (const f of files.slice().reverse()) await db.exec(readFileSync(new URL(f.replace('.sql', '.down.sql'), RB), 'utf8')); };
await db.exec(`create table public.profiles(id uuid primary key, email text); grant select on public.profiles to anon; create table public.plots(id int)`);
await up(); console.log('migrations applied');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const U = { a: '00000000-0000-0000-0000-0000000000a1', t: '00000000-0000-0000-0000-0000000000b1', m: '00000000-0000-0000-0000-0000000000c1', m2: '00000000-0000-0000-0000-0000000000c2', x: '00000000-0000-0000-0000-0000000000d1' };
const G1 = '10000000-0000-0000-0000-000000000001', G2 = '10000000-0000-0000-0000-000000000002';

async function seed() {
  await db.exec('reset role');
  for (const id of Object.values(U)) await db.query('insert into auth.users values ($1, $2)', [id, id + '@x']);
  await db.query(`insert into fq_gyms(id, name) values ($1, 'FitFirm'), ($2, 'Other gym')`, [G1, G2]);
  await db.query(`insert into fq_profiles(id, gym_id, role, full_name, phone) values
    ($1,$6,'admin','Owner','1'), ($2,$6,'trainer','Coach','2'), ($3,$6,'member','Ravi','3'), ($4,$6,'member','Sita','4'), ($5,$7,'admin','Other','5')`, [U.a, U.t, U.m, U.m2, U.x, G1, G2]);
  await db.query(`insert into fq_members(profile_id, gym_id, trainer_id, start_weight, current_weight, target_weight, fee_paise) values ($1,$3,$4,90,90,80,250000), ($2,$3,$4,70,70,62,250000)`, [U.m, U.m2, G1, U.t]);
}
async function as(who, q, p = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [who ? U[who] : '']);
  await db.exec('set role authenticated');
  try { return { rows: (await db.query(q, p)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); }
}

async function checks() {
  await seed();
  ok((await db.query(`select has_table_privilege('anon', 'public.profiles', 'select') as x`)).rows[0].x === true, 'another app\u2019s table keeps its grants');
  ok((await as('m', 'select * from fq_members')).rows.length === 1, 'member sees only their own member row');
  ok((await as('t', 'select * from fq_members')).rows.length === 2, 'trainer sees all fq_members of the gym');
  ok((await as('x', 'select * from fq_members')).rows.length === 0, 'admin of another gym sees no fq_members');
  ok((await as('m', `update fq_members set paid_until = '2030-01-01'`)).rows !== undefined && (await as('a', `select paid_until from fq_members where profile_id = $1`, [U.m])).rows[0].paid_until === null, 'member cannot mark themselves paid');
  ok(!(await as('m', `select fq_update_my_goal('nonveg', 78)`)).error, 'member can set diet type and target');
  ok((await as('m', `select diet_type, target_weight from fq_members`)).rows[0].diet_type === 'nonveg', 'diet type saved');
  ok(!!(await as('t', `select fq_update_my_goal('veg', 70)`)).error, 'trainer cannot call the member-only goal function');
  ok(!(await as('a', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,250000,'2027-01-31')`, [G1, U.m])).error, 'admin records a payment');
  ok((await as('a', `select paid_until from fq_members where profile_id = $1`, [U.m])).rows[0].paid_until.toISOString().slice(0, 10) === '2027-01-31', 'payment extends paid_until');
  ok(!!(await as('t', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,100,'2027-01-31')`, [G1, U.m])).error, 'trainer cannot record fq_payments');
  ok((await as('m2', 'select * from fq_payments')).rows.length === 0, 'member cannot see another member’s fq_payments');
  const plan = await as('t', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1, '2026-11-16', 'veg') returning id`, [G1]);
  ok(!plan.error, 'trainer loads a weekly veg plan');
  ok(!(await as('t', `insert into fq_diet_items(plan_id, gym_id, day, meal, items, kcal) values ($1,$2,0,'breakfast','Idli x3',300)`, [plan.rows[0].id, G1])).error, 'trainer adds a meal');
  ok(!!(await as('m', `insert into fq_diet_items(plan_id, gym_id, day, meal, items) values ($1,$2,1,'lunch','x')`, [plan.rows[0].id, G1])).error, 'member cannot edit the plan');
  ok((await as('m', 'select * from fq_diet_items')).rows.length === 1, 'member reads the gym plan');
  ok(!!(await as('t', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1, '2026-11-17', 'veg')`, [G1])).error, 'plan week must start on Monday');
  ok(!(await as('m', `insert into fq_diet_logs(member_id, gym_id, on_date, meal, status) values ($1,$2,'2026-11-16','breakfast','done')`, [U.m, G1])).error, 'member logs a meal');
  ok(!!(await as('m', `insert into fq_diet_logs(member_id, gym_id, on_date, meal, status) values ($1,$2,'2026-11-16','breakfast','done')`, [U.m2, G1])).error, 'member cannot log for someone else');
  ok(!(await as('m', `insert into fq_weight_logs(member_id, gym_id, weight) values ($1,$2,88.4)`, [U.m, G1])).error, 'member logs weight');
  ok(Number((await as('m', 'select current_weight from fq_members')).rows[0].current_weight) === 88.4, 'weigh-in updates current weight');
  const wa = await as('t', `insert into fq_workout_assignments(gym_id, member_id, on_date, title) values ($1,$2,current_date,'Legs') returning id`, [G1, U.m]);
  ok(!wa.error, 'trainer assigns a workout');
  ok(!(await as('m', `select fq_mark_my_workout($1, 'done')`, [wa.rows[0].id])).error, 'member marks own workout done');
  ok(!!(await as('m2', `select fq_mark_my_workout($1, 'done')`, [wa.rows[0].id])).error, 'another member cannot mark it');
  ok(!!(await as('m', `update fq_workout_assignments set title = 'x'`)).rows && (await as('t', `select title from fq_workout_assignments`)).rows[0].title === 'Legs', 'member cannot rename a workout');
  ok(!(await as('t', `insert into fq_notices(gym_id, member_id, kind, title) values ($1,$2,'payment','Fee due')`, [G1, U.m])).error, 'staff sends a payment reminder');
  ok((await as('m2', 'select * from fq_notices')).rows.length === 0, 'reminder is private to its member');
  ok(!!(await as('t', `insert into fq_events(gym_id, title, starts_on) values ($1,'Zumba','2026-12-01')`, [G1])).error, 'trainer cannot create fq_events');
  ok(!(await as('a', `insert into fq_events(gym_id, title, starts_on) values ($1,'Zumba','2026-12-01')`, [G1])).error, 'admin creates fq_events');
  ok((await as('x', 'select * from fq_events')).rows.length === 0, 'other gym cannot see fq_events');
  ok((await as(null, 'select * from fq_gyms')).error !== undefined || (await as(null, 'select * from fq_gyms')).rows.length === 0, 'signed-out users see nothing');

  // ---------- v2: owner settings ----------
  const sched = JSON.stringify([{ closed: false, slots: [['05:30', '10:30'], ['16:00', '22:00']] }]);
  ok(!(await as('a', `update fq_gyms set schedule = $1::jsonb, hours = 'Mon 5:30-10:30' where id = $2`, [sched, G1])).error, 'owner saves opening hours');
  ok((await as('m', 'select schedule from fq_gyms')).rows[0].schedule[0].slots[1][1] === '22:00', 'member reads opening hours');
  await as('t', `update fq_gyms set schedule = '[]'::jsonb`);
  ok((await as('a', 'select schedule from fq_gyms')).rows[0].schedule.length === 1, 'trainer cannot change opening hours');
  const fp = await as('a', `insert into fq_fee_plans(gym_id, name, months, fee_paise) values ($1, 'Quarterly', 3, 750000) returning id`, [G1]);
  ok(!fp.error, 'owner adds a fee plan');
  ok(!!(await as('t', `insert into fq_fee_plans(gym_id, name, months, fee_paise) values ($1, 'Cheap', 1, 100)`, [G1])).error, 'trainer cannot add a fee plan');
  ok(!!(await as('a', `insert into fq_fee_plans(gym_id, name, months, fee_paise) values ($1, 'Bad', 0, 100)`, [G1])).error, 'fee plan needs at least one month');
  ok((await as('m', 'select * from fq_fee_plans')).rows.length === 1, 'member sees the gym’s fee plans');
  ok((await as('x', 'select * from fq_fee_plans')).rows.length === 0, 'other gym cannot see the fee plans');
  ok(!(await as('a', `update fq_members set fee_plan_id = $1, plan_name = 'Quarterly', fee_paise = 750000 where profile_id = $2`, [fp.rows[0].id, U.m])).error, 'owner puts a member on a fee plan');
  await as('a', `delete from fq_fee_plans where id = $1`, [fp.rows[0].id]);
  ok((await as('a', `select fee_plan_id, plan_name from fq_members where profile_id = $1`, [U.m])).rows[0].fee_plan_id === null, 'deleting a plan keeps the member, clears the link');
  ok(!(await as('a', `update fq_trainers set speciality = 'Yoga' where profile_id = $1`, [U.t])).error, 'owner edits trainer details');
  ok(!(await as('a', `update fq_profiles set full_name = 'Coach Ravi' where id = $1`, [U.t])).error && (await as('a', `select full_name from fq_profiles where id = $1`, [U.t])).rows[0].full_name === 'Coach Ravi', 'owner renames a trainer');
  await as('t', `update fq_profiles set full_name = 'Hacked' where id = $1`, [U.a]);
  ok((await as('a', `select full_name from fq_profiles where id = $1`, [U.a])).rows[0].full_name === 'Owner', 'trainer cannot rename the owner');
  ok(!!(await as('t', `insert into fq_trainers(profile_id, gym_id) values ($1, $2)`, [U.m2, G1])).error, 'trainer cannot add trainers');

  // ---------- v2: per-member daily meals ----------
  const meal = await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items, kcal, protein_g) values ($1,$2,'2026-11-25','breakfast','Ragi dosa x2',340,11) returning id`, [G1, U.m]);
  ok(!meal.error, 'trainer sets a member’s breakfast for a day');
  ok(!!(await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,'2026-11-25','breakfast','Idli')`, [G1, U.m])).error, 'one entry per member, day and meal');
  ok(!(await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,'2026-11-25','breakfast','Idli x3') on conflict (member_id, on_date, meal) do update set items = excluded.items`, [G1, U.m])).error, 'trainer changes that meal');
  ok((await as('m', `select items from fq_member_meals`)).rows[0].items === 'Idli x3', 'member sees the changed meal');
  ok((await as('m2', `select * from fq_member_meals`)).rows.length === 0, 'another member cannot see it');
  ok((await as('x', `select * from fq_member_meals`)).rows.length === 0, 'another gym cannot see it');
  ok(!!(await as('m', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,'2026-11-25','lunch','Pizza')`, [G1, U.m])).error, 'member cannot write their own diet');
  await as('m', `update fq_member_meals set items = 'Pizza'`);
  ok((await as('t', `select items from fq_member_meals`)).rows[0].items === 'Idli x3', 'member cannot edit their diet');
  ok(!!(await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,'2026-11-25','brunch','x')`, [G1, U.m])).error, 'meal name is checked');
  ok(!!(await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,'2026-11-25','lunch','  ')`, [G1, U.m])).error, 'blank meal is refused');
  ok(!(await as('m', `insert into fq_diet_logs(member_id, gym_id, on_date, meal, status) values ($1,$2,'2026-11-25','breakfast','skipped')`, [U.m, G1])).error, 'member marks that meal skipped');

  // ---------- v2: workouts for the next days, progress, reminders ----------
  const w3 = await as('t', `insert into fq_workout_assignments(gym_id, member_id, on_date, title) select $1, $2, current_date + i, 'Push' from generate_series(1, 3) i returning id`, [G1, U.m]);
  ok(!w3.error && w3.rows.length === 3, 'trainer plans workouts for the next 3 days');
  ok(!(await as('t', `update fq_workout_assignments set title = 'Pull', exercises = '[{"name":"Row","sets":"4 x 10"}]' where id = $1`, [w3.rows[0].id])).error, 'trainer changes a planned workout');
  ok(!(await as('m', `select fq_mark_my_workout($1, 'skipped')`, [w3.rows[1].id])).error, 'member marks a workout skipped');
  ok(!(await as('t', `update fq_members set ideal_weight = 72.5, target_weight = 76 where profile_id = $1`, [U.m])).error, 'trainer sets ideal and target weight');
  const mrow = (await as('m', 'select current_weight, ideal_weight, target_weight from fq_members')).rows[0];
  ok(Number(mrow.ideal_weight) === 72.5 && Number(mrow.target_weight) === 76 && Number(mrow.current_weight) === 88.4, 'member sees current, ideal and target weight');
  ok(!!(await as('t', `update fq_members set ideal_weight = 5 where profile_id = $1`, [U.m])).error, 'ideal weight must be realistic');
  ok(!(await as('m', `select fq_update_my_goal('veg', 75, 'lose', 175)`)).error && (await as('m', 'select height_cm from fq_members')).rows[0].height_cm === 175, 'member sets their height');
  ok(!!(await as('m', `select fq_update_my_goal('veg', 75, 'lose', 40)`)).error, 'height must be realistic');
  ok(!(await as('t', `insert into fq_notices(gym_id, member_id, kind, title) values ($1,$2,'attendance','We missed you')`, [G1, U.m])).error, 'trainer records a missed-you reminder');
  ok((await as('m2', `select * from fq_notices where kind = 'attendance'`)).rows.length === 0, 'missed-you reminder is private');
  ok((await as('t', `select * from fq_weight_logs`)).rows.length >= 1 && (await as('t', `select * from fq_diet_logs`)).rows.length >= 1, 'trainer reads members’ weight and meal history');
  await extraChecks();
}

// ---------- more coverage: every table, constraints, triggers, and the known gaps ----------
// Checks labelled CURRENT BEHAVIOR pin down behavior that is probably not intended (see the review notes). They pass today;
// when the rule is tightened they will fail on purpose, and the expectation should then be flipped.
async function extraChecks() {
  const sa = async (q, p = []) => { await db.exec('reset role'); try { return { rows: (await db.query(q, p)).rows }; } catch (e) { return { error: e.message }; } };   // as the database owner
  const asAnon = async (q) => { await db.exec('reset role'); await db.query(`select set_config('request.jwt.claim.sub', '', false)`); await db.exec('set role anon'); try { return { rows: (await db.query(q)).rows }; } catch (e) { return { error: e.message }; } finally { await db.exec('reset role'); } };
  const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
  const count = async (q, p = []) => (await sa(q, p)).rows[0].n;
  const TABLES = ['fq_gyms', 'fq_profiles', 'fq_trainers', 'fq_members', 'fq_payments', 'fq_notices', 'fq_events', 'fq_facilities', 'fq_workouts', 'fq_workout_assignments', 'fq_diet_plans', 'fq_diet_items', 'fq_diet_logs', 'fq_weight_logs', 'fq_fee_plans', 'fq_member_meals'];

  // signed-out access
  for (const t of TABLES) ok(!!(await asAnon(`select * from ${t}`)).error, `signed-out role cannot read ${t}`);
  for (const f of ['fq_app_gym()', 'fq_is_admin()', 'fq_is_staff()', 'fq_app_role_of_me()']) ok(!!(await asAnon(`select ${f}`)).error, `signed-out role cannot call ${f}`);
  ok(!!(await asAnon(`select fq_mark_my_workout(gen_random_uuid(), 'done')`)).error, 'signed-out role cannot mark a workout');

  // facilities
  const fac = await as('a', `insert into fq_facilities(gym_id, name, category) values ($1,'Treadmill','Cardio') returning quantity, status`, [G1]);
  ok(!fac.error && fac.rows[0].quantity === 1 && fac.rows[0].status === 'ok', 'owner adds a facility; quantity and status have defaults');
  ok(!!(await as('t', `insert into fq_facilities(gym_id, name) values ($1,'Sauna')`, [G1])).error, 'trainer cannot add a facility');
  ok(!!(await as('a', `insert into fq_facilities(gym_id, name, status) values ($1,'Bike','broken')`, [G1])).error, 'facility status is checked');
  ok((await as('m', 'select * from fq_facilities')).rows.length === 1, 'member sees the gym’s facilities');
  ok((await as('x', 'select * from fq_facilities')).rows.length === 0, 'other gym cannot see the facilities');
  await as('t', `update fq_facilities set name = 'Hacked'`);
  ok((await as('a', 'select name from fq_facilities')).rows[0].name === 'Treadmill', 'trainer cannot rename a facility');
  await as('a', 'delete from fq_facilities');
  ok((await count('select count(*)::int n from fq_facilities')) === 0, 'owner removes a facility');

  // workout library
  const wl = await as('t', `insert into fq_workouts(gym_id, name, focus, duration_min, exercises) values ($1,'Push day','Strength',60,'[{"name":"Bench","sets":"5 x 5"}]'::jsonb) returning id`, [G1]);
  ok(!wl.error, 'trainer adds a workout to the library');
  ok(!!(await as('m', `insert into fq_workouts(gym_id, name) values ($1,'Mine')`, [G1])).error, 'member cannot add to the workout library');
  ok((await as('m', 'select * from fq_workouts')).rows.length === 1, 'member can read the library');
  ok((await as('x', 'select * from fq_workouts')).rows.length === 0, 'other gym cannot read the library');
  ok(!(await as('a', `update fq_workouts set duration_min = 45 where id = $1`, [wl.rows[0].id])).error && (await as('t', 'select duration_min from fq_workouts')).rows[0].duration_min === 45, 'owner edits a library workout');
  const wa2 = await as('t', `insert into fq_workout_assignments(gym_id, member_id, on_date, title, workout_id) values ($1,$2,current_date + 9,'Push day',$3) returning id`, [G1, U.m, wl.rows[0].id]);
  await as('t', 'delete from fq_workouts');
  const kept = (await sa(`select title, workout_id from fq_workout_assignments where id = $1`, [wa2.rows[0].id])).rows[0];
  ok(kept && kept.title === 'Push day' && kept.workout_id === null, 'deleting a library workout keeps assigned copies');

  // payments
  ok(!!(await as('a', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,0,'2027-03-31')`, [G1, U.m])).error, 'a payment must be more than zero');
  ok(!!(await as('a', `insert into fq_payments(gym_id, member_id, amount_paise) values ($1,$2,100)`, [G1, U.m])).error, 'a payment needs the date it covers');
  await as('a', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,250000,'2027-03-31')`, [G1, U.m]);
  await as('a', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,250000,'2027-02-28')`, [G1, U.m]);
  ok(iso((await sa(`select paid_until from fq_members where profile_id = $1`, [U.m])).rows[0].paid_until) === '2027-03-31', 'an older payment never shortens paid_until');
  ok((await as('m', 'select * from fq_payments')).rows.length >= 3, 'member sees their own payments');
  const pays = await count('select count(*)::int n from fq_payments');
  await as('t', 'delete from fq_payments');
  ok((await count('select count(*)::int n from fq_payments')) === pays, 'trainer cannot delete payments');
  await as('a', `delete from fq_payments where period_until = '2027-03-31'`);
  ok((await count('select count(*)::int n from fq_payments')) === pays - 1, 'owner deletes a payment');
  ok(iso((await sa(`select paid_until from fq_members where profile_id = $1`, [U.m])).rows[0].paid_until) === '2027-03-31', 'CURRENT BEHAVIOR: deleting a payment does not roll paid_until back');

  // diet plans and items
  const wk = (await sa(`select id from fq_diet_plans where week_start = '2026-11-16' and diet_type = 'veg'`)).rows[0].id;
  ok(!!(await as('t', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,'2026-11-16','veg')`, [G1])).error, 'one plan per gym, week and diet type');
  const nv = await as('t', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,'2026-11-16','nonveg') returning id`, [G1]);
  ok(!nv.error, 'the non-veg plan for the same week is separate');
  ok(!!(await as('t', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,'2026-11-23','vegan')`, [G1])).error, 'plan diet type is checked');
  ok(!!(await as('t', `insert into fq_diet_items(plan_id, gym_id, day, meal, items) values ($1,$2,7,'lunch','x')`, [wk, G1])).error, 'plan day must be 0 to 6');
  ok(!!(await as('t', `insert into fq_diet_items(plan_id, gym_id, day, meal, items) values ($1,$2,1,'brunch','x')`, [wk, G1])).error, 'plan meal name is checked');
  ok(!!(await as('t', `insert into fq_diet_items(plan_id, gym_id, day, meal, items) values ($1,$2,0,'breakfast','again')`, [wk, G1])).error, 'one item per plan, day and meal');
  ok(!!(await as('m', `insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,'2026-11-30','veg')`, [G1])).error, 'member cannot create a plan');
  ok((await as('x', 'select * from fq_diet_plans')).rows.length === 0 && (await as('x', 'select * from fq_diet_items')).rows.length === 0, 'other gym cannot see plans or items');
  await as('t', `insert into fq_diet_items(plan_id, gym_id, day, meal, items) values ($1,$2,0,'lunch','Rice')`, [nv.rows[0].id, G1]);
  await as('t', `delete from fq_diet_plans where id = $1`, [nv.rows[0].id]);
  ok((await count(`select count(*)::int n from fq_diet_items where plan_id = $1`, [nv.rows[0].id])) === 0, 'deleting a plan deletes its items');

  // weight logs
  const wt = async (who, day, w, mem = U.m, gym = G1) => as(who, `insert into fq_weight_logs(member_id, gym_id, on_date, weight) values ($1,$2,current_date + $3::int,$4)`, [mem, gym, day, w]);
  const cur = async () => Number((await sa(`select current_weight from fq_members where profile_id = $1`, [U.m])).rows[0].current_weight);
  const before = await cur();
  ok(!(await wt('m', -10, 95)).error && (await cur()) === before, 'an older weigh-in does not change current weight');
  ok(!(await wt('m', 1, 87.5)).error && (await cur()) === 87.5, 'a newer weigh-in does');
  ok(!(await wt('t', 2, 87.0)).error && (await cur()) === 87, 'a trainer can log a member’s weight');
  ok(!!(await wt('m', 1, 86)).error, 'one weigh-in per member per day');
  ok(!!(await wt('m', 3, 10)).error && !!(await wt('m', 3, 400)).error, 'weight must be between 20 and 350 kg');
  ok(!!(await wt('m2', 3, 60)).error, 'a member cannot log for someone else');
  ok(!!(await wt('x', 3, 60)).error, 'another gym’s owner cannot log with this gym’s id');

  // the member's own goal function
  ok(!!(await as('m', `select fq_update_my_goal('vegan', 70)`)).error, 'diet type must be veg or nonveg');
  ok(!!(await as('m', `select fq_update_my_goal('veg', 5)`)).error, 'target weight must be realistic');
  const tw = async () => Number((await sa(`select target_weight from fq_members where profile_id = $1`, [U.m])).rows[0].target_weight);
  const t0 = await tw();
  ok(!(await as('m', `select fq_update_my_goal('veg', null)`)).error && (await tw()) === t0, 'no target given keeps the current target');
  ok(!(await as('m', `select fq_update_my_goal('veg', 80, 'gain')`)).error && (await sa(`select goal from fq_members where profile_id = $1`, [U.m])).rows[0].goal === 'gain', 'member changes goal');
  ok(!(await as('m', `select fq_update_my_goal('veg', 80, '')`)).error && (await sa(`select goal from fq_members where profile_id = $1`, [U.m])).rows[0].goal === 'gain', 'a blank goal keeps the current goal');
  ok(!(await as('m', `select fq_update_my_goal('veg', 80)`)).error && (await sa(`select height_cm from fq_members where profile_id = $1`, [U.m])).rows[0].height_cm === 175, 'no height given keeps the current height');
  await as('m', `update fq_members set target_weight = 40`);
  ok((await tw()) === 80, 'member cannot set their target by a direct update');
  const mw = await as('t', `insert into fq_workout_assignments(gym_id, member_id, on_date, title) values ($1,$2,current_date + 12,'Core') returning id`, [G1, U.m]);
  ok(!!(await as('m', `select fq_mark_my_workout($1, 'finished')`, [mw.rows[0].id])).error, 'workout status must be assigned, done or skipped');
  ok(!!(await as('m', `select fq_mark_my_workout(gen_random_uuid(), 'done')`)).error, 'marking an unknown workout fails');
  ok(!!(await as('t', `select fq_mark_my_workout($1, 'done')`, [mw.rows[0].id])).error, 'a trainer cannot mark through the member function');
  ok(!(await as('m', `select fq_mark_my_workout($1, 'done')`, [mw.rows[0].id])).error && !(await as('m', `select fq_mark_my_workout($1, 'assigned')`, [mw.rows[0].id])).error, 'member can mark a workout done and undo it');

  // notices
  ok(!!(await as('m', `insert into fq_notices(gym_id, kind, title) values ($1,'general','Hi')`, [G1])).error, 'member cannot send notices');
  ok(!!(await as('t', `insert into fq_notices(gym_id, kind, title) values ($1,'spam','Hi')`, [G1])).error, 'notice kind is checked');
  ok(!(await as('a', `insert into fq_notices(gym_id, kind, title) values ($1,'general','Holiday')`, [G1])).error, 'owner posts a message to everyone');
  ok((await as('m', `select * from fq_notices where title = 'Holiday'`)).rows.length === 1 && (await as('m2', `select * from fq_notices where title = 'Holiday'`)).rows.length === 1, 'every member sees a message to everyone');
  ok((await as('x', `select * from fq_notices where title = 'Holiday'`)).rows.length === 0, 'other gym does not see it');
  await as('t', `delete from fq_notices where title = 'Holiday'`);
  ok((await count(`select count(*)::int n from fq_notices where title = 'Holiday'`)) === 1, 'trainer cannot delete notices');
  await as('a', `delete from fq_notices where title = 'Holiday'`);
  ok((await count(`select count(*)::int n from fq_notices where title = 'Holiday'`)) === 0, 'owner deletes a notice');

  // profiles and roles
  ok(((await as('m', 'select full_name from fq_profiles')).rows.map((r) => r.full_name).sort().join()) === 'Coach Ravi,Owner,Ravi', 'member sees only themselves and staff');
  ok((await as('t', 'select * from fq_profiles')).rows.length === 4 && (await as('x', 'select * from fq_profiles')).rows.length === 1, 'staff see their gym’s people; another gym sees only its own');
  ok(((await as('m', `insert into fq_profiles(id, gym_id, role, full_name, phone) values (gen_random_uuid(), $1, 'admin', 'Sneaky', '99')`, [G1])).error || '').match(/row-level security|permission denied/), 'a signed-in user cannot create profiles');
  await as('m', `update fq_profiles set role = 'admin' where id = $1`, [U.m]);
  ok((await sa(`select role from fq_profiles where id = $1`, [U.m])).rows[0].role === 'member', 'member cannot promote themselves');
  ok(!!(await sa(`insert into fq_profiles(id, gym_id, role, full_name, phone) values ($1, $2, 'member', 'Dup', '3')`, [U.x, G1])).error, 'a mobile number can only have one login');
  await as('x', `update fq_gyms set name = 'Taken over' where id = $1`, [G1]);
  ok((await sa(`select name from fq_gyms where id = $1`, [G1])).rows[0].name === 'FitFirm', 'another gym’s owner cannot rename this gym');

  // CURRENT BEHAVIOR: gaps in the rules, pinned so a fix is deliberate
  ok(!(await as('t', `update fq_members set fee_paise = 1, paid_until = '2099-01-01' where profile_id = $1`, [U.m2])).error
    && iso((await sa(`select paid_until from fq_members where profile_id = $1`, [U.m2])).rows[0].paid_until) === '2099-01-01', 'CURRENT BEHAVIOR: a trainer can change a member’s fee and paid_until');
  const tid = '00000000-0000-0000-0000-0000000000e1';
  await sa(`insert into auth.users values ($1, 'trial@x')`, [tid]);
  await sa(`insert into fq_profiles(id, gym_id, role, full_name, phone) values ($1, $2, 'trainer', 'Trial Trainer', '9000000011')`, [tid, G1]);
  // fixed by 20261213000000_fitcheq_login_hardening: logins change only through the owner-only function, so its trial-login protection cannot be skipped
  for (const col of [`active = false`, `phone = '9000000099'`, `role = 'member'`]) {
    const r = await as('a', `update fq_profiles set ${col} where id = $1 returning id`, [tid]);
    ok(!!r.error && /permission denied/i.test(r.error), `the owner cannot change a login’s ${col.split(' ')[0]} straight on the table (${(r.error || 'allowed').slice(0, 40)})`);
  }
  const trial = (await sa(`select active, phone, role from fq_profiles where id = $1`, [tid])).rows[0];
  ok(trial.active === true && trial.phone === '9000000011' && trial.role === 'trainer', 'the trial login is unchanged after those attempts');
  ok(!(await as('a', `update fq_profiles set full_name = 'Trial Coach' where id = $1`, [tid])).error, 'the owner can still correct a name');
  ok(!!(await as('a', `insert into fq_profiles(id, gym_id, role, full_name, phone) values (gen_random_uuid(), $1, 'member', 'X', '9111111111')`, [G1])).error
    && !!(await as('a', `delete from fq_profiles where id = $1`, [tid])).error, 'the owner cannot create or delete a profile straight on the table either');
  ok(!(await as('x', `insert into fq_payments(gym_id, member_id, amount_paise, period_until) values ($1,$2,100,'2098-01-01')`, [G2, U.m])).error
    && iso((await sa(`select paid_until from fq_members where profile_id = $1`, [U.m])).rows[0].paid_until) === '2098-01-01', 'CURRENT BEHAVIOR: another gym’s owner can attach a payment to this gym’s member and change their paid_until');
  ok(!(await wt('x', 30, 51, U.m, G2)).error && (await cur()) === 51, 'CURRENT BEHAVIOR: another gym’s owner can log a weight for this gym’s member and change their current weight');

  // FIT-123: asking to have an account deleted (members and trainers); the owner ignores it or removes the login
  const req = (who, id = U[who], gym = G1, role = 'member') => as(who, `insert into fq_deletion_requests(profile_id, gym_id, role) values ($1,$2,$3)`, [id, gym, role]);
  ok(!(await req('m')).error, 'a member can ask to have their own account deleted');
  ok(!!(await req('m')).error, 'a second request from the same person is refused (one row each)');
  ok(!(await req('t', U.t, G1, 'trainer')).error, 'a trainer can ask too');
  ok(!!(await req('m2', U.m)).error, 'a member cannot ask for someone else');
  ok(!!(await req('a', U.a, G1, 'admin')).error, 'the owner cannot ask (members and trainers only)');
  ok(!!(await as('m2', `insert into fq_deletion_requests(profile_id, gym_id, role) values ($1,$2,'trainer')`, [U.m2, G1])).error, 'a member cannot ask as a trainer');
  ok(!!(await as('m2', `insert into fq_deletion_requests(profile_id, gym_id, role, status) values ($1,$2,'member','ignored')`, [U.m2, G1])).error, 'a request cannot start as ignored');
  ok((await as('a', 'select * from fq_deletion_requests')).rows.length === 2, 'the owner sees the gym’s requests');
  ok((await as('m', 'select * from fq_deletion_requests')).rows.length === 1, 'a member sees only their own request');
  ok((await as('t', 'select * from fq_deletion_requests')).rows.length === 1, 'a trainer sees only their own request, not the members’');
  ok((await as('x', 'select * from fq_deletion_requests')).rows.length === 0, 'another gym’s owner sees none');
  ok(!!(await as('m', `delete from fq_deletion_requests where profile_id = $1`, [U.m])).error || (await as('a', 'select * from fq_deletion_requests')).rows.length === 2, 'a pending request cannot be withdrawn by the person');
  const stat = async (id) => (await as('a', `select status from fq_deletion_requests where profile_id = $1`, [id])).rows[0].status;
  await as('m', `update fq_deletion_requests set status = 'ignored'`);
  ok(await stat(U.m) === 'pending', 'the person cannot mark their own request ignored');
  await as('t', `update fq_deletion_requests set status = 'ignored' where profile_id = $1`, [U.m]);
  ok(await stat(U.m) === 'pending', 'a trainer cannot ignore a request');
  ok((await as('x', `update fq_deletion_requests set status = 'ignored'`)).rows !== undefined && (await as('a', `select status from fq_deletion_requests where profile_id = $1`, [U.m])).rows[0].status === 'pending', 'another gym’s owner cannot ignore it');
  ok(!!(await as('a', `update fq_deletion_requests set requested_at = '2020-01-01' where profile_id = $1`, [U.m])).error, 'the owner can change only the status, not the other columns');
  ok(!(await as('a', `update fq_deletion_requests set status = 'ignored', ignored_at = now() where profile_id = $1`, [U.m])).error, 'the owner can ignore a request');
  ok(!!(await as('a', `delete from fq_deletion_requests where profile_id = $1`, [U.m])).error || (await as('m', 'select * from fq_deletion_requests')).rows.length === 1, 'the owner does not delete requests (Remove does)');
  ok((await as('m', `select status from fq_deletion_requests`)).rows[0].status === 'ignored', 'the person sees that it was ignored');
  ok(!!(await as('a', `update fq_deletion_requests set status = 'pending' where profile_id = $1`, [U.m])).error || (await as('m', `select status from fq_deletion_requests`)).rows[0].status === 'ignored', 'an ignored request cannot be put back to pending by the owner');
  ok((await as('m', `delete from fq_deletion_requests where profile_id = $1 returning profile_id`, [U.m])).rows.length === 1, 'the person clears an ignored request ("Got it")');
  ok(!(await req('m')).error, 'and may ask again later');
  ok(Number(await count(`select count(*) as n from fq_deletion_requests where profile_id = '${U.t}'`)) === 1, 'the trainer’s request is still pending');
  const gone = '00000000-0000-0000-0000-0000000000e2';                          // a login that is then removed, as the owner's Remove does
  await sa(`insert into auth.users values ($1, 'gone@x')`, [gone]);
  await sa(`insert into fq_profiles(id, gym_id, role, full_name, phone) values ($1, $2, 'trainer', 'Gone Coach', '63')`, [gone, G1]);
  await sa(`insert into fq_deletion_requests(profile_id, gym_id, role) values ($1, $2, 'trainer')`, [gone, G1]);
  await sa(`delete from auth.users where id = $1`, [gone]);
  ok(Number(await count(`select count(*) as n from fq_deletion_requests where profile_id = $1`, [gone])) === 0, 'removing the login removes the request with it');

  // deleting people
  const ns = ['f1', 'f2'].map((x) => '00000000-0000-0000-0000-0000000000' + x);
  for (const [i, id] of ns.entries()) await sa(`insert into auth.users values ($1, $2)`, [id, id + '@x']);
  await sa(`insert into fq_profiles(id, gym_id, role, full_name, phone) values ($1,$3,'trainer','Temp Coach','61'), ($2,$3,'member','Temp Member','62')`, [ns[0], ns[1], G1]);
  await sa(`insert into fq_members(profile_id, gym_id, trainer_id) values ($1,$2,$3)`, [ns[1], G1, ns[0]]);
  await sa(`insert into fq_weight_logs(member_id, gym_id, weight) values ($1,$2,70)`, [ns[1], G1]);
  await sa(`insert into fq_diet_logs(member_id, gym_id, on_date, meal, status) values ($1,$2,current_date,'lunch','done')`, [ns[1], G1]);
  await sa(`delete from auth.users where id = $1`, [ns[0]]);
  const orphan = (await sa(`select trainer_id from fq_members where profile_id = $1`, [ns[1]])).rows[0];
  ok(orphan && orphan.trainer_id === null, 'removing a trainer keeps their clients, with no trainer');
  await sa(`delete from auth.users where id = $1`, [ns[1]]);
  const left = await count(`select (select count(*) from fq_profiles where id = $1) + (select count(*) from fq_members where profile_id = $1) + (select count(*) from fq_weight_logs where member_id = $1) + (select count(*) from fq_diet_logs where member_id = $1) as n`, [ns[1]]);
  ok(Number(left) === 0, 'removing a member removes their profile, member row and logs');
}

// ---------- week templates (20261216120000): who may use them, and what applying one does to a member's days ----------
async function templateChecks() {
  const sa = async (q, p = []) => { await db.exec('reset role'); return (await db.query(q, p)).rows; };
  const MON = '2027-06-07';   // a Monday, far from the other checks' dates
  const day = (n) => new Date(Date.UTC(2027, 5, 7 + n)).toISOString().slice(0, 10);
  const meal = (diet_type, d, m, items) => ({ diet_type, day: d, meal: m, items, kcal: 300, protein_g: null });
  const meals = [meal('veg', 0, 'breakfast', 'Roti x2'), meal('veg', 0, 'lunch', 'Rice, dal'), meal('nonveg', 0, 'breakfast', 'Omelette'), meal('veg', 1, 'breakfast', 'Idli x3')];
  const week = [{ day: 0, title: 'Push', exercises: [{ name: 'Bench', sets: '5 x 5' }], note: null, workout_id: '00000000-0000-0000-0000-00000000dead' }, { day: 2, title: 'Pull', exercises: [], note: 'Easy', workout_id: null }];

  const dt = await as('t', `insert into fq_diet_templates(gym_id, name, meals) values ($1,'Weight loss',$2) returning id`, [G1, JSON.stringify(meals)]);
  const wt = await as('t', `insert into fq_workout_templates(gym_id, name, days) values ($1,'Beginner',$2) returning id`, [G1, JSON.stringify(week)]);
  ok(!dt.error && !wt.error, 'trainer creates a diet and a workout template');
  const D = dt.rows[0].id, W = wt.rows[0].id;
  ok(!!(await as('t', `insert into fq_diet_templates(gym_id, name) values ($1,'WEIGHT LOSS')`, [G1])).error, 'a template name is used once per gym, whatever the case');
  ok(!!(await as('t', `insert into fq_diet_templates(gym_id, name) values ($1,'   ')`, [G1])).error, 'a template needs a name');
  for (const t of ['fq_diet_templates', 'fq_workout_templates']) {
    ok((await as('m', `select * from ${t}`)).rows.length === 0, `member cannot read ${t}`);
    ok((await as('x', `select * from ${t}`)).rows.length === 0, `other gym cannot read ${t}`);
    ok(!!(await as('m', `insert into ${t}(gym_id, name) values ($1,'Mine')`, [G1])).error, `member cannot add to ${t}`);
    ok((await as('a', `select * from ${t}`)).rows.length === 1, `owner reads ${t}`);
    await db.exec('reset role'); await db.exec('set role anon');
    let refused = false; try { await db.query(`select * from ${t}`); } catch { refused = true; }
    await db.exec('reset role');
    ok(refused, `signed-out role cannot read ${t}`);
  }

  const apply = (who, { member = U.m2, from = MON, days = 7, replace = false, diet = D, type = 'veg', workout = W } = {}) =>
    as(who, `select fq_apply_templates($1,$2,$3,$4,$5,$6,$7) as r`, [member, from, days, replace, diet, type, workout]);
  const mealsOn = async (d) => (await sa(`select meal, items from fq_member_meals where member_id = $1 and on_date = $2 order by meal`, [U.m2, d])).map((r) => r.meal + ':' + r.items);
  const workoutsOn = async (d) => (await sa(`select title, status from fq_workout_assignments where member_id = $1 and on_date = $2 order by title`, [U.m2, d])).map((r) => r.title + ':' + r.status);

  ok(!!(await apply('m')).error, 'a member cannot apply a template');
  ok(!!(await apply('x')).error, 'another gym’s owner cannot apply to this gym’s member');
  ok(!!(await apply('t', { days: 29 })).error && !!(await apply('t', { days: 0 })).error, 'the number of days must be 1 to 28');
  ok(!!(await apply('t', { diet: null, workout: null })).error, 'at least one template must be chosen');
  ok(!!(await apply('t', { type: 'vegan' })).error, 'the diet must be veg or nonveg');

  const first = await apply('t', { days: 14 });
  ok(!first.error && first.rows[0].r.meal_days === 4 && first.rows[0].r.workout_days === 4, 'two weeks: each week’s Monday and Tuesday get meals, Monday and Wednesday a workout ' + (first.error || JSON.stringify(first.rows[0].r)));
  ok((await mealsOn(MON)).join() === 'breakfast:Roti x2,lunch:Rice, dal' && (await mealsOn(day(7))).join() === 'breakfast:Roti x2,lunch:Rice, dal', 'veg meals land on the matching weekdays');
  ok((await workoutsOn(day(2))).join() === 'Pull:assigned' && (await workoutsOn(day(1))).length === 0, 'a day without an entry is a rest day');

  await as('t', `update fq_member_meals set items = 'Dosa x2' where member_id = $1 and on_date = $2 and meal = 'breakfast'`, [U.m2, MON]);
  ok((await sa(`select meals->0->>'items' as i from fq_diet_templates where id = $1`, [D]))[0].i === 'Roti x2', 'editing the member’s day leaves the template as it was');
  const keep = await apply('t');
  ok(keep.rows[0].r.meal_days === 0 && keep.rows[0].r.workout_days === 0 && (await mealsOn(MON))[0] === 'breakfast:Dosa x2', 'keep: days already planned are left alone');

  // replace: a ticked meal and a marked workout stay, everything else takes the template
  await as('m2', `insert into fq_diet_logs(member_id, gym_id, on_date, meal, status) values ($1,$2,$3,'breakfast','done')`, [U.m2, G1, MON]);
  await as('t', `update fq_member_meals set items = 'Poha' where member_id = $1 and on_date = $2 and meal = 'lunch'`, [U.m2, MON]);
  await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,$3,'dinner','Soup')`, [G1, U.m2, MON]);
  await as('t', `update fq_workout_assignments set status = 'done' where member_id = $1 and on_date = $2`, [U.m2, MON]);
  await as('t', `insert into fq_workout_assignments(gym_id, member_id, on_date, title) values ($1,$2,$3,'Extra run')`, [G1, U.m2, day(1)]);
  const rep = await apply('t', { replace: true });
  ok(!rep.error, 'replace runs ' + (rep.error || ''));
  ok((await mealsOn(MON)).join() === 'breakfast:Dosa x2,lunch:Rice, dal', 'replace: the ticked breakfast stays, lunch is replaced, the extra dinner goes');
  ok((await workoutsOn(MON)).join() === 'Push:done', 'replace: a marked workout stays and no second one is added');
  ok((await workoutsOn(day(1))).length === 0, 'replace: a rest day removes the planned workout');

  await as('t', `insert into fq_member_meals(gym_id, member_id, on_date, meal, items) values ($1,$2,$3,'dinner','Own dinner')`, [G1, U.m2, day(3)]);
  await apply('t', { replace: true });
  ok((await mealsOn(day(3))).join() === 'dinner:Own dinner', 'a weekday the diet template leaves empty is not touched');

  const only = await apply('t', { from: day(21), days: 1, workout: null, type: 'nonveg' });
  ok(only.rows[0].r.meal_days === 1 && only.rows[0].r.workout_days === 0 && (await mealsOn(day(21))).join() === 'breakfast:Omelette', 'diet only, one day, non-veg');

  // all or nothing: a bad meal name on the second day undoes the first day too
  await as('t', `update fq_diet_templates set meals = $2 where id = $1`, [D, JSON.stringify([meal('veg', 0, 'breakfast', 'ok'), meal('veg', 1, 'brunch', 'bad')])]);
  const bad = await apply('t', { from: day(28), workout: null });
  ok(!!bad.error && (await mealsOn(day(28))).length === 0, 'if any day fails, nothing is applied');
  await as('a', `delete from fq_diet_templates`); await as('a', `delete from fq_workout_templates`);
  ok((await mealsOn(MON)).length === 2, 'deleting a template keeps what was applied');
}

// the old weekly plans are copied into named templates when the migration runs
async function copyCheck() {
  const name = '20261216120000_fitcheq_week_templates';
  await db.exec('reset role');
  await db.exec(readFileSync(new URL(name + '.down.sql', RB), 'utf8'));
  await db.exec('delete from fq_diet_plans');
  for (const [week, type, items] of [['2026-11-30', 'veg', 'Idli'], ['2026-11-30', 'nonveg', 'Eggs'], ['2026-12-07', 'veg', 'Poha']]) {
    const id = (await db.query(`insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,$2,$3) returning id`, [G1, week, type])).rows[0].id;
    await db.query(`insert into fq_diet_items(plan_id, gym_id, day, meal, items, kcal) values ($1,$2,0,'breakfast',$3,300)`, [id, G1, items]);
  }
  await db.query(`insert into fq_diet_plans(gym_id, week_start, diet_type) values ($1,'2026-12-14','veg')`, [G1]);   // an empty one is not copied
  await db.exec(readFileSync(new URL(name + '.sql', MIG), 'utf8'));
  const got = (await db.query(`select name, meals from fq_diet_templates order by name`)).rows;
  ok(got.map((r) => r.name).join() === 'Week of 30 Nov 2026,Week of 7 Dec 2026', 'each week with meals becomes one named template ' + got.map((r) => r.name).join());
  ok(got[0]?.meals.map((m) => m.diet_type + ':' + m.items).join() === 'nonveg:Eggs,veg:Idli', 'veg and non-veg of a week share the template');
}

await checks();
await templateChecks();
await down(); console.log('rolled back');
await db.exec('delete from auth.users');
await up(); console.log('re-applied');
await checks();
await templateChecks();
await copyCheck();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
