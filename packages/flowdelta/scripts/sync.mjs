#!/usr/bin/env node
// Usage: node sync.mjs [--dir docs/flowdelta] [--root .] [--accept-hashes]
// Re-renders every committed map page. With --accept-hashes it also records the current hash of every node whose code changed;
// only do that after checking the map still describes the code (the JSON diff shows exactly which hashes moved).
import { syncMaps } from '../src/maps.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const changed = syncMaps(opt('--dir', 'docs/flowdelta'), opt('--root', '.'), { acceptHashes: args.includes('--accept-hashes') });
console.log(changed.length ? 'updated:\n  ' + changed.join('\n  ') : 'flowdelta: nothing to update');
