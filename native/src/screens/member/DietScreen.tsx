// Member tab 2: this week's and next week's meals at a glance, a card per day with kcal and protein, and Done / Skip for today and the last 3 days.
import { today } from '@/lib/dates';
import { coachOf, logOf, mealsFor } from '@/data/member';
import { colors } from '@/theme/tokens';
import { useMember } from './MemberContext';
import { useLogActions } from './useLogActions';
import { Page } from './Page';
import { MealRows } from './parts';
import { useWeekPlan } from './WeekPlan';

export function DietScreen() {
  const { S } = useMember();
  const { busy, onMeal } = useLogActions();
  const t = today();

  const summary = (d: Date) => {
    const ms = mealsFor(S, d);
    if (!ms.length) return 'No meals planned';
    const had = ms.filter((x) => logOf(S, d, x.id) === 'done').length, kc = ms.reduce((n, x) => n + (x.kcal || 0), 0), pr = ms.reduce((n, x) => n + (x.protein_g || 0), 0);
    return [d <= t ? had + ' of ' + ms.length + ' had' : ms.length + ' meals', kc ? kc + ' kcal' : '', pr ? pr + ' g protein' : ''].filter(Boolean).join(' · ');
  };

  const wp = useWeekPlan({ planned: (d) => mealsFor(S, d).length > 0, dot: colors.ok, summary, renderBody: (d, editable) => <MealRows S={S} d={d} editable={editable} onSet={onMeal} busyKey={busy} /> });

  return (
    <Page {...wp.page} eyebrow={'Your own plan from ' + (coachOf(S)?.full_name || 'your trainer') + ' · ' + (S.m.diet_type === 'veg' ? 'vegetarian' : 'non-veg')} title="Diet">
      {wp.cards}
    </Page>
  );
}
