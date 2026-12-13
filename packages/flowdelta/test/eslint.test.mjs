import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Linter, RuleTester } from 'eslint';

const plugin = createRequire(import.meta.url)('../eslint/index.cjs');
RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } });
let seq = 0;
const body = (n) => Array.from({ length: n }, () => `  const v${seq++} = 0;`).join('\n');
const step = (code, tag = '@step Do it  @layer business') => `/** ${tag} */\n${code}`;

tester.run('flowdelta/step-size', plugin.rules['step-size'], {
  valid: [
    { name: 'a short step', code: step('export function checkForm(a, b) { return a + b; }') },
    { name: 'exactly at the line limit (the signature and braces count)', code: step(`function checkForm() {\n${body(28)}\n}`), options: [{ maxFunctionLines: 30 }] },
    { name: 'blank lines and comment lines do not count', code: step(`function checkForm() {\n${body(4)}\n\n  // a note\n  /* another\n     note */\n${body(2)}\n}`), options: [{ maxFunctionLines: 9 }] },
    { name: 'an untagged long function is left alone', code: `function long() {\n${body(60)}\n}` },
    { name: 'a flow entry (a whole component) is not held to the step size', code: `/** @flow Add it  @feature F  @actor A  @trigger tap "x" */\nexport function Sheet() {\n${body(60)}\n}` },
    { name: 'a plain comment (not a doc comment) does not make a step', code: `/* @step looks like a tag */\nfunction long() {\n${body(60)}\n}` },
    { name: 'else-if chains do not count as nesting', code: step('function pick(x) { if (x === 1) { return 1; } else if (x === 2) { return 2; } else if (x === 3) { return 3; } else if (x === 4) { return 4; } return 0; }'), options: [{ maxDepth: 1 }] },
    { name: 'a function inside a step is its own business', code: step('function outer() { const f = () => { if (1) { if (2) { if (3) { if (4) { return 1; } } } } }; return f; }'), options: [{ maxDepth: 1 }] },
  ],
  invalid: [
    { name: 'too many lines', code: step(`export function checkForm() {\n${body(40)}\n}`), options: [{ maxFunctionLines: 30 }], errors: [{ messageId: 'lines', data: { name: 'checkForm', n: 42, max: 30 } }] },
    { name: 'too many parameters', code: step('function f(a, b, c, d, e) { return a; }'), options: [{ maxParams: 4 }], errors: [{ messageId: 'params' }] },
    { name: 'nested too deeply', code: step('function f(x) { if (x) { for (const y of x) { while (y) { if (y.z) { return 1; } } } } return 0; }'), options: [{ maxDepth: 3 }], errors: [{ messageId: 'depth', data: { name: 'f', n: 4, max: 3 } }] },
    { name: 'an arrow function step', code: step('export const checkForm = (a, b, c) => a + b + c;'), options: [{ maxParams: 2 }], errors: [{ messageId: 'params' }] },
    { name: 'a useCallback step', code: step('const save = useCallback((a, b, c) => a, []);'), options: [{ maxParams: 2 }], errors: [{ messageId: 'params' }] },
    { name: 'all three at once are all reported', code: step(`function f(a, b, c, d, e, x) {\n${body(5)}\n  if (x) { if (x) { if (x) { if (x) { return 1; } } } }\n}`), options: [{ maxFunctionLines: 5, maxParams: 4, maxDepth: 3 }], errors: [{ messageId: 'lines' }, { messageId: 'params' }, { messageId: 'depth' }] },
    { name: 'the defaults are 30 lines, 4 parameters, depth 3', code: step('function f(a, b, c, d, e) { return a; }'), errors: [{ messageId: 'params', data: { name: 'f', n: 5, max: 4 } }] },
  ],
});

tester.run('flowdelta/step-name', plugin.rules['step-name'], {
  valid: [
    { name: 'a verb and a noun', code: step('function checkPaymentForm() {}'), options: [{ bannedNames: ['^handle[A-Z]?', '^process[A-Z]?'] }] },
    { name: 'a vague name on an untagged function is not our business', code: 'function handleClick() {}', options: [{ bannedNames: ['^handle[A-Z]?'] }] },
    { name: 'no patterns, nothing banned', code: step('function handleClick() {}') },
  ],
  invalid: [
    { name: 'a step called handle…', code: step('function handleSave() {}'), options: [{ bannedNames: ['^handle[A-Z]?'] }], errors: [{ messageId: 'vague', data: { name: 'handleSave', pattern: '/^handle[A-Z]?/' } }] },
    { name: 'a flow entry called process…', code: `/** @flow X  @feature F  @actor A  @trigger tap "x" */\nexport const processOrder = () => 1;`, options: [{ bannedNames: ['^process[A-Z]?'] }], errors: [{ messageId: 'vague' }] },
    { name: 'a bare data', code: step('export function data() {}'), options: [{ bannedNames: ['^data$'] }], errors: [{ messageId: 'vague' }] },
  ],
});

describe('the recommended config', () => {
  const lint = { severity: 'warn', maxFunctionLines: 3, maxParams: 1, maxDepth: 1, bannedNames: ['^handle'] };
  const run = (config, code) => new Linter().verify(code, [{ languageOptions: { ecmaVersion: 2022, sourceType: 'module' } }, config]);
  const code = step('function handleIt(a, b) {\n  const x = 1;\n  const y = 2;\n  return x + y;\n}');

  it('turns the config values into warnings', () => {
    const out = run(plugin.configs.recommended(lint), code);
    assert.deepEqual(out.map((m) => [m.ruleId, m.severity]).sort(), [['flowdelta/step-name', 1], ['flowdelta/step-size', 1], ['flowdelta/step-size', 1]]);
  });
  it('severity "error" makes them errors', () => {
    assert.ok(run(plugin.configs.recommended({ ...lint, severity: 'error' }), code).every((m) => m.severity === 2));
  });
  it('uses the default limits when the config leaves them out', () => {
    assert.deepEqual(run(plugin.configs.recommended({}), code), []);
  });
});
