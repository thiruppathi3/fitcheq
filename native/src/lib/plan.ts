// Small helpers for the diet and workouts tab, ported from exText/exParse in js/staff.js.
import type { Exercise } from '@/data/types';
import { WD } from '@/lib/dates';
import { MEALS } from '@/lib/format';

export const exText = (ex: Exercise[] | null | undefined): string => (ex || []).map((e) => e.name + (e.sets ? ' | ' + e.sets : '')).join('\n');
export const exParse = (t: string): Exercise[] => String(t || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [n, ...s] = l.split('|'); return { name: n.trim(), sets: s.join('|').trim() }; });

// "Paste from a spreadsheet": one row per meal, "day, meal, items, kcal", separated by tabs or by commas outside quotes. Ported from pasteSheet() in
// js/staff.js. A row whose day or meal is not recognised is skipped. `kcal` is only present when the row has one ('' if it is not a number).
export interface PasteRow { day: number; meal: string; items: string; kcal?: string }
export function parsePaste(text: string): PasteRow[] {
  const out: PasteRow[] = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const c = line.split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.trim().replace(/^"|"$/g, ''));
    const day = WD.findIndex((x) => c[0] && c[0].slice(0, 3).toLowerCase() === x.toLowerCase());
    if (day < 0) return;
    const mm = (c[1] || '').toLowerCase().replace(/[^a-z]/g, '');
    const meal = (MEALS.find(([id, name]) => id === mm || name.toLowerCase().replace(/[^a-z]/g, '') === mm || (mm.startsWith('snack') && id === 'snack')) || [])[0];
    if (!meal) return;
    const row: PasteRow = { day, meal, items: c[2] || '' };
    if (c[3]) row.kcal = String(parseInt(c[3], 10) || '');
    out.push(row);
  });
  return out;
}
