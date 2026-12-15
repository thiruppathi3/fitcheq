// A member's plan and what they marked, for the days a calendar shows. It reads one range at a time (a month or a week), not the whole history.
import { getClient } from '@/lib/supabase';
import { q } from '@/auth/auth';
import type { CalData } from '@/lib/calendar';
import type { DietLog, MemberMeal, WorkoutAssignment } from './types';

export async function loadCalendar(memberId: string, from: string, to: string): Promise<CalData> {
  const sb = getClient();
  const [meals, logs, wa] = await Promise.all([
    q<MemberMeal[]>(sb.from('fq_member_meals').select('*').eq('member_id', memberId).gte('on_date', from).lte('on_date', to)),
    q<DietLog[]>(sb.from('fq_diet_logs').select('*').eq('member_id', memberId).gte('on_date', from).lte('on_date', to)),
    q<WorkoutAssignment[]>(sb.from('fq_workout_assignments').select('*').eq('member_id', memberId).gte('on_date', from).lte('on_date', to).order('on_date')),
  ]);
  return { meals, logs, wa };
}
