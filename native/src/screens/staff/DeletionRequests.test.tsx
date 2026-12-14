// FIT-123, the owner's side: a member or trainer who asked to delete their account is marked in red on the owner's lists. The owner can
// Remove them (the usual Remove, unchanged) or Ignore the request, which the person is then told about. (Sample data; clock fixed to Sunday 6 Dec 2026.)
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { QueryClient } from '@tanstack/react-query';
import { getClient, setClient } from '@/lib/supabase';
import MembersScreen from './MembersScreen';
import MemberPage from './member/MemberPage';
import TrainersScreen from './TrainersScreen';
import { usePeople } from './StaffContext';
import { FAKE, mountStaff } from './testUtils';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), usePathname: () => '/members' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

beforeEach(() => { jest.useFakeTimers(FAKE); mockNavigate.mockClear(); });
afterEach(() => { jest.useRealTimers(); setClient(null); });

type Req = { profile_id: string; role: string; status: string };
const requests = async () => ((await getClient().from('fq_deletion_requests').select('*')) as { data: Req[] }).data;
// Arjun (a member) or Priya (a trainer) asks to be deleted `daysAgo` days before the fixed clock
async function ask(name: string, role: 'member' | 'trainer', daysAgo: number) {
  const { data } = (await getClient().from('fq_profiles').select('*')) as { data: { id: string; full_name: string }[] };
  const person = data.find((p) => p.full_name === name)!;
  await getClient().from('fq_deletion_requests').insert({ profile_id: person.id, gym_id: 'g', role, requested_at: new Date(2026, 11, 6 - daysAgo, 10).toISOString() });
}
const reload = (qc: QueryClient) => act(async () => { await qc.invalidateQueries(); });
// Arjun's own page, found through the people list (the sample ids are made when the preview starts)
function ArjunsPage() { const m = usePeople().data?.members.find((x) => x.p.full_name === 'Arjun Mehta'); return m ? <MemberPage id={m.profile_id} /> : null; }

describe('Members list', () => {
  test('a member who asked is labelled in red with how long ago, and "overdue" after the 7 days they were promised', async () => {
    const qc = await mountStaff('owner', <MembersScreen />, 'Arjun Mehta');
    expect(screen.queryByText(/Deletion requested/)).toBeNull();
    await ask('Arjun Mehta', 'member', 3);
    await reload(qc);
    expect(await screen.findByText('Deletion requested · 3 days ago')).toBeTruthy();
    expect(screen.getAllByText(/Deletion requested/)).toHaveLength(1);              // only the member who asked
    await getClient().from('fq_deletion_requests').update({ requested_at: new Date(2026, 10, 28, 10).toISOString() });
    await reload(qc);
    expect(await screen.findByText('Overdue request · 8 days ago')).toBeTruthy();   // once the 7 days promised have passed, in a darker red
  });

  test('a request that was ignored is no longer marked', async () => {
    const qc = await mountStaff('owner', <MembersScreen />, 'Arjun Mehta');
    await ask('Arjun Mehta', 'member', 1);
    await reload(qc);
    expect(await screen.findByText('Deletion requested · yesterday')).toBeTruthy();
    await getClient().from('fq_deletion_requests').update({ status: 'ignored' });
    await reload(qc);
    await waitFor(() => expect(screen.queryByText(/Deletion requested/)).toBeNull());
  });

  test('a trainer never sees anyone’s request, only the owner does', async () => {
    const qc = await mountStaff('trainer', <MembersScreen />, 'Arjun Mehta');
    await ask('Arjun Mehta', 'member', 2);
    await reload(qc);
    expect(await screen.findByText('Arjun Mehta')).toBeTruthy();
    expect(screen.queryByText(/Deletion requested/)).toBeNull();
  });
});

describe('Member page', () => {
  const open = async () => {
    const qc = await mountStaff('owner', <ArjunsPage />, 'All members');
    await ask('Arjun Mehta', 'member', 2);
    await reload(qc);
    await screen.findByText('Arjun Mehta asked to delete their account');
    return qc;
  };

  test('a red notice explains it and offers Remove account and Ignore request', async () => {
    await open();
    expect(screen.getByText(/Asked on 4 Dec 2026\. They were told it takes up to 7 days\./)).toBeTruthy();
    expect(screen.getByText(/Removing the account deletes all their data for good/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove account' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ignore request' })).toBeTruthy();
  });

  test('Remove account goes through the usual Remove: it warns it cannot be undone, then deletes the member and the request with them', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove account' }));
    expect(await screen.findByText('Remove Arjun Mehta?')).toBeTruthy();
    expect(screen.getByText(/payment history are deleted for good\. This can’t be undone\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/members'));
    expect(await requests()).toHaveLength(0);
    const { data } = (await getClient().from('fq_profiles').select('*')) as { data: { full_name: string }[] };
    expect(data.some((p) => p.full_name === 'Arjun Mehta')).toBe(false);
  });

  test('Ignore request asks first, then leaves the account and marks the request ignored (so the person is told)', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Ignore request' }));
    expect(await screen.findByText('Ignore Arjun Mehta’s request?')).toBeTruthy();
    expect(screen.getByText(/They will see once that you ignored their request/)).toBeTruthy();
    const confirm = screen.getAllByRole('button', { name: 'Ignore request' }).at(-1)!;   // the sheet's button, after the notice's
    await fireEvent.press(confirm);
    await waitFor(() => expect(screen.queryByText('Arjun Mehta asked to delete their account')).toBeNull());
    expect((await requests())[0]).toMatchObject({ role: 'member', status: 'ignored' });
    expect(mockNavigate).not.toHaveBeenCalled();                                  // still on the member's page, still a member
  });

  test('Cancel on the Ignore question changes nothing', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Ignore request' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel' }));
    expect((await requests())[0].status).toBe('pending');
    expect(screen.getByText('Arjun Mehta asked to delete their account')).toBeTruthy();
  });
});

describe('Trainers', () => {
  test('a trainer who asked has a red card with the label and Ignore request; Remove stays as it was', async () => {
    const qc = await mountStaff('owner', <TrainersScreen />, 'Add trainer');
    expect(screen.queryByText(/Deletion requested/)).toBeNull(); expect(screen.queryByRole('button', { name: 'Ignore request' })).toBeNull();
    await ask('Priya Raman', 'trainer', 0);
    await reload(qc);
    expect(await screen.findByText('Deletion requested · today')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Ignore request' })).toHaveLength(1);   // only on the trainer who asked
    await fireEvent.press(screen.getByRole('button', { name: 'Ignore request' }));
    expect(await screen.findByText('Ignore Priya Raman’s request?')).toBeTruthy();
    await fireEvent.press(screen.getAllByRole('button', { name: 'Ignore request' }).at(-1)!);
    await waitFor(() => expect(screen.queryByText(/Deletion requested/)).toBeNull());
    expect((await requests())[0]).toMatchObject({ role: 'trainer', status: 'ignored' });
  });
});
