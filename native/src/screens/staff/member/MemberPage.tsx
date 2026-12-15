// One member's page in the staff app: who they are, the three tabs, and the pop-ups behind the buttons. Ported from vMember() in js/staff.js.
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { seen, trainerName } from '@/data/staff';
import { setLoginActive } from '@/data/memberDetail';
import type { MemberDetail, People } from '@/data/types';
import { consistency } from '@/lib/consistency';
import { key, today } from '@/lib/dates';
import { BodySheet } from '@/sheets/BodySheet';
import { IgnoreRequestSheet } from '@/sheets/IgnoreRequestSheet';
import { MemberSheet } from '@/sheets/MemberSheet';
import { MissedSheet } from '@/sheets/MissedSheet';
import { PaymentReminderSheet } from '@/sheets/PaymentReminderSheet';
import { PaySheet } from '@/sheets/PaySheet';
import { RemoveSheet } from '@/sheets/RemoveSheet';
import { ResetPasswordSheet } from '@/sheets/ResetPasswordSheet';
import { WeighSheet } from '@/sheets/WeighSheet';
import { colors } from '@/theme/tokens';
import { Icon } from '@/ui/Icon';
import { Button, Pill, T } from '@/ui/primitives';
import { PhoneNumber, WhatsAppButton } from '@/ui/PhoneActions';
import { useToast } from '@/ui/Toast';
import { DeletionNotice } from '../DeletionRequest';
import { Loaded, StaffPage } from '../StaffPage';
import { useActivity, useMemberDetail, useRefresh, useStaff } from '../StaffContext';
import { MembershipTab } from './MembershipTab';
import { PlanTab } from './PlanTab';
import { ProgressTab } from './ProgressTab';
import { staffPath } from '@/lib/paths';
import { LiveBar, useLive } from '../useLive';

type Tab = 'plan' | 'progress' | 'membership';
type Open = null | 'weigh' | 'pay' | 'remind' | 'reset' | 'remove' | 'missed' | 'body' | 'edit' | 'ignore';
const GOAL = { lose: 'Lose weight', gain: 'Gain', fit: 'Stay fit' } as const;

export default function MemberPage({ id, day }: { id: string; day?: string }) {
  const { isAdmin, showCredentials } = useStaff();
  const router = useRouter();
  const detail = useMemberDetail(id), activity = useActivity(), live = useLive([detail]);
  const { toast, fail } = useToast(), refresh = useRefresh();
  const [tab, setTab] = useState<Tab>('plan'), [pday, setPday] = useState(day || key(today())), [open, setOpen] = useState<Open>(null), [busy, setBusy] = useState(false);
  const close = () => setOpen(null);

  return (
    <Loaded title="Members" queries={[detail]}>
      {() => {
        const { P, d } = detail.data as { P: People; d: MemberDetail | null };
        if (!d) return <StaffPage title="Member not found" />;
        const { m, wa, logs, weights, pays } = d, tk = key(today());
        const c = consistency(wa.filter((x) => x.on_date <= tk), logs), s = seen(c);
        const tabs: [Tab, string][] = [['plan', 'Diet and workouts'], ['progress', 'Progress'], ...(isAdmin ? [['membership', 'Membership'] as [Tab, string]] : [])];
        const showing: Tab = tab === 'membership' && !isAdmin ? 'plan' : tab;

        async function toggleActive() {
          setBusy(true);
          try { await setLoginActive(m.profile_id, !m.p.active); toast(m.p.active ? 'Login switched off' : 'Login switched on'); await refresh(); } catch (e) { fail(e); } finally { setBusy(false); }
        }
        const sub = (
          <>
            <PhoneNumber phone={m.p.phone} /><WhatsAppButton phone={m.p.phone} size={28} style={{ marginLeft: 8 }} />
            <T muted>{' · ' + (m.diet_type === 'veg' ? 'Vegetarian' : 'Non-veg') + ' · ' + GOAL[m.goal] + ' · trainer ' + trainerName(P, m.trainer_id) + (m.p.active ? '' : ' · ')}</T>
            {m.p.active ? null : <T muted weight={700}>login off</T>}
            <T muted>{' · '}</T><Pill tone={s.cls}>{s.label}</Pill>
          </>
        );
        return (
          <StaffPage title={m.p.full_name} sub={sub}
            above={(
              <Pressable accessibilityRole="button" accessibilityLabel="All members" onPress={() => router.navigate(staffPath('members') as never)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 10, alignSelf: 'flex-start' }}>
                <Icon name="back" size={18} color={colors.muted} /><T weight={600} muted>All members</T>
              </Pressable>
            )}
            actions={(
              <>
                <LiveBar live={live} />
                <Button icon="wa" label="WhatsApp reminder" onPress={() => { if (!activity.data) void activity.refetch(); setOpen('missed'); }} />
                <Button label="Body and goal" onPress={() => setOpen('body')} />
                {isAdmin ? <Button label="Edit" onPress={() => setOpen('edit')} /> : null}
              </>
            )}>
            {P.requests[m.profile_id] ? <DeletionNotice name={m.p.full_name} r={P.requests[m.profile_id]} onRemove={() => setOpen('remove')} onIgnore={() => setOpen('ignore')} /> : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 4, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: colors.line }}>
              {tabs.map(([k, l]) => (
                <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: showing === k }} accessibilityLabel={l} onPress={() => setTab(k)}
                  style={{ paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: showing === k ? colors.fg : 'transparent', marginBottom: -1 }}>
                  <T weight={600} color={showing === k ? colors.fg : colors.muted}>{l}</T>
                </Pressable>
              ))}
            </ScrollView>
            {showing === 'plan' ? <PlanTab d={d} day={pday} onDay={setPday} /> : null}
            {showing === 'progress' ? <ProgressTab m={m} c={c} weights={weights} onWeigh={() => setOpen('weigh')} /> : null}
            {showing === 'membership' ? <MembershipTab m={m} pays={pays} busy={busy} onPay={() => setOpen('pay')} onRemind={() => setOpen('remind')} onReset={() => setOpen('reset')} onToggle={toggleActive} onRemove={() => setOpen('remove')} /> : null}

            {open === 'weigh' ? <WeighSheet member={m} onClose={close} /> : null}
            {open === 'pay' ? <PaySheet member={m} people={P} onClose={close} /> : null}
            {open === 'remind' ? <PaymentReminderSheet member={m} onClose={close} /> : null}
            {open === 'missed' && activity.data ? <MissedSheet member={m} people={P} activity={activity.data} onClose={close} /> : null}
            {open === 'reset' ? <ResetPasswordSheet userId={m.profile_id} name={m.p.full_name} onClose={close} onDone={(pass) => showCredentials({ name: m.p.full_name, phone: P.byId[m.profile_id]?.phone ?? m.p.phone, pass })} /> : null}
            {open === 'body' ? <BodySheet member={m} onClose={close} /> : null}
            {open === 'edit' ? <MemberSheet member={m} people={P} onClose={close} onRemove={() => setOpen('remove')} /> : null}
            {open === 'ignore' ? <IgnoreRequestSheet person={m.p} onClose={close} onIgnored={() => { void refresh(); }} /> : null}
            {open === 'remove' ? <RemoveSheet person={m.p} people={P} onClose={close} onRemoved={() => { void refresh(); router.navigate(staffPath('members') as never); }} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
