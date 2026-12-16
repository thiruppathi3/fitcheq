// The Supabase contract: what the apps (native/, the old web app in js/, and the Edge Function) expect of the database.
//   schema.json      the expected shape, generated from the migrations by `npm run contract:update` and committed
//   snapshot.sql     reads that same shape from any database (the in-memory one, or a real project)
// This file holds the three pieces both the offline test and the remote check share.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const SNAPSHOT_SQL = readFileSync(new URL('./snapshot.sql', import.meta.url), 'utf8');
export const expectedSchema = () => JSON.parse(readFileSync(new URL('./schema.json', import.meta.url), 'utf8'));

// ---------- 1. the shape the migrations produce, on an in-memory Postgres ----------
export async function snapshotFromMigrations() {
  const MIG = new URL('../migrations/', import.meta.url), db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.profiles(id uuid primary key, email text); create table public.plots(id int);  -- other products sharing the project: must be ignored
  `);
  for (const f of readdirSync(MIG).filter((n) => n.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(f, MIG), 'utf8').replace(/^create extension.*$/gm, ''));
  return (await db.query(SNAPSHOT_SQL)).rows[0].snapshot;
}

// ---------- 2. expected versus actual ----------
// FAIL = something the apps rely on is missing or different, or an app role has more access than designed.
// WARN = something extra that does not break the apps (a new table, a new nullable column, a new function).
export function compare(expected, actual) {
  const fails = [], warns = [], eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [t, want] of Object.entries(expected.tables)) {
    const got = actual.tables[t];
    if (!got) { fails.push(`table ${t} is missing`); continue; }
    if (want.rls !== got.rls) fails.push(`${t}: row-level security is ${got.rls ? 'on' : 'OFF'}, expected ${want.rls ? 'on' : 'off'}`);
    const cols = new Map(got.columns.map((c) => [c.name, c]));
    for (const w of want.columns) {
      const g = cols.get(w.name);
      if (!g) { fails.push(`${t}.${w.name} is missing`); continue; }
      if (g.type !== w.type) fails.push(`${t}.${w.name} has type ${g.type}, expected ${w.type}`);
      if (g.notNull !== w.notNull) fails.push(`${t}.${w.name} is ${g.notNull ? 'NOT NULL' : 'nullable'}, expected ${w.notNull ? 'NOT NULL' : 'nullable'}`);
      if (g.hasDefault !== w.hasDefault) (w.hasDefault ? fails : warns).push(`${t}.${w.name} ${g.hasDefault ? 'now has' : 'no longer has'} a default`);
    }
    const known = new Set(want.columns.map((c) => c.name));
    for (const g of got.columns.filter((c) => !known.has(c.name))) (g.notNull && !g.hasDefault ? fails : warns).push(`${t}.${g.name} is new` + (g.notNull && !g.hasDefault ? ' and NOT NULL without a default: the apps’ inserts would fail' : ''));
    const cons = new Map(got.constraints.map((c) => [c.name, c]));
    for (const w of want.constraints) { const g = cons.get(w.name); if (!g) fails.push(`${t}: constraint ${w.name} is missing`); else if (g.def !== w.def) fails.push(`${t}: constraint ${w.name} changed (${g.def} instead of ${w.def})`); }
    for (const g of got.constraints) if (!want.constraints.some((w) => w.name === g.name)) warns.push(`${t}: new constraint ${g.name}`);
    if (!eq(want.policies, got.policies)) fails.push(`${t}: policies differ (expected ${want.policies.map((p) => p.name).join(', ') || 'none'}; found ${got.policies.map((p) => p.name).join(', ') || 'none'})`);
    for (const role of ['anon', 'authenticated']) {
      const w = want.access[role], g = got.access[role];
      if (!eq(w.privileges, g.privileges)) fails.push(`${t}: ${role} may ${g.privileges.join('/') || 'do nothing'}, expected ${w.privileges.join('/') || 'nothing'}`);
      if (!eq(w.updatableColumns, g.updatableColumns)) fails.push(`${t}: ${role} may update ${g.updatableColumns.length} columns (${g.updatableColumns.join(', ') || 'none'}), expected ${w.updatableColumns.length} (${w.updatableColumns.join(', ') || 'none'})`);
    }
  }
  for (const t of Object.keys(actual.tables)) if (!expected.tables[t]) warns.push(`new table ${t}`);
  for (const [f, want] of Object.entries(expected.functions)) {
    const got = actual.functions[f];
    if (!got) { fails.push(`function ${f} is missing`); continue; }
    if (!eq(want, got)) fails.push(`function ${f} changed (${JSON.stringify(got)} instead of ${JSON.stringify(want)})`);
  }
  for (const f of Object.keys(actual.functions)) if (!expected.functions[f]) warns.push(`new function ${f}`);
  for (const t of expected.triggers) if (!actual.triggers.includes(t)) fails.push(`trigger ${t} is missing`);
  for (const t of actual.triggers) if (!expected.triggers.includes(t)) warns.push(`new trigger ${t}`);
  return { fails, warns };
}

// ---------- 3. what the apps use ----------
const walk = (dir, out = []) => {
  for (const n of readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', '.expo', 'ios', 'android', '__mocks__'].includes(n)) continue;
    const p = join(dir, n), s = statSync(p);
    if (s.isDirectory()) walk(p, out); else if (/\.(ts|tsx|js|mjs)$/.test(n) && !/\.(test|remote)\.|mock/i.test(n)) out.push(p);
  }
  return out;
};
// the files that talk to the database: the new app's data layer and sheets, the old app's js/, and the Edge Function
const appFiles = () => [...walk(ROOT + 'native/src'), ...walk(ROOT + 'js'), ROOT + 'supabase/functions/fitcheq-admin-users/index.ts'].filter((f) => !/config\.js$/.test(f));

// "a, b:alias_col, fq_x(c, d)" -> [{ name, inside }] ignoring * and casts
function selectColumns(list) {
  const parts = []; let depth = 0, cur = '';
  for (const ch of list) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; }
  parts.push(cur);
  return parts.map((s) => s.trim()).filter((s) => s && s !== '*').map((s) => {
    s = s.replace(/::\w+/g, '').replace(/^\w+:(?!:)/, '');                 // drop "alias:" and "::cast"
    const m = s.match(/^([\w!.]+)\((.*)\)$/s);
    return m ? { name: m[1].split('!')[0], inside: m[2] } : { name: s, inside: null };
  });
}

// Everything the app code asks of the schema: tables, functions (rpc), read columns written as plain text, and Edge Function actions.
export function appUsage(schema) {
  const fails = [], tables = new Set(Object.keys(schema.tables)), fns = new Set(Object.keys(schema.functions).map((f) => f.split('(')[0]));
  const used = { tables: new Set(), rpcs: new Set(), actions: new Set() };
  let functionActions = new Set(), selects = 0;
  const checkColumns = (where, table, list) => {
    const known = new Set(schema.tables[table].columns.map((c) => c.name));
    for (const c of selectColumns(list)) {
      selects++;
      if (c.inside !== null) {                                              // an embedded table, e.g. fq_members(...)
        if (!tables.has(c.name)) { fails.push(`${where}: embeds ${c.name}, which is not a table`); continue; }
        checkColumns(where, c.name, c.inside);
      } else if (!known.has(c.name)) fails.push(`${where}: reads ${table}.${c.name}, which does not exist`);
    }
  };
  for (const file of appFiles()) {
    const src = readFileSync(file, 'utf8'), where = relative(ROOT, file), isFunction = file.includes('/supabase/functions/');
    for (const m of src.matchAll(/\.from\(\s*['"`](fq_\w+)['"`]\s*\)/g)) {
      used.tables.add(m[1]);
      if (!tables.has(m[1])) fails.push(`${where}: uses table ${m[1]}, which does not exist`);
    }
    for (const m of src.matchAll(/\.from\(\s*['"`](fq_\w+)['"`]\s*\)\s*\.select\(\s*['"`]([^'"`]*)['"`]/g)) if (tables.has(m[1])) checkColumns(where, m[1], m[2]);
    for (const m of src.matchAll(/\.rpc\(\s*['"`](\w+)['"`]/g)) { used.rpcs.add(m[1]); if (!fns.has(m[1])) fails.push(`${where}: calls function ${m[1]}, which does not exist`); }
    if (isFunction) for (const m of src.matchAll(/body\.action\s*===\s*["'](\w+)["']/g)) functionActions.add(m[1]);
    else for (const m of src.matchAll(/\baction:\s*['"](\w+)['"]/g)) used.actions.add(m[1]);
  }
  for (const a of used.actions) if (!functionActions.has(a)) fails.push(`the apps call the admin function action "${a}", which the function does not handle`);
  return { fails, used, functionActions, selects };
}

// ---------- 4. the new app's row types ----------
// native/src/data/types.ts describes each table's rows; most queries are select('*'), so these types are the app's real column dependency.
// Each interface that is one table's row is checked against the schema: every field is a real column, the kinds agree (text, number,
// true/false, JSON), and a column that can be null is typed `| null` (or optional), so the app is not caught out by a missing value.
export const ROW_TYPES = { Gym: 'fq_gyms', Profile: 'fq_profiles', MemberRow: 'fq_members', TrainerRow: 'fq_trainers', MemberMeal: 'fq_member_meals', DietLog: 'fq_diet_logs',
  WorkoutAssignment: 'fq_workout_assignments', WeightLog: 'fq_weight_logs', Notice: 'fq_notices', GymEvent: 'fq_events', Facility: 'fq_facilities', FeePlan: 'fq_fee_plans',
  WorkoutTemplate: 'fq_workouts', Payment: 'fq_payments', DeletionRequest: 'fq_deletion_requests',
  DietTemplate: 'fq_diet_templates', WeekTemplate: 'fq_workout_templates' };
const kindOfColumn = (t) => (/^(smallint|integer|bigint|numeric|real|double precision)/.test(t) ? 'number' : t === 'boolean' ? 'boolean' : /^jsonb?$/.test(t) ? 'json' : 'string');
const splitTop = (s, sep) => { const out = []; let d = 0, cur = ''; for (const ch of s) { if ('([{<'.includes(ch)) d++; if (')]}>'.includes(ch) && !(ch === '>' && cur.endsWith('='))) d--; if (ch === sep && !d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
export function rowTypeUsage(schema) {
  const fails = [], src = readFileSync(ROOT + 'native/src/data/types.ts', 'utf8'); let checked = 0;
  for (const [name, table] of Object.entries(ROW_TYPES)) {
    const m = src.match(new RegExp('export interface ' + name + '\\s*\\{([\\s\\S]*?)\\n?\\}(?=\\s*(?:\\n|$))'));
    if (!m) { fails.push(`types.ts has no interface ${name} (expected for ${table})`); continue; }
    const cols = new Map(schema.tables[table].columns.map((c) => [c.name, c]));
    for (const field of splitTop(m[1].replace(/\/\/.*$/gm, ''), ';').map((f) => f.trim()).filter(Boolean)) {
      const f = field.match(/^(\w+)(\?)?:\s*([\s\S]+)$/); if (!f) continue;
      const [, col, optional, type] = f, c = cols.get(col), where = `${name}.${col} (${table})`;
      if (!c) { fails.push(`${where}: the table has no column ${col}`); continue; }
      checked++;
      const alts = splitTop(type, '|').map((x) => x.trim()), nullable = alts.includes('null'), base = alts.filter((x) => x !== 'null' && x !== 'undefined');
      const kind = base.every((x) => x === 'number') ? 'number' : base.every((x) => x === 'boolean') ? 'boolean' : base.every((x) => /^['"]/.test(x) || x === 'string' || /^[A-Z]\w*$/.test(x) && !/^(Exercise)$/.test(x)) ? 'string' : 'json';
      if (kind !== kindOfColumn(c.type)) fails.push(`${where}: typed as ${type} but the column is ${c.type}`);
      if (!c.notNull && !nullable && !optional) fails.push(`${where}: the column can be null but the type says ${type}`);
    }
  }
  return { fails, checked };
}
