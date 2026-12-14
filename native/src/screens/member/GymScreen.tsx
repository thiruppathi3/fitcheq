// Member tab 5: opening hours, membership, fee plans, trainer, events, messages, facilities, change password and sign out.
import { View } from 'react-native';
import { openState, schedOf } from '@/lib/hours';
import { inr, initials } from '@/lib/format';
import { paidState } from '@/lib/consistency';
import { coachOf } from '@/data/member';
import { colors } from '@/theme/tokens';
import { useChangePassword } from '@/sheets/useChangePassword';
import { Avatar, Button, Group, Pill, Row, Section, T } from '@/ui/primitives';
import { useSession } from '@/session/Session';
import { useMember } from './MemberContext';
import { DeleteAccountButton } from '../DeleteAccountButton';
import { EventsSection, FacilitiesSection, HoursSection, InfoRow, MessagesSection } from '../gymSections';
import { Cols, Page } from './Page';

export function GymScreen() {
  const { S } = useMember();
  const { signOut } = useSession();
  const pw = useChangePassword();
  const g = S.me.gym, c = coachOf(S), p = paidState(S.m), sc = schedOf(g), st = openState(sc);
  const k = (label: string, value: string, first?: boolean) => <InfoRow label={label} value={value} first={first} />;

  return (
    <Page eyebrow={st ? st.text : ''} eyebrowColor={st?.open ? colors.ok : undefined} title={g.name} sectionFirst={!!sc}>
      <Cols pullLeft={!!sc} left={<>
      {sc ? <HoursSection sc={sc} /> : null}
      <Group style={{ marginTop: sc ? 2 : 0 }}>
        {g.address ? k('Address', g.address, true) : null}
        {g.phone ? k('Phone', g.phone, !g.address) : null}
        <Row first={!g.address && !g.phone}><T muted style={{ flex: 1 }}>Membership</T><Pill tone={p.cls}>{p.label}</Pill></Row>
        {S.m.plan_name ? k('Plan', S.m.plan_name + (S.m.fee_paise ? ' · ' + inr(S.m.fee_paise) : '')) : null}
      </Group>
      {S.fees.length ? (
        <>
          <Section title="Fee plans" />
          <Group>
            {S.fees.map((f, i) => (
              <Row key={f.id} first={i === 0}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><T weight={600}>{f.name}</T>{f.id === S.m.fee_plan_id ? <Pill tone="ok">Your plan</Pill> : null}</View>
                  <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{f.months} month{f.months > 1 ? 's' : ''}{f.details ? ' · ' + f.details : ''}</T>
                </View>
                <T weight={700} muted>{inr(f.fee_paise)}</T>
              </Row>
            ))}
          </Group>
        </>
      ) : null}
      {c ? (
        <>
          <Section title="My trainer" />
          <Group>
            <Row first>
              <Avatar text={initials(c.full_name)} />
              <View style={{ flex: 1 }}>
                <T weight={600}>{c.full_name}</T>
                <T muted style={{ fontSize: 13.5, lineHeight: 19 }}>{c.fq_trainers?.speciality || 'Trainer'}{c.fq_trainers?.experience_years ? ' · ' + c.fq_trainers.experience_years + ' yrs' : ''}</T>
              </View>
            </Row>
            {c.fq_trainers?.slots ? k('On the floor', c.fq_trainers.slots) : null}
            {c.fq_trainers?.certifications ? k('Certified', c.fq_trainers.certifications) : null}
            {k('Phone', c.phone)}
          </Group>
        </>
      ) : null}
      </>} pullRight right={<>
      <EventsSection events={S.events} />
      <MessagesSection notices={S.notices} />
      <FacilitiesSection fac={S.fac} />
      </>} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <Button flex={1} label="Change password" onPress={pw.start} />
        <Button flex={1} label="Sign out" onPress={() => { void signOut(); }} />
      </View>
      {/* FIT-123: asks the gym owner to delete the account; the page explains it and asks for consent */}
      <DeleteAccountButton />
      {pw.sheet}
    </Page>
  );
}
