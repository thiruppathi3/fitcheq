#!/usr/bin/env node
// Usage: node diff.mjs --base <git ref> [--head <git ref>] [--config flowdelta.config.json] [--root .] [--out-dir .flowdelta/diff] [--coverage coverage-final.json] [--fail-on-change]
// Extracts the flows at the base ref and at the head (the working tree, or --head <ref>), compares them, and writes
//   <out-dir>/base.flow.json, head.flow.json, diff.json and diff.html (before on top, after below, the changed area shaded).
// With --coverage (made from the working tree) the head's steps carry test reach; the base's stay unknown.
// Informational: exits 0 unless a flow could not be extracted, or --fail-on-change is given and something changed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { diffFlows } from '../src/diff.mjs';
import { extractFromRef, globFolder } from '../src/extract/fromRef.mjs';
import { loadCoverage } from '../src/extract/coverage.mjs';
import { extractTypeScript } from '../src/extract/typescript.mjs';
import { renderHtml } from '../src/render.mjs';
import { coverageData, coverageGaps } from '../src/gaps.mjs';
import { collectSnippets, fromDisk, fromGit } from '../src/snippets.mjs';
import { validate } from './validate.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = resolve(opt('--root', '.'));
const config = JSON.parse(readFileSync(opt('--config', join(root, 'flowdelta.config.json')), 'utf8'));
const baseRef = opt('--base'), headRef = opt('--head');
if (!baseRef) { console.error('Usage: diff.mjs --base <git ref> [--head <git ref>] [--config file] [--root dir] [--out-dir dir]'); process.exit(2); }
const outDir = resolve(opt('--out-dir', join(root, config.scratchDir ?? '.flowdelta', 'diff')));

// coverage at each side: the maps committed there plus the flows extracted from tags there, against the source there
const gapsOf = (tree, extracted) => coverageData(coverageGaps({ root: tree, config, dir: join(tree, config.outDir ?? 'docs/flowdelta'), extra: [extracted.doc] }), { withLines: true });
const base = extractFromRef({ root, ref: baseRef, config, inside: gapsOf });
// a coverage report describes the working tree it was made from, so it applies to the head only when the head is the working tree
if (opt('--coverage') && headRef) console.error('note: --coverage is ignored because --head is a git ref; run the tests on that ref and extract it for test reach');
const coverage = opt('--coverage') && !headRef ? loadCoverage(opt('--coverage'), root) : null;
const head = headRef ? extractFromRef({ root, ref: headRef, config, inside: gapsOf }) : extractTypeScript({ root, config, coverage });
const coverageHead = headRef ? head.inside : gapsOf(root, head);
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
  title: `${config.project ?? 'flowdelta'}: ${baseRef} → ${headRef ?? 'working tree'}`,
  coverage: { base: base.inside, head: coverageHead },
});
mkdirSync(outDir, { recursive: true });
const write = (name, text) => writeFileSync(join(outDir, name), text);
write('base.flow.json', JSON.stringify(base.doc, null, 2) + '\n'); write('head.flow.json', JSON.stringify(head.doc, null, 2) + '\n');
write('diff.json', JSON.stringify(diff, null, 2) + '\n'); write('diff.html', html);

const s = diff.summary, mark = { added: '+', removed: '-', changed: '~', moved: '>' };
console.log(`flowdelta diff ${baseRef} → ${headRef ?? 'working tree'}: +${s.added} added, -${s.removed} removed, ~${s.changed} changed, >${s.moved} moved, ${s.unchanged} unchanged`);
for (const f of diff.flows) {
  console.log(`  ${f.status.padEnd(9)} ${f.feature} › ${f.flowId}`);
  for (const d of f.deviations) console.log(`     ${mark[d.change] ?? '?'} ${d.change.padEnd(8)} ${d.pathLabels.join(' › ')}${d.testReach === false ? '   (no test)' : ''}`);
}
console.log(`wrote ${outDir}/diff.html (and diff.json, base.flow.json, head.flow.json)`);
// changed code that no flow covers: the map cannot show it, so a reviewer must read these lines
const gitDiff = spawnSync('git', ['diff', '--relative', '--name-only', baseRef, ...(headRef ? [headRef] : [])], { cwd: root, encoding: 'utf8' });
if (gitDiff.status === 0) {
  const folders = (config.sources?.include ?? []).map(globFolder);
  const mapped = new Set([base.doc, head.doc].flatMap((d) => d.flows.flatMap((f) => { const out = []; (function w(n) { out.push(n.source.file); n.children.forEach(w); })(f.root); return out; })));
  const uncovered = gitDiff.stdout.split('\n').filter((f) => /\.(tsx?|mjs|js)$/.test(f) && !/\.test\./.test(f) && folders.some((d) => !d || f.startsWith(d + '/')) && !mapped.has(f));
  if (uncovered.length) console.log(`not covered by any flow (read these lines yourself): ${uncovered.length} file(s)\n` + uncovered.slice(0, 15).map((f) => '  ' + f).join('\n') + (uncovered.length > 15 ? `\n  ... and ${uncovered.length - 15} more` : ''));
}
const changed = s.added + s.removed + s.changed + s.moved > 0;
process.exit(args.includes('--fail-on-change') && changed ? 1 : 0);
