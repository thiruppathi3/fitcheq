#!/usr/bin/env node
// Usage: node validate.mjs <flow|diff|config> <file.json>
// Validates a file against one of the flowdelta v1 schemas. Exit code 1 on any problem.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';

const SCHEMAS = { flow: 'flow.schema.json', diff: 'diff.schema.json', config: 'config.schema.json' };
const here = dirname(fileURLToPath(import.meta.url));

export function loadSchema(kind) {
  if (!SCHEMAS[kind]) throw new Error(`Unknown kind "${kind}". Use one of: ${Object.keys(SCHEMAS).join(', ')}`);
  return JSON.parse(readFileSync(join(here, '..', 'schemas', SCHEMAS[kind]), 'utf8'));
}

export function validate(kind, data) {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const check = ajv.compile(loadSchema(kind));
  const valid = check(data);
  return { valid, errors: (check.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}`) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [kind, file] = process.argv.slice(2);
  if (!kind || !file) { console.error('Usage: validate.mjs <flow|diff|config> <file.json>'); process.exit(2); }
  const { valid, errors } = validate(kind, JSON.parse(readFileSync(file, 'utf8')));
  if (valid) console.log(`${file}: valid ${kind} v1`);
  else { console.error(`${file}: invalid ${kind}\n  ` + errors.join('\n  ')); process.exit(1); }
}
