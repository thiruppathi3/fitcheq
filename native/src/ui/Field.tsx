// Form controls: text field, option picker (a dropdown on the web), segmented switch, and a check box.
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type KeyboardTypeOptions, type StyleProp, type ViewStyle } from 'react-native';
import { digits } from '@/lib/format';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { T } from './primitives';

export function Field({ label, value, onChangeText, placeholder, keyboardType, secure, multiline, autoComplete, required, style, error, hideLabel, rows, numeric }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; secure?: boolean; multiline?: boolean; autoComplete?: 'username' | 'current-password' | 'new-password' | 'off'; required?: boolean; style?: StyleProp<ViewStyle>; error?: boolean; hideLabel?: boolean; rows?: number; numeric?: boolean }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={[{ gap: 6 }, style]}>
      {hideLabel ? null : <T muted small weight={600}>{label}</T>}
      <TextInput accessibilityLabel={label} aria-required={required || undefined} value={value} onChangeText={numeric ? (v) => onChangeText(digits(v)) : onChangeText} placeholder={placeholder} placeholderTextColor={colors.faint} keyboardType={keyboardType} secureTextEntry={secure} multiline={multiline} autoComplete={autoComplete} autoCapitalize="none" autoCorrect={false}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={[s.input, multiline && { minHeight: rows ? rows * 21 + 24 : 70, textAlignVertical: 'top' }, focus && { borderColor: colors.fg }, error && { borderColor: colors.no }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]} />
    </View>
  );
}

export function SelectField({ label, value, options, onChange, style, hideLabel }: { hideLabel?: boolean; label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void; style?: StyleProp<ViewStyle> }) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o[0] === value);
  return (
    <View style={[{ gap: 6 }, style]}>
      {hideLabel ? null : <T muted small weight={600}>{label}</T>}
      <Pressable accessibilityRole="combobox" accessibilityLabel={label} accessibilityValue={{ text: cur ? cur[1] : '' }} onPress={() => setOpen(true)} style={[s.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fw[400], fontSize: 16, color: colors.fg }}>{cur ? cur[1] : ''}</Text>
        <View style={{ transform: [{ rotate: '90deg' }] }}><Icon name="chev" size={16} color={colors.faint} /></View>
      </Pressable>
      {open ? (
        <Sheet title={label} onClose={() => setOpen(false)}>
          {options.map(([v, text]) => (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: v === value }} aria-checked={v === value} onPress={() => { onChange(v); setOpen(false); }} style={s.opt}>
              <Text style={{ fontFamily: v === value ? fw[600] : fw[400], fontSize: 16, color: colors.fg, flex: 1 }}>{text}</Text>
              {v === value ? <Icon name="check" size={18} color={colors.ok} /> : null}
            </Pressable>
          ))}
        </Sheet>
      ) : null}
    </View>
  );
}

// the grey pill switch (.seg2). `full` makes the options share the width equally.
export function Segmented({ options, value, onChange, full, label }: { options: readonly (readonly [string, string])[]; value: string; onChange: (v: string) => void; full?: boolean; label?: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[s.seg, full ? { alignSelf: 'stretch' } : { alignSelf: 'flex-start' }]}>
      {options.map(([v, text]) => (
        <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: v === value }} aria-checked={v === value} onPress={() => onChange(v)} style={[s.segBtn, full && { flex: 1 }, v === value && s.segOn]}>
          <Text style={{ fontFamily: fw[600], fontSize: 13.5, color: colors.fg }}>{text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function CheckLine({ label, value, onChange, disabled, changed }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; changed?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value, disabled: !!disabled }} aria-checked={value} disabled={disabled} onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: disabled ? 0.5 : 1 }}>
      <View style={[s.box, changed && { borderColor: colors.no }, value && { backgroundColor: changed ? colors.no : colors.fg, borderColor: changed ? colors.no : colors.fg }]}>{value ? <Icon name="check" size={14} color="#fff" strokeWidth={3} /> : null}</View>
      <T color={changed ? colors.no : undefined}>{label}</T>
    </Pressable>
  );
}

const s = StyleSheet.create({
  input: { borderWidth: 1, borderColor: '#d1d1d6', borderRadius: 10, paddingVertical: 11, paddingHorizontal: 12, backgroundColor: '#fff', fontSize: 16, fontFamily: fw[400], color: colors.fg },
  opt: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.surface2 },
  seg: { flexDirection: 'row', backgroundColor: colors.surface2, borderRadius: 10, padding: 2, gap: 2, flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%' },
  segBtn: { height: 34, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
});

// two fields side by side, stacked on narrow phones (.two in style.css)
export function Two({ children }: { children: [ReactNode, ReactNode] }) {
  const stacked = useWindowDimensions().width <= breakpoints.narrow;
  return <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 14 }}>{children.map((c, i) => <View key={i} style={{ flex: stacked ? undefined : 1, minWidth: 0 }}>{c}</View>)}</View>;
}
