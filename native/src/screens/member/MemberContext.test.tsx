// The member data provider: loading, a failed load with Try again, and the update / reload the tabs use.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Pressable, Text } from 'react-native';
import { loadMemberData } from '@/data/member';
import { MemberProvider, useMember } from './MemberContext';

jest.mock('@/session/Session', () => ({ useSession: () => ({ me: { user: { id: 'u1' } } }) }));
jest.mock('@/data/member', () => ({ loadMemberData: jest.fn() }));
const load = loadMemberData as jest.Mock;

function Child() {
  const { S, update, reload } = useMember();
  return (
    <>
      <Text>{'plan: ' + S.m.plan_name}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Update" onPress={() => update({ ...S, m: { ...S.m, plan_name: 'Yearly' } })}><Text>Update</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Reload" onPress={reload}><Text>Reload</Text></Pressable>
    </>
  );
}
const data = (plan: string) => ({ me: { user: { id: 'u1' } }, m: { plan_name: plan } });
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemberProvider><Child /></MemberProvider></QueryClientProvider>);
beforeEach(() => load.mockReset());

test('asking for the member data outside a provider is a programming error', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(render(<Child />)).rejects.toThrow('useMember needs a MemberProvider');
  spy.mockRestore();
});

test('shows a loading message until the data arrives, then the tabs', async () => {
  let done: (v: unknown) => void = () => undefined;
  load.mockReturnValue(new Promise((ok) => { done = ok; }));
  await mount();
  expect(screen.getByText('Loading your plan…')).toBeTruthy(); expect(screen.queryByText(/plan:/)).toBeNull();
  done(data('Monthly'));
  await screen.findByText('plan: Monthly');
  expect(load).toHaveBeenCalledTimes(1); expect(load).toHaveBeenCalledWith({ user: { id: 'u1' } });
});

test('a failed load shows the reason and Try again loads it again', async () => {
  load.mockRejectedValueOnce(new Error('JWT expired')).mockResolvedValueOnce(data('Monthly'));
  await mount();
  await screen.findByText('Your session ended. Please sign in again.');
  expect(screen.queryByText(/plan:/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('plan: Monthly');
  expect(load).toHaveBeenCalledTimes(2);
});

test('FIT-148: a load that fails because of the network or the server shows a plain sentence, never the address or the error page', async () => {
  load.mockRejectedValueOnce({ message: 'TypeError: Failed to fetch https://abcdefghijklmnopqrst.supabase.co/rest/v1/fq_members?select=*' });
  await mount();
  await screen.findByText('We can’t connect right now. Please check your internet connection and try again.');
  expect(screen.queryByText(/supabase|https?:|fetch/i)).toBeNull();
  load.mockRejectedValueOnce({ message: '<!DOCTYPE html><html><head><title>abcdefghijklmnopqrst.supabase.co | 522</title></head></html>' });
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Something went wrong on our side. Please try again in a few minutes.');
  expect(screen.queryByText(/supabase|<|522/i)).toBeNull();
});

test('update replaces the data in every tab at once, and reload fetches it again', async () => {
  load.mockResolvedValueOnce(data('Monthly')).mockResolvedValueOnce(data('Quarterly'));
  await mount();
  await screen.findByText('plan: Monthly');
  await fireEvent.press(screen.getByRole('button', { name: 'Update' }));
  await screen.findByText('plan: Yearly');
  expect(load).toHaveBeenCalledTimes(1);                                     // no new request for an update
  await fireEvent.press(screen.getByRole('button', { name: 'Reload' }));
  await waitFor(() => expect(screen.getByText('plan: Quarterly')).toBeTruthy());
  expect(load).toHaveBeenCalledTimes(2);
});
