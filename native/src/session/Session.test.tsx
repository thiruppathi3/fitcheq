// The session provider on its own: restoring a session, the sign-in-as and sample-data links, sign-in, sign-out (both kinds), auth events and updateGym.
// It uses a small stand-in for the Supabase client, so it can put the session into states the sample data never reaches.
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { setClient } from '@/lib/supabase';
import { SessionProvider, useSession } from './Session';

const mockLinks = { preview: null as string | null, as: null as string | null };
const mockClearHash = jest.fn();
jest.mock('@/lib/links', () => ({ previewFromLocation: () => mockLinks.preview, sampleRequestsFromLocation: () => false, asFromLocation: () => mockLinks.as, clearHash: () => mockClearHash() }));

const USER = { id: 'u1', email: '9876543210@login.fitcheq.inraasolution.com' };
const PROFILE = { id: 'u1', gym_id: 'g1', full_name: 'Test Owner', phone: '9876543210', role: 'admin', active: true };
const GYM = { id: 'g1', name: 'Test Gym', address: null, phone: null, hours: null, schedule: null };

type Api = ReturnType<typeof useSession>;
let api: Api, authCb: ((ev: string) => void) | null, auth: Record<string, jest.Mock>;
const unsubscribe = jest.fn();

// the pieces loadMe() asks for: the session, the profile row and the gym row
function stub(o: { session?: boolean; profile?: Record<string, unknown> | null; profileError?: { message: string }; signIn?: () => unknown; userError?: { message: string; status?: number; name?: string } } = {}) {
  const { session = true, profile = PROFILE, profileError, signIn, userError } = o;
  auth = {
    getSession: jest.fn(async () => ({ data: { session: session ? { user: USER } : null } })),
    getUser: jest.fn(async () => ({ data: { user: session ? USER : null }, error: userError ?? null })),
    signOut: jest.fn(async () => ({})),
    signInWithPassword: jest.fn(async () => (signIn ? signIn() : { error: null })),
    onAuthStateChange: jest.fn((cb: (ev: string) => void) => { authCb = cb; return { data: { subscription: { unsubscribe } } }; }),
  };
  const rows: Record<string, { data: unknown; error: { message: string } | null }> = { fq_profiles: { data: profile, error: profileError ?? null }, fq_gyms: { data: GYM, error: null } };
  setClient({ auth, from: (t: string) => { const chain: Record<string, unknown> = {}; for (const m of ['select', 'eq']) chain[m] = () => chain; chain.maybeSingle = chain.single = async () => rows[t]; return chain; } });
}

function Probe() {
  const a = useSession();
  useEffect(() => { api = a; });   // the tests call the session's functions through this
  return <Text>{'status:' + a.status + (a.me ? ' · ' + a.me.gym.name : '') + (a.preview ? ' · preview ' + a.preview : '') + (a.bootError ? ' · error: ' + a.bootError : '')}</Text>;
}
const mount = () => render(<QueryClientProvider client={new QueryClient()}><SessionProvider><Probe /></SessionProvider></QueryClientProvider>);

beforeEach(() => { mockLinks.preview = null; mockLinks.as = null; authCb = null; mockClearHash.mockClear(); unsubscribe.mockClear(); });
afterEach(() => setClient(null));

test('asking for the session outside a provider is a programming error', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(render(<Probe />)).rejects.toThrow('useSession needs a SessionProvider');
  spy.mockRestore();
});

describe('opening the app', () => {
  test('a saved session with an active account opens the app with that gym', async () => {
    stub(); await mount();
    await screen.findByText('status:in · Test Gym');
    expect(api.me?.profile.full_name).toBe('Test Owner');
  });
  test('no saved session shows the sign-in screen', async () => {
    stub({ session: false }); await mount();
    await screen.findByText('status:out');
    expect(api.me).toBeNull(); expect(api.bootError).toBeNull();
  });
  const OFF = 'status:out · error: Your login has been switched off. Please contact your gym.';
  test('an account the gym has switched off is signed out and sign-in says why', async () => {
    stub({ profile: { ...PROFILE, active: false } }); await mount();
    await screen.findByText(OFF);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
  test('an account with no profile (removed) is signed out with the same message', async () => {
    stub({ profile: null }); await mount();
    await screen.findByText(OFF);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
  test('the server saying the login is banned signs out with the same message', async () => {
    stub({ userError: { message: 'User is banned', status: 403 } }); await mount();
    await screen.findByText(OFF);
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
  test('with no connection nobody is signed out: sign-in shows the error and the saved login stays', async () => {
    stub({ userError: { message: 'Failed to fetch', name: 'AuthRetryableFetchError', status: 0 } }); await mount();
    await screen.findByText('status:out · error: We can’t connect right now. Please check your internet connection and try again.');   // never "Failed to fetch"
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  test('if loading fails, sign-in shows a friendly message instead of crashing', async () => {
    stub({ profileError: { message: 'JWT expired' } }); await mount();
    await screen.findByText('status:out · error: Your session ended. Please sign in again.');
    expect(api.bootError).toBe('Your session ended. Please sign in again.');
  });
});

describe('links', () => {
  test('a "sign in as" link signs out whoever was signed in on this device, then shows sign-in', async () => {
    mockLinks.as = 'owner'; stub(); await mount();
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' }));
  });
  test('a "sign in as" link with nobody signed in just shows sign-in', async () => {
    mockLinks.as = 'owner'; stub({ session: false }); await mount();
    await screen.findByText('status:out');
    expect(auth.signOut).not.toHaveBeenCalled();
  });
  test('a sample-data link starts the preview as that role without asking Supabase', async () => {
    mockLinks.preview = 'owner'; stub(); await mount();
    await screen.findByText(/status:in · Sample Gym · preview owner/);
    expect(auth.getSession).not.toHaveBeenCalled();
  });
});

describe('signing in and out', () => {
  test('signing in sends the number as a login email, then opens the app', async () => {
    stub({ session: false }); await mount();
    await screen.findByText('status:out');
    auth.getSession.mockImplementation(async () => ({ data: { session: { user: USER } } }));
    await act(async () => { await api.signIn('9876543210', 'secret'); });
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: '9876543210@login.fitcheq.inraasolution.com', password: 'secret' });
    await screen.findByText('status:in · Test Gym');
  });
  test('a wrong password is reported and the app stays signed out', async () => {
    stub({ session: false, signIn: () => ({ error: { message: 'Invalid login credentials' } }) }); await mount();
    await screen.findByText('status:out');
    await act(async () => { await expect(api.signIn('9876543210', 'nope')).rejects.toThrow('Mobile number or password is wrong.'); });
    expect(api.status).toBe('out');
  });
  test('signing out asks Supabase to, and the "signed out" event then clears the screen', async () => {
    stub(); await mount();
    await screen.findByText('status:in · Test Gym');
    await act(async () => { await api.signOut(); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByText('status:in · Test Gym')).toBeTruthy();          // not cleared until the event arrives
    await act(async () => { authCb?.('SIGNED_OUT'); });
    await screen.findByText('status:out');
    expect(api.me).toBeNull();
  });
  test('other auth events (a refreshed token) leave the person signed in', async () => {
    stub(); await mount();
    await screen.findByText('status:in · Test Gym');
    await act(async () => { authCb?.('TOKEN_REFRESHED'); });
    expect(screen.getByText('status:in · Test Gym')).toBeTruthy();
  });
  test('leaving sample-data mode drops the stand-in client, clears the link and shows sign-in', async () => {
    mockLinks.preview = 'trainer'; stub(); await mount();
    await screen.findByText(/preview trainer/);
    await act(async () => { await api.signOut(); });
    await screen.findByText('status:out');
    expect(mockClearHash).toHaveBeenCalledTimes(1); expect(api.preview).toBeNull(); expect(api.me).toBeNull();
    expect(auth.signOut).not.toHaveBeenCalled();                              // nothing real to sign out of
  });
  test('the listener is removed when the app closes', async () => {
    stub(); const view = await mount();
    await screen.findByText('status:in · Test Gym');
    await view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('updateGym', () => {
  test('shows the owner’s saved gym details on every screen without a reload', async () => {
    stub(); await mount();
    await screen.findByText('status:in · Test Gym');
    await act(async () => { api.updateGym({ name: 'Renamed Gym' }); });
    await screen.findByText('status:in · Renamed Gym');
  });
  test('does nothing when nobody is signed in', async () => {
    stub({ session: false }); await mount();
    await screen.findByText('status:out');
    await act(async () => { api.updateGym({ name: 'Ghost' }); });
    expect(api.me).toBeNull();
  });
});
