// Where a committed map belongs. The tool, not the person, keeps the maps folder tidy: with the default layout "by-feature"
// each map sits in a folder named after its feature, its page beside it, and `sync` moves a map that is somewhere else.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { listFlowFiles } from './files.mjs';

export const layoutOf = (config) => config?.layout ?? 'by-feature';
export const featureSlug = (s) => String(s ?? '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other';
const pageOf = (file) => file.replace(/\.flow\.json$/, '.map.html');

// the feature most of a map's flows belong to (ties: the alphabetically first)
export function featureOf(doc) {
  const n = new Map();
  for (const f of doc.flows ?? []) n.set(f.feature, (n.get(f.feature) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])))[0]?.[0];
}

export function plannedFile(dir, file, doc, config) {
  return layoutOf(config) === 'flat' ? file : join(dir, featureSlug(featureOf(doc)), basename(file));
}

// -> [{ file, to }] the maps that are not where the layout wants them
export function misplaced(dir, config) {
  if (layoutOf(config) === 'flat') return [];
  return listFlowFiles(dir).map((file) => ({ file, to: plannedFile(dir, file, JSON.parse(readFileSync(file, 'utf8')), config) })).filter((m) => m.file !== m.to);
}

function pruneEmpty(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmpty(join(dir, e.name));
  if (!readdirSync(dir).length) rmdirSync(dir);
}

// Moves each misplaced map (and its page) into place and removes folders left empty. -> { moved: [{from,to}], conflicts: [{from,to}] }
export function organizeMaps(dir, config) {
  const moved = [], conflicts = [];
  for (const { file, to } of misplaced(dir, config)) {
    if (existsSync(to)) { conflicts.push({ from: file, to }); continue; }
    mkdirSync(dirname(to), { recursive: true });
    renameSync(file, to);
    const page = pageOf(file);
    if (existsSync(page)) renameSync(page, pageOf(to));
    moved.push({ from: file, to });
  }
  if (moved.length) for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) pruneEmpty(join(dir, e.name));
  return { moved, conflicts };
}
