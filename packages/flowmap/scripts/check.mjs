#!/usr/bin/env node
// Usage: node check.mjs [--dir docs/flowmap] [--root .]
// Fails (exit 1) if a committed flow map no longer matches the code behind its nodes, or its page is missing or out of date.
import { checkMaps } from '../src/maps.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const dir = opt('--dir', 'docs/flowmap'), root = opt('--root', '.');
const { files, results, ok } = checkMaps(dir, root);
if (!files.length) { console.log(`flowmap: no maps in ${dir} (nothing to check)`); process.exit(0); }
for (const r of results) {
  for (const s of r.stale) console.error(`  stale   ${r.file}: "${s.nodeId}" (${s.file}:${s.line}) ${s.reason}`);
  if (r.pageStatus !== 'ok') console.error(`  page    ${r.page} is ${r.pageStatus}`);
}
if (ok) { console.log(`flowmap: ${files.length} map(s) up to date`); process.exit(0); }
console.error('\nThe flow map is out of date with the code.\n  1. Open the map and check each stale step still describes the code (update the JSON if the flow changed).\n  2. Then run: npm run flowmap:sync -- --accept-hashes   (re-renders the pages and records the new hashes)\n  3. Commit the updated files in docs/flowmap/.');
process.exit(1);
