// Add member, Edit member and Body and goal, ported from the old click-through checks ("members: add on a fee plan", "Edit member has a Remove
// member button", "trainer sets ideal and target weight"). Sample data, clock fixed to Sunday 6 Dec 2026 10:00.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { setClient } from '@/lib/supabase';
import { FAKE, mountStaff, resize } from '../testUtils';
import MembersScreen from '../MembersScreen';
import { usePeople } from '../StaffContext';
import MemberPage from './MemberPage';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/members' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

// Arjun's page, found by his phone number so that renaming him doesn't make the page disappear
function Arjun() {
  const people = usePeople(), m = people.data?.members.find((x) => x.p.phone === '9000000101');
  return m ? <MemberPage id={m.profile_id} /> : null;
}
const show = (role: 'owner' | 'trainer', width = 1280) => mountStaff(role, <Arjun />, 'Arjun Mehta', width);
const tab = (name: string) => fireEvent.press(screen.getByRole('tab', { name }));
const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);
const pick = async (field: string, option: RegExp) => { await fireEvent.press(screen.getByRole('combobox', { name: field })); await fireEvent.press(await screen.findByRole('radio', { name: option })); };
const toastShows = (msg: string) => waitFor(() => expect(screen.getByText(msg)).toBeTruthy());

describe('Add member', () => {
  const open = async () => { await mountStaff('owner', <MembersScreen />, '5 members'); await fireEvent.press(screen.getByRole('button', { name: 'Add member' })); await screen.findByText('Create login'); };

  test('only the owner can add members', async () => {
    await mountStaff('trainer', <MembersScreen />, '3 members assigned to you');
    expect(screen.queryByRole('button', { name: 'Add member' })).toBeNull();
  });

  test('opens a blank form with a temporary password ready to give out', async () => {
    await open();
    expect(screen.getAllByText('Add member').length).toBeGreaterThan(0);
    for (const l of ['Full name', 'Mobile number (login)', 'Temporary password', 'Height (cm)', 'Starting weight (kg)', 'Target weight (kg)', 'Fee (₹)']) expect(screen.getByLabelText(l)).toBeTruthy();
    for (const l of ['Trainer', 'Diet', 'Goal', 'Fee plan']) expect(screen.getByRole('combobox', { name: l })).toBeTruthy();
    expect(screen.getByLabelText('Temporary password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(screen.getByText('Give this to the member. They can change it in the app.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Generate another' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove member' })).toBeNull();
  });

  test('checks the name, the number, the password and the body numbers before creating anything', async () => {
    await open();
    const create = () => fireEvent.press(screen.getByRole('button', { name: 'Create login' }));
    await create(); await toastShows('Enter the name');
    await type('Full name', 'Kavya Test'); await type('Mobile number (login)', '12345');
    await create(); await toastShows('Enter a 10-digit mobile number');
    await type('Mobile number (login)', '9876500077'); await type('Temporary password', 'abc');
    await create(); await toastShows('Use at least 8 characters');
    await type('Temporary password', 'Fit-good-pass');
    await type('Height (cm)', '99'); await create(); await toastShows('Height looks wrong');
    await type('Height (cm)', '160'); await type('Starting weight (kg)', '19'); await create(); await toastShows('Starting weight looks wrong');
    await type('Starting weight (kg)', '70'); await type('Target weight (kg)', '351'); await create(); await toastShows('Target weight looks wrong');
    expect(screen.queryByText('Login created')).toBeNull();
  });

  test('choosing a fee plan fills the fee', async () => {
    await open();
    expect(screen.getByLabelText('Fee (₹)').props.value).toBe('');
    await pick('Fee plan', /Quarterly/);
    expect(screen.getByLabelText('Fee (₹)').props.value).toBe('7500');
    expect(screen.getByRole('combobox', { name: 'Fee plan' }).props.accessibilityValue.text).toBe('Quarterly · ₹7,500');
  });

  test('creates the login, shows the message to send, and goes to the new member', async () => {
    await open();
    await type('Full name', 'Kavya Test'); await type('Mobile number (login)', '9876500077');
    const pass = screen.getByLabelText('Temporary password').props.value as string;
    await pick('Fee plan', /Quarterly/);
    await type('Height (cm)', '160'); await type('Starting weight (kg)', '70'); await type('Target weight (kg)', '62');
    await fireEvent.press(screen.getByRole('button', { name: 'Create login' }));
    await screen.findByText('Login created');
    expect(screen.getByText('Hi Kavya, your Fitcheq app login for Sample Gym is ready.\nOpen: https://fitcheq.inraasolution.com\nMobile: 9876500077\nPassword: ' + pass + '\nPlease change the password after signing in.')).toBeTruthy();
    expect(screen.getByText('Send these to Kavya Test. The password is shown only now.')).toBeTruthy();
    expect(mockNavigate).toHaveBeenCalledWith(expect.stringMatching(/^\/staff\/members\/.+/));
    await waitFor(() => expect(screen.getByText('6 members')).toBeTruthy());
    expect(screen.getByText('Kavya Test')).toBeTruthy();
  });
});

describe('Edit member', () => {
  const open = async () => { await show('owner'); await fireEvent.press(screen.getByRole('button', { name: 'Edit' })); await screen.findByText('Save changes'); };

  test('only the owner has an Edit button', async () => {
    await show('trainer');
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Body and goal' })).toBeTruthy();
  });

  test('starts from what is saved, with no password field and a Remove member button', async () => {
    await open();
    expect(screen.getByText('Edit Arjun Mehta')).toBeTruthy();
    expect(screen.getByLabelText('Full name').props.value).toBe('Arjun Mehta'); expect(screen.getByLabelText('Mobile number (login)').props.value).toBe('9000000101');
    expect(screen.getByLabelText('Height (cm)').props.value).toBe('176'); expect(screen.getByLabelText('Starting weight (kg)').props.value).toBe('92.4'); expect(screen.getByLabelText('Target weight (kg)').props.value).toBe('80');
    expect(screen.getByRole('combobox', { name: 'Trainer' }).props.accessibilityValue.text).toBe('Priya Raman');
    expect(screen.getByRole('combobox', { name: 'Diet' }).props.accessibilityValue.text).toBe('Non-veg');
    expect(screen.getByRole('combobox', { name: 'Goal' }).props.accessibilityValue.text).toBe('Lose weight');
    expect(screen.queryByLabelText('Temporary password')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove member' })).toBeTruthy();
  });

  test('a changed name is saved and shows at once', async () => {
    await open();
    await type('Full name', 'Arjun M. Mehta');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    await toastShows('Saved');
    await waitFor(() => expect(screen.getByText('Arjun M. Mehta')).toBeTruthy());
    expect(screen.queryByText('Save changes')).toBeNull();
  });

  test('a number that already has a login is refused, and so is one that is not 10 digits', async () => {
    await open();
    await type('Mobile number (login)', '123');
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' })); await toastShows('Enter a 10-digit mobile number');
    await type('Mobile number (login)', '9000000104');          // Divya's number
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' })); await toastShows('This mobile number already has a login');
    expect(screen.getByText('Save changes')).toBeTruthy();       // the form stays open
  });

  test('moving to a fee plan changes the plan and fee shown on the Membership tab', async () => {
    await open();
    await pick('Fee plan', /Quarterly/);
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' })); await toastShows('Saved');
    await tab('Membership');
    await waitFor(() => expect(screen.getByText(/^Quarterly · ₹7,500 · paid till /)).toBeTruthy());
  });

  test('"Paid until" can be cleared', async () => {
    await show('owner'); await tab('Membership');
    expect(screen.getByText(/^[\w-]+ · ₹[\d,]+ · paid till /)).toBeTruthy();            // there is a date to clear
    await fireEvent.press(screen.getByRole('button', { name: 'Edit' })); await screen.findByText('Save changes');
    await fireEvent.press(screen.getByRole('button', { name: 'Clear Paid until' }));
    expect(screen.queryByRole('button', { name: 'Clear Paid until' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' })); await toastShows('Saved');
    await waitFor(() => expect(screen.queryByText(/paid till/)).toBeNull());
    expect(screen.getByText(/^[\w-]+ · ₹[\d,]+$/)).toBeTruthy();
  });

  test('Remove member asks first, with the warning', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove member' }));
    await screen.findByText('Remove Arjun Mehta?');
    expect(screen.getByText('Their login, plan, ticks, weights and payment history are deleted for good. This can’t be undone.')).toBeTruthy(); expect(screen.getByText('If they may come back or you need their payment history, use Switch off login instead: it stops them signing in and keeps everything.')).toBeTruthy();
  });
});

describe('Body and goal', () => {
  const open = async (role: 'owner' | 'trainer' = 'trainer') => { await show(role); await fireEvent.press(screen.getByRole('button', { name: 'Body and goal' })); await screen.findByText('Body and goal · Arjun Mehta'); };

  test('a trainer can open it, starting from what is saved, with the automatic ideal weight as a hint', async () => {
    await open();
    expect(screen.getByLabelText('Height (cm)').props.value).toBe('176'); expect(screen.getByLabelText('Starting weight (kg)').props.value).toBe('92.4'); expect(screen.getByLabelText('Target weight (kg)').props.value).toBe('80');
    expect(screen.getByLabelText('Ideal weight (kg)').props.value).toBe(''); expect(screen.getByLabelText('Ideal weight (kg)').props.placeholder).toBe('Auto: 66.6');
    expect(screen.getByText('Leave ideal weight empty to use the healthy range for the member’s height.')).toBeTruthy();
  });

  test('refuses numbers that look wrong, naming which one', async () => {
    await open();
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await type('Height (cm)', '90'); await save(); await toastShows('Height looks wrong');
    await type('Height (cm)', '176'); await type('Ideal weight (kg)', '10'); await save(); await toastShows('Ideal weight looks wrong');
    await type('Ideal weight (kg)', ''); await type('Target weight (kg)', '400'); await save(); await toastShows('Target weight looks wrong');
    expect(screen.getByText('Body and goal · Arjun Mehta')).toBeTruthy();
  });

  test('the trainer sets the ideal and target weight, and Progress shows them', async () => {
    await open();
    await type('Ideal weight (kg)', '78'); await type('Target weight (kg)', '79');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Saved');
    expect(screen.queryByText('Body and goal · Arjun Mehta')).toBeNull();
    await tab('Progress');
    await waitFor(() => expect(screen.getByText('78.0 kg')).toBeTruthy());
    expect(screen.getByText('set by trainer')).toBeTruthy(); expect(screen.getByText('79.0 kg')).toBeTruthy();
  });

  test('without a target the goal bar asks for one', async () => {
    await open();
    await type('Target weight (kg)', '');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' })); await toastShows('Saved');
    await tab('Progress');
    await waitFor(() => expect(screen.getByText('Add start and target weight in “Body and goal” to track progress.')).toBeTruthy());
  });

  test('changing the goal and diet shows in the header', async () => {
    await open();
    await pick('Goal', /Stay fit/); await pick('Diet', /Vegetarian/);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' })); await toastShows('Saved');
    await waitFor(() => expect(screen.getByText('· Vegetarian · Stay fit · trainer Priya Raman')).toBeTruthy());
  });
});

test('on a phone the add form still has every field', async () => {
  await mountStaff('owner', <MembersScreen />, '5 members', 390);
  await fireEvent.press(screen.getByRole('button', { name: 'Add member' }));
  await screen.findByText('Create login');
  for (const l of ['Full name', 'Mobile number (login)', 'Temporary password', 'Fee (₹)']) expect(screen.getByLabelText(l)).toBeTruthy();
});
