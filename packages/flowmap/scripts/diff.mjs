#!/usr/bin/env node
// Usage: node diff.mjs --base <git ref> [--head <git ref>] [--config flowmap.config.json] [--root .] [--out-dir .flowmap/diff] [--fail-on-change]
// Extracts the flows at the base ref and at the head (the working tree, or --head <ref>), compares them, and writes
//   <out-dir>/base.flow.json, head.flow.json, diff.json and diff.html (before on top, after below, the changed area shaded).
// Informational: exits 0 unless a flow could not be extracted, or --fail-on-change is given and something changed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { diffFlows } from '../src/diff.mjs';
import { extractFromRef } from '../src/extract/fromRef.mjs';
import { extractTypeScript } from '../src/extract/typescript.mjs';
import { renderHtml } from '../src/render.mjs';
import { collectSnippets, fromDisk, fromGit } from '../src/snippets.mjs';
import { validate } from './validate.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', '.'));
const config = JSON.parse(readFileSync(opt('--config', join(root, 'flowmap.config.json')), 'utf8'));
const baseRef = opt('--base'), headRef = opt('--head');
if (!baseRef) { console.error('Usage: diff.mjs --base <git ref> [--head <git ref>] [--config file] [--root dir] [--out-dir dir]'); process.exit(2); }
const outDir = resolve(opt('--out-dir', join(root, config.scratchDir ?? '.flowmap', 'diff')));

const base = extractFromRef({ root, ref: baseRef, config });
const head = headRef ? extractFromRef({ root, ref: headRef, config }) : extractTypeScript({ root, config });
for (const [name, r] of [['base', base], ['head', head]]) {
  const v = validate('flow', r.doc);
  if (!v.valid) { console.error(`the ${name} flow.json is not valid (a bug in the extractor):\n  ` + v.errors.join('\n  ')); process.exit(2); }
  for (const p of r.problems.filter((x) => x.severity === 'error')) console.error(`  error  (${name}) ${p.file}:${p.line}  ${p.message}`);
}

const { diff, statuses } = diffFlows(base.doc, head.doc, { baseRef, headRef: headRef ?? 'working tree', baseSha: base.sha, headSha: head.sha });
const dv = validate('diff', diff);
if (!dv.valid) { console.error('internal error: diff.json is not valid\n  ' + dv.errors.join('\n  ')); process.exit(2); }

const readHead = headRef ? fromGit(headRef, root) : fromDisk(root);
const html = renderHtml({
  base: base.doc, head: head.doc, diff, statuses,
  snippets: { head: collectSnippets(head.doc, readHead), base: collectSnippets(base.doc, fromGit(baseRef, root)) },
  title: `${config.project ?? 'flowmap'}: ${baseRef} → ${headRef ?? 'working tree'}`,
});
mkdirSync(outDir, { recursive: true });
const write = (name, text) => writeFileSync(join(outDir, name), text);
write('base.flow.json', JSON.stringify(base.doc, null, 2) + '\n'); write('head.flow.json', JSON.stringify(head.doc, null, 2) + '\n');
write('diff.json', JSON.stringify(diff, null, 2) + '\n'); write('diff.html', html);

const s = diff.summary, mark = { added: '+', removed: '-', changed: '~', moved: '>' };
console.log(`flowmap diff ${baseRef} → ${headRef ?? 'working tree'}: +${s.added} added, -${s.removed} removed, ~${s.changed} changed, >${s.moved} moved, ${s.unchanged} unchanged`);
for (const f of diff.flows) {
  console.log(`  ${f.status.padEnd(9)} ${f.feature} › ${f.flowId}`);
  for (const d of f.deviations) console.log(`     ${mark[d.change] ?? '?'} ${d.change.padEnd(8)} ${d.pathLabels.join(' › ')}${d.testReach === false ? '   (no test)' : ''}`);
}
console.log(`wrote ${outDir}/diff.html (and diff.json, base.flow.json, head.flow.json)`);
const changed = s.added + s.removed + s.changed + s.moved > 0;
process.exit(args.includes('--fail-on-change') && changed ? 1 : 0);
