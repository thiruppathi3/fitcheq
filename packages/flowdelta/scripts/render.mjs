#!/usr/bin/env node
// Usage:
//   node render.mjs --flow flow.json -o map.html [--focus id,id]
//   node render.mjs --base base.json --head head.json -o diff.html [--base-ref main --head-ref feature/x]
// Code snippets: --root <dir> reads the head code from disk (default: current folder); --git-base <ref> reads the before-code with `git show`.
// Output belongs in a git-ignored folder (default .flowdelta/), never in the repository.
import { readFileSync, writeFileSync } from 'node:fs';
import { diffFlows } from '../src/diff.mjs';
import { renderHtml } from '../src/render.mjs';
import { validate } from './validate.mjs';
import { collectSnippets, fromDisk, fromGit } from '../src/snippets.mjs';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const load = (file) => {
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  const r = validate('flow', doc);
  if (!r.valid) { console.error(`${file} is not a valid flow.json:\n  ` + r.errors.join('\n  ')); process.exit(1); }
  return doc;
};
const out = opt('-o');
if (!out || !(opt('--flow') || (opt('--base') && opt('--head')))) {
  console.error('Usage: render.mjs --flow flow.json -o out.html   |   render.mjs --base base.json --head head.json -o out.html'); process.exit(2);
}
let html;
if (opt('--flow')) {
  const doc = load(opt('--flow'));
  html = renderHtml({ head: doc, snippets: { head: collectSnippets(doc, fromDisk(opt('--root') ?? process.cwd())), base: {} }, focus: (opt('--focus') ?? '').split(',').filter(Boolean), title: opt('--title') });
} else {
  const base = load(opt('--base')), head = load(opt('--head'));
  const { diff, statuses } = diffFlows(base, head, { baseRef: opt('--base-ref') ?? 'base', headRef: opt('--head-ref') ?? 'head' });
  const check = validate('diff', diff);
  if (!check.valid) { console.error('Internal error: diff.json invalid\n  ' + check.errors.join('\n  ')); process.exit(1); }
  if (opt('--diff-json')) writeFileSync(opt('--diff-json'), JSON.stringify(diff, null, 2) + '\n');
  const readHead = fromDisk(opt('--root') ?? process.cwd());
  const readBase = opt('--git-base') ? fromGit(opt('--git-base')) : readHead;
  html = renderHtml({ base, head, diff, statuses, snippets: { head: collectSnippets(head, readHead), base: collectSnippets(base, readBase) }, title: opt('--title') });
}
writeFileSync(out, html);
console.log(`wrote ${out}`);
