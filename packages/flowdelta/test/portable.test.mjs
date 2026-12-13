import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findForbidden } from '../scripts/check-portable.mjs';

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'flowdelta-portable-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}

test('finds a forbidden term, case-insensitively, with file and line', () => {
  const root = tree({ 'a/b.md': 'fine\nsee AcmeCorp docs\n' });
  assert.deepEqual(findForbidden(root, ['acmecorp']), [{ file: join('a', 'b.md'), line: 2, term: 'acmecorp' }]);
});
test('clean tree has no hits', () => {
  const root = tree({ 'a.md': 'nothing here' });
  assert.deepEqual(findForbidden(root, ['acmecorp']), []);
});
test('node_modules and lock files are skipped', () => {
  const root = tree({ 'node_modules/x/index.js': 'acmecorp', 'package-lock.json': 'acmecorp' });
  assert.deepEqual(findForbidden(root, ['acmecorp']), []);
});
test('empty term list matches nothing', () => {
  const root = tree({ 'a.md': 'anything' });
  assert.deepEqual(findForbidden(root, ['']), []);
});
