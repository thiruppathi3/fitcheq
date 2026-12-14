// The banner a member or trainer sees on every page while their request to delete their account is open (FIT-123).
//   waiting for the owner: red, and it stays until the owner removes the account or ignores the request;
//   ignored by the owner: shown once, with "Got it", which clears the request (and the person may ask again later).
import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { acknowledgeIgnored } from '@/data/deletion';
import { DELETION_DAYS, requestedOn } from '@/lib/deletion';
import { useSession } from '@/session/Session';
import { Banner, Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';
import { MY_REQUEST_KEY, useMyDeletionRequest } from './useMyDeletionRequest';

export function DeletionBanner() {
  const { me } = useSession();
  const request = useMyDeletionRequest().data, qc = useQueryClient(), { fail } = useToast();
  const [busy, setBusy] = useState(false);
  if (!request || !me) return null;
  async function gotIt() {
    setBusy(true);
    try { await acknowledgeIgnored(me!.profile.id); await qc.invalidateQueries({ queryKey: [MY_REQUEST_KEY] }); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  if (request.status === 'ignored') {
    return (
      <Banner tone="ok" icon="check">
        <T size={14} weight={600}>Your gym owner ignored your request to delete your account.</T>
        <T size={14}>Your account stays active, as it was.</T>
        <View style={{ flexDirection: 'row', marginTop: 8 }}><Button small label="Got it" busy={busy} onPress={gotIt} /></View>
      </Banner>
    );
  }
  return (
    <Banner tone="no" icon="bell">
      <T size={14} weight={700} color="#8d2018">{'You asked to delete your account on ' + requestedOn(request.requested_at) + '.'}</T>
      <T size={14} color="#8d2018">{'It is waiting for your gym owner and can take up to ' + DELETION_DAYS + ' days. To stop it, ask your gym owner to ignore the request.'}</T>
    </Banner>
  );
}
