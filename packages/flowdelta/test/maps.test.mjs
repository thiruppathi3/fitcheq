import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hashLines } from '../src/hash.mjs';
import { checkMaps, syncMaps, mapPageName, overviewDoc, renderOverview } from '../src/maps.mjs';
import { validate } from '../scripts/validate.mjs';

const CODE = 'export function price() {\n  return 1;\n}\nexport function fee() {\n  return 2;\n}\n';

function project() {
  const root = mkdtempSync(join(tmpdir(), 'flowdelta-maps-'));
  mkdirSync(join(root, 'src')); mkdirSync(join(root, 'maps'));
  writeFileSync(join(root, 'src/a.ts'), CODE);
  const node = (id, line, endLine, children = []) => ({ id, kind: 'step', label: id, source: { file: 'src/a.ts', line, endLine }, hash: hashLines(CODE, line, endLine), children });
  const doc = { schemaVersion: 1, project: 'Sample', flows: [{ id: 'f', label: 'F', feature: 'X', actor: 'User', trigger: { type: 'tap', text: 'go' }, root: { ...node('price', 1, 3, [node('fee', 4, 6)]), kind: 'entry' } }] };
  assert.deepEqual(validate('flow', doc).errors, []);
  writeFileSync(join(root, 'maps/x.flow.json'), JSON.stringify(doc, null, 2) + '\n');
  return { root, dir: join(root, 'maps'), flowFile: join(root, 'maps/x.flow.json') };
}

test('hash ignores whitespace but not code', () => {
  assert.equal(hashLines('a  b\n', 1), hashLines('ab\n', 1));
  assert.notEqual(hashLines('ab\n', 1), hashLines('ac\n', 1));
});

test('a map without its page is reported, and sync creates the page', () => {
  const p = project();
  assert.equal(checkMaps(p.dir, p.root).results[0].pageStatus, 'missing');
  syncMaps(p.dir, p.root);
  assert.equal(checkMaps(p.dir, p.root).ok, true);
});

test('changing the code behind one step makes just that step stale', () => {
  const p = project(); syncMaps(p.dir, p.root);
  writeFileSync(join(p.root, 'src/a.ts'), CODE.replace('return 2;', 'return 3;'));
  const r = checkMaps(p.dir, p.root);
  assert.equal(r.ok, false);
  assert.deepEqual(r.results[0].stale.map((s) => s.nodeId), ['fee']);
});

test('code that only moved is stale too (the recorded lines no longer match)', () => {
  const p = project(); syncMaps(p.dir, p.root);
  writeFileSync(join(p.root, 'src/a.ts'), '// new header\n' + CODE);
  assert.ok(checkMaps(p.dir, p.root).results[0].stale.length >= 1);
});

test('a missing file and lines past the end are reported', () => {
  const p = project(); syncMaps(p.dir, p.root);
  writeFileSync(join(p.root, 'src/a.ts'), 'x\n');
  assert.match(checkMaps(p.dir, p.root).results[0].stale[0].reason, /past the end/);
});

test('sync --accept-hashes records the new hashes and refreshes the page; check then passes', () => {
  const p = project(); syncMaps(p.dir, p.root);
  writeFileSync(join(p.root, 'src/a.ts'), CODE.replace('return 2;', 'return 3;'));
  const changed = syncMaps(p.dir, p.root, { acceptHashes: true });
  assert.ok(changed.some((f) => f.endsWith('x.flow.json')) && changed.some((f) => f.endsWith('x.map.html')));
  assert.equal(checkMaps(p.dir, p.root).ok, true);
  assert.ok(readFileSync(mapPageName(p.flowFile), 'utf8').includes('return 3;'));
});

test('a hand-edited page is detected as out of date', () => {
  const p = project(); syncMaps(p.dir, p.root);
  writeFileSync(mapPageName(p.flowFile), '<html>tampered</html>');
  assert.equal(checkMaps(p.dir, p.root).results[0].pageStatus, 'out of date');
});

test('rendering is deterministic (same input, same bytes)', () => {
  const p = project(); syncMaps(p.dir, p.root);
  const a = readFileSync(mapPageName(p.flowFile), 'utf8'); syncMaps(p.dir, p.root);
  assert.equal(readFileSync(mapPageName(p.flowFile), 'utf8'), a);
});

test('an empty folder has nothing to check and passes', () => {
  const root = mkdtempSync(join(tmpdir(), 'flowdelta-empty-'));
  assert.equal(checkMaps(join(root, 'none'), root).ok, true);
});

// ---- the whole-application page ----
const withOverview = (p) => ({ layout: 'flat', overviewPage: 'app-flow.html', actors: ['User'], features: ['X'], _p: p });
const secondMap = (p, id = 'g') => {
  const doc = JSON.parse(readFileSync(p.flowFile, 'utf8')); doc.flows[0].id = id; doc.flows[0].label = 'G'; doc.flows[0].feature = 'Y';
  writeFileSync(join(p.dir, id + '.flow.json'), JSON.stringify(doc, null, 2) + '\n');
};

test('the overview joins every flow of every map, and refuses a flow id used twice', () => {
  const p = project(); secondMap(p);
  assert.deepEqual(overviewDoc(p.dir).flows.map((f) => f.id).sort(), ['f', 'g']);
  secondMap(p, 'f');
  assert.throws(() => overviewDoc(p.dir), /flow id "f" is in both/);
});

test('the overview page is only expected when the config names one, and sync writes it', () => {
  const p = project(); syncMaps(p.dir, p.root);
  assert.equal(checkMaps(p.dir, p.root).overview, null);
  const config = withOverview(p);
  assert.equal(checkMaps(p.dir, p.root, config).overview.status, 'missing');
  assert.equal(checkMaps(p.dir, p.root, config).ok, false);
  const changed = syncMaps(p.dir, p.root, { config });
  assert.ok(changed.some((f) => f.endsWith('app-flow.html')));
  assert.equal(checkMaps(p.dir, p.root, config).overview.status, 'ok');
  assert.equal(checkMaps(p.dir, p.root, config).ok, true);
});

test('the overview page falls out of date when a map changes, and a duplicate id is reported', () => {
  const p = project(), config = withOverview(p); syncMaps(p.dir, p.root, { config });
  secondMap(p);
  assert.equal(checkMaps(p.dir, p.root, config).overview.status, 'out of date');
  secondMap(p, 'f');
  const o = checkMaps(p.dir, p.root, config).overview;
  assert.equal(o.status, 'error'); assert.match(o.error, /flow id "f"/);
});

test('the overview page carries the display order and a client script that parses', () => {
  const p = project(); secondMap(p);
  const html = renderOverview(overviewDoc(p.dir), p.root, { actors: ['User'], features: ['Y', 'X'] });
  const data = JSON.parse(html.match(/<script id="flowdelta-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(data.overview, { actors: ['User'], features: ['Y', 'X'] });
  assert.equal(data.head.flows.length, 2);
  assert.doesNotThrow(() => new Function(html.match(/<script>([\s\S]*)<\/script>\s*<\/body>/)[1]));
});

test('maps may sit in sub-folders: they are found, checked, their pages are written beside them, and the overview includes them', () => {
  const p = project(); mkdirSync(join(p.dir, 'group'));
  renameSync(p.flowFile, join(p.dir, 'group/x.flow.json'));
  assert.equal(checkMaps(p.dir, p.root).files.length, 1);
  syncMaps(p.dir, p.root);
  assert.ok(existsSync(join(p.dir, 'group/x.map.html')));
  assert.equal(checkMaps(p.dir, p.root).ok, true);
  assert.deepEqual(overviewDoc(p.dir).flows.map((f) => f.id), ['f']);
});
