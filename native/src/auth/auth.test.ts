// Ported from tests/logic.test.mjs: sign-in, loadMe and q, with a fake Supabase client.
import { adminCall, emailFor, errorText, friendly, LOGIN_OFF, loadMe, MSG, q, signIn } from './auth';
import { setClient } from '@/lib/supabase';

let signInResult: { error: { message: string; name?: string } | null }, signInArgs: unknown, session: { user: { id: string } } | null, profile: unknown, signedOut: number, signedOutWith: unknown, userResult: { error: { message?: string; name?: string; status?: number } | null };
const reply = (data: unknown) => { const b: Record<string, unknown> = { select: () => b, eq: () => b, single: () => b, maybeSingle: () => b, then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve(data).then(ok, no) }; return b; };
let invoke: (name: string, opts: { body: unknown }) => Promise<{ data: unknown; error: unknown }>;

beforeEach(() => {
  signInResult = { error: null }; signInArgs = null; session = null; profile = null; signedOut = 0; signedOutWith = undefined; userResult = { error: null };
  invoke = async () => ({ data: { ok: true }, error: null });
  setClient({
    auth: {
      signInWithPassword: async (a: unknown) => { signInArgs = a; return signInResult; },
      getSession: async () => ({ data: { session } }),
      getUser: async () => userResult,
      signOut: async (o?: unknown) => { signedOut++; signedOutWith = o; },
    },
    from: (t: string) => reply(t === 'fq_profiles' ? { data: profile, error: null } : { data: { id: 'g1', name: 'Sample Gym' }, error: null }),
    functions: { invoke: (n: string, o: { body: unknown }) => invoke(n, o) },
  });
});
afterAll(() => setClient(null));

test('signIn maps the mobile number to the login email', async () => {
  await signIn('98765 43210', 'secret-pass');
  expect(signInArgs).toEqual({ email: '9876543210@login.fitcheq.inraasolution.com', password: 'secret-pass' });
  expect(emailFor('+91 98765 43210')).toBe('9876543210@login.fitcheq.inraasolution.com');
});

test('signIn gives a friendly message for a wrong password, and a generic sentence (never the service’s words) for other errors', async () => {
  signInResult = { error: { message: 'Invalid login credentials' } };
  await expect(signIn('9876543210', 'bad')).rejects.toThrow('Mobile number or password is wrong.');
  signInResult = { error: { message: 'Network down' } };
  await expect(signIn('9876543210', 'bad')).rejects.toThrow(MSG.offline);                // "Network down" is not shown as it is
  signInResult = { error: { message: 'Failed to fetch https://abcdefghijklmnopqrst.supabase.co/auth/v1/token', name: 'AuthRetryableFetchError' } };
  await expect(signIn('9876543210', 'bad')).rejects.toThrow(MSG.offline);
});

test('signIn tells a switched-off login so, instead of Supabase’s “User is banned”', async () => {
  signInResult = { error: { message: 'User is banned' } };
  await expect(signIn('9876543210', 'pw')).rejects.toThrow(LOGIN_OFF);
});

describe('loadMe, the check when the app starts', () => {
  const ACTIVE = { id: 'u1', gym_id: 'g1', role: 'member', active: true };
  beforeEach(() => { session = { user: { id: 'u1' } }; profile = ACTIVE; });

  test('nobody is signed in: null, and the server is not asked', async () => {
    session = null;
    expect(await loadMe()).toBeNull(); expect(signedOut).toBe(0);
  });

  test('an active account opens with its profile and gym', async () => {
    profile = { ...ACTIVE, role: 'trainer' };
    const me = await loadMe();
    expect(me!.profile.role).toBe('trainer'); expect(me!.gym.name).toBe('Sample Gym'); expect(signedOut).toBe(0);
  });

  test('a login the owner switched off in the profile is signed out here, with the switched-off message', async () => {
    profile = { ...ACTIVE, active: false };
    await expect(loadMe()).rejects.toThrow(LOGIN_OFF);
    expect(signedOut).toBe(1); expect(signedOutWith).toEqual({ scope: 'local' });
  });

  test('a removed login (no profile row) is signed out with the same message', async () => {
    profile = null;
    await expect(loadMe()).rejects.toThrow(LOGIN_OFF); expect(signedOut).toBe(1);
  });

  test('the server saying the person is banned or no longer exists signs them out with the message', async () => {
    userResult = { error: { message: 'User is banned', status: 403 } };
    await expect(loadMe()).rejects.toThrow(LOGIN_OFF);
    userResult = { error: { message: 'User from sub claim in JWT does not exist', status: 403 } };
    await expect(loadMe()).rejects.toThrow(LOGIN_OFF);
    expect(signedOut).toBe(2);
  });

  test('an ordinary expired or invalid session just goes back to sign-in, with no message', async () => {
    userResult = { error: { message: 'invalid JWT', status: 401 } };
    expect(await loadMe()).toBeNull(); expect(signedOut).toBe(1);
  });

  test('no connection keeps the saved login and reports the error, so a bad network never signs anyone out', async () => {
    userResult = { error: { message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 } };
    await expect(loadMe()).rejects.toMatchObject({ message: 'Failed to fetch' });
    userResult = { error: { message: 'bad gateway', status: 502 } };
    await expect(loadMe()).rejects.toMatchObject({ message: 'bad gateway' });
    expect(signedOut).toBe(0);
  });
});

test('q returns data and throws the error from a failed call', async () => {
  expect(await q(Promise.resolve({ data: [1, 2], error: null }))).toEqual([1, 2]);
  await expect(q(Promise.resolve({ data: null, error: new Error('boom') }))).rejects.toThrow('boom');
});

test('adminCall returns the function’s reply and reads the error text from a failed call', async () => {
  expect(await adminCall({ action: 'x' })).toEqual({ ok: true });
  invoke = async () => ({ data: null, error: { message: 'generic', context: { json: async () => ({ error: 'Only the gym owner can do this' }) } } });
  await expect(adminCall({ action: 'x' })).rejects.toThrow('Only the gym owner can do this');
  invoke = async () => ({ data: null, error: { message: 'generic' } });
  await expect(adminCall({ action: 'x' })).rejects.toMatchObject({ message: 'generic' });   // no sentence from the function: the library error goes on, and errorText makes it generic
  invoke = async () => ({ data: { error: 'Not found' }, error: null });
  await expect(adminCall({ action: 'x' })).rejects.toThrow('Not found');
});

test('friendly and errorText turn technical errors into sentences', () => {
  expect(friendly('JWT expired')).toBe('Your session ended. Please sign in again.');
  expect(friendly('new row violates row-level security policy')).toBe('You don’t have access to do that.');
  expect(friendly('duplicate key value violates unique constraint')).toBe('That already exists.');
  expect(friendly('Enter a name')).toBe(MSG.unknown);                            // bare text is never shown as it is
  expect(errorText(new Error('Enter a name'))).toBe('Enter a name');
  expect(errorText(null)).toBe(MSG.unknown);
});

// FIT-148: whatever goes wrong behind the app, the person reads a plain sentence and never the machinery
describe('no technical detail reaches the screen', () => {
  const HOST = 'abcdefghijklmnopqrst.supabase.co';
  const FORBIDDEN = /supabase|https?:|www\.|<|edge function|non-2xx|pgrst|postgres|\bsql\b|fetch|json|undefined|null|constraint|column|relation|\bat \S+:\d+|econn|enotfound/i;
  const asObject = (message: string, name?: string, status?: number) => ({ message, ...(name ? { name } : {}), ...(status ? { status } : {}) });   // the shape the library hands back
  const cases: [string, unknown, string][] = [
    ['the server cannot be reached', asObject('TypeError: Failed to fetch'), MSG.offline],
    ['the browser says Load failed', asObject('Load failed', 'TypeError'), MSG.offline],
    ['a message that carries the address', asObject(`Failed to fetch https://${HOST}/rest/v1/fq_gyms?select=*`), MSG.offline],
    ['the sign-in service cannot be reached', asObject('Failed to fetch', 'AuthRetryableFetchError'), MSG.offline],
    ['a timeout', asObject('TimeoutError: The operation was aborted due to timeout'), MSG.offline],
    ['the lookup fails', Object.assign(new TypeError('fetch failed'), { cause: new Error(`getaddrinfo ENOTFOUND ${HOST}`) }), MSG.offline],
    ['the owner function cannot be reached', asObject('Failed to send a request to the Edge Function', 'FunctionsFetchError'), MSG.offline],
    ['a gateway error page', asObject(`<!DOCTYPE html><html><head><title>${HOST} | 522: Web server is down</title></head><body>Cloudflare 522 for https://${HOST}/rest/v1/fq_gyms</body></html>`), MSG.server],
    ['a bare 5xx', asObject('HTTP 503', 'AuthUnknownError', 503), MSG.server],
    ['the owner function failing', asObject('Edge Function returned a non-2xx status code', 'FunctionsHttpError'), MSG.server],
    ['a database error', asObject('null value in column "full_name" of relation "fq_profiles" violates not-null constraint'), MSG.unknown],
    ['a database type error', asObject('invalid input syntax for type uuid: "x"'), MSG.unknown],
    ['an odd object with no message', { code: 'PGRST301', details: HOST }, MSG.unknown],
    ['a plain string', `${HOST} refused`, MSG.unknown],
    ['an app sentence that carries an address by mistake', new Error(`Could not load ${HOST}`), MSG.unknown],
  ];
  test.each(cases)('%s', (_name, error, expected) => {
    const text = errorText(error);
    expect(text).toBe(expected);
    expect(text).not.toMatch(FORBIDDEN);
    expect(Object.values(MSG)).toContain(text);
  });

  test('sentences this app wrote still show as they are', () => {
    for (const m of ['Mobile number or password is wrong.', 'Only the gym owner can do this', 'Enter your weight in kg', 'Monday: closing time must be after opening time', 'The evening session overlaps the morning one']) expect(errorText(new Error(m))).toBe(m);
  });

  test('the known, harmless cases keep their own sentences, whatever the library’s words', () => {
    expect(errorText(asObject('JWT expired'))).toBe(MSG.session);
    expect(errorText(asObject('new row violates row-level security policy for table "fq_payments"'))).toBe(MSG.denied);
    expect(errorText(asObject('duplicate key value violates unique constraint "fq_profiles_phone_idx"'))).toBe(MSG.exists);
    expect(errorText(asObject('New password should be different from the old password.'))).toBe(MSG.samePassword);
    expect(errorText(asObject('Password should be at least 8 characters.'))).toBe(MSG.weakPassword);
  });

  test('the owner function: its own sentence is shown, anything else becomes generic', async () => {
    invoke = async () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', name: 'FunctionsHttpError', context: { json: async () => ({ error: 'Trial logins can’t be removed during the trial' }) } } });
    await expect(adminCall({ action: 'x' })).rejects.toThrow('Trial logins can’t be removed during the trial');
    invoke = async () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', name: 'FunctionsHttpError', context: { json: async () => { throw new Error('not json'); } } } });
    const failure = await adminCall({ action: 'x' }).catch((e) => e);
    expect(errorText(failure)).toBe(MSG.server);
    invoke = async () => ({ data: null, error: { message: 'Failed to send a request to the Edge Function', name: 'FunctionsFetchError' } });
    expect(errorText(await adminCall({ action: 'x' }).catch((e) => e))).toBe(MSG.offline);
  });
});
