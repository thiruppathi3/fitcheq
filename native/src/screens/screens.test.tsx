// The sign-in and Today screens, driven the way a person would use them, on sample data (clock fixed to Sunday 6 December 2026).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { Linking } from 'react-native';
import * as links from '@/lib/links';
import { CONFIG } from '@/config';
import { setClient } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { MemberProvider } from './member/MemberContext';
import { TodayScreen } from './member/TodayScreen';
import { LoginScreen } from './LoginScreen';
import { PreviewBar } from './PreviewBar';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrap = (children: ReactNode) => (
  <SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SessionProvider><ToastProvider>{children}</ToastProvider></SessionProvider></QueryClientProvider></SafeAreaProvider>
);
beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); setClient(null); });

// the prod settings carry no sign-in shortcuts; a staging build has them, so these tests give the screen the same three
const withShortcuts = () => jest.replaceProperty(CONFIG, 'trialAccounts', [
  { as: 'owner', label: 'Owner', name: 'Prozone Owner', phone: '9000000001', password: 'pw-owner' },
  { as: 'trainer', label: 'Trainer', name: 'Priya Raman', phone: '9000000011', password: 'pw-trainer' },
  { as: 'member', label: 'Member', name: 'Arjun Mehta', phone: '9000000101', password: 'pw-member' },
]);

describe('sign-in screen', () => {
  const mount = async (signIn?: (m: unknown) => unknown) => {
    setClient({
      auth: { getSession: async () => ({ data: { session: null } }), signInWithPassword: async (a: unknown) => signIn?.(a) ?? { error: { message: 'Invalid login credentials' } }, signOut: async () => ({}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      from: () => ({}),
    });
    await render(wrap(<LoginScreen />));
  };

  test('prod shows the gym and the form, with no sample-login buttons', async () => {
    expect(CONFIG.env).toBe('prod');
    await mount();
    for (const t of ['Sign in', 'Prozone · Dindigul', 'Forgot your password? Ask your gym to reset it.']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    for (const l of ['Owner', 'Trainer', 'Member']) expect(screen.queryByRole('button', { name: l })).toBeNull();
    expect(screen.queryByText('Trying the Prozone trial? Tap to fill a login:')).toBeNull();
  });

  test('shows the gym, the form and the sample logins when the build has them (staging)', async () => {
    withShortcuts();
    await mount();
    for (const t of ['Sign in', 'Prozone · Dindigul', 'Forgot your password? Ask your gym to reset it.']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    for (const l of ['Owner', 'Trainer', 'Member']) expect(screen.getByRole('button', { name: l })).toBeTruthy();
  });

  test('asks for a 10-digit number, then for a password', async () => {
    await mount();
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '12345');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your 10-digit mobile number.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '98765 43210');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your password.')).toBeTruthy();
  });

  test('a trial button fills in the login', async () => {
    withShortcuts();
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'Trainer' }));
    expect(screen.getByLabelText('Mobile number').props.value).toBe('9000000011');
    expect(screen.getByLabelText('Password').props.value).not.toBe('');
  });

  test('a wrong password shows the friendly message and lets them try again', async () => {
    await mount();
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'nope');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('Mobile number or password is wrong.')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState.disabled).toBeFalsy();
  });
});

// FIT-148: when the sign-in service cannot be reached, or answers with an error page, the person reads a plain sentence and nothing technical
test.each([
  ['cannot be reached', { message: 'Failed to fetch https://abcdefghijklmnopqrst.supabase.co/auth/v1/token?grant_type=password', name: 'AuthRetryableFetchError' }, 'We can’t connect right now. Please check your internet connection and try again.'],
  ['answers with an error page', { message: '<!DOCTYPE html><html><head><title>abcdefghijklmnopqrst.supabase.co | 522</title></head></html>', status: 522 }, 'Something went wrong on our side. Please try again in a few minutes.'],
  ['says something unknown', { message: 'unexpected failure in module auth/v1 at 10.0.0.1:5432' }, 'Something went wrong. Please try again.'],
])('sign-in when the service %s shows a plain sentence only', async (_name, error, sentence) => {
  setClient({ auth: { getSession: async () => ({ data: { session: null } }), signInWithPassword: async () => ({ error }), signOut: async () => ({}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, from: () => ({}) });
  await render(wrap(<LoginScreen />));
  await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'whatever1');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  await waitFor(() => expect(screen.getByText(sentence)).toBeTruthy());
  expect(screen.queryByText(/supabase|https?:|<|auth\/v1|5432|fetch/i)).toBeNull();
});

describe('Today screen', () => {
  function Boot({ children }: { children: ReactNode }) {
    const { status, startPreview } = useSession(), started = useRef(false);
    useEffect(() => { if (status === 'out' && !started.current) { started.current = true; void startPreview('member'); } }, [status, startPreview]);
    return status === 'in' ? <>{children}</> : null;
  }
  const mount = async () => { await render(wrap(<Boot><MemberProvider><TodayScreen /></MemberProvider></Boot>)); await screen.findByText('Hi, Arjun'); };

  test('greets the member and shows the goal, the week and today’s meals', async () => {
    await mount();
    for (const t of ['Sunday, 6 Dec', '43% there', '5.3 kg', '7.1 kg', 'This week', '66%', '0 of 5 had', 'Breakfast', 'Egg bhurji, 1 phulka', 'No workout today. Rest, walk and sleep well.', 'Sunday bootcamp', 'Welcome to the Prozone app']) expect(screen.getAllByText(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Membership:/)).toBeNull(); // paid up for 40 more days
  });

  test('ticking a meal counts it and tells them how close they are', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('radio', { name: 'I had Breakfast' }));
    await waitFor(() => expect(screen.getByText('1 of 5 had')).toBeTruthy());
    expect(screen.getByText(/Logged\. 43% to your goal, 7\.1 kg to go/)).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'I had Breakfast' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'I had Breakfast' })); // again: a mark is never cleared
    expect(screen.getByText('1 of 5 had')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'I had Breakfast' }).props.accessibilityState.selected).toBe(true);
  });

  test('skipping a meal says so', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip Lunch' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Skip Lunch' }).props.accessibilityState.selected).toBe(true));
    expect(screen.getByText('Marked as skipped')).toBeTruthy();
  });

  test('toasts go away on their own', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip Dinner' }));
    await waitFor(() => expect(screen.getByText('Marked as skipped')).toBeTruthy());
    await act(async () => { await new Promise((r) => setTimeout(r, 2400)); });
    expect(screen.queryByText('Marked as skipped')).toBeNull();
  });
});

describe('sample-data bar', () => {
  test('says nothing is saved and opens the walkthrough on the app’s own site', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<SafeAreaProvider initialMetrics={frame}><PreviewBar /></SafeAreaProvider>);
    expect(screen.getByText('Sample data · nothing is saved')).toBeTruthy();
    await fireEvent.press(screen.getByRole('link', { name: 'Walkthrough' }));
    expect(open).toHaveBeenCalledWith('https://fitcheq.inraasolution.com/start/');
    open.mockRestore();
  });
  test('a link that cannot be opened is ignored, not a crash', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no app'));
    await render(<SafeAreaProvider initialMetrics={frame}><PreviewBar /></SafeAreaProvider>);
    await fireEvent.press(screen.getByRole('link', { name: 'Walkthrough' }));
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });
});

describe('sign-in screen: other states', () => {
  const mount = async (auth: Record<string, unknown>) => {
    setClient({ auth: { getSession: async () => ({ data: { session: null } }), signOut: async () => ({}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), ...auth }, from: () => ({}) });
    await render(wrap(<LoginScreen />));
  };
  afterEach(() => jest.restoreAllMocks());

  test('something that is not a normal error still gives a plain message', async () => {
    await mount({ signInWithPassword: async () => { throw 'boom'; } });
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'x');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByText('Something went wrong. Please try again.')).toBeTruthy());
  });
  test('while signing in the button says so and cannot be pressed again', async () => {
    let finish: (v: unknown) => void = () => undefined;
    const signIn = jest.fn(() => new Promise((ok) => { finish = ok; }));
    await mount({ signInWithPassword: signIn });
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'x');
    const pressed = fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));   // not awaited: it only finishes when sign-in does
    await waitFor(() => expect(screen.getByRole('button', { name: 'Signing in…' }).props.accessibilityState.disabled).toBe(true));
    await fireEvent.press(screen.getByRole('button', { name: 'Signing in…' }));
    expect(signIn).toHaveBeenCalledTimes(1);
    finish({ error: { message: 'Invalid login credentials' } });
    await pressed;
    await waitFor(() => expect(screen.getByText('Mobile number or password is wrong.')).toBeTruthy());
  });
  // the password is right, but loading who they are fails (the owner switched the login off, or the server is down): the button must come back so they can try again
  describe('the password is accepted but loading the profile fails', () => {
    const USER = { id: 'u1', email: '9876543210@login.fitcheq.inraasolution.com' };
    const mountAccepted = async (profile: { data: unknown; error: { message: string } | null }) => {
      const signOut = jest.fn(async () => ({}));
      let signedIn = false;   // there is a saved session only once the password has been accepted, as in real life
      const rows: Record<string, { data: unknown; error: { message: string } | null }> = { fq_profiles: profile, fq_gyms: { data: { id: 'g1', name: 'Test Gym' }, error: null } };
      setClient({
        auth: { getSession: async () => ({ data: { session: signedIn ? { user: USER } : null } }), getUser: async () => ({ data: { user: USER }, error: null }), signInWithPassword: async () => { signedIn = true; return { error: null }; }, signOut, onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
        from: (t: string) => { const chain: Record<string, unknown> = {}; for (const m of ['select', 'eq']) chain[m] = () => chain; chain.maybeSingle = chain.single = async () => rows[t]; return chain; },
      });
      await render(wrap(<LoginScreen />));
      await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9876543210');
      await fireEvent.changeText(screen.getByLabelText('Password'), 'right-password');
      await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
      return signOut;
    };

    test('a login the owner has switched off: the reason shows and the button is usable again', async () => {
      const signOut = await mountAccepted({ data: { id: 'u1', gym_id: 'g1', role: 'member', active: false }, error: null });
      await waitFor(() => expect(screen.getByText('Your login has been switched off. Please contact your gym.')).toBeTruthy());
      expect(signOut).toHaveBeenCalledTimes(1);
      const button = screen.getByRole('button', { name: 'Sign in' });   // not "Signing in…"
      expect(button.props.accessibilityState.disabled).toBe(false);
    });

    test('the server failing while loading the profile: the reason shows once and the button is usable again', async () => {
      await mountAccepted({ data: null, error: { message: 'JWT expired' } });
      await waitFor(() => expect(screen.getAllByText('Your session ended. Please sign in again.')).toHaveLength(1));
      expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState.disabled).toBe(false);
    });
  });
  test('if the saved session could not be loaded, a plain reason is shown above the button', async () => {
    await mount({ getSession: async () => { throw new Error('Network request failed'); } });
    await waitFor(() => expect(screen.getByText('We can’t connect right now. Please check your internet connection and try again.')).toBeTruthy());
    expect(screen.queryByText(/Network request failed/)).toBeNull();                 // the library's own words are never shown
  });
  test('a "sign in as" link pre-fills that trial login', async () => {
    withShortcuts();
    jest.spyOn(links, 'asFromLocation').mockReturnValue('owner');
    await mount({});
    expect(screen.getByLabelText('Mobile number').props.value).toBe('9000000001');
    expect(screen.getByLabelText('Password').props.value).not.toBe('');
  });
  test('the walkthrough and company links open in the browser; a link that fails is ignored', async () => {
    withShortcuts();
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no app'));
    await mount({});
    await fireEvent.press(screen.getByRole('link', { name: 'See the walkthrough and all logins' }));
    expect(open).toHaveBeenLastCalledWith('https://fitcheq.inraasolution.com/start/');
    await fireEvent.press(screen.getByRole('link', { name: 'Inraa Solution' }));
    expect(open).toHaveBeenLastCalledWith('https://inraasolution.com');
    expect(open).toHaveBeenCalledTimes(2);
  });
});
