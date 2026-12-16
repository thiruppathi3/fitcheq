// The member app's frame: on phones a top bar with the menu button and a bottom tab bar, and from 900 px up the same left sidebar the owner and trainer have (.member in style.css).
import { useCallback, useEffect, useState } from 'react';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { BackHandler, Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/Icon';
import { DRAWER_WIDTH, Drawer, TopBar } from '@/ui/PhoneMenu';
import { SideNav, type NavItem } from '@/ui/SideNav';
import { useSession } from '@/session/Session';
import { MemberProvider, useMember } from '@/screens/member/MemberContext';
import { BannerSlotProvider } from '@/screens/BannerSlot';
import { DeletionBanner } from '@/screens/DeletionBanner';
import { MyDeletionRequestProvider } from '@/screens/DeleteAccountButton';
import { memberPath } from '@/lib/paths';

const PAGES: [string, string, IconName][] = [['today', 'Today', 'today'], ['diet', 'Diet', 'diet'], ['workouts', 'Workouts', 'workout'], ['progress', 'Progress', 'progress'], ['gym', 'Gym', 'gym']];
// on phones the first four are the bottom tabs, and the rest are in the menu that slides in from the left
const TAB_COUNT = 4;

// open on Today, whatever order the files are found in
export const unstable_settings = { initialRouteName: 'today' };

function MemberFrame() {
  const insets = useSafeAreaInsets();
  const { S } = useMember();
  const { signOut } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const wide = useWindowDimensions().width > breakpoints.wide;
  const go = (name: string) => router.navigate(memberPath(name) as never);
  const insideMenu = PAGES.slice(TAB_COUNT) as readonly NavItem[];
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // the menu is only for phones: close it if the window grows into the sidebar layout
  if (wide && menuOpen) setMenuOpen(false);
  // Android's back button closes an open menu first
  useEffect(() => {
    if (Platform.OS !== 'android' || !menuOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setMenuOpen(false); return true; });
    return () => sub.remove();
  }, [menuOpen]);
  const who = S.me.profile.full_name + ' · Member';
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: colors.bg }}>
      {wide ? (
        <SideNav gym={S.me.gym.name} who={who} items={PAGES as readonly NavItem[]} isOn={(n) => pathname === memberPath(n)} onGo={go} onHome={() => go('today')} onSignOut={() => { void signOut(); }} />
      ) : <TopBar onMenu={() => setMenuOpen(true)} onHome={() => go('today')} />}
      <MyDeletionRequestProvider>
      <BannerSlotProvider value={<DeletionBanner />}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tabs screenOptions={{
          headerShown: false, tabBarLabelPosition: 'below-icon', sceneStyle: { backgroundColor: colors.bg }, tabBarActiveTintColor: colors.fg, tabBarInactiveTintColor: '#9a9a9f',
          tabBarLabelStyle: { fontFamily: fw[500], fontSize: 11, lineHeight: 14 },
          tabBarIconStyle: { height: 25 }, // with the heights below, leaves the name under each icon its full line (.mtabs in style.css)
          tabBarStyle: wide ? { display: 'none' } : { width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: 'rgba(250,250,250,0.97)', borderTopColor: colors.line, borderTopWidth: 1, height: 56 + Math.max(insets.bottom, 10), paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) },
        }}>
          {PAGES.map(([name, title, icon], i) => (
            // a menu page is hidden from the bar, not `href: null`: that would turn a link to it away
            <Tabs.Screen key={name} name={name} options={i < TAB_COUNT ? { title, tabBarIcon: ({ color }) => <Icon name={icon} size={23} color={String(color)} /> } : { tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }} />
          ))}
        </Tabs>
      </View>
      </BannerSlotProvider>
      </MyDeletionRequestProvider>
      {!wide ? (
        <Drawer open={menuOpen} onClose={closeMenu}>
          <View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
            <SideNav width={DRAWER_WIDTH} gym={S.me.gym.name} who={who} items={insideMenu} isOn={(n) => pathname === memberPath(n)}
              onGo={(n) => { closeMenu(); go(n); }} onHome={() => { closeMenu(); go('today'); }} onSignOut={() => { closeMenu(); void signOut(); }} />
          </View>
        </Drawer>
      ) : null}
    </View>
  );
}

export default function MemberLayout() {
  return <MemberProvider><MemberFrame /></MemberProvider>;
}
