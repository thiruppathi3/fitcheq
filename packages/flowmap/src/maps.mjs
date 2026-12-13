// Keeps committed flow maps in step with the code: find them, check them, and re-render their pages.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { hashLines } from './hash.mjs';
import { renderHtml } from './render.mjs';
import { collectSnippets, fromDisk } from './snippets.mjs';

export const mapPageName = (flowFile) => flowFile.replace(/\.flow\.json$/, '.map.html');

export function findFlowFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.flow.json')).sort().map((f) => join(dir, f));
}

export function renderMap(doc, root) {
  return renderHtml({ head: doc, snippets: { head: collectSnippets(doc, fromDisk(root)), base: {} }, title: doc.project });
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

export function checkMaps(dir, root) {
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
  return { files, results, ok: results.every((r) => !r.stale.length && r.pageStatus === 'ok') };
}

// Re-render the pages. With acceptHashes, also record the current hash of every stale node (the person or agent has confirmed the map still describes the code).
export function syncMaps(dir, root, { acceptHashes = false } = {}) {
  const changed = [];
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
  return changed;
}
