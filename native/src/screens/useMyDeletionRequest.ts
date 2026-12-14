// The signed-in member's or trainer's own request to delete their account (FIT-123): none, waiting for the owner, or ignored by the owner.
// It is read when a page opens and when the app comes back to the foreground, so an ignored request shows up without signing in again.
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { loadMyDeletionRequest } from '@/data/deletion';
import type { DeletionRequest } from '@/data/types';
import { useSession } from '@/session/Session';

export const MY_REQUEST_KEY = 'deletion-request';

export function useMyDeletionRequest() {
  const { me } = useSession();
  const id = me?.profile.id, role = me?.profile.role;
  const query = useQuery<DeletionRequest | null>({
    queryKey: [MY_REQUEST_KEY, id], enabled: !!id && role !== 'admin',     // the owner has nobody to ask
    queryFn: () => loadMyDeletionRequest(id as string), staleTime: 0, refetchOnMount: 'always',
  });
  const { refetch, isEnabled } = query;
  useEffect(() => {
    if (!isEnabled) return;
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refetch(); });
    return () => sub.remove();
  }, [isEnabled, refetch]);
  return query;
}
