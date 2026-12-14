// The building blocks of every screen, styled from the tokens copied out of style.css.
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { colors, fw } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';

export type Tone = 'ok' | 'no' | 'wa' | 'ac' | 'plain';
const toneBg: Record<Tone, string> = { ok: colors.okSoft, no: colors.noSoft, wa: colors.waSoft, ac: colors.acSoft, plain: colors.surface2 };
const toneFg: Record<Tone, string> = { ok: colors.ok, no: colors.no, wa: colors.wa, ac: colors.ac, plain: colors.muted };

export function T({ children, style, size, weight, color, muted, small, center, numberOfLines, selectable }: { children?: ReactNode; style?: StyleProp<TextStyle>; size?: number; weight?: 400 | 500 | 600 | 700 | 800; color?: string; muted?: boolean; small?: boolean; center?: boolean; numberOfLines?: number; selectable?: boolean }) {
  const w = weight ?? 400;
  // the stylesheet gives every text a line height of 1.4 x its font size; do the same, whichever way the size was set
  const fs = StyleSheet.flatten(style)?.fontSize ?? size ?? (small ? 13 : 15);
  return (
    <Text numberOfLines={numberOfLines} selectable={selectable} style={[s.text, { fontFamily: fw[w] }, small && { fontSize: 13 }, muted && { color: colors.muted }, center && { textAlign: 'center' }, size != null && { fontSize: size }, color != null && { color }, { lineHeight: Math.round(fs * 1.4) }, style]}>
      {children}
    </Text>
  );
}

export function Button({ label, onPress, kind = 'plain', small, big, disabled, busy, icon, style, flex }: { label: string; onPress?: () => void; kind?: 'plain' | 'dark' | 'green' | 'ok' | 'no' | 'danger'; small?: boolean; big?: boolean; disabled?: boolean; busy?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>; flex?: number }) {
  const bg = { plain: colors.surface, dark: colors.fg, green: colors.ok, ok: colors.okSoft, no: colors.noSoft, danger: colors.surface }[kind];
  const fg = { plain: colors.fg, dark: '#fff', green: '#fff', ok: colors.ok, no: colors.no, danger: colors.no }[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.btn, small && s.btnSm, big && s.btnBig, { backgroundColor: bg, opacity: disabled || busy ? 0.55 : pressed ? 0.85 : 1 }, flex != null && { flex }, style]}>
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={{ fontFamily: fw[600], fontSize: big ? 16 : small ? 13 : 15, color: fg }}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ children, tone = 'plain' }: { children: ReactNode; tone?: Tone }) {
  return <View style={[s.pill, { backgroundColor: toneBg[tone] }]}><Text style={{ fontFamily: fw[600], fontSize: 12, color: toneFg[tone] }}>{children}</Text></View>;
}

export function Bar({ pct, green, tone, flush }: { pct: number; green?: boolean; tone?: 'green' | 'amber' | 'red'; flush?: boolean }) {
  const w = Math.max(0, Math.min(100, pct));
  return <View accessible style={[s.bar, flush && { marginVertical: 0 }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(w) }}><View style={{ width: `${w}%`, height: '100%', borderRadius: 99, backgroundColor: tone === 'amber' ? colors.wa : tone === 'red' ? colors.no : green || tone === 'green' ? colors.ok : colors.fg }} /></View>;
}

export function Card({ children, style, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; tint?: 'ok' | 'no' }) {
  return <View style={[s.card, tint && { backgroundColor: toneBg[tint] }, style]}>{children}</View>;
}

// a grey grouped list; rows get a hairline between them (the `row + row::before` rule in style.css)
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.group, style]}>{children}</View>;
}
export function Row({ children, first, style }: { children: ReactNode; first?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.row, !first && s.rowLine, style]}>{children}</View>;
}

export function Section({ title, aside }: { title: string; aside?: string }) {
  return (
    <View accessible style={s.sec} accessibilityRole="header" accessibilityLabel={title}>
      <Text style={{ fontFamily: fw[600], fontSize: 13, color: colors.muted, letterSpacing: 0.5, textTransform: 'uppercase' }}>{title}</Text>
      {aside ? <Text style={{ fontFamily: fw[500], fontSize: 13, color: colors.muted }}>{aside}</Text> : null}
    </View>
  );
}

export function Empty({ children, slim }: { children: ReactNode; slim?: boolean }) {
  return <View style={[s.empty, slim && { paddingVertical: 10, alignItems: 'flex-start' }]}><T muted center={!slim}>{children}</T></View>;
}

export function Banner({ tone, icon, children }: { tone: 'no' | 'wa' | 'ok'; icon?: IconName; children: ReactNode }) {
  return <View style={[s.banner, { backgroundColor: toneBg[tone] }]}>{icon ? <Icon name={icon} color={tone === 'no' ? '#8d2018' : tone === 'ok' ? colors.ok : '#7a4a05'} /> : null}<View style={{ flex: 1 }}>{children}</View></View>;
}

export function Avatar({ text }: { text: string }) {
  return <View style={s.av}><Text style={{ fontFamily: fw[700], fontSize: 14, color: colors.fg }}>{text}</Text></View>;
}

const s = StyleSheet.create({
  text: { fontFamily: fw[400], fontSize: 15, lineHeight: 21, color: colors.fg },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 44, paddingHorizontal: 16, borderRadius: 11 },
  btnSm: { height: 32, paddingHorizontal: 12, borderRadius: 8 },
  btnBig: { height: 50, alignSelf: 'stretch' },
  pill: { alignSelf: 'flex-start', paddingVertical: 3, paddingHorizontal: 9, borderRadius: 99 },
  bar: { height: 7, borderRadius: 99, backgroundColor: colors.surface2, overflow: 'hidden', marginTop: 10, marginBottom: 6 },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 14, marginBottom: 10 },
  group: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden', marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.surface2, marginLeft: 14, paddingLeft: 0 },
  sec: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 14, marginBottom: 8, marginHorizontal: 4 },
  empty: { padding: 18, backgroundColor: colors.surface, borderRadius: 12, marginBottom: 10 },
  banner: { flexDirection: 'row', gap: 10, alignItems: 'center', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 12 },
  av: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
