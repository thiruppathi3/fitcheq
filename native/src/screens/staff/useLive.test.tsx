// The 10-minute refresh: it runs while the page is on screen and the app is open, and stops when the person leaves the page.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { LiveBar, LIVE_EVERY_MS, useLive } from './useLive';

let mockFocused = true;
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

const refetch = jest.fn(() => Promise.resolve({}));
const LOADED = Date.now();
function Page() { const live = useLive([{ refetch: refetch as never, dataUpdatedAt: LOADED, isFetching: false }]); return <LiveBar live={live} />; }

beforeEach(() => { jest.useFakeTimers(); refetch.mockClear(); mockFocused = true; });
afterEach(() => jest.useRealTimers());

test('reloads every 10 minutes while the page is on screen', async () => {
  await render(<Page />);
  await act(async () => { jest.advanceTimersByTime(LIVE_EVERY_MS - 1000); });
  expect(refetch).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(refetch).toHaveBeenCalledTimes(1);
});
test('does not reload while the page is not the one on screen', async () => {
  mockFocused = false;
  await render(<Page />);
  await act(async () => { jest.advanceTimersByTime(LIVE_EVERY_MS * 3); });
  expect(refetch).not.toHaveBeenCalled();
});
test('the Refresh button reloads straight away and the page says how old it is', async () => {
  await render(<Page />);
  expect(screen.getByText('Updated just now')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));
  expect(refetch).toHaveBeenCalledTimes(1);
});
