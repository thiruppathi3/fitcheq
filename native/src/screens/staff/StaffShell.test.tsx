// The staff frame: the right menu for each role, navigation, the active item, and the wide and phone layouts (sample data, fixed clock).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { BackHandler, Dimensions, Platform, Text } from 'react-native';
import type { PreviewRole } from '@/lib/mockClient';
import { setClient } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { StaffProvider } from './StaffContext';
import { StaffShell } from './StaffShell';
import { canOpen, homeFor, menuFor, navFor, NAV_OWNER, NAV_TRAINER, OWNER_ONLY, STAFF_ROUTES, tabsFor } from './nav';

const mockNavigate = jest.fn();
let mockPath = '/staff/today';
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => mockPath }));

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const size = (width: number) => { Dimensions.set({ window: { width, height: 900, scale: 1, fontScale: 1 }, screen: { width, height: 900, scale: 1, fontScale: 1 } }); };

function Boot({ role, children }: { role: PreviewRole; children: ReactNode }) {
  const { status, startPreview } = useSession(), started = useRef(false);
  useEffect(() => { if (status === 'out' && !started.current) { started.current = true; void startPreview(role); } }, [status, startPreview, role]);
  return status === 'in' ? <>{children}</> : null;
}
const mount = async (role: PreviewRole, width = 1280) => {
  size(width);
  await render(
    <SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SessionProvider><ToastProvider><Boot role={role}><StaffProvider><StaffShell><Text>page body</Text></StaffShell></StaffProvider></Boot></ToastProvider></SessionProvider></QueryClientProvider></SafeAreaProvider>,
  );
  await screen.findByText('page body');
};
beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); mockPath = '/staff/today'; });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => size(1280));

test('the menus are the ones from the web app, and each role lands on its own first page', () => {
  expect(NAV_TRAINER.map((n) => n[1])).toEqual(['Today', 'Members', 'Client performance', 'Diets', 'Workouts', 'Gym']);
  expect(NAV_OWNER.map((n) => n[1])).toEqual(['Business', 'Members', 'Client performance', 'Trainer performance', 'Trainers', 'Fee plans', 'Gym profile', 'Facilities', 'Diets', 'Workouts']);
  expect(homeFor(false)).toBe('/staff/today'); expect(homeFor(true)).toBe('/staff/business'); expect(navFor(true)).toBe(NAV_OWNER);
});

test('on phones the bottom tabs are the pages used most, and the slide-out menu has every other item', () => {
  expect(tabsFor(false).map((n) => n[1])).toEqual(['Today', 'Members', 'Diets', 'Workouts']);
  expect(tabsFor(true).map((n) => n[1])).toEqual(['Business', 'Members', 'Performance', 'Trainers']);
  for (const isAdmin of [true, false]) expect(tabsFor(isAdmin)[0][0]).toBe(navFor(isAdmin)[0][0]);   // the landing page is the first tab
  expect(menuFor(false).map((n) => n[1])).toEqual(['Client performance', 'Gym']);
  expect(menuFor(true).map((n) => n[1])).toEqual(['Client performance', 'Fee plans', 'Gym profile', 'Facilities', 'Diets', 'Workouts']);
  // nothing is lost: every menu item is either a tab or in the menu, and every tab is a page of that role's menu
  for (const isAdmin of [false, true]) {
    const names = [...tabsFor(isAdmin), ...menuFor(isAdmin)].map((n) => n[0]).sort();
    expect(names).toEqual(navFor(isAdmin).map((n) => n[0]).sort());
  }
  expect(STAFF_ROUTES).toEqual(expect.arrayContaining(['today', 'business', 'trainer-performance', 'facilities', 'members']));
});

test('Events and Messages are switched off: in no menu, but the pages still exist so the tab bar does not pick them up', () => {
  for (const nav of [NAV_OWNER, NAV_TRAINER, menuFor(true), menuFor(false), tabsFor(true), tabsFor(false)]) expect(nav.map((n) => n[0])).not.toEqual(expect.arrayContaining(['events']));
  expect(NAV_OWNER.some((n) => n[0] === 'events' || n[0] === 'messages')).toBe(false);
  expect(menuFor(true).some((n) => n[0] === 'events' || n[0] === 'messages')).toBe(false);
  expect(STAFF_ROUTES).toEqual(expect.arrayContaining(['events', 'messages']));
});

test('FIT-123: the Gym tab is the trainer’s only (the owner has Gym profile), and its route is known so the owner’s tab bar hides it', () => {
  expect(NAV_TRAINER.some((n) => n[0] === 'gym')).toBe(true); expect(NAV_OWNER.some((n) => n[0] === 'gym')).toBe(false);
  expect(STAFF_ROUTES).toContain('gym');
});

describe('wide screens', () => {
  test('FIT-123: a trainer has a Gym item that opens their Gym tab; the owner has none', async () => {
    await mount('trainer');
    await fireEvent.press(screen.getByRole('button', { name: 'Gym' }));
    expect(mockNavigate).toHaveBeenCalledWith('/staff/gym');
  });
  test('FIT-123: the owner’s sidebar has Gym profile but no Gym tab', async () => {
    await mount('owner');
    expect(screen.queryByRole('button', { name: 'Gym' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Gym profile' })).toBeTruthy();
  });
  test('a trainer sees the gym, their name and role, and six menu items', async () => {
    await mount('trainer');
    expect(screen.getByText('Sample Gym')).toBeTruthy(); expect(screen.getByText('Priya Raman · Trainer')).toBeTruthy();
    for (const n of NAV_TRAINER) expect(screen.getByRole('button', { name: n[1] })).toBeTruthy();
    for (const hidden of ['Business', 'Trainers', 'Fee plans', 'Events']) expect(screen.queryByRole('button', { name: hidden })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Password' })).toBeNull(); expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();   // Password moved to the Gym pages
  });

  test('the owner sees all ten items', async () => {
    await mount('owner');
    expect(screen.getByText('Sample Owner · Owner')).toBeTruthy();
    for (const n of NAV_OWNER) expect(screen.getByRole('button', { name: n[1] })).toBeTruthy();
  });

  test('tapping an item opens its page, and the logo goes home', async () => {
    await mount('trainer');
    await fireEvent.press(screen.getByRole('button', { name: 'Client performance' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/staff/client-performance');
    await fireEvent.press(screen.getByRole('button', { name: 'Home' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/staff/today');
  });

  test('the owner’s logo goes to Business', async () => {
    await mount('owner');
    await fireEvent.press(screen.getByRole('button', { name: 'Home' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/staff/business');
  });

  test('the open page is highlighted, including a member’s own page under Members', async () => {
    mockPath = '/staff/members/abc';
    await mount('trainer');
    expect(screen.getByRole('button', { name: 'Members' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('button', { name: 'Today' }).props.accessibilityState.selected).toBe(false);
  });

  test('Sign out leaves the staff app', async () => {
    await mount('trainer');
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Sign out' })); });
    await waitFor(() => expect(screen.queryByText('page body')).toBeNull());
  });
});

describe('phones', () => {
  test('there is a menu button and the logo, no sidebar, and the menu is closed', async () => {
    await mount('trainer', 390);
    expect(screen.getByRole('button', { name: 'Menu' })).toBeTruthy(); expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
    expect(screen.queryByText('Priya Raman · Trainer')).toBeNull();
    for (const n of NAV_TRAINER) expect(screen.queryByRole('button', { name: n[1] })).toBeNull();
  });

  test('the trainer’s menu has Client performance, Password and Sign out, and the gym and name', async () => {
    await mount('trainer', 390);
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    expect(screen.getByText('Priya Raman · Trainer')).toBeTruthy();
    for (const n of menuFor(false)) expect(screen.getByRole('button', { name: n[1] })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Password' })).toBeNull(); expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();   // Password moved to the Gym pages
    for (const tab of tabsFor(false)) expect(screen.queryByRole('button', { name: tab[1] })).toBeNull();
  });

  test('the owner’s menu has the six pages that are not tabs', async () => {
    await mount('owner', 390);
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    for (const n of menuFor(true)) expect(screen.getByRole('button', { name: n[1] })).toBeTruthy();
    for (const tab of tabsFor(true)) expect(screen.queryByRole('button', { name: tab[1] })).toBeNull();
  });

  test('choosing a menu item opens its page', async () => {
    await mount('owner', 390);
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Fee plans' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/staff/fee-plans');
  });

  test('tapping the dimmed area closes the menu', async () => {
    await mount('trainer', 390);
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Close menu' }));
    await act(async () => { jest.advanceTimersByTime(400); });
    await waitFor(() => expect(screen.queryByText('Priya Raman · Trainer')).toBeNull());
  });

  test('the layout switches at 900 px: 900 is still the phone layout, 901 is the sidebar', async () => {
    await mount('trainer', 900);
    expect(screen.queryByText('Priya Raman · Trainer')).toBeNull();
    await act(async () => { size(901); });
    await waitFor(() => expect(screen.getByText('Priya Raman · Trainer')).toBeTruthy());
  });
});

// Android's back button. The BackHandler mock keeps the listeners in order; the one registered last answers first.
describe('Android back button', () => {
  let press: () => boolean;
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => { press = fn as () => boolean; return { remove: jest.fn() }; });
  });
  afterEach(() => jest.restoreAllMocks());

  test('on the trainer’s home page it is left alone, so the system leaves the app', async () => {
    mockPath = '/staff/today';
    await mount('trainer', 390);
    expect(press()).toBe(false); expect(mockNavigate).not.toHaveBeenCalled();
  });
  test('on the owner’s home page it is left alone too', async () => {
    mockPath = '/staff/business';
    await mount('owner', 390);
    expect(press()).toBe(false); expect(mockNavigate).not.toHaveBeenCalled();
  });
  test('on another page a trainer goes back to Today and the app stays open', async () => {
    mockPath = '/staff/diets';
    await mount('trainer', 390);
    expect(press()).toBe(true); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/today');
  });
  test('on another page the owner goes back to Business', async () => {
    mockPath = '/staff/fee-plans';
    await mount('owner', 390);
    expect(press()).toBe(true); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/business');
  });
  test('on a member’s page it goes back to the member list', async () => {
    mockPath = '/staff/members/abc';
    await mount('owner', 390);
    expect(press()).toBe(true); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/members');
  });
  test('the member list itself goes Home', async () => {
    mockPath = '/staff/members';
    await mount('trainer', 390);
    expect(press()).toBe(true); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/today');
  });
  test('with the menu open it closes the menu first, and the app stays where it is', async () => {
    mockPath = '/staff/diets';
    await mount('trainer', 390);
    await fireEvent.press(screen.getByRole('button', { name: 'Menu' }));
    await act(async () => { expect(press()).toBe(true); });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(press()).toBe(true); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/today');
  });
  test('nothing is registered on iOS or the web', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    (BackHandler.addEventListener as jest.Mock).mockClear();
    await mount('trainer', 390);
    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
  });
});

test('FIT-146: the owner-only pages are the owner pages a trainer does not have, and no trainer page is among them', () => {
  expect([...OWNER_ONLY].sort()).toEqual(['business', 'events', 'facilities', 'fee-plans', 'gym-profile', 'messages', 'trainer-performance', 'trainers']);
  for (const [name] of NAV_TRAINER) expect(OWNER_ONLY).not.toContain(name);
  for (const [name] of NAV_OWNER) expect(STAFF_ROUTES).toContain(name);
});

test('FIT-146: a person can open exactly the pages in their own menu, and nobody the switched-off ones', () => {
  expect(STAFF_ROUTES.filter((n) => canOpen(n, false)).sort()).toEqual(['client-performance', 'diets', 'gym', 'members', 'today', 'workouts']);
  expect(STAFF_ROUTES.filter((n) => canOpen(n, true)).sort()).toEqual(['business', 'client-performance', 'diets', 'facilities', 'fee-plans', 'gym-profile', 'members', 'trainer-performance', 'trainers', 'workouts']);
  expect(canOpen('today', true)).toBe(false); expect(canOpen('gym', true)).toBe(false); // the owner has no Today page and no trainer Gym
});

test('FIT-146: every route is its menu label written as a web address, and a phone tab uses the full label (only "Performance" is shorter)', () => {
  const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  for (const [name, label] of [...NAV_TRAINER, ...NAV_OWNER]) expect(name).toBe(slug(label));
  const shortTabs = [...tabsFor(false), ...tabsFor(true)].filter(([name, label]) => name !== slug(label));
  expect(shortTabs.map((t) => [t[0], t[1]])).toEqual([['trainer-performance', 'Performance']]);
});
