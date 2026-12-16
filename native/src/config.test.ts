import { CONFIG } from './config';

// load the settings as an app built with this EXPO_PUBLIC_APP_ENV would
function load(env: string | undefined, vars: Record<string, string> = {}): typeof CONFIG {
  const wanted: Record<string, string | undefined> = { EXPO_PUBLIC_APP_ENV: env, ...vars };
  const set = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const before = Object.keys(wanted).map((k) => [k, process.env[k]] as const);
  let config!: typeof CONFIG;
  try {
    Object.entries(wanted).forEach(([k, v]) => set(k, v));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    jest.isolateModules(() => { config = require('./config').CONFIG; });
  } finally { before.forEach(([k, v]) => set(k, v)); }
  return config;
}

test('the prod settings point at the prod project and carry no sign-in shortcuts, even when staging passwords are around', () => {
  const prod = load('prod', { EXPO_PUBLIC_STAGING_OWNER_PASSWORD: 'x', EXPO_PUBLIC_STAGING_MEMBER_PASSWORD: 'y' });
  expect(prod.supabaseUrl).toBe('https://yyrxjsqhmfoncunjurga.supabase.co');
  expect(prod.trialAccounts).toEqual([]);
  expect(prod.loginDomain).toBe('login.fitcheq.inraasolution.com');
});

test('staging is a different project, and never carries the prod passwords', () => {
  const prod = load('prod'), staging = load('staging', { EXPO_PUBLIC_STAGING_MEMBER_PASSWORD: 'only-member' });
  expect(staging.supabaseUrl).not.toBe(prod.supabaseUrl);
  expect(staging.supabaseAnonKey).not.toBe(prod.supabaseAnonKey);
  expect(staging.env).toBe('staging');
  expect(staging.trialAccounts.map((a) => [a.as, a.password])).toEqual([['member', 'only-member']]);
});

test('a deployed staging site passes its own address, which prod ignores', () => {
  const at = { EXPO_PUBLIC_APP_URL: 'https://someone.github.io/fitcheq' };
  expect(load('staging', at).appUrl).toBe(at.EXPO_PUBLIC_APP_URL);
  expect(load('prod', at).appUrl).toBe('https://fitcheq.inraasolution.com');
});

test('a development run defaults to staging, and an unknown name is refused', () => {
  expect(load(undefined).env).toBe('staging');
  expect(() => load('live')).toThrow('must be "staging" or "prod"');
});
