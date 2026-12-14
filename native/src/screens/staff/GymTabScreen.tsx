// The trainer's Gym tab: the same screen the members have (opening hours, address and phone, events, messages, facilities, change password,
// sign out) with a summary of the trainer's members where a member would see "My trainer". Tapping the summary opens the Members page.
// Nothing about money is shown (membership, plans, fees). The owner has no Gym tab: they have Gym and hours.
import { Pressable, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { trainerStats } from '@/lib/perf';
import { openState, schedOf } from '@/lib/hours';
import { useChangePassword } from '@/sheets/useChangePassword';
import { useSession } from '@/session/Session';
import { colors } from '@/theme/tokens';
import { Button, Group, Section, T } from '@/ui/primitives';
import { Chevron, Kpis } from '@/ui/staff';
import { DeleteAccountButton } from '../DeleteAccountButton';
import { EventsSection, FacilitiesSection, HoursSection, InfoRow, MessagesSection } from '../gymSections';
import { Cols } from '../member/Page';
import { clientTiles } from './clientSummary';
import { Loaded, StaffPage } from './StaffPage';
import { useActivity, useGymView, usePeople, usePerf, useStaff } from './StaffContext';

export default function GymTabScreen() {
  const { me, isAdmin, myList } = useStaff();
  const router = useRouter(), { signOut } = useSession(), pw = useChangePassword();
  const people = usePeople(true), activity = useActivity(true), perf = usePerf(14), gym = useGymView();
  if (isAdmin) return <Redirect href={'/overview' as never} />;
  const g = me.gym, sc = schedOf(g), st = openState(sc);

  return (
    <Loaded title="Gym" queries={[people, activity, perf, gym]}>
      {() => {
        const P = people.data!, A = activity.data!, D = perf.data!, V = gym.data!;
        const list = myList(P).filter((m) => m.p.active), mine = trainerStats(me.user.id, P.members, D);
        return (
          <StaffPage title={g.name} sub={st ? <T color={st.open ? colors.ok : colors.muted}>{st.text}</T> : undefined}>
            <Cols pullLeft={!!sc} left={<>
              {sc ? <HoursSection sc={sc} /> : null}
              {g.address || g.phone ? (
                <Group style={{ marginTop: sc ? 2 : 0 }}>
                  {g.address ? <InfoRow label="Address" value={g.address} first /> : null}
                  {g.phone ? <InfoRow label="Phone" value={g.phone} first={!g.address} /> : null}
                </Group>
              ) : null}
              <Section title="Members summary" />
              <Pressable accessibilityRole="button" accessibilityLabel="Open members" onPress={() => router.navigate('/members' as never)}>
                <Kpis items={clientTiles(list, A, mine.planCov)} columns={2} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: -4, marginBottom: 8 }}>
                  <T weight={600}>See all members</T><Chevron />
                </View>
              </Pressable>
            </>} pullRight right={<>
              <EventsSection events={V.events} />
              <MessagesSection notices={V.notices} />
              <FacilitiesSection fac={V.fac} />
            </>} />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <Button flex={1} label="Change password" onPress={pw.start} />
              <Button flex={1} label="Sign out" onPress={() => { void signOut(); }} />
            </View>
            {/* FIT-123: asks the gym owner to delete the account; the page explains it and asks for consent */}
            <DeleteAccountButton />
            {pw.sheet}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
