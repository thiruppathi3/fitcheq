// Staff "Today": who came, who is away, whose plans are missing, and (for a trainer) their own follow-up score. Ported from vToday() in js/staff.js.
import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { actOf, remindedOn, seen, todayLine, trainerName } from '@/data/staff';
import type { Activity, People, Person } from '@/data/types';
import { addDays, dayIdx, fmt, key, parse, today, WD } from '@/lib/dates';
import { pctTxt, SCORE_HELP, trainerStats } from '@/lib/perf';
import { MissedSheet } from '@/sheets/MissedSheet';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { Button, Empty, Pill, T } from '@/ui/primitives';
import { Cols2, Kpis, ListRow, Panel, ScoreBar, Stat4 } from '@/ui/staff';
import { clientTiles } from './clientSummary';
import { Loaded, StaffPage } from './StaffPage';
import { LiveBar, useLive } from './useLive';
import { useActivity, usePeople, usePerf, useStaff } from './StaffContext';
import { staffPath } from '@/lib/paths';

// everyone who is active, the longest-away first, each with how they have been doing and a Remind button when they are away
function Attendance({ list, people, activity, isAdmin, onOpen, onRemind }: { list: Person[]; people: People; activity: Activity; isAdmin: boolean; onOpen: (id: string) => void; onRemind: (m: Person) => void }) {
  const roomy = useWindowDimensions().width > breakpoints.stack;   // the spacer that keeps pills aligned is dropped on phones (.btnspace)
  const rows = list.filter((m) => m.p.active).map((m) => { const c = actOf(activity, m.profile_id); return { m, c, s: seen(c) }; })
    .sort((a, b) => b.s.rank - a.s.rank || a.m.p.full_name.localeCompare(b.m.p.full_name));
  if (!rows.length) return <Empty>No members yet.</Empty>;
  return (
    <>
      {rows.map(({ m, c, s }, i) => {
        const r = remindedOn(activity, m.profile_id);
        const sub = todayLine(activity, m.profile_id) + ' · ' + c.woDone + ' of ' + c.woPlanned + ' workouts · ' + (c.mealPct == null ? 'no meals ticked' : Math.round(c.mealPct * 100) + '% meals had') + ' · 14 days' + (isAdmin ? ' · ' + trainerName(people, m.trainer_id) : '') + (r ? ' · reminded ' + fmt(key(new Date(r))) : '');
        return (
          <ListRow key={m.profile_id} first={i === 0} title={m.p.full_name} sub={sub} onPress={() => onOpen(m.profile_id)}>
            <Pill tone={s.cls}>{s.label}</Pill>
            {s.rank >= 2 ? <Button small icon="wa" label="Remind" onPress={() => onRemind(m)} /> : roomy ? <View style={{ width: 86 }} /> : null}
          </ListRow>
        );
      })}
    </>
  );
}

export default function TodayScreen() {
  const { me, isAdmin, filter, toggleFilter, myList } = useStaff();
  const router = useRouter();
  const wide = useWindowDimensions().width > breakpoints.stack;
  const people = usePeople(true), activity = useActivity(true), perf = usePerf(14), live = useLive([people, activity, perf]);
  const [remind, setRemind] = useState<Person | null>(null);
  const open = (id: string) => router.navigate(staffPath('members/' + id) as never);

  return (
    <Loaded title="Today" queries={[people, activity, perf]}>
      {() => {
        const P = people.data!, A = activity.data!, D = perf.data!;
        const mine = trainerStats(me.user.id, P.members, D);
        const list = myList(P).filter((m) => m.p.active), t = today();
        const gaps = list.map((m) => ({ m, days: [1, 2, 3].map((i) => key(addDays(t, i))).filter((d) => !D.meals.some((x) => x.member_id === m.profile_id && x.on_date === d)) })).filter((g) => g.days.length);
        return (
          <StaffPage title="Today" sub={fmt(t, true) + ' · ' + (isAdmin || filter === 'all' ? 'all members' : 'your ' + list.length + ' clients')}
            actions={<><LiveBar live={live} /><Button label={filter === 'all' ? 'Show my clients' : 'Show all members'} onPress={toggleFilter} /></>}>
            <Kpis items={clientTiles(list, A, mine.planCov)} />
            {isAdmin ? null : (
              <Panel pad style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: 18 }}>
                  <View style={{ width: wide ? 240 : undefined }}><T size={13} muted>Your follow-up score, 14 days</T><ScoreBar value={mine.score} /></View>
                  <View style={{ flex: wide ? 1 : undefined }}>
                    <Stat4 flush items={[[mine.away ? mine.followed + '/' + mine.away : '—', 'away clients reminded'], [pctTxt(mine.avgAtt), 'client workouts done'], [pctTxt(mine.avgMeals), 'client meals had'], [mine.onTrack + ' · ' + mine.atRisk, 'on track · at risk']]} />
                  </View>
                </View>
                <T size={13} muted style={{ marginTop: 12 }}>{SCORE_HELP + ' '}<Text accessibilityRole="link" onPress={() => router.navigate(staffPath('client-performance') as never)} style={{ color: colors.fg, fontFamily: fw[600], textDecorationLine: 'underline' }}>See each client</Text></T>
              </Panel>
            )}
            <Cols2>
              <Panel title="Recent workouts" aside="Who has marked a workout done">
                <Attendance list={list} people={P} activity={A} isAdmin={isAdmin} onOpen={open} onRemind={setRemind} />
              </Panel>
              <Panel title="Plans missing" aside="Meals not set for the next 3 days">
                {gaps.length ? gaps.map((g, i) => (
                  <ListRow key={g.m.profile_id} first={i === 0} title={g.m.p.full_name} sub={'No meals for ' + g.days.map((d) => WD[dayIdx(parse(d))] + ' ' + parse(d).getDate()).join(', ')}>
                    <Button small label="Plan" onPress={() => router.navigate(staffPath('members/' + g.m.profile_id + '?day=' + g.days[0]) as never)} />
                  </ListRow>
                )) : <Empty>Every client has meals for the next 3 days.</Empty>}
              </Panel>
            </Cols2>
            {remind ? <MissedSheet member={remind} people={P} activity={A} onClose={() => setRemind(null)} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
