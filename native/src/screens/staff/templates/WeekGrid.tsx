// The week both template editors fill in. Wide screens: a table, Monday to Sunday across, one row per thing to fill in.
// Phones: one day at a time with its rows stacked, and a strip of the seven days to switch (a dot marks a day with something in it).
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { WD, WDL } from '@/lib/dates';
import { breakpoints, colors } from '@/theme/tokens';
import { T } from '@/ui/primitives';

export interface GridRow { id: string; label: string; hint?: string; cell: (day: number) => ReactNode }

// `dot`: the colour for what is being planned, as on the member's week view: green for diet, black for workouts (white on the chosen day).
// `boxed`: draw a box round each row on a phone, for cells whose own fields have no border (the diet meals)
export function WeekGrid({ rows, day, onDay, filled, dot, boxed }: { dot: string; rows: GridRow[]; day: number; onDay: (d: number) => void; filled: (d: number) => boolean; boxed?: boolean }) {
  const phone = useWindowDimensions().width <= breakpoints.stack;
  if (phone) return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {WD.map((d, i) => {
          const on = i === day, has = filled(i);
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={WDL[i] + (has ? ', filled' : ', empty')} onPress={() => onDay(i)}
              style={{ flex: 1, minWidth: 0, height: 48, gap: 4, alignItems: 'center', justifyContent: 'center', borderRadius: 10, borderWidth: 1, borderColor: on ? colors.fg : colors.line, backgroundColor: on ? colors.fg : '#fff' }}>
              <T size={12.5} weight={600} color={on ? '#fff' : colors.muted}>{d}</T>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: has ? (on ? '#fff' : dot) : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>
      <T size={17} weight={700}>{WDL[day]}</T>
      {rows.map((r) => (
        <View key={r.id + day} style={{ gap: 6 }}>
          <T size={13.5} weight={600}>{r.label}{r.hint ? <T size={13} color={colors.faint}>{'  ' + r.hint}</T> : null}</T>
          <View style={[{ gap: 6 }, boxed && { borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 8 }]}>{r.cell(day)}</View>
        </View>
      ))}
    </View>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 12 }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ minWidth: 1300, flexGrow: 1 }}>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: 110, backgroundColor: colors.surface, padding: 8 }} />
          {WD.map((d) => <View key={d} style={[g.cell, g.day, { backgroundColor: colors.surface }]}><T size={12.5} weight={600} muted>{d}</T></View>)}
        </View>
        {rows.map((r) => (
          <View key={r.id} style={{ flexDirection: 'row' }}>
            <View style={[g.cell, { width: 110 }]}><T size={13} weight={600}>{r.label}</T>{r.hint ? <T size={13} color={colors.faint}>{r.hint}</T> : null}</View>
            {WD.map((_, d) => <View key={d} style={[g.cell, g.day]}>{r.cell(d)}</View>)}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// the cell borders of the grid (.pgrid, .pc). Every day column is the same width, whatever is in it.
const g = {
  cell: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: colors.line, padding: 8 },
  day: { flex: 1, flexBasis: 0, minWidth: 170, gap: 4 },
};
