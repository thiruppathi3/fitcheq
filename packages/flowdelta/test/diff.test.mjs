import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diffFlows } from '../src/diff.mjs';
import { renderHtml } from '../src/render.mjs';
import { validate } from '../scripts/validate.mjs';

const base = JSON.parse(readFileSync(new URL('../fixtures/flow.sample.json', import.meta.url), 'utf8'));
const copy = () => structuredClone(base);
const node = (id, extra = {}) => ({ id, kind: 'step', label: id, source: { file: 'a.ts', line: 1 }, hash: 'aaaaaaaa11111111', children: [], ...extra });
const kids = (doc) => doc.flows[0].root.children;
const run = (head) => diffFlows(base, head, { baseRef: 'main', headRef: 'pr' });

test('identical flows: no deviations, everything unchanged, valid diff.json', () => {
  const { diff } = run(copy());
  assert.equal(diff.flows[0].status, 'unchanged');
  assert.deepEqual(diff.flows[0].deviations, []);
  assert.equal(diff.summary.added + diff.summary.removed + diff.summary.changed + diff.summary.moved, 0);
  assert.deepEqual(validate('diff', diff).errors, []);
});

test('a new step is added; its siblings after it are not reported as moved', () => {
  const head = copy(); kids(head).splice(1, 0, node('pricing/loyalty'));
  const { diff } = run(head);
  assert.deepEqual(diff.flows[0].deviations.map((d) => [d.change, d.path.at(-1)]), [['added', 'pricing/loyalty']]);
  assert.deepEqual(validate('diff', diff).errors, []);
});

test('a changed body hash is "changed" and reports before and after', () => {
  const head = copy(); kids(head)[1].hash = 'bbbbbbbb22222222';
  const d = run(head).diff.flows[0].deviations[0];
  assert.equal(d.change, 'changed'); assert.equal(d.before.hash, '00000000aaaa0002'); assert.equal(d.after.hash, 'bbbbbbbb22222222');
});

test('a removed step shows with its path from the base tree and a null after', () => {
  const head = copy(); kids(head).splice(1, 1);
  const { diff } = run(head);
  const d = diff.flows[0].deviations[0];
  assert.equal(d.change, 'removed'); assert.equal(d.after, null); assert.equal(d.path.at(-1), 'pricing/calculatePlatformFee');
  assert.equal(diff.summary.removed, 1);
});

test('re-ordering siblings marks them moved; moving to another parent marks moved', () => {
  const a = copy(); const [first, second] = kids(a); kids(a).splice(0, 2, second, first);
  assert.ok(run(a).diff.flows[0].deviations.some((d) => d.change === 'moved'));
  const b = copy(); const sub = kids(b)[0]; kids(b).splice(0, 1); kids(b)[0].children.push(sub);
  assert.ok(run(b).diff.flows[0].deviations.some((d) => d.change === 'moved' && d.path.at(-1) === sub.id));
});

test('a flow that exists only on one side is added or removed as a whole', () => {
  const head = copy(); head.flows.push({ ...structuredClone(head.flows[0]), id: 'new/flow' });
  assert.equal(run(head).diff.flows.find((f) => f.flowId === 'new/flow').status, 'added');
  const none = { ...copy(), flows: [] };
  const r = diffFlows(base, none, {});
  assert.equal(r.diff.flows[0].status, 'removed'); assert.deepEqual(validate('diff', r.diff).errors, []);
});

test('rendered page is self-contained: no external URLs, data embedded, </script> cannot break out', () => {
  const head = copy(); head.flows[0].description = '</script><script>alert(1)</script>';
  const { diff, statuses } = run(head);
  const html = renderHtml({ base, head, diff, statuses });
  assert.ok(!/(src|href)=["']https?:/i.test(html));
  assert.ok(!html.includes('</script><script>alert'));
  assert.ok(html.includes('id="flowdelta-data"'));
});

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectSnippets, fromDisk } from '../src/snippets.mjs';

test('path labels use the code name (symbol) when a node has one', () => {
  const head = copy(); kids(head).splice(1, 0, node('pricing/loyalty', { symbol: 'applyLoyaltyPoints' }));
  assert.equal(run(head).diff.flows[0].deviations[0].pathLabels.at(-1), 'applyLoyaltyPoints');
  assert.deepEqual(validate('flow', head).errors, []);
});

test('snippets are read from the code by line range, de-indented, and never stored in flow.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flowdelta-snip-'));
  writeFileSync(join(dir, 'a.ts'), 'one\n  two\n    three\nfour\n');
  const doc = copy(); doc.flows[0].root.source = { file: 'a.ts', line: 2, endLine: 3 };
  const s = collectSnippets(doc, fromDisk(dir));
  assert.deepEqual(s[doc.flows[0].id][doc.flows[0].root.id], { from: 2, text: 'two\n  three' });
  assert.ok(!JSON.stringify(doc).includes('three'));
});

test('a missing file gives no snippet instead of failing', () => {
  const doc = copy(); doc.flows[0].root.source = { file: 'nope.ts', line: 1, endLine: 2 };
  assert.deepEqual(collectSnippets(doc, fromDisk(tmpdir()))[doc.flows[0].id], {});
});
