import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractTypeScript } from '../src/extract/typescript.mjs';

const root = fileURLToPath(new URL('../fixtures/ts-sample/', import.meta.url));
const config = JSON.parse(readFileSync(join(root, 'flowdelta.config.json'), 'utf8'));
const script = (name) => fileURLToPath(new URL(`../scripts/${name}.mjs`, import.meta.url));
const run = (name, ...args) => spawnSync('node', [script(name), ...args], { encoding: 'utf8' });
let dir, map;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'flowdelta-drift-'));
  map = join(dir, 'open-app.flow.json');
  const doc = extractTypeScript({ root, config }).doc;
  writeFileSync(map, JSON.stringify({ ...doc, flows: doc.flows.filter((f) => f.id.startsWith('checkout/openApp')) }, null, 2) + '\n');
  const sync = run('sync', '--dir', dir, '--root', root);
  assert.equal(sync.status, 0, sync.stderr);
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('a map that matches what the extractor reads is up to date', () => {
  const r = run('check', '--dir', dir, '--root', root);
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test('a change the line hashes cannot see (a label edited in a doc comment) is reported as drift, with the fix', () => {
  const original = readFileSync(map, 'utf8');
  try {
    writeFileSync(map, original.replace('Refresh the prices', 'Refresh all the prices'));
    const r = run('check', '--dir', dir, '--root', root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /drift .*checkout\/openApp\.shopper.* differs from what the extractor reads/);
    assert.match(r.stderr, /fix: npm run flowdelta:extract -- --write-map .*open-app\.flow\.json --only checkout\/openApp/);
  } finally { writeFileSync(map, original); }
});

test('test reach and the generator version are not drift', () => {
  const original = readFileSync(map, 'utf8');
  try {
    const doc = JSON.parse(original);
    doc.generator.version = '9.9.9';
    (function w(n) { n.testReach = true; n.children.forEach(w); })(doc.flows[0].root);
    writeFileSync(map, JSON.stringify(doc, null, 2) + '\n');
    assert.doesNotMatch(run("check", "--dir", dir, "--root", root).stderr, /^ {2}drift /m);   // (the page would be out of date, since it shows test flags; that is a separate check)
  } finally { writeFileSync(map, original); }
});

test('a flow the code no longer has is reported', () => {
  const original = readFileSync(map, 'utf8');
  try {
    writeFileSync(map, original.split('checkout/openApp.admin').join('checkout/vanished.admin'));
    const r = run('check', '--dir', dir, '--root', root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /the code no longer has this flow/);
  } finally { writeFileSync(map, original); }
});

test('--write-map writes the chosen flows, and will not replace a hand-written map without --force', () => {
  const out = join(dir, 'written.flow.json');
  const common = ['--root', root, '--config', join(root, 'flowdelta.config.json'), '--out', join(dir, 'scratch.flow.json'), '--write-map', out, '--only', 'checkout/openApp'];
  run('extract', ...common);                                  // exit 1: the fixture has a deliberately broken flow; the map is still written
  const written = JSON.parse(readFileSync(out, 'utf8'));
  assert.deepEqual(written.flows.map((f) => f.id), ['checkout/openApp.shopper', 'checkout/openApp.admin']);
  const hand = join(dir, 'hand.flow.json');
  writeFileSync(hand, JSON.stringify({ schemaVersion: 1, generator: { name: 'hand-mapped', version: '0' }, flows: [] }));
  const refused = run('extract', ...common.slice(0, -4), '--write-map', hand, '--only', 'checkout/openApp');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /written by hand/);
  assert.equal(JSON.parse(readFileSync(hand, 'utf8')).generator.name, 'hand-mapped');
  run('extract', ...common.slice(0, -4), '--write-map', hand, '--only', 'checkout/openApp', '--force');
  assert.equal(JSON.parse(readFileSync(hand, 'utf8')).generator.name, 'flowdelta-typescript');
});
