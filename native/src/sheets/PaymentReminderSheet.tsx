// "Payment reminder · <name>": a message saved in the member's app and optionally sent on WhatsApp. Ported from remind() in js/staff.js.
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { sendPaymentNotice } from '@/data/memberDetail';
import { first } from '@/data/staff';
import type { Person } from '@/data/types';
import { paidState } from '@/lib/consistency';
import { fmt } from '@/lib/dates';
import { inr, waLink } from '@/lib/format';
import { useStaff } from '@/screens/staff/StaffContext';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';
import { CredBox } from '@/ui/staff';
import { useToast } from '@/ui/Toast';

export function PaymentReminderSheet({ member: m, onClose }: { member: Person; onClose: () => void }) {
  const { me } = useStaff(), { toast, fail } = useToast();
  const [busy, setBusy] = useState(false);
  const p = paidState(m), overdue = p.days != null && p.days < 0, amt = m.fee_paise ? inr(m.fee_paise) : 'your membership fee';
  const body = (overdue ? 'Your membership expired on ' + fmt(m.paid_until as string, true) + '. ' : m.paid_until ? 'Your membership is due on ' + fmt(m.paid_until, true) + '. ' : '') + 'Please pay ' + amt + ' at the desk or by UPI. Thank you!';
  async function send() {
    setBusy(true);
    try { await sendPaymentNotice(me.profile.gym_id, m.profile_id, me.user.id, overdue, body); onClose(); toast('Reminder sent to ' + first(m.p.full_name)); } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <Sheet title={'Payment reminder · ' + m.p.full_name} onClose={onClose}>
      <T muted small>It appears in their app straight away. You can also send it on WhatsApp.</T>
      <CredBox>{body}</CredBox>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button kind="dark" label="Send in app" busy={busy} onPress={send} />
        <Button label="WhatsApp too" onPress={() => { void Linking.openURL(waLink(m.p.phone, 'Hi ' + first(m.p.full_name) + ', ' + body + ' – ' + me.gym.name + ' (via Fitcheq)')); }} />
      </View>
    </Sheet>
  );
}
