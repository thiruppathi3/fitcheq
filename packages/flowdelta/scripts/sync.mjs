#!/usr/bin/env node
// Usage: node sync.mjs [--dir docs/flowdelta] [--root .] [--config flowdelta.config.json] [--accept-hashes]
// Re-renders every committed map page, and the whole-application page when the config names one (overviewPage). With --accept-hashes it also records the current hash of every node whose code changed;
// only do that after checking the map still describes the code (the JSON diff shows exactly which hashes moved).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { syncMaps } from '../src/maps.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = opt('--root', '.'), configFile = opt('--config', join(root, 'flowdelta.config.json'));
const config = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : null;
const changed = syncMaps(opt('--dir', 'docs/flowdelta'), root, { acceptHashes: args.includes('--accept-hashes'), config });
for (const m of changed.moved) console.log(`moved   ${m.from} -> ${m.to}`);
for (const c of changed.conflicts) console.error(`cannot move ${c.from}: ${c.to} already exists`);
console.log(changed.length ? 'updated:\n  ' + changed.join('\n  ') : 'flowdelta: nothing to update');
if (changed.conflicts.length) process.exit(1);
