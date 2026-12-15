// The four numbers about a trainer's clients, as the Today page and the Gym tab both show them.
import { actOf } from '@/data/staff';
import type { Activity, Person } from '@/data/types';
import { pctTxt } from '@/lib/perf';
import type { Kpi } from '@/ui/staff';

// clients: how many are active; worked out today: marked a workout today; no workout: none marked for 3 days or more (or never); plans: share with meals set for the next 3 days
export function clientTiles(list: Person[], A: Activity, planCov: number | null): Kpi[] {
  const cs = list.map((m) => actOf(A, m.profile_id));
  const came = cs.filter((c) => c.daysSince === 0).length, away = cs.filter((c) => c.daysSince == null || c.daysSince >= 3).length;
  return [{ label: 'Clients', value: String(list.length) }, { label: 'Worked out today', value: String(came) }, { label: 'No workout 3+ days', value: String(away) }, { label: 'Plans ready, next 3 days', value: pctTxt(planCov) }];
}
