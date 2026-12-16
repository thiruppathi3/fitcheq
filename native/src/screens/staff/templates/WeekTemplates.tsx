// Workout week templates: a named Monday-to-Sunday plan. A day with no title is a rest day.
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteWeekTemplate, loadWeekTemplates, saveWeekTemplate } from '@/data/templates';
import type { TemplateDay, WeekTemplate, WorkoutTemplate } from '@/data/types';
import { WDL } from '@/lib/dates';
import { exParse, exText } from '@/lib/plan';
import { colors } from '@/theme/tokens';
import { Field, SelectField } from '@/ui/Field';
import { T } from '@/ui/primitives';
import { Loading } from '@/ui/staff';
import { useToast } from '@/ui/Toast';
import { useStaff } from '../StaffContext';
import { StaffPage } from '../StaffPage';
import { nameTaken } from './TemplateBar';
import { TemplatePage } from './TemplatePage';
import { WeekGrid } from './WeekGrid';

// `custom`: "Custom workout" was chosen, so the day is one even while its fields are still empty
type Day = { wid: string; title: string; ex: string; note: string; custom: boolean };
const REST: Day = { wid: '', title: '', ex: '', note: '', custom: false };
const daysOf = (days: TemplateDay[]): Day[] => WDL.map((_, i) => {
  const x = days.find((d) => d.day === i);
  return x ? { wid: x.workout_id || '', title: x.title, ex: exText(x.exercises), note: x.note || '', custom: false } : REST;
});

const SUB = 'A week of workouts. Use “Apply template” on a member’s page to copy it.';

export function WeekTemplates({ library, tabs }: { library: WorkoutTemplate[]; tabs: ReactNode }) {
  const q = useQuery({ queryKey: ['weekTemplates'], queryFn: loadWeekTemplates, staleTime: 0, refetchOnMount: 'always' });
  const [sel, setSel] = useState<string | null>(null), [day, setDay] = useState(0);   // the day open on a phone, kept across saves
  if (!q.data) return <StaffPage title="Workouts" sub={SUB}>{tabs}{q.error ? <T muted>Could not load the week templates. Please refresh the page.</T> : <Loading />}</StaffPage>;
  const list = q.data, id = sel ?? list[0]?.id ?? '', cur = list.find((t) => t.id === id);
  return <Editor key={id + '|' + (cur?.updated_at || '')} list={list} cur={cur} library={library} tabs={tabs} onSel={setSel} day={day} onDay={setDay} />;
}

function Editor({ list, cur, library, tabs, onSel, day, onDay }: { list: WeekTemplate[]; cur?: WeekTemplate; library: WorkoutTemplate[]; tabs: ReactNode; onSel: (id: string) => void; day: number; onDay: (d: number) => void }) {
  const { me } = useStaff(), { toast, fail } = useToast(), qc = useQueryClient();
  const sel = cur?.id || '';
  const [name, setName] = useState(cur?.name || ''), [days, setDays] = useState<Day[]>(() => daysOf(cur?.days || [])), [busy, setBusy] = useState(false);
  const patch = (i: number, p: Partial<Day>) => setDays((all) => all.map((d, n) => (n === i ? { ...d, ...p } : d)));
  const reload = () => qc.invalidateQueries({ queryKey: ['weekTemplates'] });
  // what the day's picker shows
  const picked = (d: Day) => (d.wid && library.some((w) => w.id === d.wid) ? d.wid : d.custom || d.title || d.ex ? 'custom' : 'rest');

  // every choice starts the day afresh, so nothing from the workout that was there before is left behind
  function choose(i: number, v: string) {
    if (v === picked(days[i])) return;
    if (v === 'custom') return patch(i, { ...REST, custom: true });
    const w = library.find((x) => x.id === v);
    patch(i, w ? { ...REST, wid: w.id, title: w.name, ex: exText(w.exercises) } : REST);
  }
  async function save() {
    if (!name.trim()) return toast('Name the template before saving', true);
    if (nameTaken(list, name, sel)) return toast('There is already a template with that name', true);
    const untitled = days.findIndex((d) => !d.title.trim() && (d.custom || d.ex.trim() || d.note.trim()));
    if (untitled >= 0) return toast('Give ' + WDL[untitled] + ' a title, or choose Rest day', true);
    const rows: TemplateDay[] = days.flatMap((d, i) => (d.title.trim() ? [{ day: i, title: d.title.trim(), exercises: exParse(d.ex), note: d.note.trim() || null, workout_id: d.wid || null }] : []));
    if (!rows.length) return toast('Add at least one workout before saving', true);
    setBusy(true);
    try { const id = await saveWeekTemplate(me.profile.gym_id, me.user.id, { name: name.trim(), days: rows }, sel || undefined); toast('Template saved'); await reload(); onSel(id); } catch (e) { fail(e); }
    setBusy(false);
  }
  async function remove() {
    try { await deleteWeekTemplate(sel); toast('Template deleted'); onSel(''); await reload(); } catch (e) { fail(e); }
  }

  const copyTemplate = (id: string) => { const t = list.find((x) => x.id === id); if (t) { setDays(daysOf(t.days)); toast('Copied from ' + t.name + '. Press Save to keep it.'); } };
  const choices = [['rest', 'Rest day'], ['custom', 'Custom workout'], ...library.map((w) => [w.id, w.name] as const)] as const;

  return (
    <TemplatePage title="Workouts" sub={SUB} tabs={tabs} what="The week" templates={list} sel={sel} onSel={onSel} name={name} onName={setName} onDelete={() => { void remove(); }} onCopy={copyTemplate} busy={busy} onSave={save}>
      <WeekGrid dot={colors.fg} day={day} onDay={onDay} filled={(i) => !!days[i].title.trim()} rows={[
        { id: 'workout', label: 'Workout', cell: (i) => <SelectField label={WDL[i] + ' workout'} hideLabel value={picked(days[i])} options={choices} onChange={(v) => choose(i, v)} /> },
        { id: 'title', label: 'Title', hint: 'Empty = rest', cell: (i) => <Field label={WDL[i] + ' title'} hideLabel placeholder="Title" value={days[i].title} onChangeText={(v) => patch(i, { title: v })} /> },
        { id: 'ex', label: 'Exercises', hint: 'name | sets', cell: (i) => <Field label={WDL[i] + ' exercises'} hideLabel multiline rows={7} placeholder="One per line" value={days[i].ex} onChangeText={(v) => patch(i, { ex: v })} /> },
        { id: 'note', label: 'Note', hint: 'For the member', cell: (i) => <Field label={WDL[i] + ' note'} hideLabel placeholder="Optional" value={days[i].note} onChangeText={(v) => patch(i, { note: v })} /> },
      ]} />
    </TemplatePage>
  );
}
