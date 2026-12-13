// Is a committed map that was extracted from the code still what the extractor would write today?
// The line hashes catch changed code; this also catches what they cannot: a tag edited above a function, a step added or removed.
// Test reach is ignored (it comes from a coverage run, not from the code), and so is the generator version.
import { readFileSync } from 'node:fs';

const withoutReach = (n) => ({ ...n, testReach: undefined, children: n.children.map(withoutReach) });
const same = (a, b) => JSON.stringify({ ...a, root: withoutReach(a.root) }) === JSON.stringify({ ...b, root: withoutReach(b.root) });
export const isExtracted = (doc) => doc?.generator?.name === 'flowdelta-typescript';
// the id of a multi-actor flow ends in ".owner"; the first part names the group of flows written together
export const idPrefix = (id) => id.replace(/\.[a-z0-9-]+$/, '');

// -> [{ file, flowId, reason, fix }]
export async function extractedDrift(files, root, config) {
  const docs = files.map((file) => ({ file, doc: JSON.parse(readFileSync(file, 'utf8')) })).filter((x) => isExtracted(x.doc));
  if (!docs.length) return [];
  const { extractTypeScript } = await import('./typescript.mjs');
  const fresh = new Map(extractTypeScript({ root, config }).doc.flows.map((f) => [f.id, f]));
  const out = [];
  for (const { file, doc } of docs) {
    const fix = `npm run flowdelta:extract -- --write-map ${file} --only ${idPrefix(doc.flows[0].id)}`;
    for (const f of doc.flows) {
      const now = fresh.get(f.id);
      if (!now) out.push({ file, flowId: f.id, reason: 'the code no longer has this flow', fix });
      else if (!same(f, now)) out.push({ file, flowId: f.id, reason: 'differs from what the extractor reads from the code now', fix });
    }
  }
  return out;
}
