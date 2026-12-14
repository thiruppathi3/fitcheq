// What every staff screen shares: who is signed in, whether they are the owner, and the "my clients / all members" choice.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loadActivity, loadGymView, loadPeople, loadPerf, loadFinance, loadWorkouts } from '@/data/staff';
import { loadMemberDetail } from '@/data/memberDetail';
import type { Me, People, Activity, WorkoutTemplate, Person, MemberDetail } from '@/data/types';
import type { PerfData } from '@/lib/perf';
import { CredentialsSheet } from '@/sheets/CredentialsSheet';
import { useSession } from '@/session/Session';

export interface Creds { name: string; phone: string; pass: string }
interface Api {
  me: Me; isAdmin: boolean;
  // show the "Login created" sheet (a new login or a reset password); it stays open while the app moves on to another page
  showCredentials: (c: Creds) => void;
  filter: 'mine' | 'all'; toggleFilter: () => void;
  // the 7 / 14 / 30 day window and the owner's trainer filter, shared by Client and Trainer performance
  win: number; setWin: (d: number) => void; ctrainer: string; setCtrainer: (id: string) => void;
  // the diet and week the Diet templates page was left on (the old page kept these until a reload)
  dietType: string; setDietType: (t: string) => void; dietOff: number; setDietOff: (o: number) => void;
  // the members this person works with: everyone for the owner or when "all" is chosen, otherwise their own clients
  myList: (P: People) => Person[];
}
const Ctx = createContext<Api | null>(null);
export const useStaff = (): Api => { const c = useContext(Ctx); if (!c) throw new Error('useStaff needs a StaffProvider'); return c; };

export function StaffProvider({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'mine' | 'all'>('mine');
  const [creds, setCreds] = useState<Creds | null>(null), [win, setWin] = useState(14), [ctrainer, setCtrainer] = useState(''), [dietType, setDietType] = useState('veg'), [dietOff, setDietOff] = useState(0);
  const isAdmin = me?.profile.role === 'admin';
  // the workout library is wanted by several screens; start loading it straight away
  useEffect(() => { if (me) void qc.prefetchQuery({ queryKey: ['workouts'], queryFn: loadWorkouts }); }, [me, qc]);
  const api = useMemo<Api | null>(() => (me ? {
    me, isAdmin, showCredentials: setCreds, win, setWin, ctrainer, setCtrainer, dietType, setDietType, dietOff, setDietOff, filter, toggleFilter: () => setFilter((f) => (f === 'all' ? 'mine' : 'all')),
    myList: (P) => (isAdmin || filter === 'all' ? P.members : P.members.filter((m) => m.trainer_id === me.user.id)),
  } : null), [me, isAdmin, filter, win, ctrainer, dietType, dietOff]);
  if (!api) return null;
  return <Ctx.Provider value={api}>{children}{creds ? <CredentialsSheet name={creds.name} phone={creds.phone} pass={creds.pass} gym={api.me.gym.name} onClose={() => setCreds(null)} /> : null}</Ctx.Provider>;
}

// everyone in the gym; `fresh` makes it reload each time the screen opens (like loadPeople(true) in the web app)
export const usePeople = (fresh?: boolean) => useQuery<People>({ queryKey: ['people'], queryFn: loadPeople, staleTime: fresh ? 0 : Infinity, refetchOnMount: fresh ? 'always' : true });
export const useActivity = (fresh?: boolean) => useQuery<Activity>({ queryKey: ['activity'], queryFn: loadActivity, staleTime: fresh ? 0 : Infinity, refetchOnMount: fresh ? 'always' : true });
export const useGymView = () => useQuery({ queryKey: ['gymview'], queryFn: loadGymView, staleTime: 0, refetchOnMount: 'always' });
export const useWorkouts = () => useQuery<WorkoutTemplate[]>({ queryKey: ['workouts'], queryFn: loadWorkouts, staleTime: Infinity });
export const useFinance = () => useQuery({ queryKey: ['finance'], queryFn: loadFinance, staleTime: 0, refetchOnMount: 'always' });
export const usePerf = (days: number) => useQuery<PerfData>({ queryKey: ['perf', days], queryFn: () => loadPerf(days), staleTime: 0, refetchOnMount: 'always' });

// one member's page: everyone in the gym is reloaded first (as the web app does), then that member's own plan, ticks, weights and payments
export const useMemberDetail = (id: string) => {
  const qc = useQueryClient(), { isAdmin } = useStaff();
  return useQuery<{ P: People; d: MemberDetail | null }>({
    queryKey: ['member', id], staleTime: 0, refetchOnMount: 'always',
    queryFn: async () => { const P = await qc.fetchQuery({ queryKey: ['people'], queryFn: loadPeople, staleTime: 0 }); return { P, d: await loadMemberDetail(P, id, isAdmin) }; },
  });
};
// after a change: reload everything that could show it
export function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all(['member', 'people', 'activity', 'perf'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
