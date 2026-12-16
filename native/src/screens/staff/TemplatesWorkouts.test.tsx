// Week templates (diet and workout) and the Workouts library. The library's expected text and numbers were read from the old web app running on the
// same sample data (localhost:8737, #preview=owner). Clock fixed to Sunday 6 Dec 2026 10:00.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { getClient, setClient } from '@/lib/supabase';
import TemplatesScreen from './TemplatesScreen';
import WorkoutsScreen from './WorkoutsScreen';
import { FAKE, mountStaff, resize } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/staff/diets' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => resize(1280));

const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);
const toastShows = (msg: string) => waitFor(() => expect(screen.getByText(msg)).toBeTruthy());
const val = (label: string) => screen.getByLabelText(label).props.value as string;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MEALS = ['Breakfast', 'Mid-morning', 'Lunch', 'Evening snack', 'Dinner'];
const filled = () => MEALS.reduce((n, m) => n + DAYS.filter((d) => val(d + ' ' + m)).length, 0);
const pick = async (field: string, option: string) => { await fireEvent.press(screen.getByRole('combobox', { name: field })); await fireEvent.press(await screen.findByRole('radio', { name: option })); };
const dietTemplate = async (name: string) => (await getClient().from('fq_diet_templates').select('*').eq('name', name).maybeSingle()).data as
  { meals: { diet_type: string; day: number; meal: string; items: string; kcal: number | null; protein_g: number | null }[] } | null;
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

describe('Diet templates', () => {
  const open = (role: 'owner' | 'trainer' = 'owner', w = 1280) => mountStaff(role, <TemplatesScreen />, 'Copy from Non-veg', w);
  const blank = async () => { await press('New template'); await waitFor(() => expect(val('Template name')).toBe('')); };

  test('opens the first template by name, on its vegetarian week', async () => {
    await open();
    expect(screen.getByRole('combobox', { name: 'Template' }).props.accessibilityValue.text).toBe('Muscle gain');
    expect(val('Template name')).toBe('Muscle gain');
    expect(screen.getByRole('radio', { name: 'Vegetarian' }).props.accessibilityState.selected).toBe(true);
    expect(filled()).toBe(35);
    for (const d of ['Mon', 'Sun']) expect(screen.getByText(d)).toBeTruthy();          // weekdays, no dates
  });

  test('a trainer can switch template and see its non-veg week', async () => {
    await open('trainer');
    await pick('Template', 'Weight loss');
    await waitFor(() => expect(val('Monday Breakfast')).toBe('Moong dal chilla ×2, mint chutney'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    expect(val('Monday Breakfast')).toBe('Egg-white omelette (4), 2 toast');
    expect(val('Monday Breakfast kcal')).toBe('320');
  });

  test('on a phone one day of meals shows at a time', async () => {
    await open('owner', 390);
    expect(val('Monday Breakfast').length).toBeGreaterThan(3); expect(screen.queryByLabelText('Friday Lunch')).toBeNull();
    await press('Friday, filled');
    expect(val('Friday Lunch').length).toBeGreaterThan(3); expect(screen.queryByLabelText('Monday Breakfast')).toBeNull();
  });

  test('a new template needs a name, a meal, and a name not already used', async () => {
    await open(); await blank();
    expect(filled()).toBe(0);
    await press('Save template'); await toastShows('Name the template before saving');
    await type('Template name', 'weight LOSS'); await press('Save template'); await toastShows('There is already a template with that name');
    await type('Template name', 'Mine'); await press('Save template'); await toastShows('Add at least one meal before saving');
    expect(await dietTemplate('Mine')).toBeNull();
  });

  test('saving keeps both versions, only the meals with text, with their kcal and protein', async () => {
    await open(); await blank();
    await type('Template name', '  Cutting  ');
    await type('Monday Breakfast', '  Roti x2  '); await type('Monday Breakfast kcal', '300'); await type('Monday Breakfast protein', '12');
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    await type('Friday Dinner', 'Fish curry');
    await press('Save template'); await toastShows('Template saved');
    expect((await dietTemplate('Cutting'))!.meals).toEqual([
      { diet_type: 'veg', day: 0, meal: 'breakfast', items: 'Roti x2', kcal: 300, protein_g: 12 },
      { diet_type: 'nonveg', day: 4, meal: 'dinner', items: 'Fish curry', kcal: null, protein_g: null }]);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Template' }).props.accessibilityValue.text).toBe('Cutting'));
  });

  test('“Copy from Vegetarian” fills an empty non-veg week straight away', async () => {
    await open(); await blank();
    await type('Monday Lunch', 'Dal rice'); await type('Tuesday Lunch', 'Paneer');
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    await press('Copy from Vegetarian'); await toastShows('Copied 2 meals from Vegetarian. Change what differs, then press Save.');
    expect(val('Monday Lunch')).toBe('Dal rice'); expect(val('Tuesday Lunch')).toBe('Paneer');
  });

  test('on a full template one press makes the two the same', async () => {
    await open();                                                             // Muscle gain has both weeks filled
    const veg = val('Monday Breakfast');
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    expect(val('Monday Breakfast')).not.toBe(veg);
    await press('Copy from Vegetarian'); await toastShows('Copied 35 meals from Vegetarian. Change what differs, then press Save.');
    expect(val('Monday Breakfast')).toBe(veg);
  });

  test('says so when the other version is empty', async () => {
    await open(); await blank();
    await press('Copy from Non-veg'); await toastShows('Non-veg has no meals yet, so there is nothing to copy');
  });

  test('a new template can start as a copy of another, saved under its own name', async () => {
    await open(); await blank();
    await type('Template name', 'Cutting');
    await press('Copy from template'); await screen.findByRole('combobox', { name: 'Copy from' });
    await pick('Copy from', 'Weight loss'); await press('Copy');
    await toastShows('Copied from Weight loss. Press Save to keep it.');
    expect(val('Template name')).toBe('Cutting'); expect(val('Monday Breakfast')).toBe('Moong dal chilla ×2, mint chutney');
    await press('Save template'); await toastShows('Template saved');
    expect((await dietTemplate('Cutting'))!.meals).toEqual((await dietTemplate('Weight loss'))!.meals);
  });

  test('Delete asks twice', async () => {
    await open();
    await press('Delete'); expect(await dietTemplate('Muscle gain')).toBeTruthy();
    await press('Delete for good?'); await toastShows('Template deleted');
    expect(await dietTemplate('Muscle gain')).toBeNull();
  });

  describe('Paste from sheet', () => {
    const paste = async (text: string) => {
      await press('Paste from sheet');
      await screen.findByText('Paste from a spreadsheet');
      await fireEvent.changeText(screen.getByLabelText('Rows'), text);
      await press('Fill the template');
    };
    test('fills the matching meals of the diet on screen', async () => {
      await open(); await blank();
      await paste('Mon\tBreakfast\tPoha\t300\nTue,Lunch,"Rice, dal",450\nxyz\tBreakfast\tignored\t1');
      await toastShows('2 meals filled. Press Save.');
      expect(val('Monday Breakfast')).toBe('Poha'); expect(val('Monday Breakfast kcal')).toBe('300'); expect(val('Tuesday Lunch')).toBe('Rice, dal');
      await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
      expect(filled()).toBe(0);
    });
    test('says when no row matched', async () => {
      await open();
      await paste('Day,Meal,Items\nsome words');
      await toastShows('No rows matched the format');
    });
  });
});

describe('Workout week templates', () => {
  const open = async () => {
    await mountStaff('trainer', <WorkoutsScreen />, 'Full body A');
    await fireEvent.press(screen.getByRole('radio', { name: 'Week templates' }));
    await screen.findByLabelText('Monday title');
  };
  const saved = async (name: string) => (await getClient().from('fq_workout_templates').select('*').eq('name', name).maybeSingle()).data as
    { days: { day: number; title: string; exercises: unknown[]; workout_id: string | null }[] } | null;

  test('shows the seven days of the first template, rest days empty', async () => {
    await open();
    expect(val('Template name')).toBe('Beginner 3 day');
    expect(val('Monday title')).toBe('Full body A'); expect(val('Tuesday title')).toBe('');
    expect(screen.getByRole('combobox', { name: 'Tuesday workout' }).props.accessibilityValue.text).toBe('Rest day');
    expect(screen.getByRole('combobox', { name: 'Monday workout' }).props.accessibilityValue.text).toBe('Full body A');
  });

  test('a new week can start as a copy of another', async () => {
    await open();
    await press('New template'); await waitFor(() => expect(val('Template name')).toBe(''));
    await type('Template name', 'Beginner copy');
    await press('Copy from template'); await screen.findByRole('combobox', { name: 'Copy from' }); await press('Copy');
    await toastShows('Copied from Beginner 3 day. Press Save to keep it.');
    expect(val('Monday title')).toBe('Full body A');
    await press('Save template'); await toastShows('Template saved');
    expect((await saved('Beginner copy'))!.days).toEqual((await saved('Beginner 3 day'))!.days);
  });

  test('on a phone one day shows at a time, picked from the strip', async () => {
    await mountStaff('trainer', <WorkoutsScreen />, 'Full body A', 390);
    await fireEvent.press(screen.getByRole('radio', { name: 'Week templates' }));
    await screen.findByLabelText('Monday title');
    expect(screen.queryByLabelText('Wednesday title')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tuesday, empty' })).toBeTruthy();
    await press('Wednesday, filled');
    expect(val('Wednesday title')).toBe('Push'); expect(screen.queryByLabelText('Monday title')).toBeNull();
    await type('Wednesday title', 'Push heavy');
    await press('Save template'); await toastShows('Template saved');
    await waitFor(() => expect(val('Wednesday title')).toBe('Push heavy'));          // still on Wednesday after saving
  });

  test('Custom workout starts empty, from a rest day or from a library workout', async () => {
    await open();
    const chosen = (d: string) => screen.getByRole('combobox', { name: d + ' workout' }).props.accessibilityValue.text;
    await pick('Tuesday workout', 'Custom workout');                                 // a rest day
    expect(chosen('Tuesday')).toBe('Custom workout');
    await press('Save template'); await toastShows('Give Tuesday a title, or choose Rest day');
    await type('Monday note', 'Old note');
    await pick('Monday workout', 'Custom workout');                                  // had Full body A
    expect(chosen('Monday')).toBe('Custom workout');
    expect([val('Monday title'), val('Monday exercises'), val('Monday note')]).toEqual(['', '', '']);
    await type('Monday title', 'Mine'); await pick('Monday workout', 'Custom workout');
    expect(val('Monday title')).toBe('Mine');                                        // choosing it again keeps what was typed
    await pick('Tuesday workout', 'Rest day'); expect(chosen('Tuesday')).toBe('Rest day');
  });

  test('a new week from the library and by hand, saving only the training days', async () => {
    await open();
    await press('New template'); await waitFor(() => expect(val('Template name')).toBe(''));
    await type('Template name', 'Two day');
    await press('Save template'); await toastShows('Add at least one workout before saving');
    await pick('Monday workout', 'Push');
    expect(val('Monday title')).toBe('Push'); expect(val('Monday exercises')).toContain('Bench press | 5 × 5');
    await type('Thursday exercises', 'Run | 20 min');
    await press('Save template'); await toastShows('Give Thursday a title, or choose Rest day');
    await type('Thursday title', 'Cardio');
    await press('Save template'); await toastShows('Template saved');
    const days = (await saved('Two day'))!.days;
    expect(days.map((d) => [d.day, d.title])).toEqual([[0, 'Push'], [3, 'Cardio']]);
    expect(days[0].workout_id).toBeTruthy(); expect(days[1].workout_id).toBeNull();
  });
});

describe('Workouts', () => {
  const open = (w = 1280) => mountStaff('owner', <WorkoutsScreen />, 'Full body A', w);
  const card = (name: string) => screen.getByText(name).parent!;
  const LIB: [string, string, [string, string][]][] = [
    ['Full body A', 'Strength · 50 min', [['Goblet squat', '4 × 10'], ['Dumbbell bench press', '4 × 10'], ['Seated row', '3 × 12'], ['Romanian deadlift', '3 × 10'], ['Plank', '3 × 40 s']]],
    ['HIIT 30 + core', 'Fat loss · 30 min', [['Air bike sprints', '10 × 20 s'], ['Kettlebell swings', '4 × 15'], ['Burpees', '3 × 10'], ['Dead bug', '3 × 12 each side']]],
    ['Legs', 'Muscle gain · 60 min', [['Back squat', '5 × 5'], ['Bulgarian split squat', '3 × 8 each leg'], ['Leg extension', '3 × 12'], ['Calf raise', '4 × 15']]],
    ['Lower body + incline walk', 'Fat loss · 55 min', [['Leg press', '4 × 12'], ['Walking lunges', '3 × 12 each leg'], ['Leg curl', '3 × 12'], ['Incline walk', '20 min at 10%']]],
    ['Mobility and recovery', 'Recovery · 30 min', [['Mobility flow', '15 min'], ['Foam rolling', '10 min'], ['Easy cycling', '10 min']]],
    ['Pull', 'Muscle gain · 60 min', [['Deadlift', '5 × 5'], ['Lat pulldown', '4 × 10'], ['Chest-supported row', '4 × 10'], ['Hammer curl', '3 × 12']]],
    ['Push', 'Muscle gain · 60 min', [['Bench press', '5 × 5'], ['Shoulder press', '4 × 8'], ['Cable fly', '3 × 12'], ['Assisted dips', '3 × 8']]],
  ];

  test('lists the library by name, each with its focus, minutes and exercises, as the old page does', async () => {
    await open();
    expect(screen.getByText('Your library. Pick one when planning a member’s day.')).toBeTruthy();
    const flat = JSON.stringify(screen.toJSON()), at = LIB.map(([n]) => flat.indexOf('"' + n + '"'));
    expect(at.every((i) => i >= 0)).toBe(true); expect([...at].sort((a, b) => a - b)).toEqual(at);
    for (const [name, line, exs] of LIB) {
      const c = within(card(name));
      expect(c.getByText(line)).toBeTruthy();
      for (const [e, sets] of exs) expect(within(c.getByText(e).parent!).getByText(sets)).toBeTruthy();      // the sets sit in the same row as the exercise
    }
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(7); expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(7);
  });

  test('on a phone the cards stack', async () => {
    await open(390);
    expect(screen.getByText('Push')).toBeTruthy(); expect(screen.getByRole('button', { name: 'New workout' })).toBeTruthy();
  });

  test('Edit shows the workout with its exercises one per line, and a change shows on the card', async () => {
    await open();
    await fireEvent.press(within(card('Legs')).getByRole('button', { name: 'Edit' }));
    await screen.findByText('Edit workout');
    expect(val('Name')).toBe('Legs'); expect(val('Focus')).toBe('Muscle gain'); expect(val('Minutes')).toBe('60');
    expect(val('Exercises: one per line, “name | sets”')).toBe('Back squat | 5 × 5\nBulgarian split squat | 3 × 8 each leg\nLeg extension | 3 × 12\nCalf raise | 4 × 15');
    await type('Minutes', '65'); await type('Exercises: one per line, “name | sets”', 'Back squat | 5 x 5\nHip thrust | 4 x 10\nPlank');
    await fireEvent.press(screen.getByRole('button', { name: 'Save workout' }));
    await toastShows('Workout saved');
    await waitFor(() => expect(screen.getByText('Hip thrust')).toBeTruthy());
    const c = within(card('Legs'));
    expect(c.getByText('Muscle gain · 65 min')).toBeTruthy(); expect(c.getByText('4 x 10')).toBeTruthy(); expect(c.getByText('Plank')).toBeTruthy();
    expect(c.queryByText('Calf raise')).toBeNull();
  });

  test('New workout starts blank, needs a name, and the new workout joins the list', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'New workout' }));
    await screen.findByText('New workout', { exact: true }).catch(() => undefined);
    await screen.findByLabelText('Exercises: one per line, “name | sets”');
    expect(val('Name')).toBe(''); expect(val('Exercises: one per line, “name | sets”')).toBe('');
    await fireEvent.press(screen.getByRole('button', { name: 'Save workout' }));
    await toastShows('Enter the name');
    await type('Name', 'Core burner'); await type('Focus', 'Fat loss'); await type('Minutes', '20');
    await type('Exercises: one per line, “name | sets”', 'Crunch | 3 x 20\n\n  Leg raise | 3 x 15  \nPlank');
    await fireEvent.press(screen.getByRole('button', { name: 'Save workout' }));
    await toastShows('Workout saved');
    await waitFor(() => expect(screen.getByText('Core burner')).toBeTruthy());
    const c = within(card('Core burner'));
    expect(c.getByText('Fat loss · 20 min')).toBeTruthy(); expect(c.getByText('Crunch')).toBeTruthy(); expect(c.getByText('3 x 20')).toBeTruthy(); expect(c.getByText('Leg raise')).toBeTruthy(); expect(c.getByText('Plank')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(8);
  });

  test('Delete removes the workout straight away', async () => {
    await open();
    await fireEvent.press(within(card('Pull')).getByRole('button', { name: 'Delete' }));
    await toastShows('Deleted');
    await waitFor(() => expect(screen.queryByText('Chest-supported row')).toBeNull());
    expect(screen.getByText('Push')).toBeTruthy(); expect(screen.getAllByRole('button', { name: 'Delete' })).toHaveLength(6);
  });
});
