// Member tab 4: weight now, ideal and target; goal; this month; log today's weight; weight chart; goal and diet form.
import { useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { fmt, key, today, MO } from '@/lib/dates';
import { bmiOf, idealOf } from '@/lib/body';
import { kg, num } from '@/lib/format';
import { paidState } from '@/lib/consistency';
import { consistencyOf, goalOf, monthPeriod, saveGoal, saveWeight } from '@/data/member';
import type { DietType, Goal } from '@/data/types';
import { breakpoints, colors } from '@/theme/tokens';
import { Field, Segmented, SelectField } from '@/ui/Field';
import { Button, Card, Section, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';
import { ConsistencyChart } from '@/ui/charts/ConsistencyChart';
import { WeightChart } from '@/ui/charts/WeightChart';
import { useMember } from './MemberContext';
import { Cols, Page } from './Page';
import { GoalCard, MealRows, WorkoutCard } from './parts';
import { useLogActions } from './useLogActions';
import { ActivityCalendar } from '@/ui/ActivityCalendar';
import { canLog } from '@/lib/logWindow';
import { mealsFor } from '@/data/member';

export function ProgressScreen() {
  const { S, update } = useMember();
  const { toast, fail } = useToast();
  const narrow = useWindowDimensions().width < breakpoints.narrow;
  const last = S.weights[S.weights.length - 1];
  const [w, setW] = useState(last && last.on_date === key(today()) ? String(last.weight) : '');
  const [target, setTarget] = useState(S.m.target_weight != null ? String(S.m.target_weight) : '');
  const [height, setHeight] = useState(S.m.height_cm != null ? String(S.m.height_cm) : '');
  const [diet, setDiet] = useState<DietType>(S.m.diet_type);
  const [goal, setGoal] = useState<Goal>(S.m.goal);
  const [busy, setBusy] = useState<'w' | 'g' | null>(null);
  const log = useLogActions();

  const g = goalOf(S), id = idealOf(S.m), bmi = bmiOf(S.m), t = today(), p = monthPeriod(S), gain = S.m.goal === 'gain', pay = paidState(S.m);
  const changeColor = p.change == null ? colors.fg : (gain ? p.change > 0 : p.change < 0) ? colors.ok : colors.no;

  async function submitWeight() {
    setBusy('w');
    try { update(await saveWeight(S, num(w) as number)); toast('Weight saved'); } catch (e) { fail(e); } finally { setBusy(null); }
  }
  async function submitGoal() {
    setBusy('g');
    try { update(await saveGoal(S, { diet, target, height, goal })); toast('Saved. Your trainer sees it now.'); } catch (e) { fail(e); } finally { setBusy(null); }
  }

  const stat = (label: string, value: string, first?: boolean, now?: boolean) => (
    <View style={[s.three, !first && { borderLeftWidth: 1, borderLeftColor: colors.surface2 }]}>
      <T muted small style={{ fontSize: 12 }}>{label}</T><T size={20} weight={now ? 700 : 600} style={{ letterSpacing: -0.2, fontVariant: ['tabular-nums'] }}>{value}</T>
    </View>
  );
  const kpi = (big: ReactNode, label: string, first?: boolean, color?: string) => (
    <View style={[{ flex: 1, alignItems: 'center' }, !first && { borderLeftWidth: 1, borderLeftColor: colors.surface2 }]}>
      <T size={20} weight={700} color={color} style={{ fontVariant: ['tabular-nums'] }}>{big}</T><T muted style={{ fontSize: 11.5, lineHeight: 15 }}>{label}</T>
    </View>
  );

  return (
    <Page eyebrow={'Since ' + fmt(S.m.joined_on, true) + (S.m.start_weight != null ? ' · started at ' + kg(S.m.start_weight) : '')} title="Progress">
      <View style={s.threeRow}>{stat('Current', kg(S.m.current_weight), true, true)}{stat('Ideal', id ? kg(id.w) : '—')}{stat('Target', kg(S.m.target_weight))}</View>
      <T muted small center style={{ marginTop: 3, marginBottom: 13 }}>
        {id ? (id.set ? 'Ideal weight set by your trainer.' : 'Ideal weight from your height.') + (id.range ? ' Healthy range ' + id.range.lo + '–' + id.range.hi + ' kg' + (bmi ? ', your BMI is ' + bmi.toFixed(1) : '') + '.' : '') : 'Add your height below to see your ideal weight.'}
      </T>
      <Cols left={<>
      <GoalCard S={S} />
      <Section title="History" aside="Workouts and meals by day" />
      <ActivityCalendar memberId={S.me.user.id} renderDay={(d) => {
        const dk = key(d), wos = S.wa.filter((w) => w.on_date === dk);
        if (!canLog(d) || (!mealsFor(S, d).length && !wos.length)) return null;   // older, future or empty days show the read-only detail
        return <>{mealsFor(S, d).length ? <MealRows S={S} d={d} editable onSet={log.onMeal} busyKey={log.busy} /> : null}{wos.map((w) => <WorkoutCard key={w.id} w={w} editable busy={log.busy === w.id} onSet={log.onWorkout} />)}</>;
      }} />
      <Section title="This month" aside={MO[t.getMonth()]} />
      <Card>
        <View style={{ flexDirection: 'row', marginBottom: 8 }}>
          {kpi(<>{p.done}<T muted small weight={500}>/{p.planned}</T></>, 'workouts done', true)}
          {kpi(p.meals == null ? '—' : Math.round(p.meals * 100) + '%', 'meals had')}
          {kpi(p.change == null ? '—' : (p.change > 0 ? '+' : '') + p.change.toFixed(1) + ' kg', 'weight', false, changeColor)}
          {kpi(pay.days == null ? '—' : pay.days < 0 ? 'Due' : pay.days + 'd', 'membership left')}
        </View>
        <View style={{ paddingTop: 6 }}><ConsistencyChart c={consistencyOf(S, 28)} /></View>
      </Card>
      </>} pullRight right={<>
      <Section title="Log today’s weight" />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Field numeric label="Weight in kg" value={w} onChangeText={setW} keyboardType="decimal-pad" placeholder={'e.g. ' + (S.m.current_weight || 70)} hideLabel style={{ flex: 1 }} />
        <T muted>kg</T>
        <Button kind="dark" label="Save" busy={busy === 'w'} onPress={submitWeight} />
      </Card>
      <Section title="Weight" />
      <Card><WeightChart logs={S.weights} target={num(S.m.target_weight)} /></Card>
      <Section title="My goal and diet" />
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: narrow ? 'column' : 'row', gap: narrow ? 14 : 12 }}>
          <Field numeric label="Target weight (kg)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" style={narrow ? undefined : { flex: 1 }} />
          <Field numeric label="Height (cm)" value={height} onChangeText={setHeight} keyboardType="number-pad" style={narrow ? undefined : { flex: 1 }} />
        </View>
        <View style={{ gap: 6 }}><T muted small weight={600}>My diet</T><Segmented full label="My diet" value={diet} onChange={(v) => setDiet(v as DietType)} options={[['veg', 'Vegetarian'], ['nonveg', 'Non-veg']]} /></View>
        <SelectField label="Goal" value={goal} onChange={(v) => setGoal(v as Goal)} options={[['lose', 'Lose weight'], ['gain', 'Gain muscle / weight'], ['fit', 'Stay fit']]} />
        <Button kind="dark" label="Save my goal" busy={busy === 'g'} onPress={submitGoal} />
      </Card>
      {g ? <T muted small style={{ marginTop: 12, marginHorizontal: 4 }}>Estimates use the meals you mark as had. They’re a guide, not medical advice.</T> : null}
      </>} />
    </Page>
  );
}

const s = StyleSheet.create({
  threeRow: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 14, paddingVertical: 14, marginBottom: 10 },
  three: { flex: 1, alignItems: 'center' },
});
