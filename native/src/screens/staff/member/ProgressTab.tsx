// A member's Progress tab: weights and goal, consistency and the weight log. Ported from progressTab() in js/staff.js.
import { useWindowDimensions, View } from 'react-native';
import type { MemberDetail, Person } from '@/data/types';
import { bmiOf, goalStats, idealOf } from '@/lib/body';
import type { Consistency } from '@/lib/consistency';
import { fmt } from '@/lib/dates';
import { kg, num } from '@/lib/format';
import { breakpoints } from '@/theme/tokens';
import { ConsistencyChart } from '@/ui/charts/ConsistencyChart';
import { WeightChart } from '@/ui/charts/WeightChart';
import { Bar, Button, T } from '@/ui/primitives';
import { Cols2, Kpis, ListRow, Panel, Stat4 } from '@/ui/staff';
import { ActivityCalendar } from '@/ui/ActivityCalendar';

export function ProgressTab({ m, c, weights, onWeigh }: { m: Person; c: Consistency; weights: MemberDetail['weights']; onWeigh: () => void }) {
  const width = useWindowDimensions().width;
  const g = goalStats(m, c.mealPct), id = idealOf(m), bmi = bmiOf(m);
  return (
    <View>
      <Kpis columns={width > breakpoints.wide ? 5 : width > breakpoints.stack ? 3 : 2} items={[
        { label: 'Current', value: kg(m.current_weight) },
        { label: 'Ideal', value: id ? kg(id.w) : '—', sub: id ? (id.set ? 'set by trainer' : 'from height') : 'add height' },
        { label: 'Target', value: kg(m.target_weight) },
        { label: 'Start', value: kg(m.start_weight) },
        { label: 'BMI', value: bmi ? bmi.toFixed(1) : '—', sub: id && id.range ? 'healthy ' + id.range.lo + '–' + id.range.hi + ' kg' : '' },
      ]} />
      {g ? (
        <Panel pad style={{ marginBottom: 16 }}>
          <T><T weight={700}>{Math.round(g.pct) + '% to target'}</T>{' · ' + g.moved.toFixed(1) + ' kg ' + (g.gain ? 'gained' : 'lost') + ', ' + g.toGo.toFixed(1) + ' kg to go'}</T>
          <Bar pct={g.pct} green />
          <T size={13} muted>{g.eta ? 'At this pace: target around ' + fmt(g.eta, true) + '.' : 'At this pace the target is not in reach yet.'}</T>
        </Panel>
      ) : <Panel pad style={{ marginBottom: 16 }}><T muted>Add start and target weight in “Body and goal” to track progress.</T></Panel>}
      <Panel title="History" aside="Workouts and meals by day" pad style={{ marginBottom: 16 }}>
        <ActivityCalendar memberId={m.profile_id} split />
      </Panel>
      <Cols2>
        <Panel title="Consistency" aside="Last 14 days">
          <View style={{ padding: 14, paddingHorizontal: 16 }}>
            <ConsistencyChart c={c} />
            <Stat4 items={[[c.woDone + '/' + c.woPlanned, 'workouts done'], [c.mealPct == null ? '—' : Math.round(c.mealPct * 100) + '%', 'meals had'], [String(c.streak), 'workouts in a row'], [c.lastDone ? (c.daysSince === 0 ? 'Today' : c.daysSince + 'd ago') : '—', 'last came']]} />
          </View>
        </Panel>
        <Panel title="Weight" right={<Button small label="Log weight" onPress={onWeigh} />}>
          <View style={{ padding: 14, paddingHorizontal: 16 }}><WeightChart logs={weights} target={num(m.target_weight)} /></View>
          {weights.slice(-4).reverse().map((w) => <ListRow key={w.on_date} title={kg(w.weight)} sub={fmt(w.on_date, true)} />)}
        </Panel>
      </Cols2>
    </View>
  );
}
