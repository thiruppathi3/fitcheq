import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { coverageGaps, coverageData, summary } from '../src/gaps.mjs';
import { overviewDoc, renderOverview } from '../src/maps.mjs';
import { validate } from '../scripts/validate.mjs';

const A = 'export function mapped() {\n  return 1;\n}\nexport const loose = () => {\n  return 2;\n};\n';
function project(coverage) {
  const root = mkdtempSync(join(tmpdir(), 'flowdelta-gaps-'));
  mkdirSync(join(root, 'src')); mkdirSync(join(root, 'maps'));
  writeFileSync(join(root, 'src/a.ts'), A);
  writeFileSync(join(root, 'src/b.ts'), 'export function other() {\n  return 3;\n}\n');
  writeFileSync(join(root, 'src/c.ts'), 'export const x = 1;\n');
  const node = { id: 'mapped', kind: 'entry', label: 'm', source: { file: 'src/a.ts', line: 1, endLine: 3 }, hash: '0'.repeat(16), children: [] };
  writeFileSync(join(root, 'maps/m.flow.json'), JSON.stringify({ schemaVersion: 1, project: 'P', flows: [{ id: 'f', label: 'F', feature: 'X', actor: 'U', trigger: { type: 'tap', text: 't' }, root: node }] }));
  const config = { sources: { include: ['src/**/*.ts'] }, ...(coverage ? { coverage } : {}) };
  return { root, dir: join(root, 'maps'), config };
}

test('a file is covered when a step points into it; others are gaps; functions without a step are listed', () => {
  const p = project(); const s = summary(coverageGaps(p));
  assert.deepEqual(s.covered.map((f) => f.file), ['src/a.ts']);
  assert.deepEqual(s.uncovered.map((f) => f.file), ['src/b.ts', 'src/c.ts']);
  assert.deepEqual(s.gaps.map((g) => g.name), ['loose']);
});

test('an ignored file is left out of the gaps and keeps its reason', () => {
  const p = project({ ignore: [{ glob: 'src/c.ts', reason: 'constants' }] }); const s = summary(coverageGaps(p));
  assert.deepEqual(s.uncovered.map((f) => f.file), ['src/b.ts']);
  assert.equal(s.ignored[0].reason, 'constants');
});

test('the script reports, and --strict fails while a gap is left', () => {
  const p = project(); writeFileSync(join(p.root, 'c.json'), JSON.stringify(p.config));
  const run = (...x) => spawnSync('node', [new URL('../scripts/gaps.mjs', import.meta.url).pathname, '--root', p.root, '--dir', p.dir, '--config', join(p.root, 'c.json'), ...x], { encoding: 'utf8' });
  const r = run(); assert.equal(r.status, 0); assert.match(r.stdout, /1 of 3 files in scope/); assert.match(r.stdout, /src\/b\.ts/);
  assert.equal(run('--strict').status, 1);
  assert.match(run('--functions').stdout, /src\/a\.ts:4\s+loose/);
});

test('config: an ignore rule needs a reason', () => {
  const base = JSON.parse(readFileSync(new URL('../fixtures/config.sample.json', import.meta.url), 'utf8'));
  assert.equal(validate('config', { ...base, coverage: { ignore: [{ glob: 'a', reason: 'r' }] } }).valid, true);
  assert.equal(validate('config', { ...base, coverage: { ignore: [{ glob: 'a' }] } }).valid, false);
});

test('coverageData carries line numbers only when asked, and a missing maps folder counts as no maps', () => {
  const p = project(); const res = coverageGaps(p);
  assert.equal(coverageData(res).gaps[0].line, undefined);
  assert.equal(coverageData(res, { withLines: true }).gaps[0].line, 4);
  const none = coverageData(coverageGaps({ ...p, dir: join(p.root, 'nowhere') }));
  assert.deepEqual(none.covered, []); assert.equal(none.uncovered.length, 3);
});

test('the overview page carries the coverage of its own flows; without sources in the config it carries none', () => {
  const p = project();
  const data = (html) => JSON.parse(html.match(/<script id="flowdelta-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  const doc = overviewDoc(p.dir);
  assert.deepEqual(data(renderOverview(doc, p.root, p.config)).coverage.head.covered, ['src/a.ts']);
  assert.equal(data(renderOverview(doc, p.root, {})).coverage, undefined);
});
