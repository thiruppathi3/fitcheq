import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffFlows } from '../src/diff.mjs';
import { extractFromRef, globFolder } from '../src/extract/fromRef.mjs';
import { validate } from '../scripts/validate.mjs';

const fixture = fileURLToPath(new URL('../fixtures/ts-sample/', import.meta.url));
const script = fileURLToPath(new URL('../scripts/diff.mjs', import.meta.url));
let repo, config;
const git = (...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { cwd: repo, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const find = (n, sym) => (n.symbol === sym ? n : n.children.map((c) => find(c, sym)).find(Boolean));

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'flowdelta-test-'));
  cpSync(fixture, repo, { recursive: true });
  config = JSON.parse(readFileSync(join(repo, 'flowdelta.config.json'), 'utf8'));
  git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'base');
  // the change: taxes are worked out differently, and the order is saved only when the total is above zero
  const price = join(repo, 'src/lib/price.ts');
  writeFileSync(price, readFileSync(price, 'utf8').replace('Math.round(subtotal * r)', 'Math.floor(subtotal * r)'));
  const order = join(repo, 'src/checkout/placeOrder.ts');
  writeFileSync(order, readFileSync(order, 'utf8').replace("  const discount = applyDiscounts(subtotal, cart.coupons);", "  const discount = applyDiscounts(subtotal, cart.coupons);\n  rememberQuote(subtotal);").replace("import { saveOrder }", "import { rememberQuote } from '@/lib/price';\nimport { saveOrder }"));
  writeFileSync(join(repo, 'src/lib/untagged.ts'), 'export const untagged = 1;\n');   // a changed file that no flow covers
  git('add', '-A'); git('commit', '-q', '-m', 'change');
});
after(() => rmSync(repo, { recursive: true, force: true }));

test('a source glob names the folder it starts in', () => {
  assert.equal(globFolder('native/src/**/*.ts'), 'native/src');
  assert.equal(globFolder('scripts/*.mjs'), 'scripts');
  assert.equal(globFolder('**/*.ts'), '');
});

test('the flows at an old ref are extracted without touching the working tree', () => {
  const before = readFileSync(join(repo, 'src/lib/price.ts'), 'utf8');
  const { doc, sha } = extractFromRef({ root: repo, ref: 'HEAD~1', config });
  assert.equal(readFileSync(join(repo, 'src/lib/price.ts'), 'utf8'), before);
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(find(doc.flows.find((f) => f.id === 'checkout/placeOrder').root, 'rememberQuote'), undefined);
  assert.deepEqual(validate('flow', doc).errors, []);
});

test('the diff between two refs finds the changed step and the added step, and nothing else', () => {
  const base = extractFromRef({ root: repo, ref: 'HEAD~1', config }), head = extractFromRef({ root: repo, ref: 'HEAD', config });
  const { diff } = diffFlows(base.doc, head.doc, { baseRef: 'HEAD~1', headRef: 'HEAD', baseSha: base.sha, headSha: head.sha });
  assert.deepEqual(validate('diff', diff).errors, []);
  const f = diff.flows.find((x) => x.flowId === 'checkout/placeOrder');
  assert.equal(f.status, 'changed');
  const byChange = (c) => f.deviations.filter((d) => d.change === c).map((d) => d.pathLabels.at(-1));
  assert.deepEqual(byChange('changed').sort(), ['calculateTaxes', 'placeOrder']);   // the entry's own lines changed too (the new call)
  assert.deepEqual(byChange('added'), ['rememberQuote']);
  assert.equal(diff.flows.filter((x) => x.status !== 'unchanged').length, 1);
});

test('a ref that does not exist is a clear error', () => {
  assert.throws(() => extractFromRef({ root: repo, ref: 'no-such-ref', config }), /git .* failed/);
});

test('the command writes diff.json, the two documents and a page, and compares against the working tree by default', () => {
  const out = join(repo, 'out');
  writeFileSync(join(repo, 'src/lib/orders.ts'), readFileSync(join(repo, 'src/lib/orders.ts'), 'utf8').replace("'order-' + total", "'order:' + total"));   // an uncommitted change
  writeFileSync(join(repo, 'src/lib/untagged.ts'), 'export const untagged = 2;\n');   // an uncommitted change to a file no flow covers
  const r = spawnSync('node', [script, '--base', 'HEAD', '--root', repo, '--out-dir', out], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ['diff.json', 'diff.html', 'base.flow.json', 'head.flow.json']) assert.ok(existsSync(join(out, f)), f);
  const diff = JSON.parse(readFileSync(join(out, 'diff.json'), 'utf8'));
  assert.equal(diff.head.ref, 'working tree');
  assert.deepEqual(diff.flows.find((x) => x.flowId === 'checkout/placeOrder').deviations.map((d) => [d.change, d.pathLabels.at(-1)]), [['changed', 'saveOrder']]);
  assert.match(r.stdout, /~1 changed/);
  assert.match(r.stdout, /not covered by any flow[^\n]*\n\s+src\/lib\/untagged\.ts/);
  assert.equal(/not covered[\s\S]*src\/lib\/price\.ts/.test(r.stdout), false);   // a file that a flow's steps point at is covered
  assert.equal(spawnSync('node', [script, '--base', 'HEAD', '--root', repo, '--out-dir', out, '--fail-on-change']).status, 1);
});
