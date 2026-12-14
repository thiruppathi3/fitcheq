// Building blocks the staff screens share: stat tiles, panels with list rows, the follow-up score bar, the 7/14/30-day switch,
// and a table that becomes a stack of cards on phones. Styles follow .kpis, .panel, .li, .sbar, .table and .cards-sm in style.css.
import { Children, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { breakpoints, colors } from '@/theme/tokens';
import { scoreTone } from '@/lib/perf';
import { Bar, T, type Tone } from './primitives';
import { Icon } from './Icon';

// ---------- stat tiles ----------
export interface Kpi { label: string; value: string; sub?: string; tone?: 'ok' | 'wa' | 'no' }
const kpiColor = { ok: colors.ok, wa: colors.wa, no: colors.no };

// four across on wide screens, two on phones (.kpis)
export function Kpis({ items, columns }: { items: Kpi[]; columns?: number }) {
  const wide = useWindowDimensions().width > breakpoints.wide, cols = columns ?? (wide ? 4 : 2), gap = 12;
  const fills = items.length % cols === 0;   // a short last row keeps tile width instead of stretching
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, marginBottom: 16 }}>
      {items.map((k) => (
        <View key={k.label} style={[s.kpi, { flexBasis: `${100 / cols - 2}%`, flexGrow: fills ? 1 : 0, flexShrink: 1, minWidth: 0 }]}>
          <T size={12.5} muted>{k.label}</T>
          <T size={24} weight={700} color={k.tone ? kpiColor[k.tone] : undefined} style={{ letterSpacing: -0.5, marginTop: 2 }}>{k.value}</T>
          {k.sub ? <T size={11.5} color={colors.faint} style={{ marginTop: 2 }}>{k.sub}</T> : null}
        </View>
      ))}
    </View>
  );
}

// ---------- panels ----------
export function PanelHead({ title, aside, right }: { title: string; aside?: string; right?: ReactNode }) {
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={title} style={s.panelHead}>
      <T size={15} weight={700}>{title}</T>
      {right ?? (aside ? <T size={12.5} muted style={{ flexShrink: 1, textAlign: 'right' }}>{aside}</T> : null)}
    </View>
  );
}
export function Panel({ title, aside, right, children, pad, style }: { title?: string; aside?: string; right?: ReactNode; children?: ReactNode; pad?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.panel, pad && !title && { padding: 14, paddingHorizontal: 16 }, style]}>
      {title ? <PanelHead title={title} aside={aside} right={right} /> : null}
      {/* with a title the padding goes on the body, under the header line (.panel > .pad) */}
      {pad && title ? <View style={{ padding: 14, paddingHorizontal: 16 }}>{children}</View> : children}
    </View>
  );
}
// a row inside a panel: the main text with a small line under it, then whatever sits on the right (.li)
export function ListRow({ title, sub, onPress, first, off, lead, children }: { title: string; sub?: string; onPress?: () => void; first?: boolean; off?: boolean; lead?: ReactNode; children?: ReactNode }) {
  const phone = useWindowDimensions().width <= breakpoints.table;
  return (
    <View style={[s.li, !first && s.liLine, phone && { flexWrap: 'wrap', rowGap: 8 }, off && { opacity: 0.5 }]}>
      {lead}
      <View style={phone ? { flexGrow: 1, flexShrink: 1, flexBasis: '64%', minWidth: 0 } : { flex: 1, minWidth: 0 }}>
        {onPress ? <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}><T weight={700}>{title}</T></Pressable> : <T weight={700}>{title}</T>}
        {sub ? <T size={12.5} muted numberOfLines={phone ? 2 : undefined}>{sub}</T> : null}
      </View>
      {children}
    </View>
  );
}
// two panels side by side on wide screens, stacked on phones (.cols2)
export function Cols2({ children }: { children: ReactNode }) {
  const wide = useWindowDimensions().width > breakpoints.wide;
  return <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16, marginBottom: 16, alignItems: wide ? 'stretch' : 'flex-start' }}>{(Array.isArray(children) ? children : [children]).map((c, i) => <View key={i} style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', minWidth: 0 }}>{c}</View>)}</View>;
}
// four small figures with captions: one row on wide screens, two by two on phones (.stat4)
export function Stat4({ items, flush }: { items: readonly (readonly [string, string])[]; flush?: boolean }) {
  const row = useWindowDimensions().width > breakpoints.stack;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: flush ? 0 : 14 }}>
      {items.map(([v, l]) => (
        <View key={l} style={{ width: row ? '25%' : '50%', alignItems: 'center', paddingHorizontal: 4 }}>
          <T size={18} weight={700}>{v}</T><T size={11.5} muted center>{l}</T>
        </View>
      ))}
    </View>
  );
}

// a block of text to read or copy, like the login message or a reminder (pre.cred)
export function CredBox({ children }: { children: string }) {
  return <View style={{ backgroundColor: colors.surface, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, marginTop: 10, marginBottom: 14 }}><T selectable>{children}</T></View>;
}
export const Gap = ({ h = 16 }: { h?: number }) => <View style={{ height: h }} />;

// ---------- score bar and day-window switch ----------
export function ScoreBar({ value }: { value: number | null }) {
  if (value == null) return <T muted>—</T>;
  return (
    <View accessible accessibilityLabel={`Score ${value}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 120 }}>
      <T size={17} weight={700} style={{ width: 34 }}>{String(value)}</T>
      <View style={{ flex: 1 }}><Bar pct={value} tone={scoreTone(value)} flush /></View>
    </View>
  );
}
export function WindowSwitch({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={s.seg}>
      {([[7, '7 days'], [14, '14 days'], [30, '30 days']] as const).map(([d, l]) => (
        <Pressable key={d} accessibilityRole="radio" accessibilityLabel={l} accessibilityState={{ selected: d === days }} aria-checked={d === days} onPress={() => onChange(d)} style={[s.segBtn, d === days && s.segOn]}>
          <T size={13.5} weight={600}>{l}</T>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- table ----------
export interface Col<R> { head: string; label?: string; width?: number; flex?: number; right?: boolean; bare?: boolean; render: (r: R) => ReactNode }   // bare: no header and no "Label:" on phones, but kept (a row's own button)
// A real table with a header row on wide screens. On phones each row is a card: the first column as the title, the others as "Label: value"
// (the cards-sm rules), and the chevron column is dropped.
// off: dimmed (a login switched off). hot: drawn in red (needs the owner's attention, e.g. a request to delete an account).
export function DataTable<R>({ cols, rows, rowKey, onRow, off, hot, empty }: { cols: Col<R>[]; rows: R[]; rowKey: (r: R) => string; onRow?: (r: R) => void; off?: (r: R) => boolean; hot?: (r: R) => boolean; empty?: string }) {
  const asTable = useWindowDimensions().width > breakpoints.table;
  if (!rows.length && empty) return <View style={[s.table, { padding: 0 }]}><View style={s.empty}><T muted center>{empty}</T></View></View>;
  if (!asTable) {
    const [first, ...rest] = cols.filter((c) => c.head !== '' || c.bare);
    return <View>{rows.map((r) => <PhoneCard key={rowKey(r)} r={r} first={first} rest={rest} onRow={onRow} off={off?.(r)} hot={hot?.(r)} />)}</View>;
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.table} contentContainerStyle={{ flexGrow: 1 }}>
    <View style={{ flexGrow: 1, minWidth: cols.length * 110 }}>
      <View style={[s.tr, { alignItems: 'stretch' }]}>{cols.map((c, i) => <View key={i} style={[s.cell, s.thCell, c.width ? { width: c.width } : { flex: c.flex ?? 1 }, c.right && { alignItems: 'flex-end' }]}><T size={12} weight={600} muted>{c.head}</T></View>)}</View>
      {rows.map((r) => (
        <Pressable key={rowKey(r)} accessibilityRole={onRow ? 'button' : undefined} onPress={onRow ? () => onRow(r) : undefined} style={[s.tr, s.trLine, off?.(r) && { opacity: 0.5 }, hot?.(r) && s.hot]}>
          {cols.map((c, i) => <View key={i} style={[s.cell, c.width ? { width: c.width } : { flex: c.flex ?? 1 }, c.right && { alignItems: 'flex-end' }]}>{c.render(r)}</View>)}
        </Pressable>
      ))}
    </View>
    </ScrollView>
  );
}
// A grid that fits as many columns of at least `min` width as the space allows and shares the width equally, like
// `grid-template-columns: repeat(auto-fill, minmax(min, 1fr))` (the .cards rule). Empty columns stay empty.
export function AutoGrid({ children, min = 250, gap = 12 }: { children: ReactNode; min?: number; gap?: number }) {
  const [w, setW] = useState(0);
  const cols = w ? Math.max(1, Math.floor((w + gap) / (min + gap))) : 1;
  const cw = w ? (w - gap * (cols - 1)) / cols : undefined;
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {Children.toArray(children).map((c, i) => <View key={i} style={{ width: cw ?? '100%' }}>{c}</View>)}
    </View>
  );
}
// One row of a table on a phone: the first column as the title, then the other columns as "Label: value" in two columns (the
// .cards-sm grid is `1fr auto`: the right column is as wide as its widest value, and its values line up on the left edge).
function PhoneCard<R>({ r, first, rest, onRow, off, hot }: { r: R; first: Col<R>; rest: Col<R>[]; onRow?: (r: R) => void; off?: boolean; hot?: boolean }) {
  const [rw, setRw] = useState(0);
  const pairs: [Col<R>, Col<R> | undefined][] = [];
  for (let i = 0; i < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]);
  const cell = (c: Col<R>, wrap: boolean) => (
    <View style={{ flexDirection: 'row', flexWrap: wrap ? 'wrap' : 'nowrap', alignItems: 'center' }}>
      {c.bare ? null : <T size={13.5} muted style={{ flexShrink: 0 }}>{(c.label ?? c.head) + ': '}</T>}{c.render(r)}
    </View>
  );
  return (
    <Pressable accessibilityRole={onRow ? 'button' : undefined} onPress={onRow ? () => onRow(r) : undefined} style={[s.card, off && { opacity: 0.5 }, hot && s.hot, hot && { borderColor: colors.no }]}>
      <View>{first.render(r)}</View>
      {pairs.map(([a, b]) => (
        <View key={a.head || 'bare'} style={{ flexDirection: 'row', alignItems: 'center', columnGap: 10 }}>
          <View style={{ flex: 1, minWidth: 122 }}>{cell(a, true)}</View>{/* room for the widest badge, as the web grid keeps */}
          {b ? <View style={[{ flexShrink: 1 }, !!rw && { width: rw }]} onLayout={(e) => { const w = e.nativeEvent.layout.width; setRw((v) => (w > v ? w : v)); }}>{cell(b, false)}</View> : null}
        </View>
      ))}
    </Pressable>
  );
}
export const Chevron = () => <Icon name="chev" size={16} color={colors.faint} />;
export const TextSmall = ({ children }: { children: ReactNode }) => <T size={12.5} muted>{children}</T>;
export type { Tone };

const s = StyleSheet.create({
  kpi: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },
  panel: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden', minWidth: 0, flexGrow: 1 },   // grows so two side-by-side panels are the same height
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 16 },
  liLine: { borderTopWidth: 1, borderTopColor: colors.line },
  seg: { flexDirection: 'row', backgroundColor: colors.surface2, borderRadius: 10, padding: 2, gap: 2, flexWrap: 'wrap', alignSelf: 'flex-start' },
  segBtn: { height: 34, paddingHorizontal: 14, borderRadius: 8, justifyContent: 'center' },
  segOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center' },
  hot: { backgroundColor: colors.noTint },   // lighter than the soft red of the pills, so a pill on a highlighted row still shows
  trLine: { borderTopWidth: 1, borderTopColor: colors.line },
  cell: { paddingVertical: 11, paddingHorizontal: 14, minWidth: 0, justifyContent: 'center' },
  thCell: { backgroundColor: colors.surface, paddingVertical: 9 },
  empty: { backgroundColor: colors.surface, padding: 18 },
  card: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10, gap: 4 },
});

// the "Loading…" and "Something went wrong" states the staff app shows while a page's data loads
export const Loading = () => <View style={{ paddingVertical: 40 }}><T muted center>Loading…</T></View>;
