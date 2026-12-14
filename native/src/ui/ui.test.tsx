// Behaviour of the UI kit: what a person sees and can press. (Pixel-level looks are checked against the old app in Phase 4.)
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Banner, Bar, Button, Card, Empty, Group, Pill, Row, Section, T } from './primitives';
import { CheckLine, Field, Segmented, SelectField } from './Field';
import { Sheet } from './Sheet';
import { ToastProvider, useToast } from './Toast';
import { Icon, ICONS } from './Icon';
import { WeightChart } from './charts/WeightChart';
import { ConsistencyChart } from './charts/ConsistencyChart';
import { consistency } from '@/lib/consistency';

const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

describe('primitives', () => {
  test('Button calls onPress, and does nothing while disabled or busy', async () => {
    const press = jest.fn();
    await render(<Button label="Save" onPress={press} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(press).toHaveBeenCalledTimes(1);
    await render(<Button label="Wait" onPress={press} busy />);
    await fireEvent.press(screen.getByRole('button', { name: 'Wait' }));
    await render(<Button label="Off" onPress={press} disabled />);
    await fireEvent.press(screen.getByRole('button', { name: 'Off' }));
    expect(press).toHaveBeenCalledTimes(1);
  });

  test('Pill, Section, Empty, Banner, Card, Group and Row show their text', async () => {
    await render(<><Pill tone="ok">Paid till 14 Dec</Pill><Section title="Today’s meals" aside="3 of 5 had" /><Empty>Nothing yet</Empty><Banner tone="no"><T>Overdue 4d</T></Banner><Card><T>Inside</T></Card><Group><Row first><T>One</T></Row><Row><T>Two</T></Row></Group></>);
    for (const t of ['Paid till 14 Dec', 'Today’s meals', '3 of 5 had', 'Nothing yet', 'Overdue 4d', 'Inside', 'One', 'Two']) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByRole('header')).toBeTruthy();
  });

  test('Bar keeps its value between 0 and 100', async () => {
    await render(<><Bar pct={42.7} green /><Bar pct={250} /></>);
    const bars = screen.getAllByRole('progressbar');
    expect(bars[0].props.accessibilityValue.now).toBe(43); expect(bars[1].props.accessibilityValue.now).toBe(100);
  });

  test('every icon the app uses has a drawing', () => {
    for (const n of ['today', 'diet', 'workout', 'progress', 'gym', 'users', 'check', 'x', 'plus', 'chev', 'back', 'bill', 'wa', 'copy']) expect(ICONS[n].length).toBeGreaterThan(0);
    expect(() => render(<Icon name="check" />)).not.toThrow();
  });
});

describe('form controls', () => {
  test('Field reports typing', async () => {
    const Host = () => { const [v, setV] = useState(''); return <Field label="Mobile number" value={v} onChangeText={setV} />; };
    await render(<Host />);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '9000000101');
    expect(screen.getByLabelText('Mobile number').props.value).toBe('9000000101');
  });

  test('SelectField opens its options and picks one', async () => {
    const pick = jest.fn();
    await render(<SafeAreaProvider initialMetrics={frame}><SelectField label="Goal" value="lose" onChange={pick} options={[['lose', 'Lose weight'], ['gain', 'Gain muscle / weight'], ['fit', 'Stay fit']]} /></SafeAreaProvider>);
    expect(screen.getByText('Lose weight')).toBeTruthy();
    await fireEvent.press(screen.getByRole('combobox', { name: 'Goal' }));
    await fireEvent.press(screen.getByText('Stay fit'));
    expect(pick).toHaveBeenCalledWith('fit');
  });

  test('Segmented marks the chosen option and switches', async () => {
    const pick = jest.fn();
    await render(<Segmented label="Diet" value="veg" onChange={pick} options={[['veg', 'Vegetarian'], ['nonveg', 'Non-veg']]} />);
    expect(screen.getByRole('radio', { name: 'Vegetarian' }).props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: 'Non-veg' }));
    expect(pick).toHaveBeenCalledWith('nonveg');
  });

  test('CheckLine toggles', async () => {
    const set = jest.fn();
    await render(<CheckLine label="Active" value={false} onChange={set} />);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Active' }));
    expect(set).toHaveBeenCalledWith(true);
  });
});

describe('Sheet', () => {
  test('shows its title and body, and the ✕ closes it', async () => {
    const close = jest.fn();
    await render(<Sheet title="Change password" onClose={close}><T>New password</T></Sheet>);
    expect(screen.getByText('Change password')).toBeTruthy(); expect(screen.getByText('New password')).toBeTruthy();
    const closers = screen.getAllByLabelText('Close');
    await fireEvent.press(closers[closers.length - 1]);
    expect(close).toHaveBeenCalled();
  });
});

describe('Toast', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const Trigger = ({ bad, err }: { bad?: boolean; err?: boolean }) => { const t = useToast(); return <Button label="go" onPress={() => (err ? t.fail(new Error('JWT expired')) : t.toast('Weight saved', bad))} />; };
  const mount = () => render(<SafeAreaProvider initialMetrics={frame}><ToastProvider><Trigger /></ToastProvider></SafeAreaProvider>);

  test('good news stays 2.2 s, then goes', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'go' }));
    expect(screen.getByText('Weight saved')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(2100); }); expect(screen.queryByText('Weight saved')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(200); }); expect(screen.queryByText('Weight saved')).toBeNull();
  });

  test('errors say something friendly and stay 4.2 s', async () => {
    await render(<SafeAreaProvider initialMetrics={frame}><ToastProvider><Trigger err /></ToastProvider></SafeAreaProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'go' }));
    expect(screen.getByText('Your session ended. Please sign in again.')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(4100); }); expect(screen.queryByText('Your session ended. Please sign in again.')).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(200); }); expect(screen.queryByText('Your session ended. Please sign in again.')).toBeNull();
  });
});

// FIT-149: a dialog is a layer of its own above the page, so a message drawn in the page is hidden behind its overlay. While a dialog is open the
// message is drawn inside the dialog; otherwise in the page; never both.
describe('Toast and dialogs', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  function Host({ nested }: { nested?: boolean }) {
    const { toast } = useToast();
    const [open, setOpen] = useState(false), [inner, setInner] = useState(false);
    return (
      <>
        <Button label="open" onPress={() => setOpen(true)} />
        <Button label="page error" onPress={() => toast('Page message', true)} />
        {open ? (
          <Sheet title="Add member" onClose={() => setOpen(false)}>
            <Button label="error" onPress={() => toast('Enter the name', true)} />
            <Button label="save and close" onPress={() => { setOpen(false); toast('Saved'); }} />
            {nested ? <Button label="open inner" onPress={() => setInner(true)} /> : null}
            {nested && inner ? <Sheet title="Inner" onClose={() => setInner(false)}><Button label="close inner" onPress={() => setInner(false)} /></Sheet> : null}
          </Sheet>
        ) : null}
      </>
    );
  }
  const mount = (nested?: boolean) => render(<SafeAreaProvider initialMetrics={frame}><ToastProvider><Host nested={nested} /></ToastProvider></SafeAreaProvider>);
  const modals = () => screen.queryAllByTestId('sheet');                            // one per open dialog: its own layer above the page

  test('a message raised while a dialog is open is shown inside that dialog, once', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'open' }));
    await fireEvent.press(screen.getByRole('button', { name: 'error' }));
    expect(screen.getAllByText('Enter the name')).toHaveLength(1);                  // not also in the page behind the overlay
    expect(within(modals()[0]).getByText('Enter the name')).toBeTruthy();           // inside the dialog's own layer
  });

  test('with no dialog open the message is in the page, as before', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'page error' }));
    expect(screen.getByText('Page message')).toBeTruthy(); expect(modals()).toHaveLength(0);
    await act(async () => { jest.advanceTimersByTime(4300); });
    expect(screen.queryByText('Page message')).toBeNull();                          // and still goes after 4.2 s
  });

  test('a message raised as the dialog closes ("Saved") is still seen, in the page', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'open' }));
    await fireEvent.press(screen.getByRole('button', { name: 'save and close' }));
    expect(modals()).toHaveLength(0);
    expect(screen.getAllByText('Saved')).toHaveLength(1);
  });

  test('a message that is up when a dialog opens moves into it, and back to the page when it closes', async () => {
    await mount();
    await fireEvent.press(screen.getByRole('button', { name: 'page error' }));
    await fireEvent.press(screen.getByRole('button', { name: 'open' }));
    expect(screen.getAllByText('Page message')).toHaveLength(1); expect(within(modals()[0]).getByText('Page message')).toBeTruthy();
    const closers = screen.getAllByLabelText('Close'); await fireEvent.press(closers[closers.length - 1]);
    expect(screen.getAllByText('Page message')).toHaveLength(1); expect(modals()).toHaveLength(0);
  });

  test('with a dialog on top of a dialog there is still one message, and it stays inside until both are closed', async () => {
    await mount(true);
    await fireEvent.press(screen.getByRole('button', { name: 'open' }));
    await fireEvent.press(screen.getByRole('button', { name: 'open inner' }));
    await fireEvent.press(screen.getByRole('button', { name: 'error' }));
    expect(screen.getAllByText('Enter the name')).toHaveLength(1);                  // one message, in the top dialog only
    expect(within(modals()[1]).getByText('Enter the name')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'close inner' }));
    expect(modals()).toHaveLength(1);
    expect(screen.getAllByText('Enter the name')).toHaveLength(1);                  // the outer dialog is on top again and holds it; the page's own stays hidden
    expect(within(modals()[0]).getByText('Enter the name')).toBeTruthy();
  });
});

describe('charts', () => {
  test('the weight chart asks for more weigh-ins until it has two', async () => {
    await render(<WeightChart logs={[{ on_date: '2026-12-01', weight: 90 }]} target={80} />);
    expect(screen.getByText('Log your weight a few times to see the chart.')).toBeTruthy();
  });

  test('the weight chart labels the target and the first and last dates', async () => {
    await render(<WeightChart target={80} logs={[{ on_date: '2026-11-01', weight: 92.4 }, { on_date: '2026-11-15', weight: 90 }, { on_date: '2026-12-01', weight: '87.1' }]} />);
    const out = JSON.stringify(screen.toJSON());   // SVG text is not reachable with getByText
    for (const t of ['Target 80', '1 Nov', '1 Dec']) expect(out).toContain(t);
  });

  test('the consistency chart labels its start, middle and end days and explains its marks', async () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 6, 10) });
    await render(<ConsistencyChart c={consistency([{ on_date: '2026-12-05', status: 'done' }], [{ on_date: '2026-12-05', status: 'done' }])} />);
    const out = JSON.stringify(screen.toJSON());
    for (const t of ['23 Nov', '6 Dec']) expect(out).toContain(t);
    for (const t of [/Meals had/, /Workout done/, /Skipped/, /Not marked/]) expect(screen.getByText(t)).toBeTruthy();
    jest.useRealTimers();
  });
});
