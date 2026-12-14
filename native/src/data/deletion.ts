// Account deletion requests (FIT-123). A member or trainer asks to have their account deleted; the owner then removes the login with the
// existing Remove (removeUser in memberDetail.ts) or ignores the request. Nothing here deletes an account.
import { q } from '@/auth/auth';
import { log } from '@/lib/log';
import { getClient } from '@/lib/supabase';
import type { DeletionRequest } from './types';

const table = () => getClient().from('fq_deletion_requests');

// the person asks for their own account to be deleted; asking twice is the same as once
/** @step Send the deletion request  @layer api   Inserts one request for the signed-in member or trainer; a request already waiting is not an error. */
export async function requestDeletion(who: { id: string; gym_id: string; role: 'member' | 'trainer' }): Promise<void> {
  try { await q(table().insert({ profile_id: who.id, gym_id: who.gym_id, role: who.role })); } catch (e) {
    if ((e as { code?: string }).code !== '23505') throw e;     // 23505: this person already has a request
  }
  log.event('account.delete_requested', { role: who.role });
}

// the signed-in person's own request: pending, ignored by the owner, or none
export const loadMyDeletionRequest = (id: string): Promise<DeletionRequest | null> => q<DeletionRequest | null>(table().select('*').eq('profile_id', id).maybeSingle());

// owner: leaves the account alone; the person is told once and the label goes from the owner's lists
export async function ignoreDeletionRequest(profileId: string): Promise<void> {
  await q(table().update({ status: 'ignored', ignored_at: new Date().toISOString() }).eq('profile_id', profileId).eq('status', 'pending'));
  log.event('account.delete_request_ignored');
}

// the person has read that it was ignored ("Got it"): the request is cleared, and they may ask again later
export async function acknowledgeIgnored(id: string): Promise<void> {
  await q(table().delete().eq('profile_id', id).eq('status', 'ignored'));
  log.event('account.delete_ignored_seen');
}
