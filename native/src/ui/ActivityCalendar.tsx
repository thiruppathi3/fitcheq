// The history calendar, for the member's Progress tab and a client's page in the staff app. Each day has up to two dots (dark: the workout was done, green: meals had),
// a day with nothing planned is greyed out but can still be opened, and the chosen day's meals and workout show underneath.
// Wide screens always show the month. On a phone it is one week, and a button opens it out to the month and back.
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { loadCalendar } from '@/data/calendar';
import { WD, WDL, addDays, fmt, key, today } from '@/lib/dates';
import { MEALS } from '@/lib/format';
import { MONTHS, dayInfo, emptyCal, monthDays, monthGlance, weekDays, type CalData } from '@/lib/calendar';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { Icon } from './Icon';
import { MonthGlance } from './MonthGlance';
import { Button, Card, Empty, Group, Pill, Row, T } from './primitives';

export const CALENDAR_KEY = 'calendar';

// what was planned and marked on one day, read-only. A meal the member marked still shows when the trainer's plan row for that day is gone.
export function DayDetail({ c, d }: { c: CalData; d: Date }) {
  const dk = key(d), wos = c.wa.filter((w) => w.on_date === dk);
  const meals = MEALS.map(([id, name, time]) => ({ id, name, time, m: c.meals.find((x) => x.on_date === dk && x.meal === id), st: c.logs.find((l) => l.on_date === dk && l.meal === id)?.status }))
    .filter((x) => x.m || x.st);
  if (!meals.length && !wos.length) return <Empty>Nothing was planned for this day.</Empty>;
  return (
    <View style={{ gap: 10 }}>
      {meals.length ? (
        <Group>
          {meals.map(({ id, name, time, m, st }, i) => {
            const facts = m ? [time, m.kcal ? m.kcal + ' kcal' : '', m.protein_g ? m.protein_g + ' g protein' : ''].filter(Boolean).join(' · ') : time;
            return (
              <Row key={id} first={i === 0}>
                <View style={{ flex: 1 }}>
                  <T weight={600}>{name} <T muted small weight={600}>{facts}</T></T>
                  <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{m ? m.items : 'No plan details were saved for this day'}</T>
                </View>
                <Pill tone={st === 'done' ? 'ok' : st === 'skipped' ? 'no' : 'plain'}>{st === 'done' ? 'Had' : st === 'skipped' ? 'Skipped' : 'Not marked'}</Pill>
              </Row>
            );
          })}
        </Group>
      ) : null}
      {wos.map((w) => {
        const ex = Array.isArray(w.exercises) ? w.exercises : [];
        return (
          <Card key={w.id} tint={w.status === 'done' ? 'ok' : w.status === 'skipped' ? 'no' : undefined}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}><T weight={700}>{w.title}</T><T muted small>{ex.length ? ex.length + ' exercises' : ''}{w.note ? ' · ' + w.note : ''}</T></View>
              <Pill tone={w.status === 'done' ? 'ok' : w.status === 'skipped' ? 'no' : 'plain'}>{w.status === 'done' ? 'Done' : w.status === 'skipped' ? 'Skipped' : 'Not marked'}</Pill>
            </View>
            {ex.map((e, i) => <View key={i} style={s.ex}><T style={{ fontSize: 14, flex: 1 }}>{e.name}</T><T muted style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }}>{e.sets || ''}</T></View>)}
          </Card>
        );
      })}
    </View>
  );
}

// `renderDay` may take over a day's detail (the member's own page shows the Done | Skip buttons for the last 3 days); return null to keep the read-only one
// `split` is for a page where the calendar has the whole width to itself (the staff client page). It adds the month at a glance: beside the calendar, as a card of the same height, when there is room,
// and under it on a phone. The chosen day's detail always goes below both.
export function ActivityCalendar({ memberId, renderDay, split }: { memberId: string; renderDay?: (d: Date) => ReactNode; split?: boolean }) {
  const width = useWindowDimensions().width, wide = width > breakpoints.wide;
  const room = width - (wide ? CHROME_WIDE : CHROME_NARROW), beside = !!split && room >= ROOM_BESIDE;
  const t = today();
  const [anchor, setAnchor] = useState(t), [picked, setPicked] = useState(t), [open, setOpen] = useState(false);
  const month = wide || open;
  const days = month ? monthDays(anchor) : weekDays(anchor), from = key(days[0]), to = key(days[days.length - 1]);
  const { data, error, refetch } = useQuery({ queryKey: [CALENDAR_KEY, memberId, from, to], queryFn: () => loadCalendar(memberId, from, to), staleTime: 60_000, placeholderData: keepPreviousData });
  // the chosen day can be one of the few days of a neighbouring month, or outside the week on show; fetch what it needs
  const pk = key(picked), inRange = pk >= from && pk <= to;
  const outside = useQuery({ queryKey: [CALENDAR_KEY, memberId, pk, pk], queryFn: () => loadCalendar(memberId, pk, pk), enabled: !inRange, staleTime: 60_000 });
  const c = (inRange ? data : outside.data) ?? emptyCal;

  // the month at a glance counts the whole month the calendar is on, even when a phone shows only one week of it
  const mDays = monthDays(anchor), mFrom = key(mDays[0]), mTo = key(mDays[mDays.length - 1]);
  const glanceQ = useQuery({ queryKey: [CALENDAR_KEY, memberId, mFrom, mTo], queryFn: () => loadCalendar(memberId, mFrom, mTo), enabled: !!split, staleTime: 60_000, placeholderData: keepPreviousData });
  const glance = split ? <MonthGlance fill={beside} failed={!!glanceQ.error} g={glanceQ.data ? monthGlance(glanceQ.data, anchor) : undefined} title={MONTHS[anchor.getMonth()] + ' ' + anchor.getFullYear() + ' at a glance'} /> : null;

  const step = (n: number) => setAnchor((a) => (month ? new Date(a.getFullYear(), a.getMonth() + n, 1) : addDays(a, 7 * n)));
  const title = month ? MONTHS[anchor.getMonth()] + ' ' + anchor.getFullYear() : fmt(days[0]) + ' – ' + fmt(days[6], true);
  const pick = (d: Date) => { setPicked(d); };
  const toggle = () => { setOpen((o) => !o); setAnchor(picked); };

  const calendar = (
    <View style={beside ? s.calSide : s.calCol}>
      <Card style={beside ? s.fill : undefined}>
        <View style={s.head}>
          <Pressable accessibilityRole="button" accessibilityLabel={month ? 'Previous month' : 'Previous week'} onPress={() => step(-1)} style={s.nav}><Icon name="back" size={18} /></Pressable>
          <T weight={700} style={{ flex: 1, textAlign: 'center' }}>{title}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={month ? 'Next month' : 'Next week'} onPress={() => step(1)} style={s.nav}><Icon name="chev" size={18} /></Pressable>
        </View>
        <View style={s.row}>{WD.map((w) => <View key={w} style={s.cell}><Text style={s.dow}>{w[0]}</Text></View>)}</View>
        {Array.from({ length: days.length / 7 }, (_, r) => (
          <View key={r} style={s.row}>
            {days.slice(r * 7, r * 7 + 7).map((d) => {
              const info = dayInfo(data ?? emptyCal, d), dk = key(d), isToday = dk === key(t), sel = dk === pk, other = month && d.getMonth() !== anchor.getMonth();
              return (
                <Pressable key={dk} style={s.cell} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={WDL[(d.getDay() + 6) % 7] + ' ' + fmt(d) + ', ' + info.words} onPress={() => pick(d)}>
                  <View style={[s.num, sel && { backgroundColor: isToday ? colors.no : colors.fg }]}>
                    <Text style={[s.numText, { color: sel ? '#fff' : isToday ? colors.no : info.planned ? colors.fg : colors.faint }, other && { opacity: 0.5 }]}>{d.getDate()}</Text>
                  </View>
                  <View style={s.dots}>
                    <View style={[s.dot, info.workoutDone && { backgroundColor: colors.fg }]} />
                    <View style={[s.dot, info.mealsHad && { backgroundColor: colors.ok }]} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
        <View style={s.legend}>
          <View style={s.key}><View style={[s.dot, { backgroundColor: colors.fg }]} /><T muted small>Workout done</T></View>
          <View style={s.key}><View style={[s.dot, { backgroundColor: colors.ok }]} /><T muted small>Meals had</T></View>
          <T muted small>Grey: nothing planned</T>
        </View>
        {wide ? null : <View style={{ marginTop: 10, alignSelf: 'center' }}><Button small label={open ? 'Show week' : 'Show month'} onPress={toggle} /></View>}
        {error ? <View style={{ marginTop: 10, alignItems: 'center', gap: 8 }}><T muted small>Can’t load this period right now.</T><Button small label="Try again" onPress={() => refetch()} /></View> : null}
      </Card>
    </View>
  );
  const dayBlock = (
    <View>
        <T weight={700} style={{ marginBottom: 8, marginHorizontal: 4 }}>{WDL[(picked.getDay() + 6) % 7] + ' ' + fmt(picked, true)}</T>
        {renderDay?.(picked) ?? <DayDetail c={c} d={picked} />}
    </View>
  );

  if (beside) return <View><View style={s.split}>{calendar}<View style={s.glanceSide}>{glance}</View></View><View style={{ marginTop: 12 }}>{dayBlock}</View></View>;
  return <View>{calendar}{glance ? <View style={{ marginTop: 12 }}>{glance}</View> : null}<View style={{ marginTop: 12 }}>{dayBlock}</View></View>;
}

// the calendar's width when the month at a glance sits beside it, so the dates stay close together however wide the page is. Anywhere else it fills its column like the cards around it.
const CAL_MAX = 460;
// What a staff page takes from the window before the calendar gets any: the sidebar on a wide screen, and the page and panel padding. A rough figure; it only picks the layout.
const CHROME_WIDE = 290, CHROME_NARROW = 84;
// room needed for the month at a glance to sit beside the calendar: the calendar, a gap and about 240 for the summary
const ROOM_BESIDE = CAL_MAX + 24 + 240;

const s = StyleSheet.create({
  split: { flexDirection: 'row', alignItems: 'stretch', gap: 24 },
  calCol: { width: '100%' },
  calSide: { width: CAL_MAX, flexShrink: 0 },
  glanceSide: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  nav: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  row: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 3 },
  dow: { fontFamily: fw[400], fontSize: 12, color: colors.muted },
  num: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: fw[600], fontSize: 15, fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 4, height: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10, alignItems: 'center' },
  key: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ex: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.07)' },
});
