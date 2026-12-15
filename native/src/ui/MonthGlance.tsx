// The month at a glance, for a client's page in the staff app: how much of the plan was done this month, and which meals get skipped most.
import { StyleSheet, View } from 'react-native';
import type { Glance } from '@/lib/calendar';
import { colors } from '@/theme/tokens';
import { Card, T } from './primitives';

const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many);

function Tile({ big, label, note }: { big: string; label: string; note?: string }) {
  return (
    <View style={s.tile} accessible accessibilityLabel={label + ': ' + big + (note ? ', ' + note : '')}>
      <T size={22} weight={700} style={s.num}>{big}</T>
      <T muted small weight={600}>{label}</T>
      {note ? <T muted small>{note}</T> : null}
    </View>
  );
}

// `fill` makes the card as tall as the space it is given, so it can sit level with the calendar beside it
// `g` is undefined while the month is still loading, and null for a month that has not started
export function MonthGlance({ g, title, fill, failed }: { g: Glance | null | undefined; title: string; fill?: boolean; failed?: boolean }) {
  const box = fill ? s.grow : undefined;
  if (g === undefined) return <Card style={box}><T weight={700}>{title}</T><T muted small style={{ marginTop: 6 }}>{failed ? 'Can’t load this month right now.' : 'Loading…'}</T></Card>;
  if (!g) return <Card style={box}><T weight={700}>{title}</T><T muted small style={{ marginTop: 6 }}>This month has not started yet.</T></Card>;
  const pct = g.mealsPlanned ? Math.round((g.mealsHad / g.mealsPlanned) * 100) + '%' : '—';
  const top = g.skipped[0]?.count ?? 0;
  return (
    <Card style={box}>
      <T weight={700}>{title}</T>
      <View style={s.tiles}>
        <Tile big={g.workoutsPlanned ? g.workoutsDone + '/' + g.workoutsPlanned : '—'} label="Workouts done" />
        <Tile big={pct} label="Meals had" note={g.mealsPlanned ? g.mealsHad + ' of ' + g.mealsPlanned : undefined} />
        <Tile big={String(g.bestStreak)} label="Best streak" note="workouts in a row" />
        <Tile big={String(g.daysNothingDone)} label="Days missed" note="nothing done" />
      </View>
      <T weight={700} style={{ marginTop: 14, marginBottom: 6 }}>Meals skipped most</T>
      {g.skipped.length ? g.skipped.slice(0, 3).map((x) => (
        <View key={x.meal} style={s.skipRow} accessible accessibilityLabel={x.name + ' skipped ' + plural(x.count, 'time')}>
          <T style={{ width: 104 }}>{x.name}</T>
          <View style={s.track}><View style={[s.fill, { width: Math.max(8, Math.round((x.count / top) * 100)) + '%' }]} /></View>
          <T muted small weight={600} style={s.count}>{plural(x.count, 'time')}</T>
        </View>
      )) : <T muted small>No meals were marked as skipped this month.</T>}
    </Card>
  );
}

const s = StyleSheet.create({
  grow: { flex: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  tile: { flexGrow: 1, flexBasis: 120, backgroundColor: colors.surface, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  num: { fontVariant: ['tabular-nums'] },
  skipRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.surface2, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.no },
  count: { width: 64, textAlign: 'right' },
});
