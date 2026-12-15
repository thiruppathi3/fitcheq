// Staff "Members": everyone the person works with, searchable, with how recently each came and (for the owner) their membership.
// Ported from vMembers() in js/staff.js.
import { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { actOf, seen, trainerName } from '@/data/staff';
import type { Person } from '@/data/types';
import { paidState } from '@/lib/consistency';
import { idealOf } from '@/lib/body';
import { kg } from '@/lib/format';
import { Field } from '@/ui/Field';
import { MemberSheet } from '@/sheets/MemberSheet';
import { Button, Pill, T } from '@/ui/primitives';
import { PhoneNumber, WhatsAppButton } from '@/ui/PhoneActions';
import { Chevron, DataTable, type Col } from '@/ui/staff';
import { DeletionPill } from './DeletionRequest';
import { Loaded, StaffPage } from './StaffPage';
import { useActivity, usePeople, useStaff } from './StaffContext';
import { staffPath } from '@/lib/paths';

export default function MembersScreen() {
  const { isAdmin, filter, toggleFilter, myList } = useStaff();
  const router = useRouter();
  const people = usePeople(true), activity = useActivity(true);
  const [search, setSearch] = useState(''), [adding, setAdding] = useState(false);

  return (
    <Loaded title="Members" queries={[people, activity]}>
      {() => {
        const P = people.data!, A = activity.data!;
        const list = myList(P), v = search.toLowerCase();
        const shown = list.filter((m) => (m.p.full_name + ' ' + m.p.phone).toLowerCase().includes(v));
        const cols: Col<Person>[] = [
          { head: 'Member', flex: 2.2, render: (m) => (
            <View>
              <T weight={700}>{m.p.full_name}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <PhoneNumber phone={m.p.phone} size={12.5} /><WhatsAppButton phone={m.p.phone} size={24} />
                <T size={12.5} muted>{' · ' + trainerName(P, m.trainer_id) + ' · ' + (m.diet_type === 'veg' ? 'Veg' : 'Non-veg')}</T>
              </View>
              {P.requests[m.profile_id] ? <View style={{ marginTop: 4 }}><DeletionPill r={P.requests[m.profile_id]} /></View> : null}
            </View>
          ) },
          { head: 'Last workout', label: 'Last', render: (m) => { const s = seen(actOf(A, m.profile_id)); return <Pill tone={s.cls}>{s.label}</Pill>; } },
          { head: '14 days', flex: 1.4, render: (m) => { const c = actOf(A, m.profile_id); return <T size={14}>{c.woDone + '/' + c.woPlanned + ' workouts · ' + (c.mealPct == null ? '—' : Math.round(c.mealPct * 100) + '% meals')}</T>; } },
          { head: 'Weight now / ideal / target', label: 'Weight', flex: 1.6, render: (m) => { const id = idealOf(m); return <T size={14}>{kg(m.current_weight) + ' / ' + (id ? kg(id.w) : '—') + ' / ' + kg(m.target_weight)}</T>; } },
          ...(isAdmin ? [{ head: 'Membership', label: 'Fees', render: (m: Person) => { const p = paidState(m); return <Pill tone={p.cls}>{p.label}</Pill>; } } as Col<Person>] : []),
          { head: '', width: 44, right: true, render: () => <Chevron /> },
        ];
        return (
          <StaffPage title="Members" sub={list.length + ' members' + (!isAdmin ? (filter === 'all' ? ' in the gym' : ' assigned to you') : '')}
            actions={isAdmin ? <Button kind="dark" icon="plus" label="Add member" onPress={() => setAdding(true)} /> : <Button label={filter === 'all' ? 'Show my clients' : 'Show all members'} onPress={toggleFilter} />}>
            <Field label="Search members" hideLabel value={search} onChangeText={setSearch} placeholder="Search by name or phone" style={{ marginBottom: 12, maxWidth: 360 }} />
            {/* a search that hides everyone leaves the headings, as in the web app */}
            <DataTable cols={cols} rows={shown} rowKey={(m) => m.profile_id} off={(m) => !m.p.active} hot={(m) => !!P.requests[m.profile_id]} onRow={(m) => router.navigate(staffPath('members/' + m.profile_id) as never)} empty={list.length ? undefined : 'No members yet.'} />
            {adding ? <MemberSheet people={P} onClose={() => setAdding(false)} onCreated={(id) => router.navigate(staffPath('members/' + id) as never)} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
