// A pop-up form or list, centred on wide screens and rising from the bottom on phones. Same close behaviour as the web sheet:
// the ✕, a tap outside it, and the Android back button all close it.
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { colors, breakpoints, fw } from '@/theme/tokens';
import { Icon } from './Icon';
import { SheetToast } from './Toast';
import { T } from './primitives';

export function Sheet({ title, onClose, children, visible = true }: { title?: string; onClose: () => void; children: ReactNode; visible?: boolean }) {
  const { width } = useWindowDimensions();
  const wide = width >= breakpoints.narrow;
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView testID="sheet" accessibilityViewIsModal behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.wrap, wide && s.wrapWide]}>
        {/* tap outside to close: for people who can see it. Screen readers get the ✕, so this is hidden from them and Close is announced once */}
        <Pressable accessibilityLabel="Close" accessibilityRole="button" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[s.sheet, wide && s.sheetWide]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={s.x} hitSlop={8}><Icon name="x" size={18} /></Pressable>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 22, paddingBottom: 26 }}>
            {title ? <T size={20} weight={700} style={{ marginRight: 40, marginBottom: 8, fontFamily: fw[700] }}>{title}</T> : null}
            {children}
          </ScrollView>
        </View>
        <SheetToast open={visible} />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.38)', justifyContent: 'flex-end' },
  wrapWide: { justifyContent: 'center', alignItems: 'center', padding: 20 },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '92%' },
  sheetWide: { borderRadius: 16, width: '100%', maxWidth: 540, maxHeight: '90%' },
  x: { position: 'absolute', top: 14, right: 14, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
});
