#!/usr/bin/env node
// Fails if any file under --root mentions a forbidden term (case-insensitive).
// The module must not know about the project that hosts it, so the host passes its own terms:
//   node check-portable.mjs --root packages/flowdelta --terms projectname,othername
// This script itself holds no project names.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist']);
const TEXT = /\.(json|mjs|cjs|js|ts|tsx|md|yml|yaml|txt|html|css)$|^(LICENSE|README)$/i;

export function findForbidden(root, terms) {
  const hits = [];
  const wanted = terms.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) { if (!SKIP_DIRS.has(name)) walk(full); continue; }
      if (!TEXT.test(name) || name === 'package-lock.json') continue;
      const lines = readFileSync(full, 'utf8').split('\n');
      lines.forEach((line, i) => {
        const lower = line.toLowerCase();
        for (const t of wanted) if (lower.includes(t)) hits.push({ file: relative(root, full), line: i + 1, term: t });
      });
    }
  };
  walk(root);
  return hits;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const root = opt('--root');
  const terms = (opt('--terms') ?? '').split(',');
  if (!root) { console.error('Usage: check-portable.mjs --root <dir> [--terms a,b,c]'); process.exit(2); }
  const hits = findForbidden(root, terms);
  if (!hits.length) { console.log(`portable: no forbidden terms in ${root}`); process.exit(0); }
  console.error('Module is not portable. Project-specific terms found:');
  for (const h of hits) console.error(`  ${h.file}:${h.line}  "${h.term}"`);
  process.exit(1);
}
