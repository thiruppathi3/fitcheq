// Client performance: how every client is doing over the last 7, 14 or 30 days. Ported from vClientPerf() in js/staff.js.
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { trainerName } from '@/data/staff';
import type { Person } from '@/data/types';
import { clientStats, mean, pctTxt, type ClientStats } from '@/lib/perf';
import { colors } from '@/theme/tokens';
import { SelectField } from '@/ui/Field';
import { Button, Pill, T } from '@/ui/primitives';
import { Chevron, DataTable, Kpis, WindowSwitch, type Col } from '@/ui/staff';
import { Loaded, StaffPage } from './StaffPage';
import { usePeople, usePerf, useStaff } from './StaffContext';
import { staffPath } from '@/lib/paths';

const GOAL = { lose: 'Lose weight', gain: 'Gain', fit: 'Stay fit' } as const;
type Row = { m: Person; s: ClientStats };

export default function ClientPerfScreen() {
  const { isAdmin, me, filter, toggleFilter, win, setWin, ctrainer, setCtrainer } = useStaff();
  const router = useRouter();
  const people = usePeople(true), perf = usePerf(win);
  return (
    <Loaded title="Client performance" queries={[people, perf]}>
      {() => {
        const P = people.data!, D = perf.data!;
        const tf = isAdmin ? ctrainer : (filter === 'all' ? '' : me.user.id);
        const list: Row[] = P.members.filter((m) => m.p.active && (!tf || m.trainer_id === tf)).map((m) => ({ m, s: clientStats(m, D) }))
          .sort((a, b) => a.s.st.k - b.s.st.k || (b.s.c.daysSince ?? 99) - (a.s.c.daysSince ?? 99));
        const n = (k: number) => list.filter((x) => x.s.st.k === k).length;
        const tOpts: (readonly [string, string])[] = [['', 'All trainers'], ...P.trainers.filter((x) => x.p.role === 'trainer').map((x) => [x.p.id, x.p.full_name] as const)];
        const sub = (tf && isAdmin ? trainerName(P, tf) + '’s clients' : isAdmin || filter === 'all' ? 'All members' : 'Your clients') + ' · last ' + win + ' days';
        const cols: Col<Row>[] = [
          { head: 'Member', flex: 1.5, render: ({ m }) => <View><T weight={700}>{m.p.full_name}</T><T size={12.5} muted>{trainerName(P, m.trainer_id) + ' · ' + GOAL[m.goal]}</T></View> },
          { head: 'Status', label: 'Status', width: 146, render: ({ s }) => <Pill tone={s.st.cls || 'plain'}>{s.st.label}</Pill> },
          { head: 'Workouts done', label: 'Workouts', width: 126, render: ({ s }) => <T size={14}>{s.c.woDone + '/' + s.c.woPlanned + (s.att != null ? ' · ' + pctTxt(s.att) : '')}</T> },
          { head: 'Meals had', label: 'Meals', width: 94, render: ({ s }) => <T size={14}>{pctTxt(s.c.mealPct)}</T> },
          { head: 'Last workout', label: 'Last workout', width: 102, render: ({ s }) => <T size={14}>{(s.c.lastDone == null ? '—' : s.c.daysSince === 0 ? 'Today' : s.c.daysSince + 'd ago') + (s.c.streak > 1 ? ' · ' + s.c.streak + ' in a row' : '')}</T> },
          { head: 'Weight, ' + win + ' days', label: 'Weight', width: 120, render: ({ s }) => (s.change == null ? <T size={14}>—</T> : <T size={14} color={s.rightWay ? colors.ok : colors.no}>{(s.change > 0 ? '+' : '') + s.change.toFixed(1) + ' kg'}</T>) },
          { head: 'To target', label: 'To target', width: 118, render: ({ s }) => <T size={14}>{s.g ? Math.round(s.g.pct) + '% · ' + s.g.toGo.toFixed(1) + ' kg to go' : '—'}</T> },
          { head: 'Next 3 days', label: 'Next 3 days', width: 112, render: ({ s }) => (s.next3 === 3 ? <Pill tone="ok">Planned</Pill> : <Pill tone="wa">{s.next3 + ' of 3'}</Pill>) },
          { head: '', width: 44, right: true, render: () => <Chevron /> },
        ];
        return (
          <StaffPage title="Client performance" sub={sub}
            actions={(
              <>
                {isAdmin ? <SelectField hideLabel label="Trainer" value={tf} options={tOpts} onChange={setCtrainer} style={{ minWidth: 150 }} /> : <Button label={filter === 'all' ? 'Show my clients' : 'Show all members'} onPress={toggleFilter} />}
                <WindowSwitch days={win} onChange={setWin} />
              </>
            )}>
            <Kpis items={[
              { label: 'On track', value: String(n(2)), tone: 'ok' }, { label: 'Needs attention', value: String(n(1)), tone: 'wa' }, { label: 'At risk', value: String(n(0)), tone: 'no' },
              { label: 'Workouts done', value: pctTxt(mean(list.map((x) => x.s.att))), sub: pctTxt(mean(list.map((x) => x.s.c.mealPct))) + ' of meals had' },
            ]} />
            <DataTable cols={cols} rows={list} rowKey={(r) => r.m.profile_id} onRow={(r) => router.navigate(staffPath('members/' + r.m.profile_id) as never)} empty="No members." />
            <T size={12.5} muted style={{ marginTop: 12 }}>On track: 70%+ of workouts and meals and a workout in the last 2 days. At risk: no workout for 5+ days or under 40% of workouts.</T>
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
