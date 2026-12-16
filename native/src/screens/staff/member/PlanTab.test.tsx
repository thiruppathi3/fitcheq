// The Diet and workouts tab, ported from the old click-through checks ("plan a day for Rahul", "copy to the next 3 days", "modify a planned day",
// "apply a template", "Arjun: today"). Sample data, clock fixed to Sunday 6 Dec 2026 10:00.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { getClient, setClient } from '@/lib/supabase';
import { FAKE, mountStaff, resize } from '../testUtils';
import { usePeople } from '../StaffContext';
import MemberPage from './MemberPage';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/members' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

function Page({ phone, day }: { phone: string; day?: string }) {
  const people = usePeople(), m = people.data?.members.find((x) => x.p.phone === phone);
  return m ? <MemberPage id={m.profile_id} day={day} /> : null;
}
const RAHUL = '9000000105', ARJUN = '9000000101';
const show = (role: 'owner' | 'trainer', phone: string, ready: string, day?: string, width = 1280) => mountStaff(role, <Page phone={phone} day={day} />, ready, width);
const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);
const val = (label: string) => screen.getByLabelText(label).props.value as string;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const toastShows = (msg: string) => waitFor(() => expect(screen.getByText(msg)).toBeTruthy());
const strip = (name: string) => within(screen.getByRole('button', { name }));
const pick = async (field: string, option: RegExp) => { await fireEvent.press(screen.getByRole('combobox', { name: field })); await fireEvent.press(await screen.findByRole('radio', { name: option })); };
const MON = 'Plan for Mon 7', TUE = 'Plan for Tue 8', WED = 'Plan for Wed 9', TODAY = 'Plan for Today 6';

describe('the day strip', () => {
  test('shows 14 days from 3 days ago, with each day’s meals and workout', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    const days = screen.getAllByRole('button', { name: /^Plan for / });
    expect(days).toHaveLength(14);
    expect(days[0].props.accessibilityLabel).toBe('Plan for Thu 3'); expect(days[3].props.accessibilityLabel).toBe(TODAY); expect(days[13].props.accessibilityLabel).toBe('Plan for Wed 16');
    expect(strip(TODAY).getByText('5 meals')).toBeTruthy();
    expect(strip(TODAY).getByText('rest')).toBeTruthy();
    expect(strip('Plan for Thu 3').getByText('Mobility and recovery')).toBeTruthy();
    expect(strip('Plan for Sun 13').getByText('no meals')).toBeTruthy();
  });

  test('opens on today, and on the day a "Plan" link names', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07');
    expect(screen.getByRole('button', { name: MON }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByText('Monday, 7 Dec 2026')).toBeTruthy();
  });

  test('picking another day shows that day', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    expect(screen.getByText('Today, 6 Dec 2026')).toBeTruthy();
    await fireEvent.press(button(TUE));
    expect(screen.getByText('Tuesday, 8 Dec 2026')).toBeTruthy();
    expect(screen.getByText('Save Tue 8')).toBeTruthy();
  });
});

describe('planning a day (Rahul has no meals for the next 3 days)', () => {
  test('opens an empty day with all five meals and the workout fields', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07');
    for (const n of ['Breakfast', 'Mid-morning', 'Lunch', 'Evening snack', 'Dinner']) { expect(val(n)).toBe(''); expect(screen.getByLabelText(n + ' kcal')).toBeTruthy(); expect(screen.getByLabelText(n + ' protein')).toBeTruthy(); }
    expect(screen.getByText(/^Meals for Rahul/)).toBeTruthy(); expect(screen.getByText('(vegetarian)')).toBeTruthy();
    expect(val('Title')).toBe('Push');                                                   // the workout is already planned, the meals are not
    expect(screen.getByLabelText('Title').props.placeholder).toBe('Leave empty for a rest day');
  });
});

describe('saving a day', () => {
  const plan = async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07');
    await type('Breakfast', 'Oats 60 g, 2 eggs, banana'); await type('Breakfast kcal', '450'); await type('Breakfast protein', '25');
    await type('Lunch', 'Rice 1 cup, chicken 150 g, dal'); await type('Lunch kcal', '650');
    await type('Dinner', '3 chapati, paneer 100 g'); await type('Dinner kcal', '600');
  };

  test('picking a library workout fills the title and the exercises', async () => {
    await plan();
    await pick('From the library', /^Push$/);
    expect(val('Title')).toBe('Push'); expect(val('Exercises: one per line, “name | sets”')).toContain('Bench press');
  });

  test('saving tells the trainer the member sees it, and the day shows again with the strip updated', async () => {
    await plan();
    await pick('From the library', /^Push$/);
    await type('Exercises: one per line, “name | sets”', val('Exercises: one per line, “name | sets”') + '\nTriceps pushdown | 3 x 12');
    await fireEvent.press(button('Save Mon 7'));
    await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('3 meals')).toBeTruthy());
    expect(strip(MON).getByText('Push')).toBeTruthy();
    expect(val('Breakfast')).toContain('Oats'); expect(val('Breakfast kcal')).toBe('450'); expect(val('Breakfast protein')).toBe('25'); expect(val('Title')).toBe('Push'); expect(val('Exercises: one per line, “name | sets”')).toContain('Triceps');
    expect(screen.getByText('1700 kcal · 25 g protein')).toBeTruthy();
  });

  test('copying to other days: the next 3 are picked, and each gets the meals and workout', async () => {
    await plan(); await pick('From the library', /^Push$/);
    await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('3 meals')).toBeTruthy());
    await fireEvent.press(button('Copy to other days'));
    await screen.findByText('Copy Monday 7 to other days');
    expect(screen.getByText('Replaces what is planned on the days you pick. Ticks and marks already made are kept.')).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Meals (3)' })).toBeTruthy(); expect(screen.getByRole('checkbox', { name: 'Workout (Push)' })).toBeTruthy();
    const days = screen.getAllByRole('checkbox', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+$/ });
    expect(days.filter((d) => d.props.accessibilityState.checked)).toHaveLength(3);
    expect(days.map((d) => d.props.accessibilityLabel).slice(0, 4)).toEqual(['Tue 8', 'Wed 9', 'Thu 10', 'Fri 11']);
    await fireEvent.press(screen.getByRole('button', { name: 'Copy' }));
    await toastShows('Copied to 3 days');
    await waitFor(() => expect(strip(TUE).getByText('3 meals')).toBeTruthy());
    for (const d of [TUE, WED, 'Plan for Thu 10']) { expect(strip(d).getByText('3 meals')).toBeTruthy(); expect(strip(d).getByText('Push')).toBeTruthy(); }
    expect(strip('Plan for Fri 11').getByText('no meals')).toBeTruthy();
    expect(screen.getAllByText('3 meals · 1700 kcal').length).toBe(3);                // the "Next 3 days" cards
  });

  test('copy asks for at least one day and at least one of meals or workout', async () => {
    await plan(); await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('3 meals')).toBeTruthy());
    await fireEvent.press(button('Copy to other days')); await screen.findByText('Copy Monday 7 to other days');
    for (const d of ['Tue 8', 'Wed 9', 'Thu 10']) await fireEvent.press(screen.getByRole('checkbox', { name: d }));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy' })); await toastShows('Pick at least one day');
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Tue 8' })); await fireEvent.press(screen.getByRole('checkbox', { name: 'Meals (3)' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Workout (Push)' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy' })); await toastShows('Choose meals or workout to copy');
  });

  test('copying a day with neither meals nor a workout is refused before the form opens', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-13');                            // a Sunday: rest day, no meals
    await fireEvent.press(button('Copy to other days'));
    await toastShows('Save this day first, then copy it');
    expect(screen.queryByText(/^Copy .* to other days$/)).toBeNull();
  });
});

describe('changing a planned day', () => {
  async function planned() {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07');
    await type('Breakfast', 'Oats'); await type('Lunch', 'Rice and dal'); await type('Dinner', 'Chapati and paneer');
    await pick('From the library', /^Push$/);
    await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('3 meals')).toBeTruthy());
  }

  test('a new workout, a cleared dinner and a new snack keep it at 3 meals', async () => {
    await planned();
    await type('Title', 'Pull'); await type('Exercises: one per line, “name | sets”', 'Lat pulldown | 4 x 10\nRow | 4 x 10');
    await type('Dinner', ''); await type('Evening snack', 'Roasted chana 40 g'); await type('Evening snack kcal', '150');
    await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('Pull')).toBeTruthy());
    expect(strip(MON).getByText('3 meals')).toBeTruthy();
    expect(val('Title')).toBe('Pull'); expect(val('Exercises: one per line, “name | sets”')).toMatch(/^Lat pulldown/); expect(val('Dinner')).toBe(''); expect(val('Evening snack')).toContain('chana');
  });

  test('clearing the title makes it a rest day', async () => {
    await planned();
    await type('Title', '');
    await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('rest')).toBeTruthy());
  });

  test('on a day with meals but no workout, the workout box in the copy form is off and cannot be ticked', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-13');
    await type('Breakfast', 'Oats'); await fireEvent.press(button('Save Sun 13')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip('Plan for Sun 13').getByText('1 meals')).toBeTruthy());
    await fireEvent.press(button('Copy to other days')); await screen.findByText('Copy Sunday 13 to other days');
    const w = screen.getByRole('checkbox', { name: 'Workout (rest day)' });
    expect(w.props.accessibilityState.disabled).toBe(true); expect(w.props.accessibilityState.checked).toBe(false);
  });

  test('a card under "Next 3 days" opens that day', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    await fireEvent.press(button('Open Tuesday 8'));
    expect(screen.getByText('Tuesday, 8 Dec 2026')).toBeTruthy();
    expect(screen.getByRole('button', { name: TUE }).props.accessibilityState.selected).toBe(true);
  });
});

describe('Apply template', () => {
  const pick = async (field: string, option: string) => { await fireEvent.press(screen.getByRole('combobox', { name: field })); await fireEvent.press(await screen.findByRole('radio', { name: option })); };
  const open = async () => { await fireEvent.press(button('Apply template')); await screen.findByRole('combobox', { name: 'Diet template' }); };
  const chosen = (field: string) => screen.getByRole('combobox', { name: field }).props.accessibilityValue.text;
  const apply = () => fireEvent.press(screen.getByRole('button', { name: 'Apply' }));

  test('opens on the member’s diet, the day on screen, one week, keeping what is planned', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07'); await open();
    expect(chosen('Diet')).toBe('Vegetarian'); expect(chosen('Start date')).toBe('Mon, 7 Dec 2026'); expect(chosen('How long')).toBe('1 week'); expect(chosen('Days already planned')).toBe('Keep them');
    await apply(); await toastShows('Choose a diet or workout template');
  });

  test('a diet template fills the week, and a meal can then be changed for this member only', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07'); await open();
    await pick('Diet template', 'Weight loss'); await apply();
    await toastShows('Applied: meals on 7 days, workouts on 0 days');
    await waitFor(() => expect(strip(TUE).getByText('5 meals')).toBeTruthy());
    await waitFor(() => expect(val('Breakfast')).toBe('Moong dal chilla ×2, mint chutney'));
    await type('Breakfast', 'Dosa x2'); await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    const { data } = await getClient().from('fq_diet_templates').select('*').eq('name', 'Weight loss').single();
    expect((data as { meals: { items: string }[] }).meals[0].items).toBe('Moong dal chilla ×2, mint chutney');
  });

  test('keep leaves a planned day alone; replace overwrites it', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07');
    await type('Breakfast', 'My own breakfast'); await fireEvent.press(button('Save Mon 7')); await toastShows('Saved. Rahul sees it now.');
    await waitFor(() => expect(strip(MON).getByText('1 meals')).toBeTruthy());
    await open(); await pick('Diet template', 'Weight loss'); await apply();
    await toastShows('Applied: meals on 6 days, workouts on 0 days');
    expect(val('Breakfast')).toBe('My own breakfast');
    await open(); await pick('Diet template', 'Weight loss'); await pick('Days already planned', 'Replace them'); await apply();
    await toastShows('Applied: meals on 7 days, workouts on 0 days');
    await waitFor(() => expect(val('Breakfast')).toBe('Moong dal chilla ×2, mint chutney'));
  });

  test('a workout template with replace sets training days and clears rest days', async () => {
    await show('trainer', RAHUL, 'Rahul Nair', '2026-12-07'); await open();
    await pick('Workout template', 'Beginner 3 day'); await pick('Days already planned', 'Replace them'); await apply();
    await toastShows('Applied: meals on 0 days, workouts on 3 days');
    await waitFor(() => expect(strip(MON).getByText('Full body A')).toBeTruthy());
    expect(strip(TUE).getByText('rest')).toBeTruthy();
  });
});

describe('marking meals and the workout (Arjun)', () => {
  test('today’s own meals are loaded, with each meal’s mark shown', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    expect(val('Breakfast').length).toBeGreaterThan(3);
    expect(screen.getAllByRole('button', { name: /^(Breakfast|Mid-morning|Lunch|Evening snack|Dinner) (Had|Skipped|Not marked)$/ })).toHaveLength(5);
  });

  test('a meal’s mark goes Had, Skipped, then back to Not marked', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    const b = () => screen.getByRole('button', { name: /^Dinner (Had|Skipped|Not marked)$/ });
    const start = b().props.accessibilityLabel as string;
    const order = ['Not marked', 'Had', 'Skipped'], next = (l: string) => order[(order.indexOf(l.replace('Dinner ', '')) + 1) % 3];
    let cur = start;
    for (let i = 0; i < 3; i++) { await fireEvent.press(b()); cur = 'Dinner ' + next(cur); await waitFor(() => expect(b().props.accessibilityLabel).toBe(cur)); }
    expect(b().props.accessibilityLabel).toBe(start);
  });

  test('a future day has no marks, only "Planned"', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    await fireEvent.press(button('Open Tomorrow 7'));
    expect(screen.queryAllByRole('button', { name: /^(Breakfast|Lunch|Dinner) (Had|Skipped|Not marked)$/ })).toHaveLength(0);
  });

  test('the workout can be marked done, changed to skipped, and cleared', async () => {
    await show('trainer', ARJUN, 'Arjun Mehta');
    // a day with a workout that is not in the future (the week ahead is not marked)
    const days = screen.getAllByRole('button', { name: /^Plan for / }).filter((d) => !within(d).queryByText('rest') && !/Today|Mon 7|Tue 8|Wed 9|Thu 10|Fri 11|Sat 12|Sun 13|Mon 14|Tue 15|Wed 16/.test(d.props.accessibilityLabel));
    expect(days.length).toBeGreaterThan(0);
    await fireEvent.press(days[0]);
    await screen.findByRole('button', { name: 'Done' });
    const state = () => [...new Set(screen.queryAllByText(/^(Marked done|Marked skipped|Not marked yet)$/).map((n) => n.children.join('')))].join();   // the toast repeats the words
    const press = async (name: string, then: string) => { await fireEvent.press(screen.getByRole('button', { name })); await waitFor(() => expect(state()).toBe(then)); };
    expect(state()).toBe('Marked done');                       // past workouts in the sample data were done
    await press('Done', 'Not marked yet');                     // pressing the mark that is already set clears it
    await press('Done', 'Marked done');
    await press('Skipped', 'Marked skipped');                  // and it can be changed
    await press('Skipped', 'Not marked yet');
  });

  test('the owner can plan a member’s diet too', async () => {
    await show('owner', '9000000104', 'Divya Krishnan');
    expect(screen.getByLabelText('Breakfast')).toBeTruthy(); expect(screen.getByRole('button', { name: /^Save / })).toBeTruthy();
  });
});

test('on a phone the meal rows and the three next-day cards stack', async () => {
  await show('trainer', ARJUN, 'Arjun Mehta', undefined, 390);
  expect(screen.getByLabelText('Breakfast')).toBeTruthy(); expect(screen.getByLabelText('Breakfast kcal')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(3);
});

