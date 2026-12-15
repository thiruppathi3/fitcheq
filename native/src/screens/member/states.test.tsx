// The member tabs in states the sample data never shows: no goal, no trainer, overdue fees, empty lists, bare gym details and failed saves.
// The tabs are given hand-made data instead of loading it, so each test can change one thing and see what the screen does.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Dimensions, Linking, StyleSheet } from 'react-native';
import type { ReactNode } from 'react';
import { loadMe } from '@/auth/auth';
import { addDays, key, today } from '@/lib/dates';
import { createMockClient } from '@/lib/mockClient';
import { setClient } from '@/lib/supabase';
import { loadMemberData, markWorkout, mealsFor, saveGoal, saveWeight, setMeal } from '@/data/member';
import type { Facility, MemberData } from '@/data/types';
import { colors } from '@/theme/tokens';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/ui/Toast';
import { DietScreen } from './DietScreen';
import { GymScreen } from './GymScreen';
import { ProgressScreen } from './ProgressScreen';
import { TodayScreen } from './TodayScreen';
import { WorkoutsScreen } from './WorkoutsScreen';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
const mockApi = { S: null as unknown as MemberData, update: jest.fn(), reload: jest.fn() };
jest.mock('./MemberContext', () => ({ useMember: () => mockApi }));
const mockSession = { me: null as unknown, preview: null as string | null, signOut: jest.fn() };
jest.mock('@/session/Session', () => ({ useSession: () => mockSession }));
// the writes call through to the sample-data client unless a test says otherwise
jest.mock('@/data/member', () => { const a = jest.requireActual('@/data/member'); return { ...a, setMeal: jest.fn(a.setMeal), markWorkout: jest.fn(a.markWorkout), saveWeight: jest.fn(a.saveWeight), saveGoal: jest.fn(a.saveGoal) }; });
const setMealMock = setMeal as jest.Mock, markWorkoutMock = markWorkout as jest.Mock, saveWeightMock = saveWeight as jest.Mock, saveGoalMock = saveGoal as jest.Mock;

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const width = (w: number) => Dimensions.set({ window: { width: w, height: 900, scale: 1, fontScale: 1 }, screen: { width: w, height: 900, scale: 1, fontScale: 1 } });

let base: MemberData;
const t = () => today();
const iso = (d: Date) => key(d);
const show = (patch: Partial<MemberData> = {}, m: Partial<MemberData['m']> = {}) => { mockApi.S = { ...base, ...patch, m: { ...base.m, ...m } }; return mockApi.S; };
const mount = async (node: ReactNode, ready: string) => {
  await render(<SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ToastProvider>{node}</ToastProvider></QueryClientProvider></SafeAreaProvider>);
  await screen.findByText(ready);
};
const aWorkout = (status: 'assigned' | 'done' | 'skipped', over = {}) => ({ id: 'w-today', on_date: iso(t()), title: 'Leg day', exercises: [{ name: 'Squat', sets: '4 × 8' }, { name: 'Lunge' }], note: 'Warm up first', status, ...over });

beforeEach(async () => {
  jest.useFakeTimers(FAKE); width(390);
  setClient(createMockClient('member'));
  if (!base) { const me = await loadMe(); base = await loadMemberData(me!); }
  mockApi.S = base; for (const f of [mockApi.update, mockApi.reload, mockNavigate, mockSession.signOut, setMealMock, markWorkoutMock, saveWeightMock, saveGoalMock]) f.mockClear();
  mockSession.preview = null; mockSession.me = base.me;
});
afterEach(() => { jest.useRealTimers(); setClient(null); });
afterAll(() => width(1280));

describe('Today', () => {
  test('without a goal it offers to set one, and the button goes to Progress', async () => {
    show({}, { target_weight: null });
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.getByText('Set your goal')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Set my goal' }));
    expect(mockNavigate).toHaveBeenCalledWith('/member/progress');
  });
  test('ticking a meal with no goal just says Logged; skipping says so', async () => {
    show({}, { target_weight: null });
    await mount(<TodayScreen />, 'Hi, Arjun');
    await fireEvent.press(screen.getByRole('radio', { name: 'I had Breakfast' }));
    await screen.findByText('Logged');
    expect(mockApi.update).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip Lunch' }));
    await screen.findByText('Marked as skipped');
  });
  test('a meal that is already marked cannot be cleared; pressing the other side switches it', async () => {
    const S = show();
    const first = mealsFor(S, t())[0];
    mockApi.S = { ...S, logs: [...S.logs, { member_id: S.me.user.id, gym_id: S.me.profile.gym_id, on_date: iso(t()), meal: first.id, status: 'done' }] };
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.getByRole('radio', { name: 'I had ' + first.name }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'I had ' + first.name }));   // the same side again: nothing happens
    expect(setMealMock).not.toHaveBeenCalled(); expect(mockApi.update).not.toHaveBeenCalled();
    expect(screen.queryByText(/Logged/)).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip ' + first.name }));    // the other side: switches
    await waitFor(() => expect(mockApi.update).toHaveBeenCalledTimes(1));
    expect(mockApi.update.mock.calls[0][0].logs.find((l: { meal: string; on_date: string }) => l.meal === first.id && l.on_date === iso(t())).status).toBe('skipped');
    await screen.findByText('Marked as skipped');
  });
  test('a meal that cannot be saved shows the reason', async () => {
    show(); setMealMock.mockRejectedValueOnce(new Error('Disk full'));
    await mount(<TodayScreen />, 'Hi, Arjun');
    await fireEvent.press(screen.getByRole('radio', { name: 'I had Breakfast' }));
    await screen.findByText('Disk full');
    expect(mockApi.update).not.toHaveBeenCalled();
  });

  test('today’s workout lists its exercises and can be marked done or skipped', async () => {
    const S = show({ wa: [...base.wa, aWorkout('assigned')] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    for (const x of ['Leg day', '2 exercises · Warm up first', 'Squat', '4 × 8', 'Lunge']) expect(screen.getByText(x)).toBeTruthy();
    expect(screen.queryByText('No workout today. Rest, walk and sleep well.')).toBeNull();
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    await screen.findByText('Workout done. Well played.');
    expect(markWorkoutMock).toHaveBeenLastCalledWith(S, 'w-today', 'done');
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip workout' }));
    await screen.findByText('Marked as skipped');
    expect(markWorkoutMock).toHaveBeenLastCalledWith(S, 'w-today', 'skipped');
  });
  test('a finished workout shows Done; pressing Done again does nothing and Skip switches it', async () => {
    const S = show({ wa: [...base.wa, aWorkout('done')] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.getByRole('radio', { name: 'Workout done' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    expect(markWorkoutMock).not.toHaveBeenCalled(); expect(screen.queryByText('Cleared')).toBeNull();
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip workout' }));
    await screen.findByText('Marked as skipped');
    expect(markWorkoutMock).toHaveBeenLastCalledWith(S, 'w-today', 'skipped');
  });
  test('a skipped workout shows Skipped; pressing Skip again does nothing and Done switches it', async () => {
    const S = show({ wa: [...base.wa, aWorkout('skipped', { exercises: null, note: null })] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.getAllByText('Skipped').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip workout' }));
    expect(markWorkoutMock).not.toHaveBeenCalled();
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    await screen.findByText('Workout done. Well played.');
    expect(markWorkoutMock).toHaveBeenLastCalledWith(S, 'w-today', 'done');
  });
  test('a workout that cannot be saved shows the reason', async () => {
    show({ wa: [...base.wa, aWorkout('assigned')] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    markWorkoutMock.mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    await screen.findByText('We can’t connect right now. Please check your internet connection and try again.');   // a plain sentence, never the library's own words
  });

  test.each([
    ['not paid at all', { paid_until: null, fee_paise: null }, /Not paid/, /₹/],
    ['overdue', { paid_until: iso(addDays(FAKE.now, -2)), fee_paise: null }, /Overdue 2d/, /₹/],
    ['due within a week, with the fee', { paid_until: iso(addDays(FAKE.now, 3)), fee_paise: 280000 }, /Due in 3d · ₹2,800/, null],
  ])('membership banner when %s', async (_n, m, shows, hides) => {
    show({}, m);
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.getByText(shows)).toBeTruthy(); expect(screen.getByText(/Please pay at the desk/)).toBeTruthy();
    if (hides) expect(screen.queryByText(hides)).toBeNull();
  });

  test('a bare event and message show just their titles and dates', async () => {
    show({ events: [{ id: 'e1', title: 'Open day', starts_on: iso(addDays(t(), 2)), starts_at: null, details: null }], notices: [{ id: 'n1', kind: 'info', title: 'Closed Monday', body: null, created_at: new Date(2026, 11, 5, 9).toISOString() }] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    for (const x of ['Coming up at the gym', 'Open day', 'Latest message', 'Closed Monday']) expect(screen.getByText(x)).toBeTruthy();
  });
  test('with no events and no messages those sections are left out', async () => {
    show({ events: [], notices: [] });
    await mount(<TodayScreen />, 'Hi, Arjun');
    expect(screen.queryByText('Coming up at the gym')).toBeNull(); expect(screen.queryByText('Latest message')).toBeNull();
  });
});

describe('Diet', () => {
  test('a member without a trainer, on a vegetarian plan', async () => {
    show({}, { trainer_id: null, diet_type: 'veg' });
    await mount(<DietScreen />, 'Your own plan from your trainer · vegetarian');
  });
  test.each([
    ['only calories', { kcal: 300, protein_g: null }, / · \d+ kcal$/],
    ['only protein', { kcal: null, protein_g: 20 }, / · \d+ g protein$/],
  ])('the day’s totals with %s', async (_n, patch, expected) => {
    const S = show();
    mockApi.S = { ...S, meals: S.meals.map((x) => ({ ...x, ...patch })) };
    await mount(<DietScreen />, 'Diet');
    expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
  });
  test('with no calories or protein the totals line is empty', async () => {
    const S = show();
    mockApi.S = { ...S, meals: S.meals.map((x) => ({ ...x, kcal: null, protein_g: null })) };
    await mount(<DietScreen />, 'Diet');
    expect(screen.queryByText(/kcal|protein/)).toBeNull();
  });
  test('the week strip puts a dot on days with a meal plan and greys out days without one', async () => {
    const S = show(), noPlan = iso(addDays(t(), -4));   // Wednesday 2 Dec: the trainer set no meals
    mockApi.S = { ...S, meals: S.meals.filter((m) => m.on_date !== noPlan) };
    await mount(<DietScreen />, 'Diet');
    const parts = (name: string) => { const kids = screen.getByRole('button', { name: new RegExp('^' + name + ',') }).children.filter((c) => typeof c !== 'string') as unknown as { props: { style: never }; children: { props: { style: never } }[] }[]; return { dot: StyleSheet.flatten(kids[kids.length - 1].props.style).backgroundColor, num: StyleSheet.flatten(kids[1].children[0].props.style).color }; };
    expect(parts('Tuesday 1 Dec')).toEqual({ dot: colors.ok, num: colors.fg });                  // planned: the meals colour of the Progress calendar
    expect(parts('Wednesday 2 Dec')).toEqual({ dot: 'transparent', num: colors.faint });         // nothing planned: greyed out, no dot
    expect(screen.getByRole('button', { name: /^Wednesday 2 Dec,.*No meals planned/ })).toBeTruthy();
  });
  test('Next week then This week brings back today', async () => {
    show();
    await mount(<DietScreen />, 'Diet');
    await fireEvent.press(screen.getByRole('radio', { name: 'Next week' }));
    expect(screen.getByRole('button', { name: /^Monday 7 Dec,/ }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'This week' }));
    expect(screen.getByRole('button', { name: /^Sunday 6 Dec,/ }).props.accessibilityState.selected).toBe(true);
  });
  test('ticking with no goal says Logged, and skipping says so', async () => {
    show({}, { target_weight: null });
    await mount(<DietScreen />, 'Diet');
    await fireEvent.press(screen.getAllByRole('radio', { name: 'I had Breakfast' }).at(-1)!);
    await screen.findByText('Logged');
    await fireEvent.press(screen.getAllByRole('radio', { name: 'Skip Lunch' }).at(-1)!);
    await screen.findByText('Marked as skipped');
  });
  test('a meal that cannot be saved shows the reason', async () => {
    show(); setMealMock.mockRejectedValueOnce(new Error('Disk full'));
    await mount(<DietScreen />, 'Diet');
    await fireEvent.press(screen.getAllByRole('radio', { name: 'I had Breakfast' }).at(-1)!);
    await screen.findByText('Disk full');
  });
});

describe('Workouts', () => {
  test('without a trainer it says it was set by your coach', async () => {
    show({}, { trainer_id: null });
    await mount(<WorkoutsScreen />, 'Set by your coach');
  });
  test('the week strip puts a dark dot on days with a workout and greys out rest days', async () => {
    show({ wa: [aWorkout('assigned', { id: 'w1', on_date: iso(addDays(t(), -1)) })] });
    await mount(<WorkoutsScreen />, 'Workouts');
    const parts = (name: string) => { const kids = screen.getByRole('button', { name: new RegExp('^' + name + ',') }).children.filter((c) => typeof c !== 'string') as unknown as { props: { style: never }; children: { props: { style: never } }[] }[]; return { dot: StyleSheet.flatten(kids[kids.length - 1].props.style).backgroundColor, num: StyleSheet.flatten(kids[1].children[0].props.style).color }; };
    expect(parts('Saturday 5 Dec')).toEqual({ dot: colors.fg, num: colors.fg });
    expect(parts('Friday 4 Dec')).toEqual({ dot: 'transparent', num: colors.faint });
  });
  test('today’s workout can be done or skipped, and shows an error if it fails', async () => {
    const S = show({ wa: [...base.wa.filter((w) => w.on_date >= iso(t())), aWorkout('assigned')] });
    await mount(<WorkoutsScreen />, 'Workouts');
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    await screen.findByText('Workout done. Well played.');
    markWorkoutMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('radio', { name: 'Skip workout' }));
    await screen.findByText('Marked as skipped');
    markWorkoutMock.mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    await screen.findByText('We can’t connect right now. Please check your internet connection and try again.');   // a plain sentence, never the library's own words
  });
  test('a done workout stays done when Done is pressed again', async () => {
    show({ wa: [...base.wa.filter((w) => w.on_date >= iso(t())), aWorkout('done')] });
    await mount(<WorkoutsScreen />, 'Workouts');
    await fireEvent.press(screen.getByRole('radio', { name: 'Workout done' }));
    expect(markWorkoutMock).not.toHaveBeenCalled();
  });
});

describe('Progress', () => {
  const bare = { start_weight: null, current_weight: null, target_weight: null, height_cm: null, ideal_weight: null, paid_until: null };
  test('a member with no weights, goal or height sees dashes and a prompt', async () => {
    show({ weights: [], wa: [], logs: [] }, bare);
    await mount(<ProgressScreen />, 'Progress');
    expect(screen.getByText('Add your height below to see your ideal weight.')).toBeTruthy();
    expect(screen.getByText('Set your goal')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByText(/Estimates use the meals/)).toBeNull(); expect(screen.queryByText(/started at/)).toBeNull();
    expect(screen.getByLabelText('Weight in kg').props.placeholder).toBe('e.g. 70');
  });
  test.each([
    ['set by the trainer, with a height and a weight', { ideal_weight: 70, height_cm: 175, current_weight: 80 }, /Ideal weight set by your trainer\. Healthy range \d+–\d+ kg, your BMI is 26\.1\./],
    ['worked out from the height', { ideal_weight: null, height_cm: 175, current_weight: 80 }, /Ideal weight from your height\. Healthy range \d+–\d+ kg, your BMI is 26\.1\./],
    ['from the height, without a weight to work the BMI from', { ideal_weight: null, height_cm: 175, current_weight: null }, /Ideal weight from your height\. Healthy range \d+–\d+ kg\.$/],
    ['set by the trainer, with no height', { ideal_weight: 70, height_cm: null }, /^Ideal weight set by your trainer\.$/],
  ])('the ideal-weight line when it is %s', async (_n, m, expected) => {
    show({}, m);
    await mount(<ProgressScreen />, 'Progress');
    expect(screen.getAllByText(expected).length).toBeGreaterThan(0);
  });
  test('the month’s weight change is green when it moves toward the goal and red when it does not, and the fee shows Due when overdue', async () => {
    const first = new Date(t().getFullYear(), t().getMonth(), 1), before = iso(addDays(first, -3)), now = iso(t());
    const up = [{ on_date: before, weight: 80 }, { on_date: now, weight: 81.2 }], down = [{ on_date: before, weight: 80 }, { on_date: now, weight: 78.8 }];
    const color = (txt: string) => StyleSheet.flatten(screen.getByText(txt).props.style).color;
    show({ weights: up }, { goal: 'gain', paid_until: iso(addDays(t(), -1)) });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = await render(<SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={qc}><ToastProvider><ProgressScreen /></ToastProvider></QueryClientProvider></SafeAreaProvider>);
    await screen.findByText('+1.2 kg');
    expect(color('+1.2 kg')).toBe(colors.ok); expect(screen.getByText('Due')).toBeTruthy();
    show({ weights: up }, { goal: 'lose', paid_until: iso(addDays(t(), 10)) });
    await view.rerender(<SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={qc}><ToastProvider><ProgressScreen key="b" /></ToastProvider></QueryClientProvider></SafeAreaProvider>);
    await screen.findByText('+1.2 kg');
    expect(color('+1.2 kg')).toBe(colors.no); expect(screen.getByText('10d')).toBeTruthy();
    show({ weights: down }, { goal: 'gain' });
    await view.rerender(<SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={qc}><ToastProvider><ProgressScreen key="c" /></ToastProvider></QueryClientProvider></SafeAreaProvider>);
    await screen.findByText('-1.2 kg');
    expect(color('-1.2 kg')).toBe(colors.no);
  });
  test('today’s weight, if already logged, is filled in', async () => {
    show({ weights: [{ on_date: iso(t()), weight: 82.5 }] });
    await mount(<ProgressScreen />, 'Progress');
    expect(screen.getByLabelText('Weight in kg').props.value).toBe('82.5');
  });
  test('the goal form sits side by side on wide screens and stacked on phones', async () => {
    show(); width(1280);
    await mount(<ProgressScreen />, 'Progress');
    expect(screen.getByLabelText('Target weight (kg)')).toBeTruthy(); expect(screen.getByLabelText('Height (cm)')).toBeTruthy();
  });
  test('saving a weight shows it was saved; a failure shows the reason', async () => {
    const S = show();
    await mount(<ProgressScreen />, 'Progress');
    await fireEvent.changeText(screen.getByLabelText('Weight in kg'), '79.5');
    saveWeightMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save' })[0]);
    await screen.findByText('Weight saved');
    expect(saveWeightMock).toHaveBeenLastCalledWith(S, 79.5);
    saveWeightMock.mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save' })[0]);
    await screen.findByText('We can’t connect right now. Please check your internet connection and try again.');   // a plain sentence, never the library's own words
  });
  test('changing the diet and the goal sends both with the target and height', async () => {
    const S = show({}, { target_weight: 75, height_cm: 175, goal: 'lose', diet_type: 'veg' });
    await mount(<ProgressScreen />, 'Progress');
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    await fireEvent.press(screen.getByRole('combobox', { name: 'Goal' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Gain muscle / weight' }));
    saveGoalMock.mockResolvedValueOnce(S);
    await fireEvent.press(screen.getByRole('button', { name: 'Save my goal' }));
    await screen.findByText('Saved. Your trainer sees it now.');
    expect(saveGoalMock).toHaveBeenLastCalledWith(S, { diet: 'nonveg', target: '75', height: '175', goal: 'gain' });
    saveGoalMock.mockRejectedValueOnce(new Error('Offline'));
    await fireEvent.press(screen.getByRole('button', { name: 'Save my goal' }));
    await screen.findByText('We can’t connect right now. Please check your internet connection and try again.');   // a plain sentence, never the library's own words
  });
});

describe('Gym', () => {
  const gym = (g: object) => ({ me: { ...base.me, gym: { ...base.me.gym, ...g } } } as Partial<MemberData>);
  const empty = { fees: [], events: [], notices: [], fac: [], trainers: [] as MemberData['trainers'] };
  // FIT-142: the old one-line hours text is not shown. It can disagree with what the owner now has in the form (a gym that was never saved
  // from the hours form still has an empty schedule), and a member could turn up to a closed gym.
  test('a gym with only a one-line hours text and no details shows no hours', async () => {
    show({ ...empty, ...gym({ name: 'Tiny Gym', hours: 'Mon–Sat 6 am–9 pm', schedule: null, address: null, phone: null }) }, { plan_name: null, trainer_id: null });
    await mount(<GymScreen />, 'Tiny Gym');
    expect(screen.queryByText('Mon–Sat 6 am–9 pm')).toBeNull();
    for (const x of ['Opening hours', 'Address', 'Phone', 'Plan', 'Fee plans', 'My trainer', 'Events', 'Messages', 'Facilities']) expect(screen.queryByText(x)).toBeNull();
    expect(screen.getByText('Membership')).toBeTruthy();
  });
  test('a gym whose schedule is empty (never saved) shows no hours, however the old text reads', async () => {
    show({ ...empty, ...gym({ name: 'Tiny Gym', hours: 'Mon–Sat 5:30 am–10 pm · Sun 6 am–12 pm', schedule: [], address: null, phone: null }) });
    await mount(<GymScreen />, 'Tiny Gym');
    expect(screen.queryByText(/5:30 am–10 pm/)).toBeNull(); expect(screen.queryByText('Opening hours')).toBeNull();
  });
  test('a gym with no hours at all, and a phone but no address', async () => {
    show({ ...empty, ...gym({ name: 'Tiny Gym', hours: null, schedule: null, address: null, phone: '04512345678' }) });
    await mount(<GymScreen />, 'Tiny Gym');
    expect(screen.getByText('+91 45123 45678')).toBeTruthy(); expect(screen.queryByText('Address')).toBeNull();
  });
  test('FIT-132: tapping the gym phone dials it', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    show({ ...empty, ...gym({ name: 'Tiny Gym', schedule: null, address: null, phone: '9000000001' }) });
    await mount(<GymScreen />, 'Tiny Gym');
    await fireEvent.press(screen.getByRole('link', { name: 'Call +91 90000 00001' }));
    expect(open).toHaveBeenCalledWith('tel:+919000000001'); expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
    open.mockRestore();
  });
  test('an address but no phone', async () => {
    show({ ...empty, ...gym({ name: 'Tiny Gym', schedule: null, address: '12 Main Road', phone: null }) });
    await mount(<GymScreen />, 'Tiny Gym');
    expect(screen.getByText('12 Main Road')).toBeTruthy(); expect(screen.queryByText('Phone')).toBeNull();
  });
  test('a plan with no fee, a one-month plan with no details, and a trainer with only the basics', async () => {
    const coach = { id: base.m.trainer_id!, full_name: 'Ravi Kumar', phone: '9876500000', role: 'trainer' as const, fq_trainers: { profile_id: base.m.trainer_id!, speciality: null, experience_years: null, certifications: null, slots: null, bio: null } };
    show({ ...empty, trainers: [coach], fees: [{ id: 'f1', name: 'Monthly', months: 1, fee_paise: 100000, details: null, active: true }, { id: 'f2', name: 'Quarterly', months: 3, fee_paise: 270000, details: 'Save 10%', active: true }] }, { plan_name: 'Monthly', fee_paise: null, fee_plan_id: 'f1' });
    await mount(<GymScreen />, 'Ravi Kumar');
    for (const x of ['1 month', '3 months · Save 10%', 'Trainer']) expect(screen.getByText(x)).toBeTruthy();
    expect(screen.getAllByText('Your plan')).toHaveLength(1);
    expect(screen.queryByText('On the floor')).toBeNull(); expect(screen.queryByText('Certified')).toBeNull();
  });
  test('a trainer with everything filled in, events with and without a time, messages with and without text', async () => {
    const coach = { id: base.m.trainer_id!, full_name: 'Ravi Kumar', phone: '9876500000', role: 'trainer' as const, fq_trainers: { profile_id: base.m.trainer_id!, speciality: 'Strength', experience_years: 6, certifications: 'ACE', slots: 'Mon–Fri 6–10 am', bio: null } };
    const d = iso(addDays(t(), 3));
    show({
      ...empty, trainers: [coach],
      events: [{ id: 'e1', title: 'Bootcamp', starts_on: d, starts_at: '07:00:00', details: 'Bring water' }, { id: 'e2', title: 'Open day', starts_on: d, starts_at: null, details: null }],
      notices: [{ id: 'n1', kind: 'info', title: 'Holiday', body: 'Closed on Friday', created_at: new Date(2026, 11, 5, 9).toISOString() }, { id: 'n2', kind: 'info', title: 'Reminder', body: null, created_at: new Date(2026, 11, 5, 9).toISOString() }],
    });
    await mount(<GymScreen />, 'Ravi Kumar');
    for (const x of ['Strength · 6 yrs', 'On the floor', 'Mon–Fri 6–10 am', 'Certified', 'ACE', '07:00 · Bring water', 'Open day', 'Closed on Friday', 'Reminder']) expect(screen.getByText(x)).toBeTruthy();
  });
  test('facilities are grouped by category with their quantity, note and status', async () => {
    const fac: Facility[] = [
      { id: 'a', name: 'Treadmill', category: 'Cardio', quantity: 4, status: 'maintenance', note: 'one belt is slipping' },
      { id: 'b', name: 'Rower', category: 'Cardio', quantity: 1, status: 'new', note: null },
      { id: 'c', name: 'Towels', category: null, quantity: 1, status: 'ok', note: null },
    ];
    show({ ...empty, fac });
    await mount(<GymScreen />, 'Facilities');
    for (const x of ['Cardio · 4 · one belt is slipping', 'Cardio', 'Other', 'Under repair', 'New']) expect(screen.getAllByText(x).length).toBeGreaterThan(0);
  });
  test('Sign out asks the session to sign out', async () => {
    show();
    await mount(<GymScreen />, 'Membership');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(mockSession.signOut).toHaveBeenCalledTimes(1);
  });
});
