// The member app's frame: a bottom tab bar on phones, and from 900 px up the same left sidebar the owner and trainer have (.member in style.css).
import { Tabs, usePathname, useRouter } from 'expo-router';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { breakpoints, colors, fw } from '@/theme/tokens';
import { Icon, type IconName } from '@/ui/Icon';
import { SideNav, type NavItem } from '@/ui/SideNav';
import { useChangePassword } from '@/sheets/useChangePassword';
import { useSession } from '@/session/Session';
import { MemberProvider, useMember } from '@/screens/member/MemberContext';
import { BannerSlotProvider } from '@/screens/BannerSlot';
import { DeletionBanner } from '@/screens/DeletionBanner';
import { MyDeletionRequestProvider } from '@/screens/DeleteAccountButton';

const TABS: [string, string, IconName][] = [['today', 'Today', 'today'], ['diet', 'Diet', 'diet'], ['workouts', 'Workouts', 'workout'], ['progress', 'Progress', 'progress'], ['gym', 'Gym', 'gym']];

// open on Today, whatever order the files are found in
export const unstable_settings = { initialRouteName: 'today' };

function MemberFrame() {
  const insets = useSafeAreaInsets();
  const { S } = useMember();
  const { signOut } = useSession();
  const pw = useChangePassword();
  const router = useRouter();
  const pathname = usePathname();
  const wide = useWindowDimensions().width > breakpoints.wide;
  const go = (name: string) => router.navigate(('/' + name) as never);
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      {wide ? (
        <SideNav gym={S.me.gym.name} who={S.me.profile.full_name + ' · Member'} items={TABS as readonly NavItem[]} isOn={(n) => pathname === '/' + n} onGo={go} onHome={() => go('today')} onPassword={pw.start} onSignOut={() => { void signOut(); }} />
      ) : null}
      <MyDeletionRequestProvider>
      <BannerSlotProvider value={<DeletionBanner />}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tabs screenOptions={{
          headerShown: false, tabBarLabelPosition: 'below-icon', sceneStyle: { backgroundColor: colors.bg }, tabBarActiveTintColor: colors.fg, tabBarInactiveTintColor: '#9a9a9f',
          tabBarLabelStyle: { fontFamily: fw[500], fontSize: 11, lineHeight: 14 },
          tabBarIconStyle: { height: 25 }, // with the heights below, leaves the name under each icon its full line (.mtabs in style.css)
          tabBarStyle: wide ? { display: 'none' } : { width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: 'rgba(250,250,250,0.97)', borderTopColor: colors.line, borderTopWidth: 1, height: 56 + Math.max(insets.bottom, 10), paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) },
        }}>
          {TABS.map(([name, title, icon]) => (
            <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} size={23} color={String(color)} /> }} />
          ))}
        </Tabs>
      </View>
      </BannerSlotProvider>
      </MyDeletionRequestProvider>
      {pw.sheet}
    </View>
  );
}

/** @step Open the member app on Today  @layer client   The tab bar always opens on Today (unstable_settings.initialRouteName). */
export default function MemberLayout() {
  // @outcome ok The member's Today opens  @for Member
  return <MemberProvider><MemberFrame /></MemberProvider>;
}
