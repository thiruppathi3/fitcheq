// What the owner's settings screens write: trainers and fee plans. Ported from trainerSheet() and feeSheet() in js/staff.js.
import { adminCall, q } from '@/auth/auth';
import { addDays, fmt, key, today } from '@/lib/dates';
import type { Schedule } from '@/lib/hours';
import { getClient } from '@/lib/supabase';
import type { Facility, GymEvent, Notice, WorkoutTemplate } from './types';

export interface TrainerDetails { speciality: string | null; experience_years: number | null; certifications: string | null; slots: string | null; bio: string | null }
export async function createTrainer(input: { full_name: string; phone: string; password: string; details: TrainerDetails }) {
  await adminCall({ action: 'create_user', role: 'trainer', full_name: input.full_name, phone: input.phone, password: input.password, trainer: input.details });
}
export async function saveTrainer(gymId: string, userId: string, details: TrainerDetails, rename?: { full_name: string; phone: string }) {
  if (rename) await adminCall({ action: 'update_user', user_id: userId, full_name: rename.full_name, phone: rename.phone });
  await q(getClient().from('fq_trainers').upsert({ profile_id: userId, gym_id: gymId, ...details }));
}

export interface FeePlanInput { name: string; months: number; fee_paise: number; details: string | null; active: boolean }
export async function saveFeePlan(gymId: string, row: FeePlanInput, id?: string) {
  const full = { gym_id: gymId, ...row };
  if (id) await q(getClient().from('fq_fee_plans').update(full).eq('id', id));
  else await q(getClient().from('fq_fee_plans').insert(full));
}
export const deleteFeePlan = (id: string) => q(getClient().from('fq_fee_plans').delete().eq('id', id));

// ---- gym details, facilities, events and messages (owner) ----

export interface GymInput { name: string; address: string | null; phone: string | null; about: string | null; schedule: Schedule; hours: string }
export const saveGym = (gymId: string, row: GymInput) => q(getClient().from('fq_gyms').update(row).eq('id', gymId));

export interface FacilityInput { name: string; category: string | null; quantity: number; status: string; note: string | null }
export const loadFacilities = async () => (await q(getClient().from('fq_facilities').select('*').order('category').order('name'))) as Facility[];
export async function saveFacility(gymId: string, row: FacilityInput, id?: string) {
  if (id) await q(getClient().from('fq_facilities').update({ gym_id: gymId, ...row }).eq('id', id));
  else await q(getClient().from('fq_facilities').insert({ gym_id: gymId, ...row }));
}
export const deleteFacility = (id: string) => q(getClient().from('fq_facilities').delete().eq('id', id));

export interface EventInput { title: string; starts_on: string; starts_at: string | null; details: string | null }
export const loadEvents = async () => (await q(getClient().from('fq_events').select('*').gte('starts_on', key(addDays(today(), -30))).order('starts_on'))) as GymEvent[];
// a new event can also go out to every member as a message
export async function saveEvent(gymId: string, userId: string, row: EventInput, id?: string, notify?: boolean) {
  if (id) { await q(getClient().from('fq_events').update({ gym_id: gymId, ...row }).eq('id', id)); return; }
  await q(getClient().from('fq_events').insert({ gym_id: gymId, ...row, created_by: userId }));
  if (notify) await q(getClient().from('fq_notices').insert({ gym_id: gymId, kind: 'event', title: row.title + ' · ' + fmt(row.starts_on), body: row.details, created_by: userId }));
}
export const deleteEvent = (id: string) => q(getClient().from('fq_events').delete().eq('id', id));

export const loadNotices = async () => (await q(getClient().from('fq_notices').select('*').order('created_at', { ascending: false }).limit(50))) as Notice[];
export const createNotice = (gymId: string, userId: string, row: { member_id: string | null; title: string; body: string | null }) =>
  q(getClient().from('fq_notices').insert({ gym_id: gymId, member_id: row.member_id, kind: 'general', title: row.title, body: row.body, created_by: userId }));
export const deleteNotice = (id: string) => q(getClient().from('fq_notices').delete().eq('id', id));

// ---- the workout library ----
export type WorkoutInput = Pick<WorkoutTemplate, 'name' | 'focus' | 'duration_min' | 'exercises'>;
export async function saveWorkout(gymId: string, userId: string, row: WorkoutInput, id?: string) {
  if (id) await q(getClient().from('fq_workouts').update({ gym_id: gymId, ...row }).eq('id', id));
  else await q(getClient().from('fq_workouts').insert({ gym_id: gymId, ...row, created_by: userId }));
}
export const deleteWorkout = (id: string) => q(getClient().from('fq_workouts').delete().eq('id', id));
