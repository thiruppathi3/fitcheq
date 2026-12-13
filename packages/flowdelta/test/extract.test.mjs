import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validate } from '../scripts/validate.mjs';
import { parseComment, parseOutcome, parseTrigger, slug } from '../src/extract/tags.mjs';
import { extractTypeScript } from '../src/extract/typescript.mjs';
import { hashLines } from '../src/hash.mjs';
import { staleNodes, renderMap } from '../src/maps.mjs';
import { diffFlows } from '../src/diff.mjs';

const root = fileURLToPath(new URL('../fixtures/ts-sample/', import.meta.url));
const config = JSON.parse(readFileSync(root + 'flowdelta.config.json', 'utf8'));
const run = () => extractTypeScript({ root, config });
const flow = (doc, id) => doc.flows.find((f) => f.id === id);
const walk = (n, out = []) => { out.push(n); n.children.forEach((c) => walk(c, out)); return out; };
const names = (n) => n.children.map((c) => c.symbol ?? c.label);

test('tags: several tags on one line, and the description after them', () => {
  const r = parseComment('/** @step Platform fee  @layer business   A tiered percentage, capped. */');
  assert.deepEqual(r.tags, { step: 'Platform fee', layer: 'business' });
  assert.equal(r.description, 'A tiered percentage, capped.');
});
test('tags: a multi-line comment, other doc tags are left alone', () => {
  const r = parseComment('/**\n * @flow Place an order  @feature Checkout  @actor Shopper  @trigger tap "Place order"  @touches Cart, Order\n * The shopper pays.\n * @param x ignored\n */');
  assert.equal(r.tags.flow, 'Place an order');
  assert.equal(r.tags.touches, 'Cart, Order');
  assert.equal(r.description, 'The shopper pays.');
  assert.equal('param' in r.tags, false);
});
test('tags: a single space also ends a value when the next word is a known tag', () => {
  assert.deepEqual(parseComment('// @outcome ok Done @when it works').tags, { outcome: 'ok Done', when: 'it works' });
});
test('tags: a line comment, trigger, outcome and slug', () => {
  assert.deepEqual(parseComment('// @outcome error Show it  @when it failed').tags, { outcome: 'error Show it', when: 'it failed' });
  assert.deepEqual(parseTrigger('tap "Sign in"'), { type: 'tap', text: 'Sign in' });
  assert.deepEqual(parseOutcome('error Show it'), { outcome: 'error', label: 'Show it' });
  assert.equal(parseOutcome('maybe x'), null);
  assert.equal(slug('Fees & payments'), 'fees-payments');
});

test('the extracted document is a valid flow.json', () => {
  const { doc } = run();
  assert.deepEqual(validate('flow', doc).errors, []);
});

test('the steps come out in the order the code calls them, across files and through the path alias', () => {
  const f = flow(run().doc, 'checkout/placeOrder');
  assert.equal(f.root.kind, 'entry');
  assert.equal(f.root.label, 'Tap “Place order”');
  assert.deepEqual(names(f.root), ['Say the cart is empty', 'calculateItemsSubtotal', 'calculateTaxes', 'calculatePlatformFee', 'applyDiscounts', 'saveOrder', 'Show the error', 'Order placed', 'Continue: Show a receipt']);
  assert.equal(f.actor, 'Shopper'); assert.deepEqual(f.touches, ['Cart', 'Order']); assert.deepEqual(f.trigger, { type: 'tap', text: 'Place order' });
});

test('exits, edge labels, layers, descriptions and an arrow-function step', () => {
  const f = flow(run().doc, 'checkout/placeOrder');
  const [empty] = f.root.children;
  assert.deepEqual([empty.kind, empty.outcome, empty.edgeLabel], ['outcome', 'error', 'cart is empty']);
  const fee = f.root.children.find((c) => c.symbol === 'calculatePlatformFee');
  assert.deepEqual([fee.kind, fee.layer, fee.description], ['step', 'business', 'A tiered percentage of the subtotal, capped.']);
  assert.equal(f.root.children.find((c) => c.label === 'Order placed').outcome, 'ok');
});

test('a portal points at the flow it names', () => {
  const doc = run().doc;
  const portal = flow(doc, 'checkout/placeOrder').root.children.find((c) => c.kind === 'portal');
  assert.equal(portal.linksTo, 'checkout/showReceipt');
  assert.ok(flow(doc, portal.linksTo));
});

test('a call to an untagged function with the same name as a tagged step is not taken for it', () => {
  assert.deepEqual(names(flow(run().doc, 'checkout/printReport').root), ['The report is printed']);
});

test('source lines and hashes follow the v1 rule, so check finds nothing stale', () => {
  const { doc } = run();
  assert.deepEqual(staleNodes(doc, root), []);
  const step = walk(flow(doc, 'checkout/placeOrder').root).find((n) => n.symbol === 'saveOrder');
  const text = readFileSync(root + step.source.file, 'utf8');
  assert.equal(step.hash, hashLines(text, step.source.line, step.source.endLine));
  assert.equal(step.source.file, 'src/lib/orders.ts');
});

test('problems: missing parts, names outside the config, and steps no flow reaches', () => {
  const msgs = run().problems.map((p) => `${p.severity} ${p.file}: ${p.message}`);
  assert.ok(msgs.some((m) => m.startsWith('error src/broken.ts') && m.includes('missing @actor, @trigger')));
  assert.ok(msgs.some((m) => m.includes('feature "Billing" is not in flowdelta.config.json')));
  assert.ok(msgs.some((m) => m.includes('actor "Visitor" is not in flowdelta.config.json')));
  assert.ok(msgs.some((m) => m.includes('step "rememberQuote" is not reached from any flow')));
  assert.equal(msgs.filter((m) => m.includes('not reached')).length, 1);   // the flow that failed is not also reported as unreached
});

test('a flow missing its required tags is left out of the document, so the document stays valid', () => {
  assert.equal(run().doc.flows.some((f) => f.label === 'Missing parts'), false);
});

test('the same code gives the same document (no clocks, no ordering luck)', () => {
  assert.deepEqual(run().doc, run().doc);
});

test('the extracted flow renders, and diffing it with itself shows no change', () => {
  const { doc } = run();
  assert.ok(renderMap(doc, root).includes('<html'));
  const f = flow(doc, 'checkout/placeOrder');
  const { diff } = diffFlows({ schemaVersion: 1, flows: [f] }, { schemaVersion: 1, flows: [f] }, { baseRef: 'a', headRef: 'b' });
  const total = walk(f.root).length;
  assert.deepEqual(diff.summary, { added: 0, removed: 0, changed: 0, moved: 0, unchanged: total });
});

test('a comment on its own line before a closing brace applies to the line above it', () => {
  const f = flow(run().doc, 'checkout/saveDraft');
  const ok = f.root.children.find((c) => c.label === 'The draft is saved');
  assert.equal(readFileSync(root + ok.source.file, 'utf8').split('\n')[ok.source.line - 1].trim(), "show('Saved');");
  assert.deepEqual(names(f.root), ['The draft is saved', 'Say it was not saved']);
});

test('@actor with several actors gives one flow each; "@for" keeps a step to its own actor', () => {
  const doc = run().doc;
  const shopper = flow(doc, 'checkout/openApp.shopper'), admin = flow(doc, 'checkout/openApp.admin');
  assert.deepEqual([shopper.label, shopper.actor, admin.label, admin.actor], ['Open the app (shopper)', 'Shopper', 'Open the app (admin)', 'Admin']);
  const labels = (f) => f.root.children.map((c) => c.label);
  assert.deepEqual(labels(shopper), ['Check the shelves', 'Refresh the prices', 'Load the front page', 'The shop front opens']);
  assert.deepEqual(labels(admin), ['Check the shelves', 'Refresh the prices', 'Load the admin page', 'The admin desk opens']);
  assert.deepEqual([shopper.root.children[2].source.file, admin.root.children[2].source.file], ['src/lib/a.ts', 'src/lib/b.ts']);
  assert.equal(doc.flows.some((f) => f.id === 'checkout/openApp'), false);
});

test('a call through an import alias, and a useCallback step, are found', () => {
  const entry = flow(run().doc, 'checkout/openApp.shopper').root;
  assert.equal(entry.children[0].label, 'Check the shelves');                      // inStock() is checkStock
  const prices = entry.children[1];
  assert.deepEqual([prices.symbol, prices.layer, prices.kind], ['refreshPrices', 'business', 'step']);
});

test('@calls with folder/file#name picks between functions with the same name; a bare name that matches two is reported', () => {
  const { problems } = run();
  assert.ok(problems.some((p) => p.message.includes('@calls load matches 2 functions')));
  assert.equal(problems.filter((p) => p.message.includes('not reached')).length, 1);   // both load steps are reached through their paths
});

test('stacked own-line comments both apply to the next line of code', () => {
  const entry = flow(run().doc, 'checkout/openApp.admin').root;
  const exit = entry.children.at(-1);
  assert.equal(readFileSync(root + exit.source.file, 'utf8').split('\n')[exit.source.line - 1].trim(), "go('home');");
});

test('a portal can name a hand-mapped flow committed in the maps folder', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'flowdelta-links-'));
  try {
    mkdirSync(join(dir, 'src')); mkdirSync(join(dir, 'maps'));
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler' }, include: ['src'] }));
    writeFileSync(join(dir, 'src/a.ts'), [
      '/** @flow Place it  @feature Checkout  @actor Shopper  @trigger tap "Go" */',
      'export function placeIt() {',
      '  return send();   // @outcome ok Done',
      '}',
      '/** @step Send it to the server  @layer api */',
      'export function send() {',
      '  return 1;   // @links Server side',
      '}',
      '',
    ].join('\n'));
    const cfg = { schemaVersion: 1, project: 'T', sources: { include: ['src/**/*.ts'], exclude: [] }, tsconfig: 'tsconfig.json', actors: ['Shopper'], layers: ['api'], entities: [], features: ['Checkout'], outDir: 'maps' };
    const hand = { id: 'server/handle', label: 'Server side', feature: 'Checkout', actor: 'System', trigger: { type: 'action', text: 'x' }, root: { id: 'r', kind: 'entry', label: 'x', children: [] } };
    writeFileSync(join(dir, 'maps/server.flow.json'), JSON.stringify({ schemaVersion: 1, generator: { name: 'hand-mapped', version: '0.0.0' }, project: 'T', flows: [hand] }));
    // an extracted map in the same folder must not be used as a target
    writeFileSync(join(dir, 'maps/other.flow.json'), JSON.stringify({ schemaVersion: 1, generator: { name: 'flowdelta-typescript', version: '0' }, project: 'T', flows: [{ ...hand, id: 'x/y', label: 'Extracted one' }] }));
    const { doc, problems } = extractTypeScript({ root: dir, config: cfg });
    const portal = walk(flow(doc, 'checkout/placeIt').root).find((n) => n.kind === 'portal');
    assert.equal(portal.linksTo, 'server/handle');
    assert.deepEqual(problems.filter((p) => /@links/.test(p.message)), []);
    writeFileSync(join(dir, 'src/a.ts'), readFileSync(join(dir, 'src/a.ts'), 'utf8').replace('Server side', 'Extracted one'));
    const again = extractTypeScript({ root: dir, config: cfg });
    assert.ok(again.problems.some((p) => /@links Extracted one/.test(p.message)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
