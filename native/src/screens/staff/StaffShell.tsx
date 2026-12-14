// The staff app's frame (the .staff grid in style.css). On wide screens: the left sidebar with every menu item. On phones, the same frame
// as the member app: the page fills the screen, the bottom tab bar (drawn by the layout) holds the pages used most, and a menu button in a slim
// top bar slides the rest of the menu in from the left.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, colors } from '@/theme/tokens';
import { useChangePassword } from '@/sheets/useChangePassword';
import { useSession } from '@/session/Session';
import { Icon } from '@/ui/Icon';
import { Brand, SideNav } from '@/ui/SideNav';
import { BannerSlotProvider } from '../BannerSlot';
import { DeletionBanner } from '../DeletionBanner';
import { MyDeletionRequestProvider } from '../DeleteAccountButton';
import { useStaff } from './StaffContext';
import { homeFor, menuFor, navFor } from './nav';

const isOn = (pathname: string, name: string) => pathname === '/' + name || pathname.startsWith('/' + name + '/');
const DRAWER_WIDTH = 276;

// the panel that slides in from the left over the page, with a dimmed area that closes it when tapped
function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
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

export function StaffShell({ children }: { children: ReactNode }) {
  const { me, isAdmin } = useStaff();
  const { signOut } = useSession();
  const pw = useChangePassword();
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width > breakpoints.wide;
  const nav = navFor(isAdmin), home = homeFor(isAdmin);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const go = (name: string) => router.navigate(('/' + name) as never);

  // Android's back button: an open menu closes first. Then a member's page goes back to Members, any other page goes back Home, and on Home it leaves the app.
  // (The menu pages are not stacked on top of each other, so the system's own back would otherwise leave the app from any page.)
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) { setMenuOpen(false); return true; }
      if (pathname === home) return false;
      router.navigate((pathname.startsWith('/members/') ? '/members' : home) as never);
      return true;
    });
    return () => sub.remove();
  }, [pathname, home, router, menuOpen]);

  // the menu is only for phones: close it if the window grows into the sidebar layout
  if (wide && menuOpen) setMenuOpen(false);

  const role = isAdmin ? 'Owner' : 'Trainer';
  const who = me.profile.full_name + ' · ' + role;
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: colors.bg }}>
      {wide ? (
        <SideNav gym={me.gym.name} who={who} items={nav} isOn={(n) => isOn(pathname, n)} onGo={go} onHome={() => router.navigate(home as never)} onPassword={pw.start} onSignOut={() => { void signOut(); }} />
      ) : (
        <View style={[s.bar, { paddingTop: Math.max(6, insets.top) }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Menu" hitSlop={8} onPress={() => setMenuOpen(true)} style={s.menuBtn}><Icon name="menu" size={24} color={colors.fg} /></Pressable>
          <Brand size={18} onPress={() => router.navigate(home as never)} />
        </View>
      )}
      <MyDeletionRequestProvider><BannerSlotProvider value={<DeletionBanner />}><View style={{ flex: 1, minWidth: 0 }}>{children}</View></BannerSlotProvider></MyDeletionRequestProvider>
      {!wide ? (
        <Drawer open={menuOpen} onClose={closeMenu}>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <SideNav width={DRAWER_WIDTH} gym={me.gym.name} who={who} items={menuFor(isAdmin)} isOn={(n) => isOn(pathname, n)}
              onGo={(n) => { closeMenu(); go(n); }} onHome={() => { closeMenu(); router.navigate(home as never); }}
              onPassword={() => { closeMenu(); pw.start(); }} onSignOut={() => { closeMenu(); void signOut(); }} />
          </View>
        </Drawer>
      ) : null}
      {pw.sheet}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.line, paddingBottom: 6, paddingLeft: 6 },
  menuBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
});
