// The pieces of the member screens that more than one tab uses, ported from js/member.js (goalCard, weekLine, mealRows, workoutCard).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmt, key } from '@/lib/dates';
import { inr } from '@/lib/format';
import { adherence, consistencyOf, goalOf, logOf, mealsFor, weekPeriod } from '@/data/member';
import type { MemberData, WorkoutAssignment } from '@/data/types';
import { colors, fw } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Bar, Button, Card, Empty, Group, Pill, Row, T } from '@/ui/primitives';

export function GoalCard({ S, compact, onSetGoal }: { S: MemberData; compact?: boolean; onSetGoal?: () => void }) {
  const g = goalOf(S);
  if (!g) {
    return (
      <Card>
        <T weight={700}>Set your goal</T>
        <T muted small style={{ marginVertical: 6 }}>Add your target weight in Progress to see how close you are.</T>
        <Button small label="Set my goal" onPress={onSetGoal} />
      </Card>
    );
  }
  const a = Math.round(g.adherence * 100);
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><T muted small>Your goal</T><T size={26} weight={700} style={s.tab}>{Math.round(g.pct)}% there</T></View>
        <View style={{ alignItems: 'flex-end' }}><T muted small>{g.gain ? 'Gained' : 'Lost'}</T><T size={17} weight={700} style={s.tab}>{g.moved.toFixed(1)} kg</T></View>
        <View style={{ alignItems: 'flex-end' }}><T muted small>To go</T><T size={17} weight={700} style={s.tab}>{g.toGo.toFixed(1)} kg</T></View>
      </View>
      <Bar pct={g.pct} green />
      {compact ? null : (
        <T small style={{ marginTop: 10 }}>
          {g.toGo === 0 ? 'You’ve reached your target. Talk to your coach about the next goal.' : (
            <>
              You followed <T small weight={700}>{a}%</T> of your meals in the last 2 weeks.{' '}
              {g.eta ? <>At this pace you reach <T small weight={700}>{S.m.target_weight} kg</T> around <T small weight={700}>{fmt(g.eta, true)}</T>.</> : 'At this pace you won’t reach your target yet.'}
              {a < 95 && g.etaFull ? <> Follow every meal and it’s <T small weight={700}>{fmt(g.etaFull, true)}</T>.</> : null}
            </>
          )}
        </T>
      )}
    </Card>
  );
}

export function WeekCard({ S }: { S: MemberData }) {
  const w = weekPeriod(S), c = consistencyOf(S, 30);
  const cell = (big: React.ReactNode, label: string, first?: boolean) => (
    <View style={[{ flex: 1, alignItems: 'center' }, !first && { borderLeftWidth: 1, borderLeftColor: colors.surface2 }]}>
      <T size={20} weight={700} style={s.tab}>{big}</T><Text style={s.cap}>{label}</Text>
    </View>
  );
  return (
    <Card>
      <T muted small>This week</T>
      <View style={{ flexDirection: 'row', marginTop: 6 }}>
        {cell(<>{w.done}<T muted small weight={500}>/{w.planned}</T></>, 'workouts', true)}
        {cell(w.meals == null ? '—' : Math.round(w.meals * 100) + '%', 'meals had')}
        {cell(c.streak, 'in a row')}
      </View>
    </Card>
  );
}

// The Done | Skip choice for a meal or a workout. The chosen side is filled in (green tick or red cross), the other stays plain, and pressing the chosen side again clears it.
export function DoneSkip({ value, onChange, busy, doneLabel, skipLabel, big }: { value?: 'done' | 'skipped' | 'assigned'; onChange: (v: 'done' | 'skipped') => void; busy?: boolean; doneLabel: string; skipLabel: string; big?: boolean }) {
  const opts = [['done', 'Done', doneLabel, colors.ok, 'check'], ['skipped', 'Skip', skipLabel, colors.no, 'x']] as const;
  return (
    <View accessibilityRole="radiogroup" style={[s.tog, big && { alignSelf: 'stretch' }]}>
      {opts.map(([v, text, label, fill, icon]) => {
        const on = value === v;
        return (
          <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !!busy }} aria-checked={on} accessibilityLabel={label} disabled={busy} onPress={() => onChange(v)}
            style={[s.togBtn, big && { flex: 1, height: 40 }, on && { backgroundColor: fill }]}>
            <Icon name={on ? icon : v === 'done' ? 'check' : 'x'} size={14} color={on ? '#fff' : colors.faint} strokeWidth={3} />
            <Text style={{ fontFamily: fw[600], fontSize: 13.5, color: on ? '#fff' : colors.muted }}>{v === 'skipped' && on ? 'Skipped' : text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MealRows({ S, d, editable, onSet, busyKey }: { S: MemberData; d: Date; editable: boolean; onSet: (dk: string, meal: string, v: 'done' | 'skipped') => void; busyKey?: string | null }) {
  const ms = mealsFor(S, d);
  if (!ms.length) return <Empty>Your trainer hasn’t set your meals for this day yet.</Empty>;
  return (
    <Group>
      {ms.map((x, i) => {
        const st = logOf(S, d, x.id), dk = key(d), busy = busyKey === dk + x.id;
        const facts = [x.time, x.kcal ? x.kcal + ' kcal' : '', x.protein_g ? x.protein_g + ' g protein' : ''].filter(Boolean).join(' · ');
        return (
          <Row key={x.id} first={i === 0}>
            <View style={{ flex: 1, gap: 2 }}>
              <T weight={600}>{x.name} <T muted small weight={600}>{facts}</T></T>
              <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{x.items}</T>
              {editable ? (
                <View style={{ marginTop: 8 }}><DoneSkip value={st} busy={busy} doneLabel={'I had ' + x.name} skipLabel={'Skip ' + x.name} onChange={(v) => onSet(dk, x.id, v)} /></View>
              ) : st ? (
                <View style={{ alignSelf: 'flex-start', marginTop: 6 }}><Pill tone={st === 'done' ? 'ok' : 'no'}>{st === 'done' ? 'Had' : 'Skipped'}</Pill></View>
              ) : null}
            </View>
          </Row>
        );
      })}
    </Group>
  );
}

export function WorkoutCard({ w, editable, onSet, busy }: { w: WorkoutAssignment; editable: boolean; onSet: (id: string, v: 'assigned' | 'done' | 'skipped') => void; busy?: boolean }) {
  const ex = Array.isArray(w.exercises) ? w.exercises : [];
  return (
    <Card tint={w.status === 'done' ? 'ok' : w.status === 'skipped' ? 'no' : undefined}>
      <View style={{ flex: 1 }}>
        <T weight={700}>{w.title}</T>
        <T muted small>{ex.length ? ex.length + ' exercises' : ''}{w.note ? ' · ' + w.note : ''}</T>
      </View>
      {ex.length ? (
        <View style={{ marginTop: 8 }}>
          {ex.map((e, i) => (
            <View key={i} style={s.ex}><T style={{ fontSize: 14, flex: 1 }}>{e.name}</T><T muted style={[{ fontSize: 14, textAlign: 'right', flexShrink: 1 }, s.tab]}>{e.sets || ''}</T></View>
          ))}
        </View>
      ) : null}
      {editable ? (
        <View style={{ marginTop: 12 }}>
          <DoneSkip big value={w.status} busy={busy} doneLabel={'Workout done'} skipLabel={'Skip workout'} onChange={(v) => onSet(w.id, w.status === v ? 'assigned' : v)} />
        </View>
      ) : w.status !== 'assigned' ? (
        <View style={{ alignSelf: 'flex-start', marginTop: 10 }}><Pill tone={w.status === 'done' ? 'ok' : 'no'}>{w.status === 'done' ? 'Done' : 'Skipped'}</Pill></View>
      ) : null}
    </Card>
  );
}

export { adherence, inr };

const s = StyleSheet.create({
  tab: { fontVariant: ['tabular-nums'] },
  cap: { fontFamily: fw[400], fontSize: 11.5, lineHeight: 16, color: colors.muted },
  tog: { flexDirection: 'row', alignSelf: 'flex-start', backgroundColor: colors.surface2, borderRadius: 10, padding: 2, gap: 2 },
  togBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, minWidth: 92, paddingHorizontal: 12, borderRadius: 8 },
  ex: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.07)' },
});
