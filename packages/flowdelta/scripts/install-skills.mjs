#!/usr/bin/env node
// Usage: node install-skills.mjs [--to .claude/skills] [--check]
// Copies the skills that ship with flowdelta into the folder an agent reads skills from.
// With --check it changes nothing and exits 1 if an installed copy differs from, or is missing next to, the source.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const to = args.includes('--to') ? args[args.indexOf('--to') + 1] : '.claude/skills';
const from = fileURLToPath(new URL('../skills/', import.meta.url));
const names = readdirSync(from, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const text = (dir) => readFileSync(join(dir, 'SKILL.md'), 'utf8');

if (args.includes('--check')) {
  const bad = names.filter((n) => !existsSync(join(to, n, 'SKILL.md')) || text(join(to, n)) !== text(join(from, n)));
  if (bad.length) { console.error(`flowdelta skills out of date in ${to}: ${bad.join(', ')}\n  run: node ${process.argv[1]} --to ${to}`); process.exit(1); }
  console.log(`flowdelta: ${names.length} skill(s) installed and up to date in ${to}`);
} else {
  for (const n of names) { mkdirSync(join(to, n), { recursive: true }); cpSync(join(from, n), join(to, n), { recursive: true }); }
  console.log(`flowdelta: installed ${names.join(', ')} into ${to}`);
}
