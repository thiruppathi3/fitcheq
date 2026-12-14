// "Delete your account" (FIT-123), for a member or a trainer. It explains what will be deleted, warns that it cannot be undone, asks for their
// consent, and sends a request to the gym owner. Nothing is deleted here: the owner removes the account (the owner's usual Remove) or ignores
// the request. The same body is shown inside the member app's page and the staff app's page.
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { acknowledgeIgnored, requestDeletion } from '@/data/deletion';
import { DELETION_DAYS, requestedOn } from '@/lib/deletion';
import { useSession } from '@/session/Session';
import { colors } from '@/theme/tokens';
import { CheckLine } from '@/ui/Field';
import { Banner, Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';
import { MY_REQUEST_KEY, useMyDeletionRequest } from './useMyDeletionRequest';

// what is deleted, in the words of RemoveSheet (what the owner's Remove really does)
const GONE_MEMBER = ['Your login and profile', 'Your diet and workout plans, and everything you ticked off', 'Your weight and progress history', 'Your payment history and messages'];
const GONE_TRAINER = ['Your login and profile', 'Your trainer details'];
const STAYS_TRAINER = ['Your clients stay in the gym with no trainer, so your gym owner will give them to someone else', 'Workouts you wrote stay in the gym’s library'];

function List({ items, tone }: { items: string[]; tone?: 'no' }) {
  return <View style={{ gap: 4 }}>{items.map((x) => <T key={x} size={14.5} color={tone === 'no' ? '#8d2018' : undefined}>{'•  ' + x}</T>)}</View>;
}

export function DeleteAccountBody() {
  const { me } = useSession();
  const qc = useQueryClient(), { toast, fail } = useToast();
  const { data: request, isLoading } = useMyDeletionRequest();
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false);
  if (!me) return null;
  if (me.profile.role === 'admin') return <T muted>The owner’s account cannot be deleted here. Please contact support.</T>;
  const isTrainer = me.profile.role === 'trainer';
  const refresh = () => qc.invalidateQueries({ queryKey: [MY_REQUEST_KEY] });

  async function send() {
    setBusy(true);
    try { await requestDeletion({ id: me!.profile.id, gym_id: me!.profile.gym_id, role: isTrainer ? 'trainer' : 'member' }); await refresh(); toast('Request sent'); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function gotIt() {
    setBusy(true);
    try { await acknowledgeIgnored(me!.profile.id); await refresh(); setAgreed(false); } catch (e) { fail(e); } finally { setBusy(false); }
  }

  if (isLoading) return <ActivityIndicator color={colors.muted} style={{ marginTop: 24 }} />;

  if (request?.status === 'pending') {
    return (
      <View style={{ gap: 12 }}>
        <Banner tone="no" icon="bell">
          <T size={15} weight={700} color="#8d2018">Request sent for approval</T>
          <T size={14} color="#8d2018">{'You asked on ' + requestedOn(request.requested_at) + '. Your gym owner has to accept it.'}</T>
        </Banner>
        <T>{'It can take up to ' + DELETION_DAYS + ' days to delete your account and all the information in it. You can keep using the app until then.'}</T>
        <T muted>This cannot be undone once the owner accepts. If you changed your mind, ask your gym owner to ignore your request.</T>
      </View>
    );
  }

  if (request?.status === 'ignored') {
    return (
      <View style={{ gap: 12 }}>
        <Banner tone="ok" icon="check">
          <T size={15} weight={700}>Your gym owner ignored your request</T>
          <T size={14}>Your account stays active, as it was.</T>
        </Banner>
        <T muted>You can ask again later if you still want to delete your account.</T>
        <View style={{ flexDirection: 'row' }}><Button kind="dark" label="Got it" busy={busy} onPress={gotIt} /></View>
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <Banner tone="no" icon="bell">
        <T size={15} weight={700} color="#8d2018">This cannot be undone</T>
        <T size={14} color="#8d2018">Once your gym owner accepts, your account and all the information in it are deleted for good. Nobody can bring it back.</T>
      </Banner>
      <T>{'Please read this carefully, and talk to your gym owner' + (isTrainer ? '' : ' or your trainer') + ' before you go on. If you only need a break, ask your gym owner to switch off your login instead: that keeps your history.'}</T>

      <View style={{ gap: 6 }}>
        <T weight={700}>What will be deleted</T>
        <List items={isTrainer ? GONE_TRAINER : GONE_MEMBER} tone="no" />
        {isTrainer ? <><T weight={700} style={{ marginTop: 8 }}>What stays</T><List items={STAYS_TRAINER} /></> : null}
      </View>

      <View style={{ gap: 6 }}>
        <T weight={700}>What happens next</T>
        <T size={14.5}>{'Your request goes to your gym owner. When they accept it, your account is deleted. This can take up to ' + DELETION_DAYS + ' days, and you can keep using the app until then. Once you send it you cannot take it back, unless your gym owner ignores it.'}</T>
      </View>

      <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 14, backgroundColor: colors.surface }}>
        <CheckLine value={agreed} onChange={setAgreed} label="I understand that my account and all my data will be deleted for good and cannot be recovered, and I still want to delete my account." />
      </View>
      <View style={{ flexDirection: 'row' }}><Button kind="danger" label="Request account deletion" disabled={!agreed} busy={busy} onPress={send} /></View>
    </View>
  );
}
