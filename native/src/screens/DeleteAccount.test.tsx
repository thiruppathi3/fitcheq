// FIT-123: a member or trainer asks to have their account deleted, on one shared page. The page warns and asks for consent, the request goes to
// the owner, a red banner shows while it waits, and if the owner ignores it the person is told once. (Sample data; the clock is fixed to Sunday 6 December 2026.)
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { setClient, getClient } from '@/lib/supabase';
import { SessionProvider, useSession } from '@/session/Session';
import { ToastProvider } from '@/ui/Toast';
import type { PreviewRole } from '@/lib/mockClient';
import DeleteAccount from '@/app/delete-account';
import { BannerSlotProvider } from './BannerSlot';
import { MyDeletionRequestProvider } from './DeleteAccountButton';
import { DeletionBanner } from './DeletionBanner';
import { GymScreen } from './member/GymScreen';
import { MemberProvider } from './member/MemberContext';
import { StaffProvider } from './staff/StaffContext';
import { StaffPage } from './staff/StaffPage';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }) }));

const FAKE = { now: new Date(2026, 11, 6, 10, 0, 0), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] as never };
const frame = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
function Boot({ role, children }: { role: PreviewRole; children: ReactNode }) {
  const { status, startPreview } = useSession(), started = useRef(false);
  useEffect(() => { if (status === 'out' && !started.current) { started.current = true; void startPreview(role); } }, [status, startPreview, role]);
  return status === 'in' ? <>{children}</> : null;
}
// shows `node` as this role; returns the query client so a test can make the app read again after the "owner" changed something
async function mount(role: PreviewRole, node: ReactNode, ready: string | RegExp) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <SafeAreaProvider initialMetrics={frame}><QueryClientProvider client={qc}><SessionProvider><ToastProvider><Boot role={role}>{node}</Boot></ToastProvider></SessionProvider></QueryClientProvider></SafeAreaProvider>,
  );
  await screen.findByText(ready, {}, { timeout: 15000 });
  return qc;
}
const rows = async () => ((await getClient().from('fq_deletion_requests').select('*')) as { data: { profile_id: string; role: string; status: string }[] }).data;
const myId = async () => ((await getClient().auth.getUser()) as { data: { user: { id: string } } }).data.user.id;
const reload = (qc: QueryClient) => act(async () => { await qc.invalidateQueries(); });
const asMember = (node: ReactNode) => <MemberProvider><MyDeletionRequestProvider><BannerSlotProvider value={<DeletionBanner />}>{node}</BannerSlotProvider></MyDeletionRequestProvider></MemberProvider>;

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });

describe('member', () => {
  test('the Gym tab has a Delete account button that opens the page', async () => {
    await mount('member', asMember(<GymScreen />), 'Change password');
    await fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(mockNavigate).toHaveBeenCalledWith('/delete-account');
  });

  test('once a request is waiting the Gym tab’s button is greyed out and says so, so a second one cannot be sent; it is back once the owner ignores it', async () => {
    const qc = await mount('member', asMember(<GymScreen />), 'Change password');
    expect(screen.getByRole('button', { name: 'Delete account' }).props.accessibilityState.disabled).toBeFalsy();
    await getClient().from('fq_deletion_requests').insert({ profile_id: await myId(), gym_id: 'g', role: 'member' });
    await reload(qc);
    const waiting = await screen.findByRole('button', { name: 'Deletion requested' });
    expect(waiting.props.accessibilityState.disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
    expect(screen.getByText(/You asked on 6 Dec 2026\. It is waiting for your gym owner/)).toBeTruthy();
    await fireEvent.press(waiting);
    expect(mockNavigate).not.toHaveBeenCalled();                                     // pressing it does nothing
    await getClient().from('fq_deletion_requests').update({ status: 'ignored' });
    await reload(qc);
    expect(await screen.findByRole('button', { name: 'Delete account' })).toBeTruthy();   // ignored: they may ask again
    expect(screen.queryByRole('button', { name: 'Deletion requested' })).toBeNull();
  });

  test('the page warns it cannot be undone, needs the consent tick, then sends the request and says it is waiting for approval', async () => {
    await mount('member', <DeleteAccount />, 'This cannot be undone');
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Gym' }));
    expect(mockNavigate).toHaveBeenCalledWith('/gym');
    expect(screen.getByText(/talk to your gym owner or your trainer/)).toBeTruthy();
    for (const x of ['Your login and profile', 'Your weight and progress history', 'Your payment history and messages']) expect(screen.getByText('•  ' + x)).toBeTruthy();
    expect(screen.getByText(/can take up to 7 days/)).toBeTruthy();
    const send = () => screen.getByRole('button', { name: 'Request account deletion' });
    expect(send().props.accessibilityState.disabled).toBe(true);                 // no consent yet
    await fireEvent.press(send());
    expect(await rows()).toHaveLength(0);                                        // pressing a disabled button sends nothing
    await fireEvent.press(screen.getByRole('checkbox', { name: /I understand that my account and all my data will be deleted for good/ }));
    expect(send().props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(send());
    expect(await screen.findByText('Request sent for approval')).toBeTruthy();
    expect(screen.getByText(/It can take up to 7 days to delete your account and all the information in it/)).toBeTruthy();
    expect(screen.getByText(/ask your gym owner to ignore your request/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Request account deletion' })).toBeNull();   // it cannot be sent again or withdrawn
    const r = await rows();
    expect(r).toHaveLength(1); expect(r[0]).toMatchObject({ role: 'member', status: 'pending' });
  });

  test('while it waits every page shows a red banner; once the owner ignores it the person is told, and Got it clears it for good', async () => {
    const qc = await mount('member', asMember(<GymScreen />), 'Change password');
    expect(screen.queryByText(/You asked to delete your account/)).toBeNull();
    await getClient().from('fq_deletion_requests').insert({ profile_id: await myId(), gym_id: 'g', role: 'member' });
    await reload(qc);
    expect(await screen.findByText(/You asked to delete your account on 6 Dec 2026\./)).toBeTruthy();
    expect(screen.getByText(/waiting for your gym owner and can take up to 7 days/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Got it' })).toBeNull();
    await getClient().from('fq_deletion_requests').update({ status: 'ignored' });   // the owner ignores it
    await reload(qc);
    expect(await screen.findByText('Your gym owner ignored your request to delete your account.')).toBeTruthy();
    expect(screen.queryByText(/You asked to delete your account/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    await waitFor(() => expect(screen.queryByText(/ignored your request/)).toBeNull());
    expect(await rows()).toHaveLength(0);                                        // cleared, so they can ask again later
  });

  test('the page itself shows the ignored state with Got it, then the form again', async () => {
    const qc = await mount('member', <DeleteAccount />, 'This cannot be undone');
    await getClient().from('fq_deletion_requests').insert({ profile_id: await myId(), gym_id: 'g', role: 'member', status: 'ignored' });
    await reload(qc);
    expect(await screen.findByText('Your gym owner ignored your request')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    expect(await screen.findByText('This cannot be undone')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Request account deletion' }).props.accessibilityState.disabled).toBe(true);   // consent is asked afresh
  });

  test('asking twice is the same as asking once', async () => {
    await mount('member', <DeleteAccount />, 'This cannot be undone');
    await getClient().from('fq_deletion_requests').insert({ profile_id: await myId(), gym_id: 'g', role: 'member' });   // already asked from another device
    await fireEvent.press(screen.getByRole('checkbox', { name: /I understand/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Request account deletion' }));
    expect(await screen.findByText('Request sent for approval')).toBeTruthy();
    expect(await rows()).toHaveLength(1);
  });
});

describe('trainer', () => {
  test('the same page has the trainer’s wording (clients stay, workouts stay) and sends a trainer request', async () => {
    await mount('trainer', <DeleteAccount />, 'This cannot be undone');
    expect(screen.getByText(/talk to your gym owner before you go on/)).toBeTruthy();
    expect(screen.getByText('•  Your trainer details')).toBeTruthy();
    expect(screen.getByText(/Your clients stay in the gym with no trainer/)).toBeTruthy();
    expect(screen.getByText(/Workouts you wrote stay in the gym’s library/)).toBeTruthy();
    expect(screen.queryByText(/Your payment history/)).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: /I understand/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Request account deletion' }));
    expect(await screen.findByText('Request sent for approval')).toBeTruthy();
    expect((await rows())[0]).toMatchObject({ role: 'trainer', status: 'pending' });
  });

  test('the red banner is on the trainer’s pages while it waits', async () => {
    const qc = await mount('trainer', <StaffProvider><BannerSlotProvider value={<DeletionBanner />}><StaffPage title="Some page" /></BannerSlotProvider></StaffProvider>, 'Some page');
    await getClient().from('fq_deletion_requests').insert({ profile_id: await myId(), gym_id: 'g', role: 'trainer' });
    await reload(qc);
    expect(await screen.findByText(/You asked to delete your account on 6 Dec 2026\./)).toBeTruthy();
  });
});

test('the owner’s account is not deleted from here (the root layout does not even offer the page to the owner)', async () => {
  await mount('owner', <DeleteAccount />, /owner’s account cannot be deleted here/);
  expect(screen.queryByRole('button', { name: 'Request account deletion' })).toBeNull();
});
