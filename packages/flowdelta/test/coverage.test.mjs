import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCoverage, reachOf } from '../src/extract/coverage.mjs';
import { extractTypeScript } from '../src/extract/typescript.mjs';
import { validate } from '../scripts/validate.mjs';

const root = realpathSync(fileURLToPath(new URL('../fixtures/ts-sample/', import.meta.url)));
const config = JSON.parse(readFileSync(join(root, 'flowdelta.config.json'), 'utf8'));
const extract = (coverage) => extractTypeScript({ root, config, coverage }).doc;
const all = (n, out = []) => { out.push(n); n.children.forEach((c) => all(c, out)); return out; };
const placeOrder = (doc) => doc.flows.find((f) => f.id === 'checkout/placeOrder').root;
const by = (doc, pick) => all(placeOrder(doc)).find(pick);

// an Istanbul report with one statement per [file, line, count]
const report = (statements) => {
  const out = {};
  for (const [file, line, count] of statements) {
    const abs = join(root, file);
    out[abs] ??= { path: abs, statementMap: {}, s: {} };
    const id = String(Object.keys(out[abs].statementMap).length);
    out[abs].statementMap[id] = { start: { line, column: 0 }, end: { line, column: 10 } };
    out[abs].s[id] = count;
  }
  return out;
};
const write = (r) => { const dir = mkdtempSync(join(tmpdir(), 'flowdelta-cov-')); const f = join(dir, 'coverage-final.json'); writeFileSync(f, JSON.stringify(r)); return { f, dir }; };

test('reachOf: some statement ran, none ran, unknown file, no statements in the lines', () => {
  const st = (line, count, col = 0) => ({ line, col, count });
  const cov = new Map([['a.ts', { statements: [st(3, 2), st(4, 0), st(10, 0)], branches: [] }]]);
  assert.equal(reachOf(cov, 'a.ts', 3, 5), true);
  assert.equal(reachOf(cov, 'a.ts', 4, 5), false);
  assert.equal(reachOf(cov, 'a.ts', 6, 8), null);
  assert.equal(reachOf(cov, 'b.ts', 1, 9), null);
  assert.equal(reachOf(null, 'a.ts', 1, 9), null);
});

test('loadCoverage makes paths relative to the root, also through a symlinked folder, and skips files outside it', () => {
  const { f, dir } = write({ ...report([['src/lib/price.ts', 2, 1]]), '/somewhere/else.ts': { statementMap: { 0: { start: { line: 1 } } }, s: { 0: 1 } } });
  try {
    const cov = loadCoverage(f, root);
    assert.deepEqual([...cov.keys()], ['src/lib/price.ts']);
    assert.deepEqual(cov.get('src/lib/price.ts').statements, [{ line: 2, col: 0, count: 1 }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('without a report every node is unknown', () => {
  assert.ok(all(placeOrder(extract(null))).every((n) => n.testReach === null));
});

test('with a report: run steps are true, unrun steps false, files not in the report unknown', () => {
  const plain = extract(null);
  const taxes = by(plain, (n) => n.symbol === 'calculateTaxes'), fee = by(plain, (n) => n.symbol === 'calculatePlatformFee');
  const { f, dir } = write(report([
    [taxes.source.file, taxes.source.line + 1, 3],     // a statement inside calculateTaxes ran
    [fee.source.file, fee.source.line, 0],             // calculatePlatformFee has a statement that never ran
  ]));
  try {
    const doc = extract(loadCoverage(f, root));
    assert.equal(by(doc, (n) => n.symbol === 'calculateTaxes').testReach, true);
    assert.equal(by(doc, (n) => n.symbol === 'calculatePlatformFee').testReach, false);
    assert.equal(by(doc, (n) => n.symbol === 'saveOrder').testReach, null);          // src/lib/orders.ts is not in the report
    assert.deepEqual(validate('flow', doc).errors, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an exit is judged on its own line: the error path can be untested while the flow is tested', () => {
  const plain = extract(null);
  const entry = placeOrder(plain), exit = entry.children.find((c) => c.label === 'Show the error'), ok = entry.children.find((c) => c.label === 'Order placed');
  const { f, dir } = write(report([
    [entry.source.file, entry.source.line + 1, 5],     // something in placeOrder ran
    [entry.source.file, ok.source.line, 5],            // the success exit ran
    [entry.source.file, exit.source.line, 0],          // the error exit never did
  ]));
  try {
    const doc = extract(loadCoverage(f, root)), e = placeOrder(doc);
    assert.equal(e.testReach, true);
    assert.equal(e.children.find((c) => c.label === 'Show the error').testReach, false);
    assert.equal(e.children.find((c) => c.label === 'Order placed').testReach, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the extract command takes --coverage', () => {
  const plain = extract(null), fee = by(plain, (n) => n.symbol === 'calculatePlatformFee');
  const { f, dir } = write(report([[fee.source.file, fee.source.line, 4]]));
  try {
    const out = join(dir, 'out.flow.json');
    const r = spawnSync('node', [fileURLToPath(new URL('../scripts/extract.mjs', import.meta.url)), '--root', root, '--config', join(root, 'flowdelta.config.json'), '--coverage', f, '--out', out], { encoding: 'utf8' });
    assert.equal(r.status, 1);                       // the fixture has one deliberately broken flow, which is an error
    assert.match(r.stderr, /brokenFlow/);
    const doc = JSON.parse(readFileSync(out, 'utf8'));   // the document is still written
    assert.equal(by(doc, (n) => n.symbol === 'calculatePlatformFee').testReach, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an exit is judged on the last statement on its line, or on the branch arms when the line has none', () => {
  const st = (line, col, count) => ({ line, col, count });
  const cov = new Map([['a.ts', {
    statements: [st(5, 4, 9), st(5, 17, 0), st(8, 4, 3), st(8, 20, 3)],          // line 5: `if (bad) return refuse();` the if ran, the return did not
    branches: [{ line: 12, col: 6, count: 0 }, { line: 13, col: 6, count: 2 }],     // two arms of a ternary on their own lines
  }]]);
  assert.equal(reachOf(cov, 'a.ts', 5, 5), true);                                 // as a step: some statement on the line ran
  assert.equal(reachOf(cov, 'a.ts', 5, 5, { exit: true }), false);                // as an exit: the return never ran
  assert.equal(reachOf(cov, 'a.ts', 8, 8, { exit: true }), true);
  assert.equal(reachOf(cov, 'a.ts', 12, 12, { exit: true }), false);
  assert.equal(reachOf(cov, 'a.ts', 13, 13, { exit: true }), true);
  assert.equal(reachOf(cov, 'a.ts', 20, 20, { exit: true }), null);
});

test('loadCoverage reads branch arms too', () => {
  const abs = join(root, 'src/lib/price.ts');
  const { f, dir } = write({ [abs]: { path: abs, statementMap: {}, s: {}, branchMap: { 0: { locations: [{ start: { line: 7, column: 2 } }, { start: { line: 8, column: 2 } }] } }, b: { 0: [4, 0] } } });
  try {
    assert.deepEqual(loadCoverage(f, root).get('src/lib/price.ts').branches, [{ line: 7, col: 2, count: 4 }, { line: 8, col: 2, count: 0 }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
