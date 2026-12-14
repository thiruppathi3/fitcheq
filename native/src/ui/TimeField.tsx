// A time box that stores "HH:MM" like the web app's <input type="time">. On the web it is that same input; on phones it shows the time
// and opens the system time picker. Compact, for the opening-hours rows (.hrow input[type=time]) and the event time.
import { createElement, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { colors, fw } from '@/theme/tokens';
import { t12 } from '@/lib/hours';
import { pad } from '@/lib/dates';
import { T } from './primitives';

export interface TimeFieldProps { label: string; value: string; onChange: (v: string) => void; hideLabel?: boolean; clearable?: boolean; compact?: boolean; changed?: boolean }   // changed: not saved yet, drawn in red

export function TimeField({ label, value, onChange, hideLabel, clearable, compact, changed }: TimeFieldProps) {
  const [open, setOpen] = useState(false);
  const head = hideLabel ? null : <T muted small weight={600}>{label}</T>;
  const pad2 = compact ? { paddingVertical: 7, paddingHorizontal: 8, borderRadius: 8, fontSize: 14 } : { paddingVertical: 11, paddingHorizontal: 12, borderRadius: 10, fontSize: 16 };

  if (Platform.OS === 'web') {
    return (
      <View style={{ gap: 6, minWidth: 0, flex: compact ? 1 : undefined }}>
        {head}
        {createElement('input', {
          type: 'time', value, 'aria-label': label,
          onChange: (e: { target: { value: string } }) => onChange(e.target.value),
          style: { border: '1px solid ' + (changed ? colors.no : '#d1d1d6'), borderRadius: pad2.borderRadius, padding: pad2.paddingVertical + 'px ' + pad2.paddingHorizontal + 'px', background: '#fff', fontSize: pad2.fontSize, fontFamily: 'Inter_400Regular, system-ui, sans-serif', color: changed ? colors.no : colors.fg, width: '100%', minWidth: 0, boxSizing: 'border-box' },
        })}
      </View>
    );
  }

  const [h, m] = value ? value.split(':').map(Number) : [9, 0];
  const when = new Date(2000, 0, 1, h, m);
  const pick = (_e: unknown, d?: Date) => { setOpen(false); if (d) onChange(pad(d.getHours()) + ':' + pad(d.getMinutes())); };
  // loaded here so the web build and the tests never touch the native module
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Picker = open ? (require('@react-native-community/datetimepicker') as typeof import('@react-native-community/datetimepicker')) : null;
  return (
    <View style={{ gap: 6, minWidth: 0, flex: compact ? 1 : undefined }}>
      {head}
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={[s.box, changed && { borderColor: colors.no }, { paddingVertical: pad2.paddingVertical, paddingHorizontal: pad2.paddingHorizontal, borderRadius: pad2.borderRadius }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <T size={compact ? 14 : 16} style={{ fontFamily: fw[400] }} color={changed ? colors.no : value ? colors.fg : colors.faint}>{value ? t12(value) : '--:--'}</T>
          {compact && clearable && value ? <Pressable accessibilityRole="button" accessibilityLabel={'Clear ' + label} hitSlop={8} onPress={() => onChange('')}><T size={14} weight={600} color={colors.faint}>✕</T></Pressable> : null}
        </View>
      </Pressable>
      {!compact && clearable && value ? <Pressable accessibilityRole="button" accessibilityLabel={'Clear ' + label} onPress={() => onChange('')} style={{ alignSelf: 'flex-start' }}><T size={13} weight={600} muted>Clear</T></Pressable> : null}
      {Picker ? <Picker.default value={when} mode="time" is24Hour={false} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={pick} /> : null}
    </View>
  );
}

const s = StyleSheet.create({ box: { borderWidth: 1, borderColor: '#d1d1d6', backgroundColor: '#fff', minHeight: 38, justifyContent: 'center' } });
