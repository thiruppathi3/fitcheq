// "Add member" and "Edit <name>": the form for a member's login, trainer, goal, body and fee. Ported from memberSheet() in js/staff.js.
import { useState } from 'react';
import { View } from 'react-native';
import { createMember, saveMemberEdits, type MemberDetailsInput } from '@/data/memberDetail';
import type { People, Person } from '@/data/types';
import { inr, num, phone10, numberProblem } from '@/lib/format';
import { genPass } from '@/lib/password';
import { useRefresh, useStaff } from '@/screens/staff/StaffContext';
import { DateField } from '@/ui/DateField';
import { Field, SelectField, Two } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';

export const GOALS = [['lose', 'Lose weight'], ['gain', 'Gain muscle / weight'], ['fit', 'Stay fit']] as const;
export const DIETS = [['veg', 'Vegetarian'], ['nonveg', 'Non-veg']] as const;
// the ranges the web form allows (min and max on its number inputs)
export const RANGES = { height: [100, 230, 'Height', 1], start: [20, 350, 'Starting weight', 0.1], target: [20, 350, 'Target weight', 0.1], ideal: [20, 350, 'Ideal weight', 0.1] } as const;
export function outOfRange(values: Partial<Record<keyof typeof RANGES, string>>): string | null {
  for (const k of Object.keys(values) as (keyof typeof RANGES)[]) {
    const [lo, hi, label, step] = RANGES[k], problem = numberProblem(values[k] ?? '', lo, hi, step);
    if (problem) return label + (problem === 'range' ? ' looks wrong' : step === 1 ? ' must be a whole number' : ' can have one decimal place');
  }
  return null;
}

/** @step Check the member form on the device  @layer client */
export function checkMemberForm(f: { edit: boolean; name: string; phone: string; password: string; height: string; start: string; target: string; fee: string }): string | null {
  if (!f.name.trim()) return 'Enter the name';
  if (phone10(f.phone).length !== 10) return 'Enter a 10-digit mobile number';
  if (!f.edit && f.password.length < 8) return 'Use at least 8 characters';
  const bad = outOfRange({ height: f.height, start: f.start, target: f.target }); if (bad) return bad;
  const feeProblem = numberProblem(f.fee, 0);
  return feeProblem ? (feeProblem === 'range' ? 'Fee looks wrong' : 'Enter the fee in whole rupees') : null;
}

/** @step Gather the member's details  @layer business */
export function buildMemberDetails(f: { trainer: string; diet: string; goal: string; height: string; start: string; target: string; fee: string; paid: string; plan: { id: string; name: string } | undefined; keepPlanName: string | null }): MemberDetailsInput {
  return {
    trainer_id: f.trainer || null, diet_type: f.diet as 'veg' | 'nonveg', goal: f.goal as 'lose' | 'gain' | 'fit', height_cm: num(f.height), start_weight: num(f.start), target_weight: num(f.target),
    fee_plan_id: f.plan ? f.plan.id : null, plan_name: f.plan ? f.plan.name : f.keepPlanName, fee_paise: f.fee ? Math.round(+f.fee * 100) : null, paid_until: f.paid || null,
  };
}

/**
 * The form for a member's login. This is the Add member flow; the same sheet also edits a member.
 * @flow Add member  @feature People  @actor Owner  @trigger tap "Create login"  @touches Member, FeePlan, Trainer, Weight
 */
export function MemberSheet({ member, people: P, onClose, onRemove, onCreated }: { member?: Person; people: People; onClose: () => void; onRemove?: () => void; onCreated?: (id: string) => void }) {
  const { showCredentials } = useStaff(), { toast, fail } = useToast(), refresh = useRefresh();
  const edit = !!member, m = member;
  const trainers: readonly (readonly [string, string])[] = [['', 'No trainer'], ...P.trainers.filter((x) => x.p.role === 'trainer' && x.p.active).map((x) => [x.p.id, x.p.full_name] as const)];
  const plans = P.plans.filter((f) => f.active || f.id === m?.fee_plan_id);
  const [name, setName] = useState(m ? m.p.full_name : ''), [phone, setPhone] = useState(m ? m.p.phone : ''), [password, setPassword] = useState(() => genPass());
  const [trainer, setTrainer] = useState(m?.trainer_id ?? ''), [diet, setDiet] = useState<string>(m?.diet_type ?? 'veg'), [goal, setGoal] = useState<string>(m?.goal ?? 'lose');
  const [height, setHeight] = useState(String(m?.height_cm ?? '')), [start, setStart] = useState(String(m?.start_weight ?? '')), [target, setTarget] = useState(String(m?.target_weight ?? ''));
  const [feePlan, setFeePlan] = useState(m?.fee_plan_id ?? ''), [fee, setFee] = useState(m?.fee_paise != null ? String(m.fee_paise / 100) : ''), [paid, setPaid] = useState(m?.paid_until ?? '');
  const [busy, setBusy] = useState(false);

  const choosePlan = (id: string) => { setFeePlan(id); const f = P.plans.find((x) => x.id === id); if (f) setFee(String(f.fee_paise / 100)); };

  async function save() {
    const problem = checkMemberForm({ edit, name, phone, password, height, start, target, fee });
    if (problem) return toast(problem, true);   // @outcome error Show what is wrong  @when something is wrong
    const details = buildMemberDetails({ trainer, diet, goal, height, start, target, fee, paid, plan: P.plans.find((x) => x.id === feePlan), keepPlanName: edit ? m!.plan_name : 'Custom' });
    setBusy(true);
    try {
      if (edit) {
        const renamed = name !== m!.p.full_name || phone10(phone) !== m!.p.phone;
        await saveMemberEdits(m!.profile_id, details, renamed ? { full_name: name, phone } : undefined);
        onClose(); toast('Saved'); await refresh();
      } else {
        const id = await createMember({ full_name: name, phone, password, details, fee });
        onClose();
        showCredentials({ name, phone, pass: password });   // @outcome ok Show the login to give the member  @when created
        await refresh();
        onCreated?.(id);   // @outcome ok New member's page opens
      }
    } catch (e) { fail(e); setBusy(false); }   // @outcome error Show the error message  @when refused or failed
  }

  return (
    <Sheet title={edit ? 'Edit ' + m!.p.full_name : 'Add member'} onClose={onClose}>
      <View style={{ gap: 14, marginTop: 6 }}>
        <Two><Field label="Full name" value={name} onChangeText={setName} required /><Field label="Mobile number (login)" value={phone} onChangeText={setPhone} keyboardType="number-pad" placeholder="10 digits" required /></Two>
        {edit ? null : (
          <View style={{ gap: 4 }}>
            <Field label="Temporary password" value={password} onChangeText={setPassword} required />
            <T muted small>Give this to the member. They can change it in the app.</T>
            <View style={{ flexDirection: 'row' }}><Button small label="Generate another" onPress={() => setPassword(genPass())} /></View>
          </View>
        )}
        <Two><SelectField label="Trainer" value={trainer} options={trainers} onChange={setTrainer} /><SelectField label="Diet" value={diet} options={DIETS} onChange={setDiet} /></Two>
        <Two><SelectField label="Goal" value={goal} options={GOALS} onChange={setGoal} /><Field numeric label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" /></Two>
        <Two><Field numeric label="Starting weight (kg)" value={start} onChangeText={setStart} keyboardType="decimal-pad" /><Field numeric label="Target weight (kg)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" /></Two>
        <Two>
          <SelectField label="Fee plan" value={feePlan} options={[['', 'Custom'], ...plans.map((f) => [f.id, f.name + ' · ' + inr(f.fee_paise)] as const)]} onChange={choosePlan} />
          <Field numeric label="Fee (₹)" value={fee} onChangeText={setFee} keyboardType="numeric" />
        </Two>
        <DateField label="Paid until" value={paid} onChange={setPaid} clearable />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button kind="dark" label={edit ? 'Save changes' : 'Create login'} busy={busy} onPress={save} />
          {edit && onRemove ? <Button kind="danger" label="Remove member" onPress={onRemove} /> : null}
        </View>
      </View>
    </Sheet>
  );
}
