// Trainers and Fee plans (owner). The expected text was read from the old web app running on the same sample data
// (localhost:8737, #preview=owner, Trainers and Fee plans pages), not taken from this app's own output. Clock fixed to Sunday 6 Dec 2026 10:00.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { setClient } from '@/lib/supabase';
import FeesScreen from './FeesScreen';
import TrainersScreen from './TrainersScreen';
import { FAKE, mountStaff, resize } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/trainers' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);
const toastShows = (msg: string) => waitFor(() => expect(screen.getByText(msg)).toBeTruthy());
const card = (name: string) => screen.getByText(name).parent!.parent!.parent!;   // name → its column → the name row → the card

describe('Trainers', () => {
  const open = (w = 1280) => mountStaff('owner', <TrainersScreen />, '2 trainers', w);

  test('one card per trainer with the details the old page shows', async () => {
    await open();
    const k = within(card('Karthik Selvam'));
    for (const t of ['Strength and muscle gain', '+91 90000 00012', '6 yrs', 'NSCA-CPT', '7–11 am, 6–9 pm']) expect(k.getByText(t)).toBeTruthy();
    expect(within(k.getByText('Clients').parent!).getByText('2')).toBeTruthy();
    const p = within(card('Priya Raman'));
    for (const t of ['Fat loss and nutrition', '+91 90000 00011', '8 yrs', 'ACE CPT, Precision Nutrition L1', '6–10 am, 5–8 pm']) expect(p.getByText(t)).toBeTruthy();
    expect(within(p.getByText('Clients').parent!).getByText('3')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Reset password' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(2);
  });

  test('the cards stack on a phone', async () => {
    await open(390);
    expect(screen.getByText('Karthik Selvam')).toBeTruthy(); expect(screen.getByText('Priya Raman')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add trainer' })).toBeTruthy();
  });

  test('Edit opens the trainer’s own details and saves changes to the card', async () => {
    await open();
    await fireEvent.press(within(card('Priya Raman')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit Priya Raman');
    expect(screen.getByLabelText('Full name').props.value).toBe('Priya Raman');
    expect(screen.getByLabelText('Mobile number (login)').props.value).toBe('9000000011');
    expect(screen.getByLabelText('Experience (years)').props.value).toBe('8');
    expect(screen.queryByLabelText('Temporary password')).toBeNull();
    await type('Speciality', 'Yoga and mobility'); await type('Experience (years)', '9'); await type('Floor hours', '5–9 am');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Saved');
    await waitFor(() => expect(within(card('Priya Raman')).getByText('Yoga and mobility')).toBeTruthy());
    const p = within(card('Priya Raman'));
    expect(p.getByText('9 yrs')).toBeTruthy(); expect(p.getByText('5–9 am')).toBeTruthy();
  });

  test('changing the name or number also updates the login', async () => {
    await open();
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit Karthik Selvam');
    await type('Full name', 'Karthik S'); await type('Mobile number (login)', '9000000099');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Saved');
    await waitFor(() => expect(screen.getByText('Karthik S')).toBeTruthy());
    expect(screen.getByText('+91 90000 00099')).toBeTruthy();
  });

  test('Add trainer checks the name, the number, the password and the experience first', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add trainer' }));
    await screen.findByText('Create login');
    expect(screen.getByLabelText('Temporary password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
    const create = () => fireEvent.press(screen.getByRole('button', { name: 'Create login' }));
    await create(); await toastShows('Enter the name');
    await type('Full name', 'Lakshmi Test'); await type('Mobile number (login)', '12345');
    await create(); await toastShows('Enter a 10-digit mobile number');
    await type('Mobile number (login)', '9876500088'); await type('Temporary password', 'abc');
    await create(); await toastShows('Use at least 8 characters');
    await type('Temporary password', 'Fit-good-pass'); await type('Experience (years)', '75');
    await create(); await toastShows('Experience looks wrong');
    expect(screen.queryByText('Login created')).toBeNull();
    expect(screen.getByText('2 trainers')).toBeTruthy();
  });

  test('Add trainer creates the login, shows the message to send and lists the new trainer', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add trainer' }));
    await screen.findByText('Create login');
    await type('Full name', 'Lakshmi Test'); await type('Mobile number (login)', '9876500088'); await type('Speciality', 'Boxing');
    const pass = screen.getByLabelText('Temporary password').props.value as string;
    await fireEvent.press(screen.getByRole('button', { name: 'Create login' }));
    await screen.findByText('Login created');
    expect(screen.getByText('Hi Lakshmi, your Fitcheq app login for Sample Gym is ready.\nOpen: https://fitcheq.inraasolution.com\nMobile: 9876500088\nPassword: ' + pass + '\nPlease change the password after signing in.')).toBeTruthy();
    await waitFor(() => expect(screen.getByText('3 trainers')).toBeTruthy());
    const t = within(card('Lakshmi Test'));
    expect(t.getByText('Boxing')).toBeTruthy(); expect(within(t.getByText('Clients').parent!).getByText('0')).toBeTruthy();
  });

  test('Reset password refuses a short password, then gives the login message for that trainer', async () => {
    await open();
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Reset password' }));
    await screen.findByText('Reset password for Karthik Selvam');
    expect(screen.getByLabelText('New password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(screen.getByText(/Not saved yet\. Karthik Selvam’s password changes only when you tap Set password/)).toBeTruthy();
    await type('New password', 'abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Set password' }));
    await toastShows('Use at least 8 characters');
    await type('New password', 'Fit-new-pass1');
    await fireEvent.press(screen.getByRole('button', { name: 'Set password' }));
    await screen.findByText('Login created');
    expect(screen.getByText('Hi Karthik, your Fitcheq app login for Sample Gym is ready.\nOpen: https://fitcheq.inraasolution.com\nMobile: 9000000012\nPassword: Fit-new-pass1\nPlease change the password after signing in.')).toBeTruthy();
    expect(screen.queryByText('Reset password for Karthik Selvam')).toBeNull();
  });

  test('Switch off login keeps the trainer and their history but marks the login off, and Switch on brings it back', async () => {
    await open();
    expect(screen.getAllByRole('button', { name: 'Switch off login' })).toHaveLength(2);
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Switch off login' }));
    await toastShows('Login switched off');
    await waitFor(() => expect(screen.getByText('Strength and muscle gain · login off')).toBeTruthy());
    expect(screen.getByText('2 trainers')).toBeTruthy();                       // still listed: switching off is not removing
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Switch on login' }));
    await toastShows('Login switched on');
    await waitFor(() => expect(screen.queryByText('Strength and muscle gain · login off')).toBeNull());
  });

  test('Generate another gives a fresh temporary password in the reset and add sheets', async () => {
    await open();
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Reset password' }));
    await screen.findByText('Reset password for Karthik Selvam');
    await type('New password', 'typed-by-hand');
    await fireEvent.press(screen.getByRole('button', { name: 'Generate another' }));
    expect(screen.getByLabelText('New password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByText('Reset password for Karthik Selvam')).toBeNull());
    await fireEvent.press(screen.getByRole('button', { name: 'Add trainer' }));
    expect(await screen.findByText('Give this to the trainer. They can change it in the app.')).toBeTruthy();
    await type('Temporary password', 'typed-by-hand');
    await fireEvent.press(screen.getByRole('button', { name: 'Generate another' }));
    expect(screen.getByLabelText('Temporary password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
  });

  test('Remove warns that clients stay with no trainer, then removes the trainer', async () => {
    await open();
    await fireEvent.press(within(card('Karthik Selvam')).getByRole('button', { name: 'Remove' }));
    await screen.findByText('Remove Karthik Selvam?');
    expect(screen.getByText('Their login is deleted for good. Their 2 clients stay in the gym with no trainer, so assign them to someone else. Workouts they wrote stay.')).toBeTruthy();
    expect(screen.getByText('If they may come back, use Switch off login instead: it stops them signing in and keeps everything.')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Remove' }).slice(-1)[0]);
    await toastShows('Karthik Selvam removed');
    await waitFor(() => expect(screen.getByText('1 trainers')).toBeTruthy());
    expect(screen.queryByText('Karthik Selvam')).toBeNull();
  });
});

describe('Fee plans', () => {
  const open = (w = 1280) => mountStaff('owner', <FeesScreen />, 'Quarterly', w);
  const row = (name: string) => screen.getByText(name).parent!.parent!.parent!;

  test('lists every plan the way the old table does', async () => {
    await open();
    expect(screen.getByText('What members pay. Members see the active plans in their app.')).toBeTruthy();
    for (const h of ['Plan', 'Duration', 'Fee', 'Per month', 'Members', 'Status']) expect(screen.getAllByText(h).length).toBeGreaterThan(0);
    const want: [string, string, string, string, string, string][] = [
      ['Monthly', '1 month', '₹2,800', '₹2,800', '3', 'Gym floor and trainer guidance'],
      ['Quarterly', '3 months', '₹7,500', '₹2,500', '1', 'Save ₹900'],
      ['Half-yearly', '6 months', '₹13,500', '₹2,250', '1', 'Save ₹3,300'],
      ['Annual', '12 months', '₹24,000', '₹2,000', '0', 'Save ₹9,600 · 1 diet consult a month'],
    ];
    for (const [name, dur, fee, per, members, details] of want) {
      const r = within(row(name));
      for (const t of [dur, members, details, 'Offered']) expect(r.getByText(t)).toBeTruthy();
      expect(r.getAllByText(fee).length).toBeGreaterThan(0); expect(r.getAllByText(per).length).toBeGreaterThan(0);   // Monthly's fee and per-month are the same figure
    }
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(4);
  });

  test('on a phone each plan is a card', async () => {
    await open(390);
    expect(screen.getByText('Annual')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Add plan' })).toBeTruthy();
  });

  test('Edit shows the plan and a changed fee updates the price per month', async () => {
    await open();
    await fireEvent.press(within(row('Quarterly')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit Quarterly');
    expect(screen.getByLabelText('Months').props.value).toBe('3'); expect(screen.getByLabelText('Fee (₹)').props.value).toBe('7500');
    await type('Fee (₹)', '7200');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Fee plan saved');
    await waitFor(() => expect(within(row('Quarterly')).getByText('₹7,200')).toBeTruthy());
    expect(within(row('Quarterly')).getByText('₹2,400')).toBeTruthy();
  });

  test('Add plan checks the months and the fee, and a hidden plan shows as Hidden', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add plan' }));
    await screen.findByText('Add fee plan');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByLabelText('Months').props.value).toBe('1');
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await type('Name', 'Student'); await type('Months', '40'); await type('Fee (₹)', '1500');
    await save(); await toastShows('Months must be between 1 and 36');
    await type('Months', '0'); await save();                       // the old check: a plan with 0 months is refused too
    await waitFor(() => expect(screen.getByText('Months must be between 1 and 36')).toBeTruthy());
    await type('Months', '2'); await type('Fee (₹)', '');
    await save(); await toastShows('Enter the fee');
    await type('Fee (₹)', '1500'); await fireEvent.press(screen.getByRole('checkbox', { name: 'Offer this plan to members' }));
    await save(); await toastShows('Fee plan saved');
    await waitFor(() => expect(screen.getByText('Student')).toBeTruthy());
    const r = within(row('Student'));
    for (const t of ['2 months', '₹1,500', '₹750', '0', 'Hidden']) expect(r.getByText(t)).toBeTruthy();
  });

  test('Delete removes the plan and says members keep their fee', async () => {
    await open();
    await fireEvent.press(within(row('Annual')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit Annual');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    await toastShows('Deleted. Members on it keep their current fee.');
    await waitFor(() => expect(screen.queryByText('Annual')).toBeNull());
    expect(screen.getByText('Monthly')).toBeTruthy();
  });
});
