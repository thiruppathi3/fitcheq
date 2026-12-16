// Week templates (diet and workout): read, save, delete, and apply to a member's days.
import { q } from '@/auth/auth';
import { getClient } from '@/lib/supabase';
import type { DietTemplate, DietType, TemplateDay, TemplateMeal, WeekTemplate } from './types';

const sb = getClient;

export const loadDietTemplates = () => q<DietTemplate[]>(sb().from('fq_diet_templates').select('*').order('name'));
export const loadWeekTemplates = () => q<WeekTemplate[]>(sb().from('fq_workout_templates').select('*').order('name'));

export async function saveDietTemplate(gymId: string, userId: string, row: { name: string; meals: TemplateMeal[] }, id?: string): Promise<string> {
  const full = { gym_id: gymId, name: row.name, meals: row.meals, updated_at: new Date().toISOString() };
  const r = id
    ? await q<{ id: string }>(sb().from('fq_diet_templates').update(full).eq('id', id).select('id').single())
    : await q<{ id: string }>(sb().from('fq_diet_templates').insert({ ...full, created_by: userId }).select('id').single());
  return r.id;
}
export async function saveWeekTemplate(gymId: string, userId: string, row: { name: string; days: TemplateDay[] }, id?: string): Promise<string> {
  const full = { gym_id: gymId, name: row.name, days: row.days, updated_at: new Date().toISOString() };
  const r = id
    ? await q<{ id: string }>(sb().from('fq_workout_templates').update(full).eq('id', id).select('id').single())
    : await q<{ id: string }>(sb().from('fq_workout_templates').insert({ ...full, created_by: userId }).select('id').single());
  return r.id;
}
export const deleteDietTemplate = (id: string) => q(sb().from('fq_diet_templates').delete().eq('id', id));
export const deleteWeekTemplate = (id: string) => q(sb().from('fq_workout_templates').delete().eq('id', id));

export interface ApplyInput { memberId: string; from: string; days: number; replace: boolean; diet: string | null; dietType: DietType; workout: string | null }
export interface Applied { meal_days: number; workout_days: number }
// all or nothing, in the database (fq_apply_templates): the template is copied, so later edits on either side stay separate
export const applyTemplates = (a: ApplyInput) =>
  q<Applied>(sb().rpc('fq_apply_templates', { p_member: a.memberId, p_from: a.from, p_days: a.days, p_replace: a.replace, p_diet: a.diet, p_diet_type: a.diet ? a.dietType : null, p_workout: a.workout }));
