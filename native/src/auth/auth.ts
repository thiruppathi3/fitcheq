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
      : error.message);   // @outcome error Show the server's message  @when any other error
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
    let msg = error.message;
    try { const j = await (error as { context?: { json(): Promise<{ error?: string }> } }).context?.json(); msg = j?.error || msg; } catch { /* keep the generic message */ }
    throw new Error(msg);
  }
  if (data && (data as { error?: string }).error) { done({ ok: false }); throw new Error((data as { error: string }).error); }
  done({ ok: true });
  return data as T;
}

// turns a technical error into a sentence for the screen
export const friendly = (m: string): string =>
  /JWT|session|token/i.test(m) ? 'Your session ended. Please sign in again.'
    : /violates row-level|permission/i.test(m) ? 'You don’t have access to do that.'
      : /duplicate key/i.test(m) ? 'That already exists.'
        : m;

export const errorText = (e: unknown): string => (e && typeof e === 'object' && 'message' in e && (e as { message?: string }).message ? friendly(String((e as { message: string }).message)) : 'Something went wrong. Please try again.');
