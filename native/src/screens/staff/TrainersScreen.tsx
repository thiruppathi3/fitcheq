// Trainers (owner): one card per trainer with Edit, Reset password and Remove. Ported from vTrainers() in js/staff.js.
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { setLoginActive } from '@/data/memberDetail';
import type { TrainerPerson } from '@/data/types';
import { initials } from '@/lib/format';
import { IgnoreRequestSheet } from '@/sheets/IgnoreRequestSheet';
import { RemoveSheet } from '@/sheets/RemoveSheet';
import { ResetPasswordSheet } from '@/sheets/ResetPasswordSheet';
import { TrainerSheet } from '@/sheets/TrainerSheet';
import { colors } from '@/theme/tokens';
import { useToast } from '@/ui/Toast';
import { Avatar, Button, Empty, T } from '@/ui/primitives';
import { AutoGrid } from '@/ui/staff';
import { DeletionPill } from './DeletionRequest';
import { Loaded, StaffPage } from './StaffPage';
import { usePeople, useRefresh, useStaff } from './StaffContext';

type Open = { kind: 'add' } | { kind: 'edit' | 'reset' | 'remove' | 'ignore'; x: TrainerPerson } | null;

function Detail({ label, children }: { label: string; children: string }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><T size={13.5} muted>{label}</T><T size={13.5} style={{ flexShrink: 1, textAlign: 'right' }}>{children}</T></View>;
}

export default function TrainersScreen() {
  const { showCredentials } = useStaff(), refresh = useRefresh(), router = useRouter(), { toast, fail } = useToast();
  const [switching, setSwitching] = useState<string | null>(null);
  async function toggleLogin(x: TrainerPerson) {
    setSwitching(x.p.id);
    try { await setLoginActive(x.p.id, !x.p.active); toast(x.p.active ? 'Login switched off' : 'Login switched on'); await refresh(); } catch (e) { fail(e); } finally { setSwitching(null); }
  }
  const people = usePeople(true);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <Loaded title="Trainers" queries={[people]}>
      {() => {
        const P = people.data!;
        const list = P.trainers.filter((x) => x.p.role === 'trainer');
        return (
          <StaffPage title="Trainers" sub={list.length + ' trainers'} actions={<Button kind="dark" icon="plus" label="Add trainer" onPress={() => setOpen({ kind: 'add' })} />}>
            {list.length ? (
              <AutoGrid>
                {list.map((x) => {
                  const { p, t } = x, asked = P.requests[p.id];
                  return (
                    <View key={p.id} style={[{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 8, opacity: p.active ? 1 : 0.5 }, asked && { borderColor: colors.no, backgroundColor: colors.noTint }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <Avatar text={initials(p.full_name)} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T weight={700}>{p.full_name}</T>
                          <T size={12.5} muted>{(t.speciality || 'Trainer') + (p.active ? '' : ' · login off')}</T>
                        </View>
                      </View>
                      <View style={{ gap: 4 }}>
                        <Detail label="Mobile">{p.phone}</Detail>
                        {t.experience_years != null ? <Detail label="Experience">{t.experience_years + ' yrs'}</Detail> : null}
                        {t.certifications ? <Detail label="Certified">{t.certifications}</Detail> : null}
                        {t.slots ? <Detail label="Floor hours">{t.slots}</Detail> : null}
                        <Detail label="Clients">{String(P.members.filter((m) => m.trainer_id === p.id).length)}</Detail>
                      </View>
                      {/* the request, if any, sits below the details so the details line up from card to card; the four buttons are the same on every card */}
                      {asked ? <View style={{ gap: 8, alignItems: 'flex-start', marginTop: 'auto' }}><DeletionPill r={asked} /><Button small label="Ignore request" onPress={() => setOpen({ kind: 'ignore', x })} /></View> : null}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: asked ? 0 : 'auto', paddingTop: 4 }}>
                        <Button small label="Edit" onPress={() => setOpen({ kind: 'edit', x })} />
                        <Button small label="Reset password" onPress={() => setOpen({ kind: 'reset', x })} />
                        <Button small label={p.active ? 'Switch off login' : 'Switch on login'} busy={switching === p.id} onPress={() => { void toggleLogin(x); }} />
                        <Button small kind="danger" label="Remove" onPress={() => setOpen({ kind: 'remove', x })} />
                      </View>
                    </View>
                  );
                })}
              </AutoGrid>
            ) : <Empty>No trainers yet. Add your first trainer.</Empty>}
            {open?.kind === 'add' ? <TrainerSheet onClose={close} /> : null}
            {open?.kind === 'edit' ? <TrainerSheet trainer={open.x} onClose={close} /> : null}
            {open?.kind === 'reset' ? <ResetPasswordSheet userId={open.x.p.id} name={open.x.p.full_name} onClose={close} onDone={(pass) => showCredentials({ name: open.x.p.full_name, phone: open.x.p.phone, pass })} /> : null}
            {open?.kind === 'ignore' ? <IgnoreRequestSheet person={open.x.p} onClose={close} onIgnored={() => { void refresh(); }} /> : null}
            {open?.kind === 'remove' ? <RemoveSheet person={open.x.p} people={P} onClose={close} onRemoved={() => { void refresh(); router.navigate('/trainers' as never); }} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
