// The Diet, Workouts, Progress and Gym tabs, driven the way a member would, on sample data (clock fixed to Sunday 6 December 2026).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { setClient } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import { MemberProvider } from './MemberContext';
import { DietScreen } from './DietScreen';
import { WorkoutsScreen } from './WorkoutsScreen';
import { ProgressScreen } from './ProgressScreen';
import { GymScreen } from './GymScreen';

jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: jest.fn() }) }));

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
function Boot({ children }: { children: ReactNode }) {
  const { status, startPreview } = useSession(), started = useRef(false);
  useEffect(() => { if (status === 'out' && !started.current) { started.current = true; void startPreview('member'); } }, [status, startPreview]);
  return status === 'in' ? <>{children}</> : null;
}
const mount = async (screenEl: ReactNode, ready: string) => {
  await render(
    <SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SessionProvider><ToastProvider><Boot><MemberProvider>{screenEl}</MemberProvider></Boot></ToastProvider></SessionProvider></QueryClientProvider></SafeAreaProvider>,
  );
  await screen.findByText(ready);
};
beforeEach(() => jest.useFakeTimers(FAKE));
afterEach(() => { jest.useRealTimers(); setClient(null); });

describe('Diet', () => {
  test('shows the week at a glance: a card for each day with its totals, today marked', async () => {
    await mount(<DietScreen />, 'Your own plan from Priya Raman · non-veg');
    for (const d of ['Monday 30 Nov', 'Wednesday 2 Dec', 'Sunday 6 Dec']) expect(screen.getByText(d)).toBeTruthy();
    expect(screen.getAllByText('Today').length).toBe(1);
    expect(screen.getAllByText(/1520 kcal/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Breakfast/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /^Sunday 6 Dec, today,/ }).props.accessibilityState.selected).toBe(true);
  });

  test('meals can be marked for today and 3 days back, not older days, and not next week', async () => {
    await mount(<DietScreen />, 'Your own plan from Priya Raman · non-veg');
    expect(screen.getAllByRole('radio', { name: /^I had / })).toHaveLength(4 * 5);   // Thu, Fri, Sat and Sun
    expect(screen.getAllByText('Had').length).toBeGreaterThan(0);                    // the older days show what was marked, read-only
    await fireEvent.press(screen.getByRole('radio', { name: 'Next week' }));
    expect(screen.getByRole('button', { name: /^Monday 7 Dec,/ }).props.accessibilityState.selected).toBe(true);
    expect(screen.queryAllByRole('radio', { name: /^I had / })).toHaveLength(0);
    expect(screen.getByText('Monday 7 Dec')).toBeTruthy();
  });

  test('ticking a meal tells them how close they are', async () => {
    await mount(<DietScreen />, 'Your own plan from Priya Raman · non-veg');
    await fireEvent.press(screen.getAllByRole('radio', { name: 'I had Lunch' }).at(-1)!);   // today's card is the last one
    await waitFor(() => expect(screen.getByText(/Logged\. 43% to your goal/)).toBeTruthy());
  });
});

describe('Workouts', () => {
  test('shows the week at a glance, and next week one tap away', async () => {
    await mount(<WorkoutsScreen />, 'Set by Priya Raman');
    for (const d of ['Monday 30 Nov', 'Sunday 6 Dec']) expect(screen.getByText(d)).toBeTruthy();
    expect(screen.getAllByText('Today').length).toBe(1);
    expect(screen.queryByText(/workouts done in the last 2 weeks/)).toBeNull();
    expect(screen.getAllByText('Rest day').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('radio', { name: 'Next week' }));
    for (const t of ['Full body A', 'Goblet squat']) expect(screen.getAllByText(new RegExp(t, 'i')).length).toBeGreaterThan(0);
  });

  test('workouts can be marked for today and the 3 days before it, and next week’s have no buttons', async () => {
    await mount(<WorkoutsScreen />, 'Set by Priya Raman');
    // today (Sunday) is a rest day in the sample data; the earlier days inside the 3-day window can still be marked
    expect(screen.getAllByRole('radio', { name: 'Workout done' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('radio', { name: 'Workout done' }).length).toBeLessThanOrEqual(3);
    await fireEvent.press(screen.getByRole('radio', { name: 'Next week' }));
    expect(screen.queryAllByRole('radio', { name: 'Workout done' })).toHaveLength(0);
  });
});

describe('Progress calendar', () => {
  test('on a phone it opens as a week, with a dot for what was done and grey for days with nothing planned', async () => {
    await mount(<ProgressScreen />, 'Progress');
    await screen.findByRole('button', { name: /^Sunday 6 Dec,/ });
    expect(screen.getByText('30 Nov – 6 Dec 2026')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Previous month' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeTruthy();
    // the sample data has a workout and meals done on Monday and only meals on Saturday
    await waitFor(() => expect(screen.getByRole('button', { name: 'Monday 30 Nov, workout done, meals had' })).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Saturday 5 Dec, meals had' })).toBeTruthy();
  });
  test('"Show month" opens the whole month and "Show week" folds it back', async () => {
    await mount(<ProgressScreen />, 'Progress');
    await screen.findByRole('button', { name: /^Sunday 6 Dec,/ });
    await fireEvent.press(screen.getByRole('button', { name: 'Show month' }));
    await screen.findByText('December 2026');
    expect(screen.getByRole('button', { name: 'Next month' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Tuesday 1 Dec,/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await screen.findByText('January 2027');
    await fireEvent.press(screen.getByRole('button', { name: 'Show week' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Previous week' })).toBeTruthy());
  });
  test('opening a day shows what was planned and marked, even for a greyed-out day', async () => {
    await mount(<ProgressScreen />, 'Progress');
    await screen.findByRole('button', { name: 'Saturday 5 Dec, meals had' });
    await fireEvent.press(screen.getByRole('button', { name: 'Saturday 5 Dec, meals had' }));
    await screen.findByText('Saturday 5 Dec 2026');
    expect(screen.getAllByText(/Done|Had/).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Show month' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next month' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Friday 1 Jan,/ }));   // nothing planned for it
    await screen.findByText('Nothing was planned for this day.');
  });
});

describe('Progress', () => {
  test('shows current, ideal and target weight and the month so far', async () => {
    await mount(<ProgressScreen />, 'Progress');
    for (const t of ['87.1 kg', '66.6 kg', '80.0 kg', '43% there', '4', '60%', '-1.1 kg', '40d']) expect(screen.getAllByText(new RegExp(t.replace('.', '\\.'))).length).toBeGreaterThan(0);
    expect(screen.getByText(/Healthy range 57–71 kg, your BMI is 28\.1/)).toBeTruthy();
    expect(screen.getByText(/around 21 Mar 2027/)).toBeTruthy();   // 7.1 kg to go at 78% of planned meals had: 105 days from 6 Dec (was 8 Mar when only marked meals counted)
  });

  test('logging a weight checks the range, then saves it', async () => {
    await mount(<ProgressScreen />, 'Progress');
    await fireEvent.changeText(screen.getByLabelText('Weight in kg'), '10');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save' })[0]);
    await waitFor(() => expect(screen.getByText('Enter your weight in kg')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Weight in kg'), '86.4');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Save' })[0]);
    await waitFor(() => expect(screen.getByText('Weight saved')).toBeTruthy());
    expect(screen.getAllByText(/86\.4 kg/).length).toBeGreaterThan(0);
  });

  test('the goal form checks the target and the height', async () => {
    await mount(<ProgressScreen />, 'Progress');
    await fireEvent.changeText(screen.getByLabelText('Target weight (kg)'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Save my goal' }));
    await waitFor(() => expect(screen.getByText('Target weight looks wrong')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Target weight (kg)'), '78');
    await fireEvent.changeText(screen.getByLabelText('Height (cm)'), '50');
    await fireEvent.press(screen.getByRole('button', { name: 'Save my goal' }));
    await waitFor(() => expect(screen.getByText('Height should be in cm, between 100 and 230')).toBeTruthy());
    await fireEvent.changeText(screen.getByLabelText('Height (cm)'), '177');
    await fireEvent.press(screen.getByRole('button', { name: 'Save my goal' }));
    await waitFor(() => expect(screen.getByText('Saved. Your trainer sees it now.')).toBeTruthy());
  });
});

describe('Gym', () => {
  test('shows hours, membership, fee plans, trainer, events, messages and facilities', async () => {
    await mount(<GymScreen />, 'Sample Gym');
    for (const t of ['Open now · closes 12 pm', 'Sunday', 'Today', 'Paid till 15 Jan', 'Quarterly · ₹7,500', '₹24,000', 'Your plan', 'Fat loss and nutrition · 8 yrs', 'ACE CPT, Precision Nutrition L1', 'Sunday bootcamp', 'Welcome to the Sample Gym app', 'Treadmills', 'Under repair']) expect(screen.getAllByText(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).length).toBeGreaterThan(0);
  });

  test('changing the password in sample-data mode explains it is a preview', async () => {
    await mount(<GymScreen />, 'Sample Gym');
    await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(screen.getByText('This is a preview with sample data')).toBeTruthy());
    expect(screen.queryByText('Save password')).toBeNull();
  });

  test('signing out in sample-data mode leaves the member screens', async () => {
    await mount(<GymScreen />, 'Sample Gym');
    await act(async () => { await fireEvent.press(screen.getByRole('button', { name: 'Sign out' })); });
    await waitFor(() => expect(screen.queryByText('Sample Gym')).toBeNull());
  });
});
