// "Record payment · <name>": ported from paySheet() in js/staff.js. The amount, end date and plan length start from the member's fee plan.
import { useState } from 'react';
import { View } from 'react-native';
import { recordPayment } from '@/data/memberDetail';
import type { People, Person } from '@/data/types';
import { checkPaymentForm, suggestPayment } from '@/lib/payment';
import { useRefresh, useStaff } from '@/screens/staff/StaffContext';
import { DateField } from '@/ui/DateField';
import { Field, SelectField, Two } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';

const METHODS = [['UPI', 'UPI'], ['Cash', 'Cash'], ['Card', 'Card'], ['Bank transfer', 'Bank transfer']] as const;

/**
 * @flow Record payment  @feature Fees & payments  @actor Owner  @trigger tap "Record payment"  @touches Payment, Member, FeePlan
 * The owner records a payment on a member's Membership tab. The form starts from the member's fee plan; saving stores the payment and the lists reload.
 */
export function PaySheet({ member: m, people: P, onClose }: { member: Person; people: People; onClose: () => void }) {
  const { me } = useStaff(), { toast, fail } = useToast(), refresh = useRefresh();
  const [start] = useState(() => suggestPayment(m, P.plans));
  const [amount, setAmount] = useState(start.amount);
  const [on, setOn] = useState(start.on), [to, setTo] = useState(start.until), [method, setMethod] = useState('UPI'), [note, setNote] = useState(''), [busy, setBusy] = useState(false);

  async function save() {
    const problem = checkPaymentForm({ amount, on, until: to });
    if (problem) return toast(problem, true);   // @outcome error Show what is wrong  @when something is wrong
    setBusy(true);
    try {
      await recordPayment(me.profile.gym_id, m.profile_id, me.user.id, { amount: +amount, on, until: to, method, note });
      onClose(); toast('Payment saved');
      await refresh();   // @calls paidState
      // @outcome ok Membership shows the new date and lists the payment
    } catch (e) { fail(e); setBusy(false); }   // @outcome error Show the error message  @when refused or failed
  }
  return (
    <Sheet title={'Record payment · ' + m.p.full_name} onClose={onClose}>
      <View style={{ gap: 14, marginTop: 6 }}>
        <Two><Field numeric label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="numeric" required /><DateField label="Paid on" value={on} onChange={setOn} required /></Two>
        <Two><DateField label="Covers until" value={to} onChange={setTo} required /><SelectField label="Method" value={method} options={METHODS} onChange={setMethod} /></Two>
        <Field label="Note" value={note} onChangeText={setNote} />
        <Button kind="dark" label="Save payment" busy={busy} onPress={save} />
      </View>
    </Sheet>
  );
}
