// Sign-in, session and admin-function calls, ported from js/core.js (signIn, loadMe, adminCall, q, friendly).
import { CONFIG } from '@/config';
import { phone10 } from '@/lib/format';
import { log } from '@/lib/log';
import { getClient } from '@/lib/supabase';
import type { Gym, Me, Profile } from '@/data/types';

export const emailFor = (phone: unknown): string => phone10(phone) + '@' + CONFIG.loginDomain;

// shown on the sign-in screen when the owner has switched a login off or removed it
export const LOGIN_OFF = 'Your login has been switched off. Please contact your gym.';

/** @step Check the number and password with the server  @layer auth   The mobile number is turned into a login email and checked with the sign-in service. */
export async function signIn(phone: string, password: string): Promise<void> {
  const { error } = await getClient().auth.signInWithPassword({ email: emailFor(phone), password });
  if (error) {
    const reason = /banned/i.test(error.message) ? 'switched_off' : /invalid/i.test(error.message) ? 'wrong_credentials' : 'other';
    log.warn('auth.signin.failed', { reason, status: error.status });      // never the number or password
    throw new Error(
      reason === 'switched_off' ? LOGIN_OFF   // @outcome error Say the login has been switched off  @when login switched off
      : reason === 'wrong_credentials' ? 'Mobile number or password is wrong.'   // @outcome error Say the number or password is wrong  @when wrong number or password
      : errorText(error));   // @outcome error Show a plain message, never the sign-in service's own words  @when any other error
  }
  log.event('auth.signin.ok');
}

// unwraps a Supabase call: returns data, or throws the error
// (the rows are typed by the caller: without generated database types, Supabase can't know the shape of a query)
export async function q<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const r = await p;
  if (r.error) throw r.error;
  return r.data as T;
}

// "Can't reach the server" is not the same as "this login was switched off": only the first is worth a try again, and the saved session stays.
const cannotReach = (e: { name?: string; status?: number }): boolean => e.name === 'AuthRetryableFetchError' || e.status === 0 || (e.status ?? 0) >= 500;
// the server's answer for a person the owner has switched off (banned) or removed (the user no longer exists)
const switchedOff = (e: { message?: string; status?: number }): boolean => e.status === 403 || /banned|not exist|not found/i.test(e.message ?? '');

// The signed-in person's profile and gym, checked when the app starts. It asks the server (getUser) instead of trusting the saved copy, then reads
// the person's own profile row. null: nobody is signed in. Throws LOGIN_OFF (after signing out on this device) when the owner has switched the login
// off or removed it, and throws the original error when the server can't be reached, so a bad connection never signs anyone out.
/** @step Load who signed in and their gym  @layer api   (see the comment above: it refuses a switched-off or removed login and never signs anyone out because of a bad connection) */
export async function loadMe(): Promise<Me | null> {
  const sb = getClient();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { log.trace('session.none'); return null; }
  const { error } = await sb.auth.getUser();
  if (error) {
    if (cannotReach(error)) { log.warn('session.unreachable', { status: error.status }); throw error; }
    await sb.auth.signOut({ scope: 'local' });
    if (switchedOff(error)) { log.warn('session.switched_off', { status: error.status }); throw new Error(LOGIN_OFF); }   // @outcome error Sign out here and say the login is switched off  @when the server says it is switched off
    log.event('session.expired');
    return null; // an ordinary expired or invalid session: just ask them to sign in again
  }
  const prof = await q<Profile | null>(sb.from('fq_profiles').select('*').eq('id', session.user.id).maybeSingle());
  if (!prof || !prof.active) { await sb.auth.signOut({ scope: 'local' }); log.warn('session.switched_off', { reason: prof ? 'inactive' : 'no_profile' }); throw new Error(LOGIN_OFF); }   // @outcome error Sign out here and say the login is switched off  @when profile switched off or removed
  const gym = await q<Gym>(sb.from('fq_gyms').select('*').eq('id', prof.gym_id).single());
  log.setUser(prof.id, prof.role, prof.gym_id);
  log.event('session.started', { role: prof.role });
  return { user: session.user, profile: prof, gym };
}

// calls the owner-only fitcheq-admin-users function (create, edit, remove, switch on or off, reset password)
export async function adminCall<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const done = log.time('admin.call', { action: String(body.action) });   // which action only: never the person, number or password
  const { data, error } = await getClient().functions.invoke('fitcheq-admin-users', { body });
  if (error) {
    done({ ok: false });
    log.warn('admin.call.failed', { action: String(body.action), status: (error as { context?: { status?: number } }).context?.status });
    // the function's own sentence ("Only the gym owner can do this") is shown; if there is none, the library error goes on as it is and errorText turns it into a generic sentence
    let own: string | undefined;
    try { own = (await (error as { context?: { json(): Promise<{ error?: string }> } }).context?.json())?.error; } catch { /* no sentence from the function */ }
    throw own ? new Error(own) : error;
  }
  if (data && (data as { error?: string }).error) { done({ ok: false }); throw new Error((data as { error: string }).error); }
  done({ ok: true });
  return data as T;
}

// ---------- what a person may read when something goes wrong (FIT-148) ----------
// Nothing technical ever reaches the screen: no web address, no name of the service behind the app, no error page, no database wording.
// Only a sentence this app wrote itself (a plain Error it threw, such as "Enter a name") is shown as it is; anything that came from the
// libraries (network, server, database, sign-in service) becomes one of the sentences below. The raw text still goes to the logs.
export const MSG = {
  offline: 'We can’t connect right now. Please check your internet connection and try again.',
  server: 'Something went wrong on our side. Please try again in a few minutes.',
  session: 'Your session ended. Please sign in again.',
  denied: 'You don’t have access to do that.',
  exists: 'That already exists.',
  samePassword: 'Choose a password you haven’t used before.',
  weakPassword: 'Use a stronger password, with at least 8 characters.',
  unknown: 'Something went wrong. Please try again.',
} as const;
type Kind = keyof typeof MSG;

// words that mean "this text describes the machinery": an address, an error page, the service or function names, database or program wording
const TECHNICAL = /https?:\/\/|www\.|supabase|<\s*\/?\s*(!doctype|html|head|body|title)|edge function|non-2xx|pgrst|postgres|\bsql\b|relation "|column "|constraint|violates|syntax error|\bjson\b|stack|\bat \S+:\d+|econn|enotfound|eai_again|undici|\b(type|reference|syntax|range)error\b|\bnull\b|undefined/i;

// which kind of problem a library error is, from its name, its HTTP status and its text; null when it is none of the known kinds
function kindOf(raw: string, name = '', status = 0): Kind | null {
  if (/^(AuthRetryableFetchError|FunctionsFetchError|TimeoutError|AbortError|TypeError)$/.test(name) || /failed to fetch|fetch failed|network|load failed|timed? ?out|timeout|aborted|offline|unreachable|failed to send a request|econn|enotfound|eai_again/i.test(raw)) return 'offline';
  if (status >= 500 || /\bHTTP 5\d\d\b|<\s*(!doctype|html)|non-2xx|bad gateway|service unavailable|gateway|upstream|internal server|edge function/i.test(raw)) return 'server';
  if (/\bJWT\b|refresh token|invalid token|token (has )?expired|session (missing|expired|not found)|not authenticated/i.test(raw)) return 'session';
  if (/violates row-level|permission denied|not authorized|not allowed/i.test(raw)) return 'denied';
  if (/duplicate key|already (exists|registered)/i.test(raw)) return 'exists';
  if (/different from the old|same_password|same as (the )?old/i.test(raw)) return 'samePassword';
  if (/weak[_ ]password|password should be|at least \d+ characters/i.test(raw)) return 'weakPassword';
  return null;
}

const field = (e: unknown, k: string): unknown => (e && typeof e === 'object' ? (e as Record<string, unknown>)[k] : undefined);
// a sentence this app wrote: a plain Error. Errors from the libraries have their own names (PostgrestError, AuthApiError, TypeError ...) or are plain objects.
const wrote = (e: unknown): boolean => e instanceof Error && e.name === 'Error';

export function errorText(e: unknown): string {
  const raw = typeof field(e, 'message') === 'string' ? (field(e, 'message') as string) : '';
  const kind = kindOf(raw, String(field(e, 'name') ?? ''), Number(field(e, 'status') ?? 0));
  // the app's own sentence is shown as it is, unless it describes the machinery (an address, a technical word) or is one of the connection, server or session cases
  if (wrote(e) && raw && !TECHNICAL.test(raw) && (kind === null || !['offline', 'server', 'session'].includes(kind))) return raw;
  return MSG[kind ?? 'unknown'];
}
// the same for a bare message (an error that arrives as text only): text alone cannot be told apart from machinery, so it is never shown as it is
export const friendly = (m: string): string => errorText({ message: m });
