// Member tab 1: greeting, membership banner, goal, this week, today's meals and workout, next event and latest message.
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { WDL, dayIdx, fmt, key, today } from '@/lib/dates';
import { inr } from '@/lib/format';
import { mealsFor, logOf } from '@/data/member';
import { paidState } from '@/lib/consistency';
import { colors } from '@/theme/tokens';
import { Banner, Card, Empty, Section, T } from '@/ui/primitives';
import { useMember } from './MemberContext';
import { useLogActions } from './useLogActions';
import { Cols, Page } from './Page';
import { GoalCard, MealRows, WeekCard, WorkoutCard } from './parts';
import { memberPath } from '@/lib/paths';

export function TodayScreen() {
  const { S } = useMember();
  const router = useRouter();
  const { busy, onMeal, onWorkout } = useLogActions();
  const t = today(), ms = mealsFor(S, t), done = ms.filter((x) => logOf(S, t, x.id) === 'done').length;
  const wos = S.wa.filter((w) => w.on_date === key(t)), p = paidState(S.m);
  const n = S.notices[0], ev = S.events[0];

  return (
    <Page eyebrow={WDL[dayIdx(t)] + ', ' + fmt(t)} title={'Hi, ' + S.me.profile.full_name.split(' ')[0]}>
      {p.cls !== 'ok' ? (
        <Banner tone={p.cls} icon="bill"><T style={{ fontSize: 14, color: p.cls === 'no' ? '#8d2018' : '#7a4a05' }}>Membership: <T weight={700} style={{ fontSize: 14, color: p.cls === 'no' ? '#8d2018' : '#7a4a05' }}>{p.label}</T>{S.m.fee_paise ? ' · ' + inr(S.m.fee_paise) : ''}. Please pay at the desk.</T></Banner>
      ) : null}
      <Cols pullRight left={<>
      <GoalCard S={S} compact onSetGoal={() => router.navigate(memberPath('progress') as never)} />
      <WeekCard S={S} />
      </>} right={<>
      <Section title="Today’s meals" aside={done + ' of ' + ms.length + ' had'} />
      <MealRows S={S} d={t} editable onSet={onMeal} busyKey={busy} />
      <Section title="Today’s workout" />
      {wos.length ? wos.map((w) => <WorkoutCard key={w.id} w={w} editable busy={busy === w.id} onSet={onWorkout} />) : <Empty>No workout today. Rest, walk and sleep well.</Empty>}
      {ev ? (
        <>
          <Section title="Coming up at the gym" />
          <Card>
            <T weight={700}>{ev.title}</T>
            <T muted small>{fmt(ev.starts_on, true)}{ev.starts_at ? ' · ' + ev.starts_at.slice(0, 5) : ''}</T>
            {ev.details ? <T small style={{ marginTop: 6 }}>{ev.details}</T> : null}
          </Card>
        </>
      ) : null}
      {n ? (
        <>
          <Section title="Latest message" />
          <Card>
            <T weight={700}>{n.title}</T>
            {n.body ? <T small style={{ marginVertical: 6 }}>{n.body}</T> : null}
            <T muted small>{fmt(key(new Date(n.created_at)))}</T>
          </Card>
        </>
      ) : null}
      </>} />
      <View style={{ height: 4, backgroundColor: colors.bg }} />
    </Page>
  );
}
