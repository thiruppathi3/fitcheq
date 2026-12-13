import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { featureSlug, featureOf, misplaced, organizeMaps } from '../src/layout.mjs';
import { checkMaps, syncMaps } from '../src/maps.mjs';

const flow = (id, feature) => ({ id, label: id, feature, actor: 'U', trigger: { type: 'tap', text: 't' }, root: { id: 'a', kind: 'entry', label: 'a', source: { file: 'src/a.ts', line: 1, endLine: 1 }, hash: '0'.repeat(16), children: [] } });
function project(files) {
  const dir = mkdtempSync(join(tmpdir(), 'flowdelta-layout-'));
  writeFileSync(join(dir, 'a.ts'), '');
  for (const [name, flows] of Object.entries(files)) {
    const f = join(dir, name); mkdirSync(join(f, '..'), { recursive: true });
    writeFileSync(f, JSON.stringify({ schemaVersion: 1, project: 'P', flows }));
    writeFileSync(f.replace('.flow.json', '.map.html'), 'page');
  }
  return dir;
}

test('a feature name becomes a folder name', () => {
  assert.equal(featureSlug('Fees & payments'), 'fees-payments');
  assert.equal(featureSlug('  '), 'other');
});

test('a map belongs to the feature most of its flows have; a tie goes to the alphabetically first', () => {
  assert.equal(featureOf({ flows: [flow('1', 'B'), flow('2', 'A'), flow('3', 'B')] }), 'B');
  assert.equal(featureOf({ flows: [flow('1', 'B'), flow('2', 'A')] }), 'A');
});

test('sync moves a misplaced map and its page, drops the emptied folder, and is then quiet', () => {
  const dir = project({ 'loose.flow.json': [flow('x', 'Fees & payments')], 'old/other.flow.json': [flow('y', 'People')] });
  assert.equal(misplaced(dir, {}).length, 2);
  const { moved } = organizeMaps(dir, {});
  assert.equal(moved.length, 2);
  assert.ok(existsSync(join(dir, 'fees-payments/loose.flow.json')) && existsSync(join(dir, 'fees-payments/loose.map.html')));
  assert.ok(existsSync(join(dir, 'people/other.map.html')));
  assert.ok(!existsSync(join(dir, 'old')));
  assert.deepEqual(misplaced(dir, {}), []);
});

test('flat layout leaves files alone; a name clash is reported, not overwritten', () => {
  const flat = project({ 'loose.flow.json': [flow('x', 'F')] });
  assert.deepEqual(misplaced(flat, { layout: 'flat' }), []);
  const clash = project({ 'one.flow.json': [flow('x', 'F')], 'f/one.flow.json': [flow('y', 'F')] });
  const r = organizeMaps(clash, {});
  assert.equal(r.moved.length, 0);
  assert.equal(r.conflicts.length, 1);
  assert.ok(existsSync(join(clash, 'one.flow.json')) && existsSync(join(clash, 'f/one.flow.json')));
});

test('check reports a misplaced map and sync fixes it', () => {
  const dir = project({ 'loose.flow.json': [flow('x', 'People')] });
  const root = dir, config = {};
  const before = checkMaps(dir, root, config);
  assert.equal(before.ok, false); assert.equal(before.misplaced.length, 1);
  syncMaps(dir, root, { config });
  assert.equal(checkMaps(dir, root, config).misplaced.length, 0);
});
