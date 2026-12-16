// The phone frame both apps share: a slim top bar with the menu button, and the menu that slides in from the left.
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@/theme/tokens';
import { Icon } from './Icon';
import { Brand } from './SideNav';

export const DRAWER_WIDTH = 276;

export function TopBar({ onMenu, onHome }: { onMenu: () => void; onHome: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingTop: Math.max(6, insets.top) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Menu" hitSlop={8} onPress={onMenu} style={s.menuBtn}><Icon name="menu" size={24} color={colors.fg} /></Pressable>
      <Brand size={18} onPress={onHome} />
    </View>
  );
}

// the panel that slides in from the left over the page, with a dimmed area that closes it when tapped
export function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [x] = useState(() => new Animated.Value(-DRAWER_WIDTH));
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true); // it is drawn from the moment it opens until the closing slide has finished
  useEffect(() => {
    const native = Platform.OS !== 'web';
    if (open) Animated.timing(x, { toValue: 0, duration: 200, useNativeDriver: native }).start();
    else Animated.timing(x, { toValue: -DRAWER_WIDTH, duration: 160, useNativeDriver: native }).start(({ finished }) => { if (finished) setShown(false); });
  }, [open, x]);
  if (!shown) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} />
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: DRAWER_WIDTH, transform: [{ translateX: x }], backgroundColor: colors.surface }}>{children}</Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 6, paddingLeft: 6 },
  menuBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
});
