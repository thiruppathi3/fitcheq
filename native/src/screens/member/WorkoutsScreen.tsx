// Member tab 3: this week's and next week's workouts at a glance, a card per day, and Done / Skip for today and the last 3 days.
import { key, today } from '@/lib/dates';
import { coachOf } from '@/data/member';
import { colors } from '@/theme/tokens';
import { Empty } from '@/ui/primitives';
import { useMember } from './MemberContext';
import { useLogActions } from './useLogActions';
import { Page } from './Page';
import { WorkoutCard } from './parts';
import { useWeekPlan } from './WeekPlan';

export function WorkoutsScreen() {
  const { S } = useMember();
  const { busy, onWorkout } = useLogActions();
  const t = today();
  const on = (d: Date) => S.wa.filter((w) => w.on_date === key(d));

  const summary = (d: Date) => {
    const ws = on(d);
    if (!ws.length) return 'Rest day';
    const st = ws[0].status;
    return ws.map((w) => w.title).join(', ') + (st === 'done' ? ' · Done' : st === 'skipped' ? ' · Skipped' : d < t ? ' · Not marked' : '');
  };

  const wp = useWeekPlan({ planned: (d) => on(d).length > 0, dot: colors.fg, summary, renderBody: (d, editable) => on(d).length ? on(d).map((w) => <WorkoutCard key={w.id} w={w} editable={editable} busy={busy === w.id} onSet={onWorkout} />) : <Empty slim>Rest day</Empty> });

  return (
    <Page {...wp.page} eyebrow={'Set by ' + (coachOf(S)?.full_name || 'your coach')} title="Workouts">
      {wp.cards}
    </Page>
  );
}
