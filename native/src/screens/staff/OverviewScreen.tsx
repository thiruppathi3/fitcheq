// Business (owner home): fees, who owes, who is at risk and how each trainer is doing. Ported from vOverview() in js/staff.js.
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { trainerName } from '@/data/staff';
import type { Person } from '@/data/types';
import { paidState } from '@/lib/consistency';
import { fmt, key, MO, today } from '@/lib/dates';
import { inr } from '@/lib/format';
import { clientStats, pctTxt, trainerStats } from '@/lib/perf';
import { MemberSheet } from '@/sheets/MemberSheet';
import { MissedSheet } from '@/sheets/MissedSheet';
import { PaymentReminderSheet } from '@/sheets/PaymentReminderSheet';
import { RevenueChart } from '@/ui/charts/RevenueChart';
import { Button, Empty, Pill } from '@/ui/primitives';
import { Cols2, Kpis, ListRow, Panel, PanelHead, ScoreBar } from '@/ui/staff';
import { Loaded, StaffPage } from './StaffPage';
import { useActivity, useFinance, usePeople, usePerf, useStaff } from './StaffContext';
import { staffPath } from '@/lib/paths';

const plural = (n: number) => n + ' member' + (n === 1 ? '' : 's');

export default function OverviewScreen() {
  const { me } = useStaff();
  const router = useRouter();
  const people = usePeople(true), finance = useFinance(), perf = usePerf(14), activity = useActivity(true);
  const [missed, setMissed] = useState<Person | null>(null), [pay, setPay] = useState<Person | null>(null), [adding, setAdding] = useState(false);
  const open = (id: string) => router.navigate(staffPath('members/' + id) as never);

  return (
    <Loaded title="Business" queries={[people, finance, perf, activity]}>
      {() => {
        const P = people.data!, { pays, events } = finance.data!, D = perf.data!, A = activity.data!;
        const t = today(), m0 = new Date(t.getFullYear(), t.getMonth(), 1);
        const months = Array.from({ length: 6 }, (_, i) => new Date(t.getFullYear(), t.getMonth() - 5 + i, 1));
        const rev = months.map((d) => pays.filter((p) => p.paid_on.slice(0, 7) === key(d).slice(0, 7)).reduce((s, p) => s + p.amount_paise, 0));
        const thisM = rev[5], lastM = rev[4], change = lastM ? (thisM - lastM) / lastM : null;
        const active = P.members.filter((m) => m.p.active);
        const overdue = active.filter((m) => paidState(m).cls === 'no'), overdueAmt = overdue.reduce((s, m) => s + (m.fee_paise || 0), 0);
        const renew = active.filter((m) => paidState(m).cls === 'wa'), renewAmt = renew.reduce((s, m) => s + (m.fee_paise || 0), 0);
        const newM = active.filter((m) => m.joined_on >= key(m0)).length;
        const risk = active.map((m) => ({ m, s: clientStats(m, D) })).filter((x) => x.s.st.k === 0);
        const board = P.trainers.filter((x) => x.p.role === 'trainer').map((x) => ({ x, s: trainerStats(x.p.id, P.members, D) })).sort((a, b) => (b.s.score ?? -1) - (a.s.score ?? -1));
        const owed = overdue.concat(renew);
        return (
          <StaffPage title="Business" sub={fmt(t, true) + ' · ' + me.gym.name} actions={<Button kind="dark" icon="plus" label="Add member" onPress={() => setAdding(true)} />}>
            <Kpis items={[
              { label: 'Fees collected, ' + MO[t.getMonth()], value: inr(thisM), sub: change == null ? 'first month' : (change >= 0 ? '+' : '') + Math.round(change * 100) + '% vs ' + MO[months[4].getMonth()] },
              { label: 'Overdue', value: inr(overdueAmt), sub: plural(overdue.length), tone: overdue.length ? 'no' : undefined },
              { label: 'Renewals, next 7 days', value: inr(renewAmt), sub: plural(renew.length) },
              { label: 'Active members', value: String(active.length), sub: newM + ' new this month · ' + risk.length + ' at risk' },
            ]} />
            <Cols2>
              <Panel title="Fees collected" aside="Last 6 months" pad><RevenueChart values={rev} months={months.map((d) => MO[d.getMonth()])} /></Panel>
              <Panel title="Trainers" right={<Button small label="Details" onPress={() => router.navigate(staffPath('trainer-performance') as never)} />}>
                {board.length ? board.map(({ x, s }, i) => (
                  <ListRow key={x.p.id} first={i === 0} title={x.p.full_name} sub={s.mine.length + ' client' + (s.mine.length === 1 ? '' : 's') + ' · ' + pctTxt(s.avgAtt) + ' workouts done · ' + (s.away ? s.followed + ' of ' + s.away + ' away reminded' : 'none away')}>
                    <ScoreBar value={s.score} />
                  </ListRow>
                )) : <Empty>No trainers yet.</Empty>}
              </Panel>
            </Cols2>
            <Cols2>
              <Panel title="Members at risk" right={<Button small label="All clients" onPress={() => router.navigate(staffPath('client-performance') as never)} />}>
                {risk.length ? risk.map(({ m, s }, i) => (
                  <ListRow key={m.profile_id} first={i === 0} title={m.p.full_name} onPress={() => open(m.profile_id)}
                    sub={(s.c.lastDone ? 'Last workout ' + s.c.daysSince + ' days ago' : 'No workout marked yet') + ' · ' + trainerName(P, m.trainer_id)}>
                    <Button small icon="wa" label="Remind" onPress={() => setMissed(m)} />
                  </ListRow>
                )) : <Empty>No one is at risk.</Empty>}
              </Panel>
              <Panel title="Payments to collect" aside={owed.length + ' members'}>
                {owed.length ? owed.map((m, i) => {
                  const p = paidState(m);
                  return (
                    <ListRow key={m.profile_id} first={i === 0} title={m.p.full_name} onPress={() => open(m.profile_id)} sub={(m.plan_name || 'Membership') + (m.fee_paise ? ' · ' + inr(m.fee_paise) : '')}>
                      <Pill tone={p.cls}>{p.label}</Pill>
                      <Button small label="Remind" onPress={() => setPay(m)} />
                    </ListRow>
                  );
                }) : <Empty>Everyone has paid.</Empty>}
                {events.length ? (
                  <View>
                    <PanelHead title="Coming events" right={<Button small label="Manage" onPress={() => router.navigate(staffPath('events') as never)} />} />
                    {events.map((e, i) => <ListRow key={e.id} first={i === 0} title={e.title} sub={fmt(e.starts_on, true) + (e.starts_at ? ' · ' + e.starts_at.slice(0, 5) : '')} />)}
                  </View>
                ) : null}
              </Panel>
            </Cols2>
            {missed ? <MissedSheet member={missed} people={P} activity={A} onClose={() => setMissed(null)} /> : null}
            {pay ? <PaymentReminderSheet member={pay} onClose={() => setPay(null)} /> : null}
            {adding ? <MemberSheet people={P} onClose={() => setAdding(false)} onCreated={open} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
