// Workouts: the library (a card per workout with its exercises, Edit and Delete; ported from vWorkouts() in js/staff.js)
// and the week templates (templates/WeekTemplates.tsx).
import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { deleteWorkout } from '@/data/settings';
import type { WorkoutTemplate } from '@/data/types';
import { WorkoutSheet } from '@/sheets/WorkoutSheet';
import { colors } from '@/theme/tokens';
import { Segmented } from '@/ui/Field';
import { Button, Empty, T } from '@/ui/primitives';
import { AutoGrid } from '@/ui/staff';
import { useToast } from '@/ui/Toast';
import { Loaded, StaffPage } from './StaffPage';
import { useWorkouts } from './StaffContext';
import { WeekTemplates } from './templates/WeekTemplates';

type Open = { workout?: WorkoutTemplate } | null;

export default function WorkoutsScreen() {
  const qc = useQueryClient(), { toast, fail } = useToast(), q = useWorkouts();
  const [open, setOpen] = useState<Open>(null), [view, setView] = useState('library');
  const changed = () => { void qc.invalidateQueries({ queryKey: ['workouts'] }); };
  async function remove(id: string) { try { await deleteWorkout(id); toast('Deleted'); changed(); } catch (e) { fail(e); } }
  return (
    <Loaded title="Workouts" queries={[q]}>
      {() => {
        const ws = q.data!;
        const tabs = <View style={{ marginBottom: 14 }}><Segmented label="View" options={[['library', 'Library'], ['weeks', 'Week templates']]} value={view} onChange={setView} /></View>;
        if (view === 'weeks') return <WeekTemplates library={ws} tabs={tabs} />;
        return (
          <StaffPage title="Workouts" sub="Your library. Pick one when planning a member’s day." actions={<Button kind="dark" icon="plus" label="New workout" onPress={() => setOpen({})} />}>
            {tabs}
            {ws.length ? (
              <AutoGrid>
                {ws.map((w) => (
                  <View key={w.id} style={{ flexGrow: 1, minWidth: 0, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 16, gap: 8 }}>
                    <T weight={700}>{w.name}</T>
                    <T size={12.5} muted>{(w.focus || '') + (w.duration_min ? ' · ' + w.duration_min + ' min' : '')}</T>
                    <View style={{ marginTop: 8 }}>
                      {(w.exercises || []).map((e, i) => (
                        <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 7, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.07)' }}>
                          <T size={14} style={{ flexShrink: 1 }}>{e.name}</T>
                          <T size={14} muted style={{ textAlign: 'right' }}>{e.sets || ''}</T>
                        </View>
                      ))}
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <Button small label="Edit" onPress={() => setOpen({ workout: w })} />
                      <Button small kind="danger" label="Delete" onPress={() => { void remove(w.id); }} />
                    </View>
                  </View>
                ))}
              </AutoGrid>
            ) : <Empty>No workouts yet.</Empty>}
            {open ? <WorkoutSheet workout={open.workout} onClose={() => setOpen(null)} onChanged={changed} /> : null}
          </StaffPage>
        );
      }}
    </Loaded>
  );
}
