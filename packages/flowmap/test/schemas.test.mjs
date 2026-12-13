import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validate } from '../scripts/validate.mjs';

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const clone = (x) => structuredClone(x);

test('sample flow.json is valid', () => {
  const r = validate('flow', fixture('flow.sample.json'));
  assert.deepEqual(r.errors, []);
});
test('sample diff.json is valid', () => {
  const r = validate('diff', fixture('diff.sample.json'));
  assert.deepEqual(r.errors, []);
});
test('sample config is valid', () => {
  const r = validate('config', fixture('config.sample.json'));
  assert.deepEqual(r.errors, []);
});

test('flow: a flow without a trigger is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  delete f.flows[0].trigger;
  assert.equal(validate('flow', f).valid, false);
});
test('flow: a portal without linksTo is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  delete f.flows[0].root.children[3].linksTo;
  assert.equal(validate('flow', f).valid, false);
});
test('flow: an outcome without ok/error is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  delete f.flows[0].root.children[4].outcome;
  assert.equal(validate('flow', f).valid, false);
});
test('flow: an unknown node kind is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  f.flows[0].root.children[0].kind = 'helper';
  assert.equal(validate('flow', f).valid, false);
});
test('flow: a malformed hash is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  f.flows[0].root.hash = 'XYZ';
  assert.equal(validate('flow', f).valid, false);
});
test('flow: extra properties are rejected (the contract is closed)', () => {
  const f = clone(fixture('flow.sample.json'));
  f.flows[0].surprise = true;
  assert.equal(validate('flow', f).valid, false);
});
test('flow: schemaVersion 2 is rejected', () => {
  const f = clone(fixture('flow.sample.json'));
  f.schemaVersion = 2;
  assert.equal(validate('flow', f).valid, false);
});

test('diff: an unknown change type is rejected', () => {
  const d = clone(fixture('diff.sample.json'));
  d.flows[0].deviations[0].change = 'renamed';
  assert.equal(validate('diff', d).valid, false);
});
test('diff: a deviation needs both before and after keys (null allowed)', () => {
  const d = clone(fixture('diff.sample.json'));
  delete d.flows[0].deviations[0].before;
  assert.equal(validate('diff', d).valid, false);
});
test('diff: an empty path is rejected', () => {
  const d = clone(fixture('diff.sample.json'));
  d.flows[0].deviations[0].path = [];
  assert.equal(validate('diff', d).valid, false);
});

test('config: needs at least one actor and one source glob', () => {
  const c = clone(fixture('config.sample.json'));
  c.actors = [];
  assert.equal(validate('config', c).valid, false);
  const c2 = clone(fixture('config.sample.json'));
  c2.sources.include = [];
  assert.equal(validate('config', c2).valid, false);
});
test('config: lint severity must be warn or error', () => {
  const c = clone(fixture('config.sample.json'));
  c.lint.severity = 'fatal';
  assert.equal(validate('config', c).valid, false);
});
