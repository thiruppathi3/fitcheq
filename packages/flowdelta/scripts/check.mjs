#!/usr/bin/env node
// Usage: node check.mjs [--dir docs/flowdelta] [--root .] [--config flowdelta.config.json]
// Fails (exit 1) if a committed flow map no longer matches the code behind its nodes, or its page is missing or out of date.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractedDrift } from '../src/extract/drift.mjs';
import { checkMaps } from '../src/maps.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const dir = opt('--dir', 'docs/flowdelta'), root = opt('--root', '.');
const checked = checkMaps(dir, root);
const { files, results } = checked;
const configFile = opt('--config', join(root, 'flowdelta.config.json'));
const drift = existsSync(configFile) ? await extractedDrift(files, root, JSON.parse(readFileSync(configFile, 'utf8'))) : [];
const ok = checked.ok && !drift.length;
if (!files.length) { console.log(`flowdelta: no maps in ${dir} (nothing to check)`); process.exit(0); }
for (const r of results) {
  for (const s of r.stale) console.error(`  stale   ${r.file}: "${s.nodeId}" (${s.file}:${s.line}) ${s.reason}`);
  if (r.pageStatus !== 'ok') console.error(`  page    ${r.page} is ${r.pageStatus}`);
}
for (const d of drift) console.error(`  drift   ${d.file}: "${d.flowId}" ${d.reason}\n          fix: ${d.fix}`);
if (ok) { console.log(`flowdelta: ${files.length} map(s) up to date`); process.exit(0); }
if (drift.length) console.error('\nA map written by the extractor must be regenerated, not edited: run the fix command shown above (add --coverage to keep its test flags).');
console.error('\nThe flow map is out of date with the code.\n  1. Open the map and check each stale step still describes the code (update the JSON if the flow changed).\n  2. Then run: npm run flowdelta:sync -- --accept-hashes   (re-renders the pages and records the new hashes)\n  3. Commit the updated files in docs/flowdelta/.');
process.exit(1);
