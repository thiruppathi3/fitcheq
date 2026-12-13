#!/usr/bin/env node
// Usage: node extract.mjs [--config flowmap.config.json] [--root .] [--out .flowmap/extracted.flow.json] [--page map.html] [--coverage coverage-final.json] [--strict]
// Reads the @flow and @step tags in the code (the TypeScript adapter) and writes a flow.json.
// With --coverage (an Istanbul coverage-final.json from running the tests on this same code) each node also gets its test reach.
// Exit 1 if a flow is unusable (an error), or on any warning with --strict.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadCoverage } from '../src/extract/coverage.mjs';
import { extractTypeScript } from '../src/extract/typescript.mjs';
import { renderMap } from '../src/maps.mjs';
import { validate } from './validate.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const root = opt('--root', '.');
const config = JSON.parse(readFileSync(opt('--config', join(root, 'flowmap.config.json')), 'utf8'));
const out = opt('--out', join(root, config.scratchDir ?? '.flowmap', 'extracted.flow.json'));
const page = opt('--page');

const coverage = opt('--coverage') ? loadCoverage(opt('--coverage'), root) : null;
const { doc, problems } = extractTypeScript({ root, config, coverage });
const check = validate('flow', doc);
if (!check.valid) { console.error('the extracted flow.json is not valid (a bug in the extractor):\n  ' + check.errors.join('\n  ')); process.exit(2); }
for (const p of problems) console.error(`  ${p.severity === 'error' ? 'error' : 'warn '}  ${p.file}:${p.line}  ${p.message}`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
if (page) { mkdirSync(dirname(page), { recursive: true }); writeFileSync(page, renderMap(doc, root)); }
const steps = doc.flows.reduce((n, f) => { let c = 0; (function w(x) { c++; x.children.forEach(w); })(f.root); return n + c; }, 0);
console.log(`flowmap: ${doc.flows.length} flow(s), ${steps} node(s) -> ${out}${page ? ' and ' + page : ''}`);
const errors = problems.filter((p) => p.severity === 'error').length;
process.exit(errors || (args.includes('--strict') && problems.length) ? 1 : 0);
