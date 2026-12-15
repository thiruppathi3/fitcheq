// What happens when a member presses Done or Skip on a meal or a workout: save it, update what is on screen, say so, and tell the calendar to reload.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { markWorkout, goalOf, setMeal } from '@/data/member';
import { CALENDAR_KEY } from '@/ui/ActivityCalendar';
import { useToast } from '@/ui/Toast';
import { useMember } from './MemberContext';

export function useLogActions() {
  const { S, update } = useMember();
  const { toast, fail } = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  async function onMeal(dk: string, meal: string, v: 'done' | 'skipped') {
    const had = S.logs.find((l) => l.on_date === dk && l.meal === meal)?.status;
    if (had === v) return;   // already marked that way: a mark cannot be cleared
    setBusy(dk + meal);
    try {
      const next = await setMeal(S, dk, meal, v);
      update(next);
      void qc.invalidateQueries({ queryKey: [CALENDAR_KEY] });
      if (had !== v) {
        if (v === 'done') { const g = goalOf(next); toast(g ? 'Logged. ' + Math.round(g.pct) + '% to your goal, ' + g.toGo.toFixed(1) + ' kg to go' : 'Logged'); } else toast('Marked as skipped');
      }
    } catch (e) { fail(e); } finally { setBusy(null); }
  }
  async function onWorkout(id: string, v: 'done' | 'skipped') {
    if (S.wa.find((w) => w.id === id)?.status === v) return;   // already marked that way: a mark cannot be cleared
    setBusy(id);
    try { update(await markWorkout(S, id, v)); void qc.invalidateQueries({ queryKey: [CALENDAR_KEY] }); toast(v === 'done' ? 'Workout done. Well played.' : 'Marked as skipped'); } catch (e) { fail(e); } finally { setBusy(null); }
  }
  return { busy, onMeal, onWorkout };
}
