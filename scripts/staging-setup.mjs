// Sets up an EMPTY STAGING Supabase project for Fitcheq: tables, the admin function and the sample gym with its logins.
// It reads .secrets/staging.env only and refuses to run against the prod project.
//   node scripts/staging-setup.mjs --check    only checks the settings file; connects to nothing
//   node scripts/staging-setup.mjs            sets the staging project up (downloads the Supabase CLI through npx)
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv, secretsFile } from './lib/secrets.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRETS = ROOT + '.secrets/';
const stop = (msg) => { console.error('Stopped: ' + msg); process.exit(1); };

let env;
try { env = loadEnv('staging'); } catch (e) { stop(e.message); }

const need = ['SUPABASE_PROJECT_REF', 'SUPABASE_URL', 'SUPABASE_ACCESS_TOKEN']; // SUPABASE_SERVICE_ROLE_KEY is optional: fetched with the token if empty
const missing = need.filter((k) => !env[k]);
const ref = env.SUPABASE_PROJECT_REF, url = (env.SUPABASE_URL || '').replace(/\/$/, '');
if (missing.length) stop('fill in these lines of .secrets/staging.env: ' + missing.join(', '));
if (!/^[a-z]{20}$/.test(ref)) stop('SUPABASE_PROJECT_REF does not look like a project id');
if (url !== 'https://' + ref + '.supabase.co') stop('SUPABASE_URL and SUPABASE_PROJECT_REF are not the same project');
if (process.argv.includes('--check')) { console.log('Settings look right. Staging project: ' + ref); process.exit(0); }

// secrets are passed in the environment, never on a command line, and are never printed
const run = (cmd, args, extra) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...extra } });
  if (r.status !== 0) stop(cmd + ' ' + args.join(' ') + ' failed');
};
const cli = (...args) => run('npx', ['--yes', 'supabase@2', ...args], { SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN });

if (!env.SUPABASE_SERVICE_ROLE_KEY) {
  console.log('== fetching the staging project’s secret key (kept in memory only)');
  const r = spawnSync('npx', ['--yes', 'supabase@2', 'projects', 'api-keys', '--project-ref', ref, '--reveal', '-o', 'json'],
    { cwd: ROOT, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'], env: { ...process.env, SUPABASE_ACCESS_TOKEN: env.SUPABASE_ACCESS_TOKEN } }); // captured, never printed
  let keys = [];
  try { const j = JSON.parse(r.stdout); keys = Array.isArray(j) ? j : j.keys || []; } catch { /* reported below */ }
  env.SUPABASE_SERVICE_ROLE_KEY = (keys.find((k) => k.name === 'service_role') || keys.find((k) => k.type === 'secret'))?.api_key;
  if (!env.SUPABASE_SERVICE_ROLE_KEY) stop('could not fetch the secret key; put it in SUPABASE_SERVICE_ROLE_KEY in .secrets/staging.env instead');
}

const probe = await fetch(url + '/rest/v1/fq_gyms?select=id&limit=1', { headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY } });
if (probe.status === 404) {
  for (const f of ['20261119000000_fitcheq_core.sql', '20261124000000_fitcheq_v2.sql']) {
    console.log('\n== creating tables: ' + f);
    cli('db', 'query', '--linked', '--project-ref', ref, '-f', 'supabase/migrations/' + f);
  }
} else if (probe.ok) console.log('== tables already there, not applying the migrations again');
else stop('the staging project refused the secret key (http ' + probe.status + ')');

console.log('\n== deploying the admin function');
cli('functions', 'deploy', 'fitcheq-admin-users', '--project-ref', ref, '--use-api');

console.log('\n== loading the sample gym (replaces the sample gym in the STAGING project)');
// the seed script writes .secrets/trial-logins.md; keep the prod logins file safe while it does
const logins = SECRETS + 'trial-logins.md', kept = SECRETS + 'trial-logins.keep', stagingLogins = secretsFile('staging', 'logins');
if (existsSync(logins)) copyFileSync(logins, kept);
const seeded = spawnSync('node', ['scripts/seed-trial.mjs'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY, APP_URL: 'http://localhost:8081/' } });
if (seeded.status === 0 && existsSync(logins)) renameSync(logins, stagingLogins);
if (existsSync(kept)) renameSync(kept, logins);
if (seeded.status !== 0) stop('loading the sample data failed');
console.log('\nDone. Staging logins are in .secrets/staging.trial-logins.md (the "written to" line above names a temporary file).');
