// The week overview that Diet and Workouts share: This week / Next week, the seven-day strip (both stay at the top of the screen while the days scroll), and one card per day.
// Tapping a day in the strip jumps to its card on a phone. Wide screens show the cards in two columns, so every day is visible at once.
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WD, WDL, addDays, dayIdx, fmt, key, monday, today } from '@/lib/dates';
import { canLog } from '@/lib/logWindow';
import { colors, fw } from '@/theme/tokens';
import { Segmented } from '@/ui/Field';
import { Pill, T } from '@/ui/primitives';
import { Cols, type ScrollRef } from './Page';


// Returns `page` (props for the Page: the picker and strip as its sticky bar, plus what it needs for scrolling) and `cards` (the days, the Page's content).
// `planned`: the trainer set something for that day, so it gets a dot in `dot`'s colour (the same colours as the Progress calendar); other days are greyed out.
export function useWeekPlan({ planned, dot, summary, renderBody }: {
  planned: (d: Date) => boolean; dot: string; summary: (d: Date) => string; renderBody: (d: Date, editable: boolean) => ReactNode;
}) {
  const t = today();
  const scrollRef: ScrollRef = useRef(null), offsets = useRef({ body: 0, bar: 0 });
  const [week, setWeek] = useState(0), [day, setDay] = useState(dayIdx(t));
  const base = addDays(monday(t), week * 7), days = Array.from({ length: 7 }, (_, i) => addDays(base, i));
  // where the list and each card sit inside the body, so the strip can scroll to a card (on wide screens too: both columns start at the top of the list)
  const at = useRef({ list: 0, cards: [] as number[] });

  const pick = (i: number) => {
    setDay(i);
    // the card goes just under the sticky bar
    scrollRef.current?.scrollTo?.({ y: Math.max(0, offsets.current.body + at.current.list + (at.current.cards[i] ?? 0) - offsets.current.bar - 4), animated: true });
  };
  const card = (d: Date, i: number) => {
    const isToday = key(d) === key(t);
    return (
      <View key={i} onLayout={(e) => { at.current.cards[i] = e.nativeEvent.layout.y; }} style={{ marginBottom: 18 }}>
        <View accessibilityRole="header" style={s.head}>
          <T size={17} weight={700}>{WDL[i] + ' ' + fmt(d)}</T>
          {isToday ? <Pill tone="no">Today</Pill> : null}
        </View>
        <T muted small style={{ marginBottom: 8 }}>{summary(d)}</T>
        {renderBody(d, canLog(d, t))}
      </View>
    );
  };

  const bar = (
    <>
      <Segmented value={String(week)} onChange={(v) => { setWeek(+v); setDay(+v ? 0 : dayIdx(t)); }} options={[['0', 'This week'], ['1', 'Next week']]} label="Week" />
      <View style={s.days}>
        {days.map((d, i) => {
          const isToday = key(d) === key(t), sel = i === day, has = planned(d);
          return (
            <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={WDL[i] + ' ' + fmt(d) + (isToday ? ', today' : '') + ', ' + summary(d)} onPress={() => pick(i)} style={s.day}>
              <Text style={s.dow}>{WD[i][0]}</Text>
              <View style={[s.dn, sel && { backgroundColor: isToday ? colors.no : colors.fg }]}>
                <Text style={[s.dnt, { color: sel ? '#fff' : isToday ? colors.no : has ? colors.fg : colors.faint }]}>{d.getDate()}</Text>
              </View>
              <View style={[s.dot, has && { backgroundColor: dot }]} />
            </Pressable>
          );
        })}
      </View>
    </>
  );
  const cards = (
    <View onLayout={(e) => { at.current.list = e.nativeEvent.layout.y; }} style={{ marginTop: 8 }}>
      <Cols left={days.slice(0, 4).map((d, i) => card(d, i))} right={days.slice(4).map((d, i) => card(d, i + 4))} />
    </View>
  );
  const page = { scrollRef, sticky: bar, onBarHeight: (h: number) => { offsets.current.bar = h; }, onBodyY: (y: number) => { offsets.current.body = y; } };
  return { page, cards };
}

const s = StyleSheet.create({
  days: { flexDirection: 'row', marginTop: 12, marginBottom: 4 },
  day: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 2, minHeight: 44 },
  dow: { fontFamily: fw[400], fontSize: 12, color: colors.muted },
  dn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dnt: { fontFamily: fw[600], fontSize: 16 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'transparent' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 4 },
});
