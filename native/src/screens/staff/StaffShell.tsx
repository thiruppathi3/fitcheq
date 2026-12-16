// The staff app's frame (the .staff grid in style.css). On wide screens: the left sidebar with every menu item. On phones, the same frame
// as the member app: the page fills the screen, the bottom tab bar (drawn by the layout) holds the pages used most, and a menu button in a slim
// top bar slides the rest of the menu in from the left.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BackHandler, Platform, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, colors } from '@/theme/tokens';
import { useSession } from '@/session/Session';
import { DRAWER_WIDTH, Drawer, TopBar } from '@/ui/PhoneMenu';
import { SideNav } from '@/ui/SideNav';
import { BannerSlotProvider } from '../BannerSlot';
import { DeletionBanner } from '../DeletionBanner';
import { MyDeletionRequestProvider } from '../DeleteAccountButton';
import { useStaff } from './StaffContext';
import { homeFor, menuFor, navFor } from './nav';
import { staffPath } from '@/lib/paths';

const isOn = (pathname: string, name: string) => pathname === staffPath(name) || pathname.startsWith(staffPath(name) + '/');

export function StaffShell({ children }: { children: ReactNode }) {
  const { me, isAdmin } = useStaff();
  const { signOut } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = width > breakpoints.wide;
  const nav = navFor(isAdmin), home = homeFor(isAdmin);
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const go = (name: string) => router.navigate(staffPath(name) as never);

  // Android's back button: an open menu closes first. Then a member's page goes back to Members, any other page goes back Home, and on Home it leaves the app.
  // (The menu pages are not stacked on top of each other, so the system's own back would otherwise leave the app from any page.)
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (menuOpen) { setMenuOpen(false); return true; }
      if (pathname === home) return false;
      router.navigate((pathname.startsWith(staffPath('members/')) ? staffPath('members') : home) as never);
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
        <SideNav gym={me.gym.name} who={who} items={nav} isOn={(n) => isOn(pathname, n)} onGo={go} onHome={() => router.navigate(home as never)} onSignOut={() => { void signOut(); }} />
      ) : (
        <TopBar onMenu={() => setMenuOpen(true)} onHome={() => router.navigate(home as never)} />
      )}
      <MyDeletionRequestProvider><BannerSlotProvider value={<DeletionBanner />}><View style={{ flex: 1, minWidth: 0 }}>{children}</View></BannerSlotProvider></MyDeletionRequestProvider>
      {!wide ? (
        <Drawer open={menuOpen} onClose={closeMenu}>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <SideNav width={DRAWER_WIDTH} gym={me.gym.name} who={who} items={menuFor(isAdmin)} isOn={(n) => isOn(pathname, n)}
              onGo={(n) => { closeMenu(); go(n); }} onHome={() => { closeMenu(); router.navigate(home as never); }}
              onSignOut={() => { closeMenu(); void signOut(); }} />
          </View>
        </Drawer>
      ) : null}
    </View>
  );
}
