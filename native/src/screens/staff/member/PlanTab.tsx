// The "Diet and workouts" tab: pick a day, edit that member's meals and workout for it, mark what was had or done, apply week templates or
// copy the day to other days. Ported from planTab() and saveDay() in js/staff.js.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { logOf, markMeal, markWorkout, nextMealStatus, removeAssignment, saveDay, type DayForm } from '@/data/memberPlan';
import { first } from '@/data/staff';
import { loadDietTemplates, loadWeekTemplates } from '@/data/templates';
import type { DietTemplate, MemberDetail, MealStatus, WeekTemplate } from '@/data/types';
import { WD, WDL, addDays, dayIdx, fmt, key, parse, today } from '@/lib/dates';
import { MEALS, num, numberProblem } from '@/lib/format';
import { exText } from '@/lib/plan';
import { ApplySheet } from '@/sheets/ApplySheet';
import { CopyDaySheet } from '@/sheets/CopyDaySheet';
import { breakpoints, colors, fonts } from '@/theme/tokens';
import { Field, SelectField, Two } from '@/ui/Field';
import { Button, T } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';
import { Panel } from '@/ui/staff';
import { useRefresh, useStaff, useWorkouts } from '../StaffContext';

type MealState = Record<string, { items: string; kcal: string; protein: string }>;

function formOf(d: MemberDetail, day: string) {
  const dm = d.meals.filter((r) => r.on_date === day), w = d.wa.filter((r) => r.on_date === day)[0];
  const ms: MealState = {};
  MEALS.forEach(([mid]) => { const r = dm.find((x) => x.meal === mid); ms[mid] = { items: r?.items || '', kcal: r?.kcal == null ? '' : String(r.kcal), protein: r?.protein_g == null ? '' : String(r.protein_g) }; });
  return { ms, title: w?.title || '', ex: exText(w?.exercises), note: w?.note || '', wid: '' };
}

export function PlanTab({ d, day, onDay }: { d: MemberDetail; day: string; onDay: (k: string) => void }) {
  const { m, meals, wa } = d, t = today(), tk = key(t), dd = parse(day), { width } = useWindowDimensions();
  const [sheet, setSheet] = useState<null | 'copy' | { diets: DietTemplate[]; weeks: WeekTemplate[] }>(null);
  const { toast, fail } = useToast();
  // keep the chosen day first in view, as the web app does
  const strip = useRef<ComponentRef<typeof ScrollView>>(null), at = useRef<Record<string, number>>({});
  const showDay = (k: string) => { const x = at.current[k]; if (x != null) strip.current?.scrollTo({ x: Math.max(0, x - 8), animated: false }); };
  useEffect(() => { showDay(day); }, [day]);
  const dm = meals.filter((r) => r.on_date === day), dw = wa.filter((r) => r.on_date === day);
  const kc = dm.reduce((s, x) => s + (x.kcal || 0), 0), pr = dm.reduce((s, x) => s + (x.protein_g || 0), 0);
  // the form starts again whenever what is saved for the day changes (a save, a copy or a mark), but not when only a tick changes
  const stamp = day + '|' + dm.map((r) => r.meal + r.items + r.kcal + r.protein_g).join(',') + '|' + dw.map((r) => r.id + r.title + r.status + (r.note || '') + JSON.stringify(r.exercises)).join(',');
  const [form, setForm] = useState(() => formOf(d, day)), [seen, setSeen] = useState(stamp);
  if (seen !== stamp) { setSeen(stamp); setForm(formOf(d, day)); }
  const patch = (p: Partial<typeof form>) => setForm((o) => ({ ...o, ...p }));

  async function openApply() {
    try {
      const [diets, weeks] = await Promise.all([loadDietTemplates(), loadWeekTemplates()]);
      if (!diets.length && !weeks.length) return toast('No templates yet. Make one under Diets or Workouts.', true);
      setSheet({ diets, weeks });
    } catch (e) { fail(e); }
  }
  function openCopy() {
    if (!dm.length && !dw.length) return toast('Save this day first, then copy it', true);
    setSheet('copy');
  }

  const next3 = [1, 2, 3].map((i) => { const x = addDays(t, i), xk = key(x), nm = meals.filter((r) => r.on_date === xk), ww = wa.filter((r) => r.on_date === xk);
    return { i, x, xk, text: nm.length ? nm.length + ' meals · ' + nm.reduce((s, r) => s + (r.kcal || 0), 0) + ' kcal' : 'No meals yet', wk: ww.length ? ww.map((r) => r.title).join(', ') : 'Rest day' }; });

  return (
    <View>
      <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginBottom: 14 }} contentContainerStyle={{ gap: 6, paddingBottom: 6 }}>
        {Array.from({ length: 14 }, (_, i) => i - 3).map((i) => {
          const x = addDays(t, i), xk = key(x), nm = meals.filter((r) => r.on_date === xk).length, wk = wa.find((r) => r.on_date === xk), sel = xk === day;
          const top = xk === tk ? 'Today' : WD[dayIdx(x)];
          return (
            <Pressable key={xk} accessibilityRole="button" accessibilityState={{ selected: sel }} accessibilityLabel={'Plan for ' + top + ' ' + x.getDate()} onPress={() => onDay(xk)}
              onLayout={(e) => { at.current[xk] = e.nativeEvent.layout.x; if (sel) showDay(xk); }}
              style={{ minWidth: 84, alignItems: 'center', gap: 1, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 10, borderWidth: 1, borderColor: sel ? colors.fg : colors.line, backgroundColor: xk < tk ? colors.surface : '#fff' }}>
              <T size={11.5} weight={xk === tk ? 700 : 400} color={xk === tk ? colors.no : colors.muted}>{top}</T>
              <T size={18} weight={700}>{String(x.getDate())}</T>
              <T size={10.5} muted numberOfLines={1}>{nm ? nm + ' meals' : 'no meals'}</T>
              <T size={10.5} weight={wk ? 600 : 400} muted={!wk} numberOfLines={1}>{wk ? wk.title : 'rest'}</T>
            </Pressable>
          );
        })}
      </ScrollView>

      <Panel title={(day === tk ? 'Today' : WDL[dayIdx(dd)]) + ', ' + fmt(dd, true)} aside={(kc ? kc + ' kcal' : '') + (pr ? ' · ' + pr + ' g protein' : '')}>
        <DayEditor d={d} day={day} form={form} patch={patch} narrow={width <= breakpoints.stack} onApply={openApply} onCopy={openCopy} />
      </Panel>

      <T size={17} weight={700} style={{ marginTop: 18, marginBottom: 10 }}>Next 3 days</T>
      <View style={{ flexDirection: width <= breakpoints.wide ? 'column' : 'row', gap: 10 }}>
        {next3.map((n) => (
          <Pressable key={n.xk} accessibilityRole="button" accessibilityLabel={'Open ' + (n.i === 1 ? 'Tomorrow' : WDL[dayIdx(n.x)]) + ' ' + n.x.getDate()} onPress={() => onDay(n.xk)}
            style={{ flex: width <= breakpoints.wide ? undefined : 1, minWidth: 0, gap: 3, borderRadius: 12, borderWidth: 1, borderColor: n.xk === day ? colors.fg : colors.line, backgroundColor: '#fff', paddingVertical: 12, paddingHorizontal: 14 }}>
            <T weight={700}>{(n.i === 1 ? 'Tomorrow' : WDL[dayIdx(n.x)]) + ' ' + n.x.getDate()}</T>
            <T small muted>{n.text}</T>
            <T small muted>{n.wk}</T>
          </Pressable>
        ))}
      </View>

      {sheet === 'copy' ? <CopyDaySheet member={m} day={day} meals={dm} workouts={dw} onClose={() => setSheet(null)} /> : null}
      {sheet && typeof sheet === 'object' ? <ApplySheet member={m} day={day} diets={sheet.diets} weeks={sheet.weeks} onApplied={onDay} onClose={() => setSheet(null)} /> : null}
    </View>
  );
}

// The editable part. Its fields live in PlanTab so that they start again when the saved data changes .
function DayEditor({ d, day, form, patch, narrow, onApply, onCopy }: { d: MemberDetail; day: string; form: ReturnType<typeof formOf>; patch: (p: Partial<ReturnType<typeof formOf>>) => void; narrow: boolean; onApply: () => void; onCopy: () => void }) {
  const { m, meals, wa, logs } = d, { me } = useStaff(), { toast, fail } = useToast(), refresh = useRefresh(), lib = useWorkouts().data || [];
  const t = today(), tk = key(t), dd = parse(day), canMark = day <= tk;
  const dm = meals.filter((r) => r.on_date === day), dw = wa.filter((r) => r.on_date === day), w = dw[0];
  const who = { gymId: me.profile.gym_id, memberId: m.profile_id, by: me.user.id };
  const { ms, title, ex, note, wid } = form;
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState<Record<string, MealStatus | null>>({});   // ticks changed here, shown at once
  const setM = (mid: string, k: 'items' | 'kcal' | 'protein', v: string) => patch({ ms: { ...ms, [mid]: { ...ms[mid], [k]: v } } });
  const statusOf = (mid: string): MealStatus | null | undefined => (mid in marks ? marks[mid] : logOf(logs, day, mid));
  const setTitle = (v: string) => patch({ title: v }), setEx = (v: string) => patch({ ex: v }), setNote = (v: string) => patch({ note: v });

  async function save() {
    if (MEALS.some(([mid]) => numberProblem(ms[mid].kcal, 0) || numberProblem(ms[mid].protein, 0))) return toast('Calories and protein must be whole numbers, 0 or more', true);
    const form: DayForm = { meals: {}, title, ex, note, workoutId: wid };
    MEALS.forEach(([mid]) => { form.meals[mid] = { items: ms[mid].items, kcal: num(ms[mid].kcal), protein: num(ms[mid].protein) }; });
    setBusy(true);
    try { await saveDay(who, day, form, { meals, wa }); toast('Saved. ' + first(m.p.full_name) + ' sees it now.'); await refresh(); } catch (e) { fail(e); } finally { setBusy(false); }
  }
  async function tick(mid: string) {
    const next = nextMealStatus(statusOf(mid) || undefined);
    try { await markMeal(who, day, mid, next); setMarks((o) => ({ ...o, [mid]: next })); } catch (e) { fail(e); }
  }
  async function mark(v: 'done' | 'skipped') {
    try { const s = await markWorkout(me.user.id, w, v); toast(s === 'done' ? 'Marked done' : s === 'skipped' ? 'Marked skipped' : 'Cleared'); await refresh(); } catch (e) { fail(e); }
  }
  async function dropExtra(id: string) { try { await removeAssignment(id); toast('Removed'); await refresh(); } catch (e) { fail(e); } }
  function pickLib(id: string) { const x = lib.find((l) => l.id === id); patch(x ? { wid: id, title: x.name, ex: exText(x.exercises) } : { wid: id }); }

  return (
    <View style={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row' }}><Button small label="Apply template" onPress={onApply} /></View>
      <T size={14} weight={700} style={{ marginTop: 6 }}>{'Meals for ' + first(m.p.full_name) + ' '}<T small muted>{'(' + (m.diet_type === 'veg' ? 'vegetarian' : 'non-veg') + ')'}</T></T>
      {MEALS.map(([mid, name, time]) => {
        const r = dm.find((x) => x.meal === mid), st = statusOf(mid);
        const label = st === 'done' ? 'Had' : st === 'skipped' ? 'Skipped' : 'Not marked';
        const mark_ = canMark && r?.items
          ? (
            <Pressable accessibilityRole="button" accessibilityLabel={name + ' ' + label} onPress={() => tick(mid)} style={{ height: narrow ? 42 : 40, minWidth: 80, flex: narrow ? 1 : undefined, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderColor: st === 'done' ? colors.okSoft : st === 'skipped' ? colors.noSoft : colors.line, backgroundColor: st === 'done' ? colors.okSoft : st === 'skipped' ? colors.noSoft : '#fff' }}>
              <T size={12.5} weight={600} color={st === 'done' ? colors.ok : st === 'skipped' ? colors.no : colors.muted}>{label}</T>
            </Pressable>
          )
          : <View style={{ minWidth: 80, flex: narrow ? 1 : undefined, alignItems: 'center', justifyContent: 'center', height: 40 }}><T size={12.5} color={colors.faint}>{canMark ? '' : 'Planned'}</T></View>;
        return (
          <View key={mid} style={{ flexDirection: narrow ? 'column' : 'row', gap: 8, alignItems: narrow ? 'stretch' : 'flex-start' }}>
            <View style={{ width: narrow ? undefined : 110, paddingTop: narrow ? 2 : 9, flexDirection: narrow ? 'row' : 'column', gap: narrow ? 6 : 0 }}>
              <T size={13.5} weight={600}>{name}</T><T size={13.5} weight={500} color={colors.faint}>{time}</T>
            </View>
            <Field label={name} hideLabel multiline rows={2} placeholder="Items and quantity" value={ms[mid].items} onChangeText={(v) => setM(mid, 'items', v)} style={{ flex: narrow ? undefined : 1 }} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Field numeric label={name + ' kcal'} hideLabel keyboardType="number-pad" placeholder="kcal" value={ms[mid].kcal} onChangeText={(v) => setM(mid, 'kcal', v)} style={{ width: narrow ? undefined : 84, flex: narrow ? 1 : undefined }} />
              <Field numeric label={name + ' protein'} hideLabel keyboardType="number-pad" placeholder="protein g" value={ms[mid].protein} onChangeText={(v) => setM(mid, 'protein', v)} style={{ width: narrow ? undefined : 92, flex: narrow ? 1 : undefined }} />
              {mark_}
            </View>
          </View>
        );
      })}

      <T size={14} weight={700} style={{ marginTop: 6 }}>Workout</T>
      {w && canMark ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {(['done', 'skipped'] as const).map((v) => {
              const on = w.status === v;
              return (
                <Pressable key={v} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={v === 'done' ? 'Done' : 'Skipped'} onPress={() => mark(v)}
                  style={{ height: 30, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, justifyContent: 'center', borderColor: on ? (v === 'done' ? colors.ok : colors.no) : colors.line, backgroundColor: on ? (v === 'done' ? colors.ok : colors.no) : '#fff' }}>
                  <Text12 on={on}>{v === 'done' ? 'Done' : 'Skipped'}</Text12>
                </Pressable>
              );
            })}
          </View>
          <T small muted>{w.status === 'assigned' ? 'Not marked yet' : w.status === 'done' ? 'Marked done' : 'Marked skipped'}</T>
        </View>
      ) : null}
      <Two>
        <SelectField label="From the library" value={wid} options={[['', w ? 'Keep as is' : 'Custom workout'], ...lib.map((x) => [x.id, x.name] as const)]} onChange={pickLib} />
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="Leave empty for a rest day" />
      </Two>
      <Field label="Exercises: one per line, “name | sets”" multiline rows={5} placeholder={'Squat | 4 x 10\nLeg press | 3 x 12'} value={ex} onChangeText={setEx} />
      <Field label="Note for the member" placeholder="Optional" value={note} onChangeText={setNote} />
      {dw.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
          <T small muted>Also on this day: </T>
          {dw.slice(1).map((x, i) => (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
              <T small muted>{(i ? ', ' : '') + x.title + ' '}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={'Remove ' + x.title} onPress={() => dropExtra(x.id)}><T small weight={600} style={{ textDecorationLine: 'underline' }}>remove</T></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10, marginTop: 4 }}>
        <Button kind="dark" label={'Save ' + (day === tk ? 'today' : WD[dayIdx(dd)] + ' ' + dd.getDate())} busy={busy} onPress={save} />
        <Button label="Copy to other days" onPress={onCopy} icon="copy" />
      </View>
    </View>
  );
}

function Text12({ on, children }: { on: boolean; children: string }) { return <Text style={{ fontFamily: fonts.semibold, fontSize: 12.5, color: on ? '#fff' : colors.muted }}>{children}</Text>; }
