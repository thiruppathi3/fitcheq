// Who gets which app after signing in: the root gate picks the app by role, the staff home sends the owner to Business and a trainer to Today,
// and the member app opens on Today. (The route components are rendered with a stand-in for expo-router that shows what they ask it to show.)
import { render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';
import { setClient } from '@/lib/supabase';
import { SessionProvider } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { Gate } from '@/screens/Gate';
import StaffHome from '@/app/(staff)/index';
import MemberLayout, { unstable_settings } from '@/app/(member)/_layout';
import { StaffProvider } from './staff/StaffContext';

const mockLinks = { preview: null as string | null };
jest.mock('@/lib/links', () => ({ previewFromLocation: () => mockLinks.preview, sampleRequestsFromLocation: () => false, asFromLocation: () => null, clearHash: () => undefined }));

jest.mock('expo-router', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text, View } = require('react-native');
  const el = React.createElement;
  const Stack = Object.assign(
    function Stack({ children }: { children?: ReactNode }) { return el(View, null, children); },
    {
      Protected: function Protected({ guard, children }: { guard: boolean; children?: ReactNode }) { return guard ? el(React.Fragment, null, children) : null; },
      Screen: function StackScreen({ name }: { name: string }) { return el(Text, null, 'screen:' + name); },
    },
  );
  const Tabs = Object.assign(
    function Tabs({ children }: { children?: ReactNode }) { return el(View, null, children); },
    { Screen: function TabsScreen({ name }: { name: string }) { return el(Text, null, 'tab:' + name); } },
  );
  function Redirect({ href }: { href: string }) { return el(Text, null, 'redirect:' + href); }
  return { Stack, Tabs, Redirect, useSegments: () => [], useRouter: () => ({ navigate: jest.fn() }), usePathname: () => '/today' };
});

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const app = (children: ReactNode) => render(
  <SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SessionProvider><ToastProvider>{children}</ToastProvider></SessionProvider></QueryClientProvider></SafeAreaProvider>,
);
const signedOut = () => setClient({ auth: { getSession: async () => ({ data: { session: null } }), signOut: async () => ({}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } } as never);

beforeEach(() => { jest.useFakeTimers(FAKE); mockLinks.preview = null; });
afterEach(() => { jest.useRealTimers(); setClient(null); });

describe('the root gate picks the app by role', () => {
  test('nobody signed in: only the sign-in screen', async () => {
    signedOut();
    await app(<Gate />);
    await screen.findByText('screen:login');
    expect(screen.queryByText('screen:(staff)')).toBeNull();
    expect(screen.queryByText('screen:(member)')).toBeNull();
    expect(screen.queryByText('screen:delete-account')).toBeNull();
  });
  // FIT-123: members and trainers also get the one delete-account page; the owner does not
  test.each([['owner', '(staff)', false], ['trainer', '(staff)', true], ['member', '(member)', true]])('a signed-in %s gets the %s app (delete-account page: %s) and nothing else', async (role, shown, deletePage) => {
    mockLinks.preview = role;
    await app(<Gate />);
    await screen.findByText('screen:' + shown);
    for (const other of ['login', '(staff)', '(member)'].filter((x) => x !== shown)) expect(screen.queryByText('screen:' + other)).toBeNull();
    expect(screen.queryByText('screen:delete-account') !== null).toBe(deletePage);
  });
});

describe('the staff home sends each role to its first page', () => {
  test.each([['owner', '/overview'], ['trainer', '/daily']])('a %s goes to %s', async (role, href) => {
    mockLinks.preview = role;
    await app(<StaffProvider><StaffHome /></StaffProvider>);
    await screen.findByText('redirect:' + href);
  });
});

describe('the member app', () => {
  test('opens on Today, with the five tabs in order', async () => {
    mockLinks.preview = 'member';
    expect(unstable_settings.initialRouteName).toBe('today');
    await app(<MemberLayout />);
    await waitFor(() => expect(screen.getByText('tab:today')).toBeTruthy());
    const tabs = screen.getAllByText(/^tab:/).map((n) => n.props.children);
    expect(tabs).toEqual(['tab:today', 'tab:diet', 'tab:workouts', 'tab:progress', 'tab:gym']);
  });
});
