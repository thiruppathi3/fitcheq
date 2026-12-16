// Diet templates: named week plans (Monday to Sunday, not tied to dates), each with a vegetarian and a non-veg version.
// A trainer applies one to a member from the member's page ("Apply template"), which copies it; see data/templates.ts.
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteDietTemplate, loadDietTemplates, saveDietTemplate } from '@/data/templates';
import type { DietTemplate, DietType, TemplateMeal } from '@/data/types';
import { WDL } from '@/lib/dates';
import { MEALS, digits } from '@/lib/format';
import type { PasteRow } from '@/lib/plan';
import { PasteSheet } from '@/sheets/PasteSheet';
import { colors, fw } from '@/theme/tokens';
import { Segmented } from '@/ui/Field';
import { Button } from '@/ui/primitives';
import { useToast } from '@/ui/Toast';
import { Loaded } from './StaffPage';
import { useStaff } from './StaffContext';
import { nameTaken } from './templates/TemplateBar';
import { TemplatePage } from './templates/TemplatePage';
import { WeekGrid } from './templates/WeekGrid';

type Cell = { items: string; kcal: string; protein: string };
type Cells = Record<string, Cell>;
const DIETS = [['veg', 'Vegetarian'], ['nonveg', 'Non-veg']] as const;
const cellKey = (diet: string, d: number, meal: string) => diet + '|' + d + '|' + meal;
const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const cellsOf = (meals: TemplateMeal[]): Cells => {
  const c: Cells = {};
  for (const [diet] of DIETS) for (const m of MEALS) for (let d = 0; d < 7; d++) {
    const x = meals.find((i) => i.diet_type === diet && i.day === d && i.meal === m[0]);
    c[cellKey(diet, d, m[0])] = { items: x?.items || '', kcal: str(x?.kcal), protein: str(x?.protein_g) };
  }
  return c;
};

export default function TemplatesScreen() {
  const q = useQuery({ queryKey: ['dietTemplates'], queryFn: loadDietTemplates, staleTime: 0, refetchOnMount: 'always' });
  // null until a choice is made: the first template is open
  const [sel, setSel] = useState<string | null>(null), [day, setDay] = useState(0);   // the day open on a phone, kept across saves
  return (
    <Loaded title="Diet templates" queries={[q]}>
      {() => {
        const list = q.data!, id = sel ?? list[0]?.id ?? '', cur = list.find((t) => t.id === id);
        return <Editor key={id + '|' + (cur?.updated_at || '')} list={list} cur={cur} onSel={setSel} day={day} onDay={setDay} />;
      }}
    </Loaded>
  );
}

function Editor({ list, cur, onSel, day, onDay }: { list: DietTemplate[]; cur?: DietTemplate; onSel: (id: string) => void; day: number; onDay: (d: number) => void }) {
  const { me } = useStaff(), { toast, fail } = useToast(), qc = useQueryClient();
  const sel = cur?.id || '';
  const [name, setName] = useState(cur?.name || ''), [diet, setDiet] = useState<DietType>('veg');
  const [cells, setCells] = useState<Cells>(() => cellsOf(cur?.meals || [])), [busy, setBusy] = useState(false), [paste, setPaste] = useState(false);
  const set = (d: number, meal: string, f: keyof Cell, v: string) => setCells((all) => ({ ...all, [cellKey(diet, d, meal)]: { ...all[cellKey(diet, d, meal)], [f]: v } }));
  const other: DietType = diet === 'veg' ? 'nonveg' : 'veg', otherName = other === 'veg' ? 'Vegetarian' : 'Non-veg';
  const reload = () => qc.invalidateQueries({ queryKey: ['dietTemplates'] });

  async function save() {
    if (!name.trim()) return toast('Name the template before saving', true);
    if (nameTaken(list, name, sel)) return toast('There is already a template with that name', true);
    const meals: TemplateMeal[] = [];
    for (const [type] of DIETS) for (let d = 0; d < 7; d++) for (const [meal] of MEALS) {
      const c = cells[cellKey(type, d, meal)], items = c.items.trim();
      if (items) meals.push({ diet_type: type, day: d, meal, items, kcal: c.kcal ? +c.kcal : null, protein_g: c.protein ? +c.protein : null });
    }
    if (!meals.length) return toast('Add at least one meal before saving', true);
    setBusy(true);
    try { const id = await saveDietTemplate(me.profile.gym_id, me.user.id, { name: name.trim(), meals }, sel || undefined); toast('Template saved'); await reload(); onSel(id); } catch (e) { fail(e); }
    setBusy(false);
  }
  async function remove() {
    try { await deleteDietTemplate(sel); toast('Template deleted'); onSel(''); await reload(); } catch (e) { fail(e); }
  }
  // one press makes the week on screen the same as the other version's; nothing is written until Save
  function copyOther() {
    const n = Object.entries(cells).filter(([k, c]) => k.startsWith(other + '|') && c.items.trim()).length;
    if (!n) return toast(otherName + ' has no meals yet, so there is nothing to copy', true);
    setCells((all) => { const next = { ...all }; for (let d = 0; d < 7; d++) for (const [meal] of MEALS) next[cellKey(diet, d, meal)] = { ...all[cellKey(other, d, meal)] }; return next; });
    toast('Copied ' + n + ' meals from ' + otherName + '. Change what differs, then press Save.');
  }
  // another template's week, both versions
  const copyTemplate = (id: string) => { const t = list.find((x) => x.id === id); if (t) { setCells(cellsOf(t.meals)); toast('Copied from ' + t.name + '. Press Save to keep it.'); } };
  const fillFrom = (rows: PasteRow[]) => setCells((all) => { const next = { ...all }; for (const r of rows) { const k = cellKey(diet, r.day, r.meal); next[k] = { ...next[k], items: r.items, kcal: r.kcal === undefined ? next[k].kcal : r.kcal }; } return next; });

  return (
    <TemplatePage title="Diet templates" sub="Starting points only. Use “Apply template” on a member’s page to copy one, then adjust for each person." what="The week (vegetarian and non-veg)"
      templates={list} sel={sel} onSel={onSel} name={name} onName={setName} onDelete={() => { void remove(); }} onCopy={copyTemplate} busy={busy} onSave={save}
      extra={<Button label="Paste from sheet" onPress={() => setPaste(true)} />}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Segmented label="Diet" options={DIETS} value={diet} onChange={(v) => setDiet(v as DietType)} />
        <Button small icon="copy" label={'Copy from ' + otherName} onPress={copyOther} />
      </View>
      <WeekGrid boxed dot={colors.ok} day={day} onDay={onDay} filled={(d) => MEALS.some(([id]) => cells[cellKey(diet, d, id)].items.trim())} rows={MEALS.map(([id, meal, time]) => ({
        id, label: meal, hint: time,
        cell: (d) => {
          const c = cells[cellKey(diet, d, id)], label = WDL[d] + ' ' + meal;
          return (
            <>
              <TextInput accessibilityLabel={label} multiline numberOfLines={3} value={c.items} onChangeText={(v) => set(d, id, 'items', v)} placeholder="Items" placeholderTextColor={colors.faint} style={g.items} />
              <View style={{ flexDirection: 'row', gap: 4 }}>
                <TextInput accessibilityLabel={label + ' kcal'} keyboardType="number-pad" value={c.kcal} onChangeText={(v) => set(d, id, 'kcal', digits(v))} placeholder="kcal" placeholderTextColor={colors.faint} style={g.num} />
                <TextInput accessibilityLabel={label + ' protein'} keyboardType="number-pad" value={c.protein} onChangeText={(v) => set(d, id, 'protein', digits(v))} placeholder="protein g" placeholderTextColor={colors.faint} style={g.num} />
              </View>
            </>
          );
        },
      }))} />
      {paste ? <PasteSheet onClose={() => setPaste(false)} onFill={fillFrom} /> : null}
    </TemplatePage>
  );
}

// the fields inside a cell of the grid
const g = {
  items: { borderWidth: 1, borderColor: 'transparent', borderRadius: 6, padding: 6, fontSize: 13, fontFamily: fw[400], minHeight: 58, backgroundColor: '#fff', color: colors.fg, textAlignVertical: 'top' as const, width: '100%' as const },
  num: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingVertical: 4, paddingHorizontal: 6, fontSize: 12.5, fontFamily: fw[400], color: colors.fg },
};
