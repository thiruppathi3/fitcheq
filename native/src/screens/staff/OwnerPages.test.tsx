// Gym profile, Facilities, Events and Messages (owner). The expected text and numbers were read from the old web app running on the same
// sample data (localhost:8737, #preview=owner), not taken from this app's own output. Clock fixed to Sunday 6 Dec 2026 10:00.
import { StyleSheet } from 'react-native';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { getClient, setClient } from '@/lib/supabase';
import { useSession } from '@/session/Session';
import { Button, T } from '@/ui/primitives';
import EventsScreen from './EventsScreen';
import FacilitiesScreen from './FacilitiesScreen';
import GymProfileScreen from './GymProfileScreen';
import MessagesScreen from './MessagesScreen';
import { FAKE, mountStaff, resize } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/gym-profile' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
// the system time picker: a button that "picks" whatever time the test sets
const mockPick = { h: 9, m: 0 };
jest.mock('@react-native-community/datetimepicker', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ onChange }: { onChange: (e: unknown, d: Date) => void }) => <Pressable accessibilityLabel="system picker" onPress={() => onChange({}, new Date(2000, 0, 1, mockPick.h, mockPick.m))}><Text>picker</Text></Pressable> };
});

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);
const toastShows = (msg: string) => waitFor(() => expect(screen.getByText(msg)).toBeTruthy());
const pickTime = async (label: string, h: number, m: number) => { mockPick.h = h; mockPick.m = m; await fireEvent.press(screen.getByRole('button', { name: label })); await fireEvent.press(await screen.findByLabelText('system picker')); };
const pick = async (field: string, option: RegExp) => { await fireEvent.press(screen.getByRole('combobox', { name: field })); await fireEvent.press(await screen.findByRole('radio', { name: option })); };
const timeOf = (label: string) => within(screen.getByRole('button', { name: label })).getAllByText(/./)[0].props.children as string;   // what a time box shows (the first text; a ✕ may follow)

// shows what the signed-in gym looks like to every screen, so a save can be seen to reach them
function GymProbe() { const { me } = useSession(); return <T>{'gym:' + me?.gym.name + '|' + me?.gym.hours}</T>; }

// a gym that was never saved from the hours form (FIT-142): the database default is an empty schedule and only the old free text
function Unsave() { const { updateGym } = useSession(); return <Button label="unsave" onPress={() => updateGym({ schedule: [], hours: 'Mon–Sat 5:30 am–10 pm · Sun 6 am–12 pm' })} />; }
const RED = '#d9443a';
const isRed = (label: string) => StyleSheet.flatten(within(screen.getByRole('button', { name: label })).getAllByText(/./)[0].props.style).color === RED;   // a time box's text colour

describe('Gym profile', () => {
  const open = (w = 1280) => mountStaff('owner', <><GymProfileScreen /><GymProbe /></>, 'Gym profile', w);

  test('FIT-142: hours never saved are flagged, the suggested times are all red, and it clears once saved', async () => {
    await mountStaff('owner', <><GymProfileScreen /><Unsave /></>, 'Gym profile');
    expect(screen.queryByText(/not saved yet/)).toBeNull();                      // the sample gym has saved hours
    await fireEvent.press(screen.getByRole('button', { name: 'unsave' }));
    expect(await screen.findByText(/Your opening hours are not saved yet.*Members still see “Mon–Sat 5:30 am–10 pm · Sun 6 am–12 pm”/)).toBeTruthy();
    for (const d of ['Monday', 'Saturday']) for (const l of [' opens', ' closes', ' reopens', ' closes again']) expect(isRed(d + l)).toBe(true);
    expect(isRed('Sunday opens')).toBe(true); expect(isRed('Sunday closes')).toBe(true);
    expect(isRed('Sunday reopens')).toBe(false);                                  // empty: nothing suggested, nothing to flag
    expect(screen.getByText('Red marks what is not saved yet. Press Save gym details to keep it.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Gym details saved');
    expect(screen.queryByText(/not saved yet/)).toBeNull();
    expect(isRed('Monday opens')).toBe(false); expect(isRed('Sunday closes')).toBe(false);
  });

  test('FIT-142: with saved hours nothing is red; an edit turns only that time red, until it is saved or put back', async () => {
    await open();
    expect(screen.queryByText(/Red marks/)).toBeNull();
    expect(isRed('Monday opens')).toBe(false);
    await pickTime('Monday opens', 6, 0);
    expect(timeOf('Monday opens')).toBe('6 am');
    expect(isRed('Monday opens')).toBe(true); expect(isRed('Tuesday opens')).toBe(false); expect(isRed('Monday closes')).toBe(false);
    expect(screen.getByText(/Red marks what is not saved yet/)).toBeTruthy();
    await pickTime('Monday opens', 5, 30);                                        // back to what is saved
    expect(isRed('Monday opens')).toBe(false); expect(screen.queryByText(/Red marks/)).toBeNull();
    await pickTime('Monday opens', 6, 0);
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Gym details saved');
    expect(isRed('Monday opens')).toBe(false); expect(screen.queryByText(/Red marks/)).toBeNull();
  });

  test('says how the gym is open right now, and shows the gym’s details', async () => {
    await open();
    expect(screen.getByText('Shown in every member’s Gym tab. Right now: Open now · closes 12 pm.')).toBeTruthy();
    expect(screen.getByLabelText('Gym name').props.value).toBe('Sample Gym');
    expect(screen.getByLabelText('Address').props.value).toBe('Dindigul, Tamil Nadu');
    expect(screen.getByLabelText('Phone').props.value).toBe('+91 90000 00001');
    expect(screen.getByLabelText('About').props.value).toBe('Strength floor, cardio, functional zone and personal training.');
    expect(screen.getByText('Morning and evening sessions. Leave the second session empty if the gym stays open all day.')).toBeTruthy();
  });

  test('seven days, each with its morning and evening times as the old form has them', async () => {
    await open();
    for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) expect(screen.getByText(d)).toBeTruthy();
    expect(screen.getAllByRole('checkbox', { name: 'Closed' })).toHaveLength(7);
    for (const c of screen.getAllByRole('checkbox', { name: 'Closed' })) expect(c.props.accessibilityState?.checked).toBeFalsy();
    for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
      expect(timeOf(d + ' opens')).toBe('5:30 am'); expect(timeOf(d + ' closes')).toBe('10:30 am');
      expect(timeOf(d + ' reopens')).toBe('4 pm'); expect(timeOf(d + ' closes again')).toBe('10 pm');
    }
    expect(timeOf('Sunday opens')).toBe('6 am'); expect(timeOf('Sunday closes')).toBe('12 pm');
    expect(timeOf('Sunday reopens')).toBe('--:--'); expect(timeOf('Sunday closes again')).toBe('--:--');
  });

  test('on a phone each day is a Closed row with its sessions underneath', async () => {
    await open(390);
    expect(screen.getAllByRole('checkbox', { name: 'Closed' })).toHaveLength(7);
    expect(screen.getByRole('button', { name: 'Monday opens' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save gym details' })).toBeTruthy();
  });

  test('the owner changes their password here, not in the menu (a preview says so)', async () => {
    await open(1280);
    expect(screen.queryByRole('button', { name: 'Password' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(screen.getByText('This is a preview with sample data')).toBeTruthy());
  });

  test('saving without a change keeps the details and says so', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Gym details saved');
    expect(screen.getByText('gym:Sample Gym|Mon–Sat 5:30 am–10:30 am, 4 pm–10 pm · Sun 6 am–12 pm')).toBeTruthy();
  });

  test('a new name reaches the rest of the app', async () => {
    await open();
    await type('Gym name', 'Sample Fitness'); await type('Address', 'Main Road, Dindigul');
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Gym details saved');
    expect(screen.getByText(/^gym:Sample Fitness\|/)).toBeTruthy();
  });

  test('needs a gym name', async () => {
    await open();
    await type('Gym name', '  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Enter the gym name');
    expect(screen.queryByText('Gym details saved')).toBeNull();
  });

  test('ticking Closed on Sunday shows in the saved hours and in "Right now"', async () => {
    await open();
    await fireEvent.press(screen.getAllByRole('checkbox', { name: 'Closed' })[6]);
    await fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await toastShows('Gym details saved');
    expect(screen.getByText('gym:Sample Gym|Mon–Sat 5:30 am–10:30 am, 4 pm–10 pm · Sun Closed')).toBeTruthy();
    expect(screen.getByText(/Right now: Closed now/)).toBeTruthy();
  });

  test('Copy Monday to Tuesday–Saturday copies the times and the Closed box, and says to save', async () => {
    await open();
    await pickTime('Monday opens', 7, 0); await pickTime('Monday closes', 9, 30);
    await fireEvent.press(screen.getAllByRole('checkbox', { name: 'Closed' })[0]);
    await fireEvent.press(screen.getByRole('button', { name: 'Copy Monday to Tuesday–Saturday' }));
    await toastShows('Copied. Press Save to keep it.');
    for (const d of ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) { expect(timeOf(d + ' opens')).toBe('7 am'); expect(timeOf(d + ' closes')).toBe('9:30 am'); }
    const boxes = screen.getAllByRole('checkbox', { name: 'Closed' }).map((c) => !!c.props.accessibilityState?.checked);
    expect(boxes).toEqual([true, true, true, true, true, true, false]);
    expect(timeOf('Sunday opens')).toBe('6 am');                      // Sunday is not touched
    expect(String(screen.getByText(/^gym:Sample Gym\|/).props.children)).not.toMatch(/Closed/);   // nothing saved yet, so the gym still has its old hours
  });

  test('refuses hours that do not make sense, with the old messages', async () => {
    await open();
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await pickTime('Monday closes', 5, 0); await save();
    await toastShows('Monday: closing time must be after opening time');
    await pickTime('Monday closes', 10, 30); await pickTime('Monday reopens', 10, 0); await save();
    await toastShows('Monday: the evening session overlaps the morning one');
    await pickTime('Monday reopens', 16, 0);
    await fireEvent.press(screen.getByRole('button', { name: 'Clear Monday closes again' })); await save();
    await toastShows('Monday: fill both the opening and closing time');
    expect(screen.queryByText('Gym details saved')).toBeNull();
  });

  test('a day with its times cleared needs Closed ticked, and a cleared evening is fine', async () => {
    await open();
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save gym details' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Clear Sunday opens' })); await fireEvent.press(screen.getByRole('button', { name: 'Clear Sunday closes' })); await save();
    await toastShows('Sunday: add opening hours or tick Closed');
    await fireEvent.press(screen.getByRole('button', { name: 'Clear Saturday reopens' })); await fireEvent.press(screen.getByRole('button', { name: 'Clear Saturday closes again' }));
    await fireEvent.press(screen.getAllByRole('checkbox', { name: 'Closed' })[6]); await save();
    await toastShows('Gym details saved');
    expect(screen.getByText('gym:Sample Gym|Mon–Fri 5:30 am–10:30 am, 4 pm–10 pm · Sat 5:30 am–10:30 am · Sun Closed')).toBeTruthy();
  });
});

describe('Facilities', () => {
  const open = (w = 1280) => mountStaff('owner', <FacilitiesScreen />, 'Spin bikes', w);
  const row = (name: string) => screen.getByText(name).parent!.parent!;

  test('lists the equipment by category then name, as the old table does', async () => {
    await open();
    expect(screen.getByText('Equipment and amenities members see in their app.')).toBeTruthy();
    const names = ['Lockers and showers', 'Air bikes', 'Spin bikes', 'Treadmills', 'Kettlebells 8–24 kg', 'Cable crossover', 'Leg press', 'Dumbbells 2.5–40 kg', 'Power racks'];
    const flat = JSON.stringify(screen.toJSON()), at = names.map((n) => flat.indexOf('"' + n + '"'));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((x, y) => x - y)).toEqual(at);                  // shown in exactly this order
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(9);
  });

  test('every row has the category, quantity, status and note the old page shows', async () => {
    await open();
    const want: [string, string, string, string, string][] = [
      ['Lockers and showers', 'Amenities', '1', 'In service', 'Bring your own lock'],
      ['Air bikes', 'Cardio', '3', 'New', 'Ask a trainer for an intro'],
      ['Spin bikes', 'Cardio', '10', 'In service', ''],
      ['Treadmills', 'Cardio', '6', 'In service', 'Incline up to 15%'],
      ['Kettlebells 8–24 kg', 'Functional', '16', 'In service', ''],
      ['Cable crossover', 'Machines', '1', 'Under repair', 'Left cable being replaced'],
      ['Leg press', 'Machines', '2', 'In service', ''],
      ['Dumbbells 2.5–40 kg', 'Strength', '1', 'In service', 'Full rack'],
      ['Power racks', 'Strength', '3', 'In service', 'With safety arms'],
    ];
    for (const [name, cat, qty, status, note] of want) {
      const r = within(row(name));
      for (const t of [cat, qty, status, ...(note ? [note] : [])]) expect(r.getAllByText(t).length).toBeGreaterThan(0);
    }
  });

  test('on a phone each item is a card', async () => {
    await open(390);
    expect(screen.getByText('Power racks')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
  });

  test('Edit shows the item, and a changed quantity and status show in the list', async () => {
    await open();
    await fireEvent.press(within(row('Treadmills')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit facility');
    expect(screen.getByLabelText('Name').props.value).toBe('Treadmills');
    expect(screen.getByLabelText('Category').props.value).toBe('Cardio');
    expect(screen.getByLabelText('Quantity').props.value).toBe('6');
    expect(screen.getByLabelText('Note for members').props.value).toBe('Incline up to 15%');
    await type('Quantity', '5'); await pick('Status', /Under repair/);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Saved');
    await waitFor(() => expect(within(row('Treadmills')).getByText('Under repair')).toBeTruthy());
    expect(within(row('Treadmills')).getByText('5')).toBeTruthy();
  });

  test('Add starts blank with a quantity of 1, checks the name and the quantity, and lists the new item', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await screen.findByText('Add facility');
    expect(screen.getByLabelText('Quantity').props.value).toBe('1');
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await save(); await toastShows('Enter the name');
    await type('Name', 'Rowing machines'); await type('Category', 'Cardio'); await type('Quantity', '-2');
    await save(); await toastShows('Quantity can’t be below 0');
    await type('Quantity', '4'); await pick('Status', /New/);
    await save(); await toastShows('Saved');
    await waitFor(() => expect(screen.getByText('Rowing machines')).toBeTruthy());
    const r = within(row('Rowing machines'));
    expect(r.getByText('4')).toBeTruthy(); expect(r.getByText('New')).toBeTruthy();
  });

  test('Delete removes the item', async () => {
    await open();
    await fireEvent.press(within(row('Leg press')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit facility');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    await toastShows('Deleted');
    await waitFor(() => expect(screen.queryByText('Leg press')).toBeNull());
    expect(screen.getByText('Cable crossover')).toBeTruthy();
  });
});

describe('Events', () => {
  const open = (w = 1280) => mountStaff('owner', <EventsScreen />, 'Sunday bootcamp', w);
  const noticeTitles = async () => ((await getClient().from('fq_notices').select('*')).data as { title: string }[]).map((n) => n.title);

  test('lists the coming events with their dates, times and details as the old page does', async () => {
    await open();
    expect(screen.getByText('Members see upcoming events on their Today screen.')).toBeTruthy();
    for (const t of ['13', 'Dec', 'Sunday bootcamp', '07:00 · Outdoor circuit for all levels. Free for members.', '15', 'Body composition check', '09:00 · Free scan with your trainer. Book a slot at the desk.',
      '20', '30-day transformation challenge', 'Top 3 transformations win a free month.']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dec')).toHaveLength(3);   // shown as DEC by a text transform
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(3);
  });

  test('on a phone it is the same list', async () => {
    await open(390);
    expect(screen.getByText('30-day transformation challenge')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New event' })).toBeTruthy();
  });

  test('Edit shows the event, saves a change and has no "send as a message" box', async () => {
    await open();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Edit' })[0]);
    await screen.findByText('Edit event');
    expect(screen.getByLabelText('Title').props.value).toBe('Sunday bootcamp');
    expect(timeOf('Time')).toBe('7 am');
    expect(screen.queryByRole('checkbox', { name: 'Also send it to every member as a message' })).toBeNull();
    await type('Title', 'Sunday bootcamp 2'); await type('Details', 'Bring water.');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Event saved');
    await waitFor(() => expect(screen.getByText('Sunday bootcamp 2')).toBeTruthy());
    expect(screen.getByText('07:00 · Bring water.')).toBeTruthy();
    expect(await noticeTitles()).toHaveLength(4);                       // an edit sends nothing
  });

  test('New event starts a week from today, needs a title, and by default also goes out as a message', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'New event' }));
    await screen.findByRole('checkbox', { name: 'Also send it to every member as a message' });
    expect(screen.getByRole('checkbox', { name: 'Also send it to every member as a message' }).props.accessibilityState?.checked).toBe(true);
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Enter the title');
    await type('Title', 'Yoga morning'); await type('Details', 'Mats provided.');
    await pickTime('Time', 6, 30);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Event saved');
    await waitFor(() => expect(screen.getByText('Yoga morning')).toBeTruthy());
    expect(screen.getByText('06:30 · Mats provided.')).toBeTruthy();
    expect(screen.getAllByText('13').length).toBe(2);                    // a week from Sunday 6 Dec is Sunday 13 Dec, next to the bootcamp
    expect(await noticeTitles()).toContain('Yoga morning · 13 Dec');
  });

  test('with the message box unticked, nothing is sent', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'New event' }));
    await type('Title', 'Quiet event');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Also send it to every member as a message' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await toastShows('Event saved');
    await waitFor(() => expect(screen.getByText('Quiet event')).toBeTruthy());
    expect(await noticeTitles()).toHaveLength(4);
  });

  test('Delete removes the event', async () => {
    await open();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Edit' })[1]);
    await screen.findByText('Edit event');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    await toastShows('Deleted');
    await waitFor(() => expect(screen.queryByText('Body composition check')).toBeNull());
    expect(screen.getByText('Sunday bootcamp')).toBeTruthy();
  });
});

describe('Messages', () => {
  const open = (w = 1280) => mountStaff('owner', <MessagesScreen />, 'Welcome to the Sample Gym app', w);

  test('lists the messages newest first, with who each went to, as the old page does', async () => {
    await open();
    expect(screen.getByText('Messages appear in members’ apps. Reminders go only to that member.')).toBeTruthy();
    const want: [string, string, string][] = [
      ['Message', 'Welcome to the Sample Gym app', 'To everyone · 6 Dec · Tick your meals, mark your workouts and log your weight. Your trainer sees it straight away.'],
      ['Payment', 'Membership payment due', 'To Meera Iyer · 6 Dec · Please pay ₹2,800 at the desk or by UPI. Thank you!'],
      ['Payment', 'Membership payment overdue', 'To Divya Krishnan · 6 Dec · Please pay ₹2,800 at the desk or by UPI. Thank you!'],
      ['Missed you', 'We missed you', 'To Arjun Mehta · 5 Dec · Hi Arjun, we missed you at Sample Gym. See you tomorrow! – Priya'],
    ];
    for (const [pill, title, sub] of want) { expect(screen.getAllByText(pill).length).toBeGreaterThan(0); expect(screen.getByText(title)).toBeTruthy(); expect(screen.getByText(sub)).toBeTruthy(); }
    expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(4);
  });

  test('on a phone it is the same list', async () => {
    await open(390);
    expect(screen.getByText('We missed you')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New message' })).toBeTruthy();
  });

  test('New message needs a title and goes to everyone by default', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'New message' }));
    await screen.findByText('Send');
    expect(within(screen.getByRole('combobox', { name: 'Send to' })).getByText('Everyone')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await toastShows('Enter the title');
    await type('Title', 'Gym closed on Sunday'); await type('Message', 'Back on Monday at 5:30.');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await toastShows('Sent');
    await waitFor(() => expect(screen.getByText('Gym closed on Sunday')).toBeTruthy());
    expect(screen.getByText('To everyone · 6 Dec · Back on Monday at 5:30.')).toBeTruthy();
  });

  test('a message to one member says who it went to', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'New message' }));
    await screen.findByText('Send');
    await pick('Send to', /Sameer Khan/);
    await type('Title', 'Your plan is ready');
    await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
    await toastShows('Sent');
    await waitFor(() => expect(screen.getByText('Your plan is ready')).toBeTruthy());
    expect(screen.getByText('To Sameer Khan · 6 Dec')).toBeTruthy();
  });

  test('the delete button removes a message', async () => {
    await open();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Delete' })[3]);
    await toastShows('Deleted');
    await waitFor(() => expect(screen.queryByText('We missed you')).toBeNull());
    expect(screen.getByText('Welcome to the Sample Gym app')).toBeTruthy();
  });
});
