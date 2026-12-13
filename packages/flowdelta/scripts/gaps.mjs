#!/usr/bin/env node
// Usage: node gaps.mjs [--dir docs/flowdelta] [--root .] [--config flowdelta.config.json] [--functions] [--json] [--strict]
// Lists the source files (and with --functions, the functions inside mapped files) that no committed flow points at.
// Files you decided not to map go in config.coverage.ignore with a reason. --strict exits 1 while any gap is left.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { coverageGaps, summary } from '../src/gaps.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const has = (n) => args.includes(n);
const root = opt('--root', '.'), dir = opt('--dir', 'docs/flowdelta');
const configFile = opt('--config', join(root, 'flowdelta.config.json'));
if (!existsSync(configFile)) { console.error(`flowdelta: no config at ${configFile}`); process.exit(2); }
const config = JSON.parse(readFileSync(configFile, 'utf8'));
const res = coverageGaps({ root, config, dir }), s = summary(res);
if (has('--json')) { console.log(JSON.stringify({ ...s, covered: s.covered.map((f) => f.file), uncovered: s.uncovered.map((f) => f.file), ignored: s.ignored.map((f) => ({ file: f.file, reason: f.reason })) }, null, 2)); }
else {
  const inScope = s.total - s.ignored.length, pct = inScope ? Math.round((s.covered.length / inScope) * 100) : 100;
  console.log(`flowdelta: ${s.covered.length} of ${inScope} files in scope are in a flow (${pct}%); ${s.ignored.length} ignored on purpose`);
  if (s.uncovered.length) console.log(`\nIn no flow (${s.uncovered.length}):\n` + s.uncovered.map((f) => '  ' + f.file).join('\n'));
  if (has('--functions') && s.gaps.length) console.log(`\nFunctions in a mapped file that no step points at (${s.gaps.length}):\n` + s.gaps.map((g) => `  ${g.file}:${g.line}  ${g.name}`).join('\n'));
  else if (s.gaps.length) console.log(`\n${s.gaps.length} function(s) inside mapped files are not in any step (add --functions to list them)`);
}
process.exit(has('--strict') && s.uncovered.length ? 1 : 0);
