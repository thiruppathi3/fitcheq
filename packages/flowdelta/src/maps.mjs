// Keeps committed flow maps in step with the code: find them, check them, and re-render their pages.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { listFlowFiles } from './files.mjs';
import { misplaced, organizeMaps } from './layout.mjs';
import { join } from 'node:path';
import { hashLines } from './hash.mjs';
import { renderHtml } from './render.mjs';
import { collectSnippets, fromDisk } from './snippets.mjs';
import { coverageData, coverageGaps } from './gaps.mjs';

export const mapPageName = (flowFile) => flowFile.replace(/\.flow\.json$/, '.map.html');

export const findFlowFiles = listFlowFiles;   // the maps folder and any folders inside it

export function renderMap(doc, root) {
  return renderHtml({ head: doc, snippets: { head: collectSnippets(doc, fromDisk(root)), base: {} }, title: doc.project });
}

// ---- the whole-application page: every committed flow in one tree (application > actor > feature > flow > steps) ----
export function overviewDoc(dir) {
  const flows = [], where = new Map(); let project;
  for (const file of findFlowFiles(dir)) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    project ??= doc.project;
    for (const f of doc.flows) {
      if (where.has(f.id)) throw new Error(`the flow id "${f.id}" is in both ${where.get(f.id)} and ${file}; flow ids must be unique across the maps folder`);
      where.set(f.id, file); flows.push(f);
    }
  }
  return { schemaVersion: 1, generator: { name: 'flowdelta-overview', version: '0.0.0' }, project, flows };
}

export function renderOverview(doc, root, config = {}) {
  // the page's coverage panel: which files in scope the flows in this very document point at (only when the config names sources)
  const coverage = config.sources ? { head: coverageData(coverageGaps({ root, config, dir: null, extra: [doc] })) } : null;
  return renderHtml({ head: doc, coverage, overview: { actors: config.actors ?? [], features: config.features ?? [] }, snippets: { head: collectSnippets(doc, fromDisk(root)), base: {} }, title: doc.project });
}

// is the committed overview page there and current? Only asked for when the config names a page (`overviewPage`).
export function overviewStatus(dir, root, config) {
  if (!config?.overviewPage || !findFlowFiles(dir).length) return null;
  const page = join(root, config.overviewPage);
  try {
    const html = renderOverview(overviewDoc(dir), root, config);
    if (!existsSync(page)) return { page, status: 'missing' };
    return { page, status: readFileSync(page, 'utf8') === html ? 'ok' : 'out of date' };
  } catch (e) { return { page, status: 'error', error: e.message }; }
}

function nodes(doc) {
  const out = [];
  for (const flow of doc.flows) (function walk(n) { out.push({ flowId: flow.id, n }); n.children.forEach(walk); })(flow.root);
  return out;
}

// Which nodes point at code that no longer matches what was mapped?
export function staleNodes(doc, root) {
  const read = fromDisk(root), cache = new Map(), problems = [];
  for (const { flowId, n } of nodes(doc)) {
    const { file, line, endLine } = n.source;
    if (!cache.has(file)) cache.set(file, read(file));
    const text = cache.get(file);
    if (text == null) { problems.push({ flowId, nodeId: n.id, file, line, reason: 'file is missing' }); continue; }
    const last = endLine ?? line;
    if (last > text.split('\n').length) { problems.push({ flowId, nodeId: n.id, file, line, reason: 'lines are past the end of the file' }); continue; }
    if (hashLines(text, line, last) !== n.hash) problems.push({ flowId, nodeId: n.id, file, line, reason: 'code changed or moved since it was mapped' });
  }
  return problems;
}

export function checkMaps(dir, root, config = null) {
  const files = findFlowFiles(dir), results = [];
  for (const file of files) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    const page = mapPageName(file);
    const stale = staleNodes(doc, root);
    let pageStatus = 'ok';
    if (!existsSync(page)) pageStatus = 'missing';
    else if (readFileSync(page, 'utf8') !== renderMap(doc, root)) pageStatus = 'out of date';
    results.push({ file, page, stale, pageStatus });
  }
  const overview = overviewStatus(dir, root, config);
  const wrongPlace = config ? misplaced(dir, config) : [];
  return { files, results, overview, misplaced: wrongPlace, ok: results.every((r) => !r.stale.length && r.pageStatus === 'ok') && (!overview || overview.status === 'ok') && !wrongPlace.length };
}

// Re-render the pages. With acceptHashes, also record the current hash of every stale node (the person or agent has confirmed the map still describes the code).
export function syncMaps(dir, root, { acceptHashes = false, config = null } = {}) {
  const changed = [];
  // put each map in the folder its feature calls for before anything else, so pages are written in the right place
  const placed = config ? organizeMaps(dir, config) : { moved: [], conflicts: [] };
  changed.moved = placed.moved; changed.conflicts = placed.conflicts;
  for (const { to } of placed.moved) changed.push(to);
  for (const file of findFlowFiles(dir)) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    if (acceptHashes) {
      const text = new Map(); let touched = false;
      for (const { n } of nodes(doc)) {
        const t = text.get(n.source.file) ?? fromDisk(root)(n.source.file); text.set(n.source.file, t);
        if (t == null || (n.source.endLine ?? n.source.line) > t.split('\n').length) continue;
        const h = hashLines(t, n.source.line, n.source.endLine ?? n.source.line);
        if (h !== n.hash) { n.hash = h; touched = true; }
      }
      if (touched) { writeFileSync(file, JSON.stringify(doc, null, 2) + '\n'); changed.push(file); }
    }
    const page = mapPageName(file), html = renderMap(doc, root);
    if (!existsSync(page) || readFileSync(page, 'utf8') !== html) { writeFileSync(page, html); changed.push(page); }
  }
  if (config?.overviewPage && findFlowFiles(dir).length) {
    const page = join(root, config.overviewPage), html = renderOverview(overviewDoc(dir), root, config);
    if (!existsSync(page) || readFileSync(page, 'utf8') !== html) { writeFileSync(page, html); changed.push(page); }
  }
  return changed;
}
