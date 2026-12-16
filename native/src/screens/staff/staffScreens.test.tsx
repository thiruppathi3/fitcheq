// Staff Today, the "we missed you" reminder and Members, ported from the old trainer and owner click-through checks
// (tests/preview-e2e.js: "today", "missed-you reminder", "members"), on sample data with the clock fixed to Sunday 6 Dec 2026, 10:00.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { setClient } from '@/lib/supabase';
import MembersScreen from './MembersScreen';
import TodayScreen from './TodayScreen';
import { FAKE, mountStaff, resize } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/today' }));

const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); openURL.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

const panelOf = (title: string) => screen.getByRole('header', { name: title }).parent!.parent!;
const text = (el: unknown) => JSON.stringify((el as { toJSON?: () => unknown }).toJSON?.() ?? el);

describe('Today (trainer)', () => {
  test('starts with the day, the client count and the four numbers', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    expect(screen.getByText('6 Dec 2026 · your 3 clients')).toBeTruthy();
    for (const k of ['Clients', 'Worked out today', 'No workout 3+ days', 'Plans ready, next 3 days']) expect(screen.getByText(k)).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();   // every client has meals planned for the next 3 days
  });

  test('attendance shows only this trainer’s clients, the longest away first', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    const names = ['Sameer Khan', 'Arjun Mehta', 'Divya Krishnan'];
    for (const n of names) expect(screen.getByText(n)).toBeTruthy();
    expect(screen.queryByText('Rahul', { exact: false })).toBeNull();
    const dump = text(screen.toJSON());
    expect(dump.indexOf('Sameer Khan')).toBeLessThan(dump.indexOf('Arjun Mehta'));
    expect(dump.indexOf('Arjun Mehta')).toBeLessThan(dump.indexOf('Divya Krishnan'));
    expect(screen.getByText('3 days ago')).toBeTruthy(); expect(screen.getByText('2 days ago')).toBeTruthy(); expect(screen.getByText('Yesterday')).toBeTruthy();
    expect(screen.getByText(/ · 3 of 6 workouts · 76% meals had · 14 days$/)).toBeTruthy();
    expect(screen.getByText(/ · 5 of 6 workouts · 86% meals had · 14 days · reminded 5 Dec$/)).toBeTruthy();
  });

  test('a trainer sees their own follow-up score and what it is made of', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Your follow-up score, 14 days');
    expect(screen.getByLabelText('Score 63')).toBeTruthy();
    for (const l of ['away clients reminded', 'client workouts done', 'client meals had', 'on track · at risk']) expect(screen.getByText(l)).toBeTruthy();
    for (const v of ['0/1', '67%', '78%', '1 · 0']) expect(screen.getByText(v)).toBeTruthy();
    expect(screen.getByText(/Follow-up score: plans set for the next 3 days \(35%\)/)).toBeTruthy();
  });

  test('"See each client" opens Client performance', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Your follow-up score, 14 days');
    await fireEvent.press(screen.getByText('See each client'));
    expect(mockNavigate).toHaveBeenCalledWith('/staff/client-performance');
  });

  test('"Show all members" adds everyone, and Plans missing then lists Rahul, who has no meals for the next 3 days', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    expect(screen.getByText('Every client has meals for the next 3 days.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Show all members' }));
    await waitFor(() => expect(screen.getAllByText('Rahul', { exact: false }).length).toBeGreaterThan(0));
    expect(screen.getByText('6 Dec 2026 · all members')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show my clients' })).toBeTruthy();
    expect(text(panelOf('Plans missing'))).toContain('Rahul');
    expect(screen.getByText(/^No meals for /)).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Plan' })[0]);
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/staff\/members\/.+\?day=\d{4}-\d{2}-\d{2}$/));
  });

  test('tapping a client’s name opens their page', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    await fireEvent.press(screen.getByRole('button', { name: 'Arjun Mehta' }));
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/staff\/members\/.+/));
  });
});

describe('Today (owner)', () => {
  test('the owner sees every member and no personal follow-up score', async () => {
    await mountStaff('owner', <TodayScreen />, 'Recent workouts');
    expect(screen.getByText('6 Dec 2026 · all members')).toBeTruthy();
    expect(screen.queryByText('Your follow-up score, 14 days')).toBeNull();
    expect(screen.getAllByText('Rahul', { exact: false }).length).toBeGreaterThan(0);
  });
});

describe('Today on a phone', () => {
  test('the same content is there, and the Remind button still works', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts', 390);
    expect(screen.getByText('Sameer Khan')).toBeTruthy(); expect(screen.getAllByRole('button', { name: 'Remind' })).toHaveLength(2);
  });
});

describe('the "we missed you" reminder', () => {
  test('only members who have been away 2+ days have a Remind button', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    expect(screen.getAllByRole('button', { name: 'Remind' })).toHaveLength(2);   // Sameer (3 days) and Arjun (2 days), not Divya (came yesterday)
  });

  test('opens a ready-made message for that member; editing it changes what WhatsApp gets', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Remind' })[0]);
    await screen.findByText('Remind Sameer Khan');
    expect(screen.getByText('Opens WhatsApp with this message. It is also saved in their app.')).toBeTruthy();
    const box = screen.getByLabelText('Message');
    expect(box.props.value).toMatch(/^Hi Sameer, we missed you at Sample Gym for the last 3 days\. Your workout and meals for today are ready in the app\. See you at the gym! – /);
    await fireEvent.changeText(box, 'Hi, see you tomorrow at 6!');
    await fireEvent.press(screen.getByRole('button', { name: 'Send on WhatsApp' }));
    expect(openURL).toHaveBeenCalledTimes(1);
    const url = String(openURL.mock.calls[0][0]);
    expect(url.startsWith('https://wa.me/91')).toBe(true);
    expect(decodeURIComponent(url)).toContain('see you tomorrow at 6');
    await waitFor(() => expect(screen.getByText('Reminder sent to Sameer')).toBeTruthy());
    expect(screen.queryByText('Remind Sameer Khan')).toBeNull();      // the sheet closes
  });

  test('the first message mentions we missed them and carries the trainer’s name', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Remind' })[0]);
    await screen.findByText('Remind Sameer Khan');
    await fireEvent.press(screen.getByRole('button', { name: 'Send on WhatsApp' }));
    expect(decodeURIComponent(String(openURL.mock.calls[0][0]))).toContain('we missed you');
  });

  test('"Send in app only" saves it without opening WhatsApp, and the list then says they were reminded', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    expect(screen.queryByText(/3 of 6 workouts · 76% meals had · 14 days · reminded 6 Dec$/)).toBeNull();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Remind' })[0]);
    await screen.findByText('Remind Sameer Khan');
    await fireEvent.press(screen.getByRole('button', { name: 'Send in app only' }));
    await waitFor(() => expect(screen.getByText('Reminder sent in the app')).toBeTruthy());
    expect(openURL).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/3 of 6 workouts · 76% meals had · 14 days · reminded 6 Dec$/)).toBeTruthy());
  });

  test('closing the sheet sends nothing', async () => {
    await mountStaff('trainer', <TodayScreen />, 'Recent workouts');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Remind' })[0]);
    await screen.findByText('Remind Sameer Khan');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByText('Remind Sameer Khan')).toBeNull());
    expect(openURL).not.toHaveBeenCalled();
  });
});

describe('Members', () => {
  test('a trainer sees their 3 clients with the web app’s columns', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    expect(screen.getByText('3 members assigned to you')).toBeTruthy();
    for (const h of ['Member', 'Last workout', '14 days', 'Weight now / ideal / target']) expect(screen.getByText(h)).toBeTruthy();
    expect(screen.queryByText('Membership')).toBeNull();           // fees are the owner’s column
    for (const n of ['Sameer Khan', 'Arjun Mehta', 'Divya Krishnan']) expect(screen.getByText(n)).toBeTruthy();
    expect(screen.getAllByText(/· Priya Raman · /)).toHaveLength(3);
  });

  test('FIT-132: each member has a call link and a WhatsApp icon', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    expect(screen.getAllByRole('link', { name: /^Call \+91/ })).toHaveLength(3);
    expect(screen.getAllByRole('link', { name: 'WhatsApp' })).toHaveLength(3);
  });

  test('"Show all members" lists the whole gym', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    await fireEvent.press(screen.getByRole('button', { name: 'Show all members' }));
    await screen.findByText('5 members in the gym');
    expect(screen.getByText('Rahul', { exact: false })).toBeTruthy();
  });

  test('search narrows by name or phone, and an empty result keeps the headings', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    const box = screen.getByLabelText('Search members');
    await fireEvent.changeText(box, 'sam');
    expect(screen.getByText('Sameer Khan')).toBeTruthy(); expect(screen.queryByText('Arjun Mehta')).toBeNull();
    await fireEvent.changeText(box, 'nobody-here');
    expect(screen.queryByText('Sameer Khan')).toBeNull(); expect(screen.getByText('Member')).toBeTruthy();
    expect(screen.queryByText('No members yet.')).toBeNull();
    await fireEvent.changeText(box, '');
    expect(screen.getByText('Arjun Mehta')).toBeTruthy();
  });

  test('tapping a member opens their page', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    await fireEvent.press(screen.getByText('Arjun Mehta'));
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/staff\/members\/.+/));
  });

  test('the owner sees every member, with each one’s membership', async () => {
    await mountStaff('owner', <MembersScreen />, '5 members');
    expect(screen.getByText('5 members')).toBeTruthy();
    expect(screen.getByText('Membership')).toBeTruthy();
    expect(screen.getByText('Overdue 4d')).toBeTruthy(); expect(screen.getByText('Due in 3d')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show all members' })).toBeNull();
  });

  test('on a phone each member is a card, with the labels in front of the values', async () => {
    await mountStaff('owner', <MembersScreen />, '5 members', 390);
    expect(screen.getAllByText('Last: ').length).toBe(5);
    expect(screen.getAllByText('Fees: ').length).toBe(5);
    expect(screen.getAllByText('Weight: ').length).toBe(5);
    expect(screen.queryByText('Membership')).toBeNull();            // no header row on phones
  });
});
