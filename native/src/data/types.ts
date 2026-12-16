// Row types written from supabase/migrations/*.sql (core + v2). Money is in paise. Numeric columns arrive as numbers.
export type Role = 'admin' | 'trainer' | 'member';

export interface Gym {
  id: string; name: string; address: string | null; phone: string | null; about: string | null; hours: string | null;
  schedule: { closed: boolean; slots: [string, string][] }[]; created_at: string;
}

export interface Profile { id: string; gym_id: string; role: Role; full_name: string; phone: string; active: boolean; created_at: string }

export interface Me { user: { id: string }; profile: Profile; gym: Gym }

// ---- member app rows (columns from supabase/migrations) ----
export type DietType = 'veg' | 'nonveg';
export type Goal = 'lose' | 'gain' | 'fit';
export type MealStatus = 'done' | 'skipped';
export type WorkoutStatus = 'assigned' | 'done' | 'skipped';

export interface MemberRow {
  profile_id: string; gym_id: string; trainer_id: string | null; diet_type: DietType; goal: Goal; height_cm: number | null;
  start_weight: number | null; current_weight: number | null; target_weight: number | null; ideal_weight: number | null;
  plan_name: string | null; fee_plan_id: string | null; fee_paise: number | null; paid_until: string | null; joined_on: string;
}
export interface TrainerRow { profile_id: string; speciality: string | null; experience_years: number | null; certifications: string | null; slots: string | null; bio: string | null }
export interface StaffProfile { id: string; full_name: string; phone: string; role: Role; fq_trainers: TrainerRow | null }
export interface MemberMeal { id: string; on_date: string; meal: string; items: string; kcal: number | null; protein_g: number | null }
export interface DietLog { member_id: string; gym_id: string; on_date: string; meal: string; status: MealStatus; updated_at?: string }
export interface Exercise { name: string; sets?: string }
export interface WorkoutAssignment { id: string; on_date: string; title: string; exercises: Exercise[] | null; note: string | null; status: WorkoutStatus }
export interface WeightLog { on_date: string; weight: number }
export interface Notice { id: string; kind: string; title: string; body: string | null; created_at: string; member_id?: string | null }
export interface GymEvent { id: string; title: string; starts_on: string; starts_at: string | null; details: string | null }
export interface Facility { id: string; name: string; category: string | null; quantity: number; status: string; note: string | null }
export interface FeePlan { id: string; name: string; months: number; fee_paise: number; details: string | null; active: boolean }

// everything the member app needs, loaded in one go (S in js/member.js)
export interface MemberData {
  me: Me; m: MemberRow; trainers: StaffProfile[]; meals: MemberMeal[]; logs: DietLog[]; wa: WorkoutAssignment[];
  weights: WeightLog[]; notices: Notice[]; events: GymEvent[]; fac: Facility[]; fees: FeePlan[];
}

// ---- staff app ----
export interface Person extends MemberRow { p: Profile }          // a member joined to their profile
export interface TrainerPerson { p: Profile; t: Partial<TrainerRow> } // a trainer or the owner, with trainer details if any
// a member or trainer asking to have their account deleted: waiting for the owner (pending), or ignored by the owner and not yet seen by the person
export interface DeletionRequest { profile_id: string; gym_id: string; role: 'member' | 'trainer'; requested_at: string; status: 'pending' | 'ignored'; ignored_at: string | null }
export interface People { profiles: Profile[]; byId: Record<string, Profile>; plans: FeePlan[]; members: Person[]; trainers: TrainerPerson[]; requests: Record<string, DeletionRequest> }   // requests: the pending ones, by person (the owner sees them all, anyone else none)
export interface ActivityWorkout { member_id: string; on_date: string; status: WorkoutStatus }
export interface ActivityLog { member_id: string; on_date: string; status: MealStatus }
export interface ActivityNote { member_id: string; created_at: string }
export interface Activity { wa: ActivityWorkout[]; logs: ActivityLog[]; notes: ActivityNote[] }
export interface WorkoutTemplate { id: string; gym_id: string; name: string; focus: string | null; duration_min: number | null; exercises: Exercise[] }

// ---- week templates: a Monday-to-Sunday plan not tied to dates. day 0 = Monday ----
export interface TemplateMeal { diet_type: DietType; day: number; meal: string; items: string; kcal: number | null; protein_g: number | null }
export interface DietTemplate { id: string; gym_id: string; name: string; meals: TemplateMeal[]; created_by: string | null; updated_at: string }
export interface TemplateDay { day: number; title: string; exercises: Exercise[]; note: string | null; workout_id: string | null }   // no entry for a day = rest
export interface WeekTemplate { id: string; gym_id: string; name: string; days: TemplateDay[]; created_by: string | null; updated_at: string }

// ---- a member's page in the staff app ----
export interface Payment { id: string; amount_paise: number; paid_on: string; period_until: string; method: string | null; note: string | null }
export interface DetailWorkout extends WorkoutAssignment { workout_id: string | null; member_id?: string; gym_id?: string; created_at?: string }
export interface MemberDetail { m: Person; meals: MemberMeal[]; wa: DetailWorkout[]; logs: DietLog[]; weights: WeightLog[]; pays: Payment[] }
