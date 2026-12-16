// A member's page in the staff app: the header, the Progress and Membership tabs and the pop-ups behind them
// (log weight, record payment, payment reminder, reset password, switch login off, remove). Sample data, clock fixed to Sunday 6 Dec 2026 10:00.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';
import { setClient } from '@/lib/supabase';
import { FAKE, mountStaff, resize } from '../testUtils';
import { usePeople } from '../StaffContext';
import MemberPage from './MemberPage';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/members/x' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); openURL.mockClear(); (Clipboard.setStringAsync as jest.Mock).mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

// finds a member by name in the sample data and shows that member's page
function ByName({ name }: { name: string }) {
  const people = usePeople();
  const m = people.data?.members.find((x) => x.p.full_name === name);
  return m ? <MemberPage id={m.profile_id} /> : null;
}
const show = (role: 'owner' | 'trainer', name = 'Arjun Mehta', width = 1280) => mountStaff(role, <ByName name={name} />, name, width);
const tab = (name: string) => fireEvent.press(screen.getByRole('tab', { name }));

describe('the header', () => {
  test('FIT-132: the member’s number calls and has a WhatsApp icon', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await show('owner');
    await fireEvent.press(screen.getByRole('link', { name: 'Call +91 90000 00101' }));
    expect(open).toHaveBeenCalledWith('tel:+919000000101');
    await fireEvent.press(screen.getByRole('link', { name: 'WhatsApp' }));
    expect(open).toHaveBeenLastCalledWith('https://wa.me/919000000101?text=');
    open.mockRestore();
  });
  test('names the member, with their phone, diet, goal, trainer and how recently they came', async () => {
    await show('owner');
    expect(screen.getByText('Arjun Mehta')).toBeTruthy();
    expect(screen.getByText('+91 90000 00101')).toBeTruthy();
    expect(screen.getByText('· Non-veg · Lose weight · trainer Priya Raman')).toBeTruthy();
    expect(screen.getByText('2 days ago')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'WhatsApp reminder' })).toBeTruthy();
  });
  test('"All members" goes back to the list', async () => {
    await show('owner');
    await fireEvent.press(screen.getByRole('button', { name: 'All members' }));
    expect(mockNavigate).toHaveBeenCalledWith('/staff/members');
  });
  test('an unknown member says so', async () => {
    await mountStaff('owner', <ByNameMissing />, 'Member not found');
    expect(screen.getByText('Member not found')).toBeTruthy();
  });
});
function ByNameMissing() { const p = usePeople(); return p.data ? <MemberPage id="no-such-member" /> : null; }

describe('the tabs', () => {
  test('the owner has three tabs and starts on Diet and workouts', async () => {
    await show('owner');
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Diet and workouts', 'Progress', 'Membership']);
    expect(screen.getByRole('tab', { name: 'Diet and workouts' }).props.accessibilityState.selected).toBe(true);
  });
  test('a trainer has no Membership tab', async () => {
    await show('trainer');
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Diet and workouts', 'Progress']);
  });
});

describe('Progress tab calendar', () => {
  test('a trainer sees the client’s month with dots, greyed days and the day’s detail', async () => {
    await show('trainer'); await tab('Progress');
    await screen.findByText('December 2026');   // a wide screen always shows the whole month
    await waitFor(() => expect(screen.getByRole('button', { name: 'Monday 30 Nov, workout done, meals had' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Show month' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Saturday 5 Dec, meals had' }));
    await screen.findByText('Saturday 5 Dec 2026');
    expect(screen.getAllByText('Had').length).toBeGreaterThan(0);
    expect(screen.queryByRole('radio', { name: /^I had / })).toBeNull();   // staff see it read-only here; they plan and mark days on the Diet and workouts tab
  });
  test('the month at a glance and the meals skipped most are shown with it', async () => {
    await show('trainer'); await tab('Progress');
    await screen.findByText('December 2026 at a glance');
    for (const t of ['Workouts done', 'Meals had', 'Best streak', 'Days missed', 'Meals skipped most']) expect((await screen.findAllByText(t)).length).toBeGreaterThan(0);   // they appear once the month has loaded
  });
});

describe('Progress tab', () => {
  test('shows weights, the goal and how far along they are', async () => {
    await show('owner'); await tab('Progress');
    for (const [label, value] of [['Current', '87.1 kg'], ['Ideal', '66.6 kg'], ['Target', '80.0 kg'], ['Start', '92.4 kg'], ['BMI', '28.1']]) { expect(screen.getByText(label)).toBeTruthy(); expect(screen.getAllByText(value).length).toBeGreaterThan(0); }
    expect(screen.getByText('from height')).toBeTruthy(); expect(screen.getByText('healthy 57–71 kg')).toBeTruthy();
    expect(screen.getByText('43% to target · 5.3 kg lost, 7.1 kg to go')).toBeTruthy();
    expect(screen.getByText('At this pace: target around 8 Mar 2027.')).toBeTruthy();
  });
  test('consistency and weight panels', async () => {
    await show('owner'); await tab('Progress');
    expect(screen.getByText('Last 14 days')).toBeTruthy();
    for (const l of ['workouts done', 'meals had', 'workouts in a row', 'last came']) expect(screen.getByText(l)).toBeTruthy();
    expect(screen.getByText(/^\d+\/\d+$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log weight' })).toBeTruthy();
  });

  describe('Log weight', () => {
    const open = async () => { await show('trainer'); await tab('Progress'); await fireEvent.press(screen.getByRole('button', { name: 'Log weight' })); await screen.findByText('Log weight · Arjun Mehta'); };
    test('starts from the current weight and today’s date', async () => {
      await open();
      expect(screen.getByLabelText('Weight (kg)').props.value).toBe('87.1');
    });
    test('refuses a weight that is not a sensible number of kilograms', async () => {
      await open();
      for (const bad of ['', 'abc', '19.9', '350.1']) {
        await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), bad);
        await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(screen.getByText('Enter the weight in kg')).toBeTruthy());
      }
      expect(screen.getByText('Log weight · Arjun Mehta')).toBeTruthy();   // the sheet stays open
    });
    test('saves a weigh-in, closes, and the new weight shows in the log', async () => {
      await open();
      await fireEvent.changeText(screen.getByLabelText('Weight (kg)'), '86.4');
      await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.getByText('Weight saved')).toBeTruthy());
      expect(screen.queryByText('Log weight · Arjun Mehta')).toBeNull();
      await waitFor(() => expect(screen.getAllByText('86.4 kg').length).toBeGreaterThan(0));
    });
  });
});

describe('Membership tab (owner)', () => {
  test('shows the plan, what is owed and the payments so far', async () => {
    await show('owner', 'Divya Krishnan'); await tab('Membership');
    expect(screen.getByText('Overdue 4d')).toBeTruthy();
    expect(screen.getByText(/^Monthly · ₹2,800 · paid till /)).toBeTruthy();
    for (const l of ['Record payment', 'Payment reminder', 'Reset password', 'Switch off login', 'Remove member']) expect(screen.getByRole('button', { name: l })).toBeTruthy();
  });

  describe('Record payment', () => {
    const open = async () => { await show('owner', 'Divya Krishnan'); await tab('Membership'); await fireEvent.press(screen.getByRole('button', { name: 'Record payment' })); await screen.findByText('Record payment · Divya Krishnan'); };
    test('starts from the fee plan: its amount, UPI, and the plan length counted from today when already overdue', async () => {
      await open();
      expect(screen.getByLabelText('Amount (₹)').props.value).toBe('2800');
      expect(screen.getByText('6 Dec 2026')).toBeTruthy();       // paid on: today
      expect(screen.getByText('6 Jan 2027')).toBeTruthy();       // monthly: one month from today, because the old end date is in the past
    });
    test('needs an amount of at least 1', async () => {
      await open();
      await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '0');
      await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));
      await waitFor(() => expect(screen.getByText('Enter the amount')).toBeTruthy());
    });
    test('saves, closes, and the payment is listed', async () => {
      await open();
      await fireEvent.changeText(screen.getByLabelText('Amount (₹)'), '2500');
      await fireEvent.press(screen.getByRole('button', { name: 'Save payment' }));
      await waitFor(() => expect(screen.getByText('Payment saved')).toBeTruthy());
      expect(screen.queryByText('Record payment · Divya Krishnan')).toBeNull();
      await waitFor(() => expect(screen.getByText('₹2,500')).toBeTruthy());
    });
  });

  describe('Payment reminder', () => {
    test('writes an overdue message with the amount, and can be saved in the app', async () => {
      await show('owner', 'Divya Krishnan'); await tab('Membership');
      await fireEvent.press(screen.getByRole('button', { name: 'Payment reminder' }));
      await screen.findByText('Payment reminder · Divya Krishnan');
      expect(screen.getByText(/^Your membership expired on .* Please pay ₹2,800 at the desk or by UPI\. Thank you!$/)).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Send in app' }));
      await waitFor(() => expect(screen.getByText('Reminder sent to Divya')).toBeTruthy());
      expect(openURL).not.toHaveBeenCalled();
    });
    test('can also go out on WhatsApp, without saving', async () => {
      await show('owner', 'Divya Krishnan'); await tab('Membership');
      await fireEvent.press(screen.getByRole('button', { name: 'Payment reminder' }));
      await screen.findByText('Payment reminder · Divya Krishnan');
      await fireEvent.press(screen.getByRole('button', { name: 'WhatsApp too' }));
      const url = decodeURIComponent(String(openURL.mock.calls[0][0]));
      expect(url.startsWith('https://wa.me/91')).toBe(true); expect(url).toContain('Hi Divya, Your membership expired on'); expect(url).toContain('– Sample Gym (via Fitcheq)');
    });
    test('a membership that is only coming due says "is due on"', async () => {
      await show('owner', 'Meera Iyer'); await tab('Membership');
      await fireEvent.press(screen.getByRole('button', { name: 'Payment reminder' }));
      await screen.findByText('Payment reminder · Meera Iyer');
      expect(screen.getByText(/^Your membership is due on /)).toBeTruthy();
    });
  });

  describe('Reset password', () => {
    const open = async () => { await show('owner'); await tab('Membership'); await fireEvent.press(screen.getByRole('button', { name: 'Reset password' })); await screen.findByText('Reset password for Arjun Mehta'); };
    test('suggests a temporary password and needs at least 8 characters', async () => {
      await open();
      expect(screen.getByLabelText('New password').props.value).toMatch(/^Fit-[a-z0-9]{4}-[a-z0-9]{4}$/);
      await fireEvent.changeText(screen.getByLabelText('New password'), 'short');
      await fireEvent.press(screen.getByRole('button', { name: 'Set password' }));
      await waitFor(() => expect(screen.getByText('Use at least 8 characters')).toBeTruthy());
    });
    test('sets it, then shows the login message to send and lets it be copied', async () => {
      await open();
      await fireEvent.changeText(screen.getByLabelText('New password'), 'Fit-test-1234');
      await fireEvent.press(screen.getByRole('button', { name: 'Set password' }));
      await screen.findByText('Login created');
      expect(screen.queryByText('Reset password for Arjun Mehta')).toBeNull();
      const msg = 'Hi Arjun, your Fitcheq app login for Sample Gym is ready.\nOpen: https://fitcheq.inraasolution.com\nMobile: 9000000101\nPassword: Fit-test-1234\nPlease change the password after signing in.';
      expect(screen.getByText(msg)).toBeTruthy();
      expect(screen.getByText('Send these to Arjun Mehta. The password is shown only now.')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Copy message' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy());
      expect(Clipboard.setStringAsync).toHaveBeenCalledWith(msg);
      await fireEvent.press(screen.getByRole('button', { name: 'Send on WhatsApp' }));
      expect(decodeURIComponent(String(openURL.mock.calls[0][0]))).toContain('Password: Fit-test-1234');
    });
  });

  test('"Switch off login" turns it off and offers to switch it back on', async () => {
    await show('owner'); await tab('Membership');
    await fireEvent.press(screen.getByRole('button', { name: 'Switch off login' }));
    await waitFor(() => expect(screen.getByText('Login switched off')).toBeTruthy());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Switch on login' })).toBeTruthy());
    expect(screen.getByText(/login off/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Switch on login' }));
    await waitFor(() => expect(screen.getByText('Login switched on')).toBeTruthy());
  });

  describe('Remove member', () => {
    const open = async () => { await show('owner'); await tab('Membership'); await fireEvent.press(screen.getByRole('button', { name: 'Remove member' })); await screen.findByText('Remove Arjun Mehta?'); };
    test('asks first, with the web app’s warning, and Cancel leaves everything alone', async () => {
      await open();
      expect(screen.getByText('Their login, plan, ticks, weights and payment history are deleted for good. This can’t be undone.')).toBeTruthy(); expect(screen.getByText('If they may come back or you need their payment history, use Switch off login instead: it stops them signing in and keeps everything.')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByText('Remove Arjun Mehta?')).toBeNull());
      expect(mockNavigate).not.toHaveBeenCalled();
    });
    test('Remove deletes them and goes back to the list', async () => {
      await open();
      await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
      await waitFor(() => expect(screen.getByText('Arjun Mehta removed')).toBeTruthy());
      expect(mockNavigate).toHaveBeenCalledWith('/staff/members');
    });
  });
});

describe('WhatsApp reminder from a member’s page', () => {
  test('opens the same "we missed you" sheet as the Today screen', async () => {
    await show('trainer');
    await fireEvent.press(screen.getByRole('button', { name: 'WhatsApp reminder' }));
    await screen.findByText('Remind Arjun Mehta');
    expect(screen.getByLabelText('Message').props.value).toMatch(/^Hi Arjun, we missed you at Sample Gym for the last 2 days\./);
  });
});

test('on a phone the page and the tabs are all there', async () => {
  await show('owner', 'Arjun Mehta', 390);
  expect(screen.getAllByRole('tab')).toHaveLength(3);
  await tab('Progress');
  expect(screen.getByText('43% to target · 5.3 kg lost, 7.1 kg to go')).toBeTruthy();
});
