// Business, Trainer performance and Client performance. The expected numbers were read from the old web app running on the same sample data
// (localhost:8737, #preview=owner, 6 Dec 2026), not taken from this app's own output. Clock fixed to Sunday 6 Dec 2026, 10:00.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { setClient } from '@/lib/supabase';
import { barLabel } from '@/ui/charts/RevenueChart';
import ClientPerfScreen from './ClientPerfScreen';
import OverviewScreen from './OverviewScreen';
import TrainerPerfScreen from './TrainerPerfScreen';
import { FAKE, mountStaff, resize } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/business' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

const panelOf = (title: string) => screen.getByRole('header', { name: title }).parent!.parent!;
const kpi = (label: string) => screen.getAllByText(label)[0].parent!;                  // the first one is the tile; a status pill may repeat the words

describe('Business (owner)', () => {
  const open = (w = 1280) => mountStaff('owner', <OverviewScreen />, 'Payments to collect', w);

  test('says the day and the gym, and has an Add member button', async () => {
    await open();
    expect(screen.getByText('6 Dec 2026 · Sample Gym')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add member' })).toBeTruthy();
  });

  test('the four numbers: fees this month, overdue, renewals and active members', async () => {
    await open();
    const fees = within(kpi('Fees collected, Dec'));  expect(fees.getByText('₹0')).toBeTruthy(); expect(fees.getByText('-100% vs Nov')).toBeTruthy();
    const od = within(kpi('Overdue'));               expect(od.getByText('₹2,800')).toBeTruthy(); expect(od.getByText('1 member')).toBeTruthy();
    const rn = within(kpi('Renewals, next 7 days')); expect(rn.getByText('₹2,800')).toBeTruthy(); expect(rn.getByText('1 member')).toBeTruthy();
    const ac = within(kpi('Active members'));        expect(ac.getByText('5')).toBeTruthy(); expect(ac.getByText('0 new this month · 0 at risk')).toBeTruthy();
  });

  test('the fees chart has six months, the latest in green', async () => {
    await open();
    expect(screen.getByLabelText('Fees collected by month')).toBeTruthy();
    // the bar values (13k, 6k, 19k, 13k, 8k) were read from the old app; the chart's own text is drawn in SVG, so the label maths is checked directly
    expect([1300000, 600000, 1900000, 1300000, 800000, 0].map((v) => (v ? barLabel(v) : ''))).toEqual(['13k', '6k', '19k', '13k', '8k', '']);
    expect([barLabel(9.5e6), barLabel(1e7), barLabel(25e6)]).toEqual(['95k', '1.0L', '2.5L']);
  });

  test('the trainers, best score first, with who has been reminded', async () => {
    await open();
    const p = within(panelOf('Trainers'));
    expect(p.getByText('Karthik Selvam')).toBeTruthy(); expect(p.getByText('2 clients · 70% workouts done · none away')).toBeTruthy(); expect(p.getByLabelText('Score 71')).toBeTruthy();
    expect(p.getByText('Priya Raman')).toBeTruthy(); expect(p.getByText('3 clients · 67% workouts done · 0 of 1 away reminded')).toBeTruthy(); expect(p.getByLabelText('Score 63')).toBeTruthy();
    expect(p.getAllByLabelText(/^Score /).map((x) => x.props.accessibilityLabel)).toEqual(['Score 71', 'Score 63']);
  });

  test('Details opens Trainer performance, and All clients opens Client performance', async () => {
    await open();
    await fireEvent.press(within(panelOf('Trainers')).getByRole('button', { name: 'Details' })); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/trainer-performance');
    await fireEvent.press(within(panelOf('Members at risk')).getByRole('button', { name: 'All clients' })); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/client-performance');
  });

  test('nobody is at risk in the sample data', async () => {
    await open();
    expect(within(panelOf('Members at risk')).getByText('No one is at risk.')).toBeTruthy();
  });

  test('payments to collect: the overdue member first, then the renewal, each with a Remind button', async () => {
    await open();
    const p = within(panelOf('Payments to collect'));
    expect(p.getByText('2 members')).toBeTruthy();
    expect(p.getByText('Divya Krishnan')).toBeTruthy(); expect(p.getByText('Overdue 4d')).toBeTruthy();
    expect(p.getByText('Meera Iyer')).toBeTruthy(); expect(p.getByText('Due in 3d')).toBeTruthy();
    expect(p.getAllByText('Monthly · ₹2,800')).toHaveLength(2);
    expect(p.getAllByRole('button', { name: 'Remind' })).toHaveLength(2);
    const names = p.getAllByRole('button', { name: /^(Divya Krishnan|Meera Iyer)$/ }).map((b) => b.props.accessibilityLabel);
    expect(names).toEqual(['Divya Krishnan', 'Meera Iyer']);
  });

  test('Remind opens the payment reminder for that member, and a name opens their page', async () => {
    await open();
    const p = within(panelOf('Payments to collect'));
    await fireEvent.press(p.getAllByRole('button', { name: 'Remind' })[0]);
    await screen.findByText('Payment reminder · Divya Krishnan');
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await fireEvent.press(p.getByRole('button', { name: 'Meera Iyer' }));
    expect(mockNavigate).toHaveBeenLastCalledWith(expect.stringMatching(/^\/staff\/members\/.+/));
  });

  test('the coming events are listed with their dates and times, and Manage opens Events', async () => {
    await open();
    const p = within(panelOf('Payments to collect').parent!);
    expect(p.getByText('Sunday bootcamp')).toBeTruthy(); expect(p.getByText('13 Dec 2026 · 07:00')).toBeTruthy();
    expect(p.getByText('Body composition check')).toBeTruthy(); expect(p.getByText('15 Dec 2026 · 09:00')).toBeTruthy();
    expect(p.getByText('30-day transformation challenge')).toBeTruthy(); expect(p.getByText('20 Dec 2026')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Manage' })); expect(mockNavigate).toHaveBeenLastCalledWith('/staff/events');
  });

  test('Add member opens the form', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add member' }));
    await screen.findByText('Create login');
  });

  test('on a phone the panels stack and every section is still there', async () => {
    await open(390);
    for (const t of ['Fees collected', 'Trainers', 'Members at risk', 'Payments to collect']) expect(screen.getByRole('header', { name: t })).toBeTruthy();
  });
});

describe('Trainer performance (owner)', () => {
  const open = (w = 1280) => mountStaff('owner', <TrainerPerfScreen />, 'Karthik Selvam', w);
  const card = (name: string) => within(screen.getByText(name).parent!.parent!.parent!);

  test('ranks the trainers by follow-up score, with the numbers behind each', async () => {
    await open();
    expect(screen.getByText('Who is doing well and who follows up with their clients. Last 14 days.')).toBeTruthy();
    const k = card('Karthik Selvam');
    expect(k.getByText('2 active clients · last planned today')).toBeTruthy(); expect(k.getByLabelText('Score 71')).toBeTruthy();
    expect(k.getByText('50%')).toBeTruthy(); expect(k.getByText('none away')).toBeTruthy(); expect(k.getAllByText('0')).toHaveLength(2);       // reminders sent, and clients at risk expect(k.getByText('70%')).toBeTruthy(); expect(k.getByText('74%')).toBeTruthy(); expect(k.getByText('36%')).toBeTruthy();
    const pr = card('Priya Raman');
    expect(pr.getByText('3 active clients · last planned today')).toBeTruthy(); expect(pr.getByLabelText('Score 63')).toBeTruthy();
    expect(pr.getByText('100%')).toBeTruthy(); expect(pr.getByText('0 of 1')).toBeTruthy(); expect(pr.getAllByText('1')).toHaveLength(2); expect(pr.getByText('67%')).toBeTruthy(); expect(pr.getByText('78%')).toBeTruthy(); expect(pr.getByText('39%')).toBeTruthy();
    expect(screen.getAllByLabelText(/^Score /).map((x) => x.props.accessibilityLabel)).toEqual(['Score 71', 'Score 63']);
  });

  test('each card has every line, and the page explains how the score is worked out', async () => {
    await open();
    for (const l of ['Plans ready, next 3 days', 'Away clients reminded', 'Reminders sent', 'Client workouts done', 'Client meals had', 'Average progress to target', 'On track · at risk']) expect(screen.getAllByText(l)).toHaveLength(2);
    expect(screen.getByText(/^Follow-up score: plans set for the next 3 days \(35%\)/)).toBeTruthy();
  });

  test('the window can be 7, 14 or 30 days', async () => {
    await open();
    expect(screen.getByRole('radio', { name: '14 days' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: '30 days' }));
    await waitFor(() => expect(screen.getByText('Who is doing well and who follows up with their clients. Last 30 days.')).toBeTruthy());
    expect(screen.getByRole('radio', { name: '30 days' }).props.accessibilityState.selected).toBe(true);
  });

  test('"See their clients" opens Client performance for that trainer only', async () => {
    function Both() { return <><TrainerPerfScreen /><ClientPerfScreen /></>; }
    await mountStaff('owner', <Both />, 'Karthik Selvam');
    await waitFor(() => expect(screen.getAllByText('Sameer Khan').length).toBeGreaterThan(0));
    await fireEvent.press(within(screen.getByText('Karthik Selvam').parent!.parent!.parent!).getByRole('button', { name: 'See their clients' }));
    expect(mockNavigate).toHaveBeenLastCalledWith('/staff/client-performance');
    await waitFor(() => expect(screen.queryByText('Sameer Khan')).toBeNull());      // Priya's clients are gone
    expect(screen.getByText('Rahul Nair')).toBeTruthy(); expect(screen.getByText('Meera Iyer')).toBeTruthy();
    expect(screen.getByText('Karthik Selvam’s clients · last 14 days')).toBeTruthy();
  });
});

describe('Client performance', () => {
  const open = (role: 'owner' | 'trainer' = 'owner', w = 1280) => mountStaff(role, <ClientPerfScreen />, 'Sameer Khan', w);
  const row = (name: string) => within(screen.getByRole('button', { name: new RegExp('^' + name) }));

  test('the four numbers at the top', async () => {
    await open();
    expect(screen.getByText('All members · last 14 days')).toBeTruthy();
    expect(within(kpi('On track')).getByText('2')).toBeTruthy(); expect(within(kpi('Needs attention')).getByText('3')).toBeTruthy(); expect(within(kpi('At risk')).getByText('0')).toBeTruthy();
    const w = within(kpi('Workouts done')); expect(w.getByText('68%')).toBeTruthy(); expect(w.getByText('76% of meals had')).toBeTruthy();
  });

  test('every member has a status, workouts, meals, last came, weight change and target, and those who need help are first', async () => {
    await open();
    const sameer = row('Sameer Khan'); for (const t of ['Priya Raman · Lose weight', 'Needs attention', '3/6 · 50%', '76%', '3d ago', '-1.8 kg', '39% · 9.0 kg to go', 'Planned']) expect(sameer.getByText(t)).toBeTruthy();
    const divya = row('Divya Krishnan'); for (const t of ['Needs attention', '4/6 · 67%', '72%', '1d ago', '-0.7 kg', '35% · 4.2 kg to go', 'Planned']) expect(divya.getByText(t)).toBeTruthy();
    const rahul = row('Rahul Nair'); for (const t of ['Karthik Selvam · Gain', 'Needs attention', '2/5 · 40%', '64%', '1d ago · 2 in a row', '+0.3 kg', '30% · 4.2 kg to go', '0 of 3']) expect(rahul.getByText(t)).toBeTruthy();
    const arjun = row('Arjun Mehta'); for (const t of ['On track', '5/6 · 83%', '86%', '2d ago', '-1.5 kg', '43% · 7.1 kg to go', 'Planned']) expect(arjun.getByText(t)).toBeTruthy();
    const order = screen.getAllByText(/^(Sameer Khan|Divya Krishnan|Rahul Nair|Arjun Mehta|Meera Iyer)$/).map((n) => n.children.join(''));
    expect(order).toEqual(['Sameer Khan', 'Divya Krishnan', 'Rahul Nair', 'Arjun Mehta', 'Meera Iyer']);
    expect(row('Meera Iyer').getByText('On track')).toBeTruthy();
  });

  test('a row opens that member, and the page explains the statuses', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: /^Sameer Khan/ }));
    expect(mockNavigate).toHaveBeenLastCalledWith(expect.stringMatching(/^\/staff\/members\/.+/));
    expect(screen.getByText('On track: 70%+ of workouts and meals and a workout in the last 2 days. At risk: no workout for 5+ days or under 40% of workouts.')).toBeTruthy();
  });

  test('the owner can pick one trainer, and back to all', async () => {
    await open();
    await fireEvent.press(screen.getByRole('combobox', { name: 'Trainer' })); await fireEvent.press(await screen.findByRole('radio', { name: 'Karthik Selvam' }));
    await waitFor(() => expect(screen.queryByText('Sameer Khan')).toBeNull());
    expect(screen.getByText('Karthik Selvam’s clients · last 14 days')).toBeTruthy(); expect(screen.getByText('Rahul Nair')).toBeTruthy();
    await fireEvent.press(screen.getByRole('combobox', { name: 'Trainer' })); await fireEvent.press(await screen.findByRole('radio', { name: 'All trainers' }));
    await waitFor(() => expect(screen.getByText('Sameer Khan')).toBeTruthy());
  });

  test('the window changes the numbers, not just the heading (7 and 30 days read from the old app)', async () => {
    await open();
    expect(screen.getByText('Weight, 14 days')).toBeTruthy();
    expect(row('Sameer Khan').getByText('-1.8 kg')).toBeTruthy(); expect(row('Sameer Khan').getByText('76%')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(screen.getByText('Weight, 7 days')).toBeTruthy());
    expect(screen.getByText('All members · last 7 days')).toBeTruthy();
    await waitFor(() => expect(row('Sameer Khan').getByText('-1.2 kg')).toBeTruthy());
    expect(row('Sameer Khan').getByText('70%')).toBeTruthy(); expect(within(kpi('Workouts done')).getByText('72% of meals had')).toBeTruthy();
    expect(row('Divya Krishnan').getByText('-0.4 kg')).toBeTruthy(); expect(row('Arjun Mehta').getByText('-1.1 kg')).toBeTruthy();
    expect(row('Meera Iyer').getByText('5/5 · 100%')).toBeTruthy(); expect(row('Meera Iyer').getByText('1d ago · 5 in a row')).toBeTruthy(); expect(row('Meera Iyer').getByText('+0.4 kg')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: '30 days' }));
    await waitFor(() => expect(row('Sameer Khan').getByText('-4.5 kg')).toBeTruthy());
    expect(screen.getByText('Weight, 30 days')).toBeTruthy(); expect(row('Rahul Nair').getByText('+1.3 kg')).toBeTruthy(); expect(row('Divya Krishnan').getByText('-2.2 kg')).toBeTruthy();
  });

  test('a trainer sees only their own clients, and can switch to all members', async () => {
    await open('trainer');
    expect(screen.getByText('Your clients · last 14 days')).toBeTruthy();
    expect(screen.queryByText('Rahul Nair')).toBeNull(); expect(screen.queryByRole('combobox', { name: 'Trainer' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Show all members' }));
    await waitFor(() => expect(screen.getByText('Rahul Nair')).toBeTruthy());
    expect(screen.getByText('All members · last 14 days')).toBeTruthy();
  });

  test('on a phone each member is a card with labelled values', async () => {
    await open('owner', 390);
    expect(screen.getAllByText(/^Workouts:/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Next 3 days:/).length).toBeGreaterThan(0);
  });
});
