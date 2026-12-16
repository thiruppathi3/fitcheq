// "Apply template": copies a diet template, a workout template or both onto a member's days. Edit the days afterwards as usual.
import { useState } from 'react';
import { View } from 'react-native';
import { applyTemplates } from '@/data/templates';
import type { DietTemplate, DietType, Person, WeekTemplate } from '@/data/types';
import { WD, addDays, dayIdx, fmt, key, parse, today } from '@/lib/dates';
import { useRefresh } from '@/screens/staff/StaffContext';
import { SelectField, Two } from '@/ui/Field';
import { Sheet } from '@/ui/Sheet';
import { Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';

const LENGTHS = [['1', 'This day only'], ['7', '1 week'], ['14', '2 weeks'], ['21', '3 weeks'], ['28', '4 weeks']] as const;
const plural = (n: number) => n + (n === 1 ? ' day' : ' days');

export function ApplySheet({ member: m, day, diets, weeks, onApplied, onClose }: { member: Person; day: string; diets: DietTemplate[]; weeks: WeekTemplate[]; onApplied: (from: string) => void; onClose: () => void }) {
  const { toast, fail } = useToast(), refresh = useRefresh();
  const [diet, setDiet] = useState(''), [type, setType] = useState<DietType>(m.diet_type), [week, setWeek] = useState('');
  const [from, setFrom] = useState(day), [length, setLength] = useState('7'), [mode, setMode] = useState('keep'), [busy, setBusy] = useState(false);
  // the day on screen, and the next two weeks
  const starts = [...new Set([day, ...Array.from({ length: 14 }, (_, i) => key(addDays(today(), i)))])].sort()
    .map((k) => [k, WD[dayIdx(parse(k))] + ', ' + fmt(parse(k), true)] as const);

  async function apply() {
    if (!diet && !week) return toast('Choose a diet or workout template', true);
    const t = diets.find((x) => x.id === diet);
    if (t && !t.meals.some((x) => x.diet_type === type)) return toast(t.name + ' has no ' + (type === 'veg' ? 'vegetarian' : 'non-veg') + ' meals yet', true);
    setBusy(true);
    try {
      const r = await applyTemplates({ memberId: m.profile_id, from, days: +length, replace: mode === 'replace', diet: diet || null, dietType: type, workout: week || null });
      onClose(); onApplied(from);
      toast(r.meal_days || r.workout_days ? 'Applied: meals on ' + plural(r.meal_days) + ', workouts on ' + plural(r.workout_days) : 'Nothing changed: those days are already planned');
      await refresh();
    } catch (e) { fail(e); setBusy(false); }
  }
  return (
    <Sheet title="Apply template" onClose={onClose}>
      <View style={{ gap: 14, marginTop: 6 }}>
        <T muted small>The template is copied to this member only. Change any day afterwards.</T>
        <Two>
          <SelectField label="Diet template" value={diet} options={[['', 'None'], ...diets.map((x) => [x.id, x.name] as const)]} onChange={setDiet} />
          <SelectField label="Diet" value={type} options={[['veg', 'Vegetarian'], ['nonveg', 'Non-veg']]} onChange={(v) => setType(v as DietType)} />
        </Two>
        <SelectField label="Workout template" value={week} options={[['', 'None'], ...weeks.map((x) => [x.id, x.name] as const)]} onChange={setWeek} />
        <Two>
          <SelectField label="Start date" value={from} options={starts} onChange={setFrom} />
          <SelectField label="How long" value={length} options={LENGTHS} onChange={setLength} />
        </Two>
        <SelectField label="Days already planned" value={mode} options={[['keep', 'Keep them'], ['replace', 'Replace them']]} onChange={setMode} />
        {mode === 'replace' ? <T muted small>Ticked meals and workouts marked done or skipped are kept. A rest day in the template removes that day’s planned workout.</T> : null}
        <Button kind="dark" label="Apply" busy={busy} onPress={apply} />
      </View>
    </Sheet>
  );
}
