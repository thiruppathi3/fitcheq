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
const configFile = opt('--config', join(root, 'flowdelta.config.json'));
const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : null;
const checked = checkMaps(dir, root, config);
const { files, results } = checked;
const drift = config ? await extractedDrift(files, root, config) : [];
const ok = checked.ok && !drift.length;
if (!files.length) { console.log(`flowdelta: no maps in ${dir} (nothing to check)`); process.exit(0); }
for (const r of results) {
  for (const s of r.stale) console.error(`  stale   ${r.file}: "${s.nodeId}" (${s.file}:${s.line}) ${s.reason}`);
  if (r.pageStatus !== 'ok') console.error(`  page    ${r.page} is ${r.pageStatus}`);
}
if (checked.overview && checked.overview.status !== 'ok') console.error(`  page    ${checked.overview.page} (the whole-application page) is ${checked.overview.status}${checked.overview.error ? ': ' + checked.overview.error : ''}`);
for (const m of checked.misplaced ?? []) console.error(`  layout  ${m.file} belongs in ${m.to}   (fix: npm run flowdelta:sync)`);
for (const d of drift) console.error(`  drift   ${d.file}: "${d.flowId}" ${d.reason}\n          fix: ${d.fix}`);
if (ok) { console.log(`flowdelta: ${files.length} map(s) up to date`); process.exit(0); }
if ((checked.misplaced ?? []).length && !drift.length && results.every((r) => !r.stale.length)) { console.error('\nOnly the arrangement is off (the tool places maps by feature). Run: npm run flowdelta:sync   (it moves the files and re-renders the pages; it does not touch any hash).'); process.exit(1); }
if (drift.length) console.error('\nA map written by the extractor must be regenerated, not edited: run the fix command shown above (add --coverage to keep its test flags).');
console.error('\nThe flow map is out of date with the code.\n  1. Open the map and check each stale step still describes the code (update the JSON if the flow changed).\n  2. Then run: npm run flowdelta:sync -- --accept-hashes   (re-renders the pages and records the new hashes)\n  3. Commit the updated files in docs/flowdelta/.');
process.exit(1);
