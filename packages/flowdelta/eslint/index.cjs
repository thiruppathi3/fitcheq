'use strict';
// ESLint rules for code written the flowdelta way. They look only at functions whose doc comment carries a flowdelta tag, so untagged code is never touched
// and no special folder is needed.
//
//   flowdelta/step-size   a "@step" function is longer than the limit, takes too many parameters, or nests too deeply
//   flowdelta/step-name   a "@step" or "@flow" function has a vague name (the patterns come from the config)
//
// Use it from a flat config:
//   const flowdelta = require('<path to this package>/eslint/index.cjs');
//   module.exports = [ ...yourConfig, flowdelta.configs.recommended(require('./flowdelta.config.json').lint) ];
// Everything is a warning unless the config's lint.severity says "error".

const DEFAULTS = { maxFunctionLines: 30, maxParams: 4, maxDepth: 3, bannedNames: [] };

// the doc comment of the statement that declares a function: `function f`, `const f = () =>`, `const f = useCallback(() => ..., [])`, each with or without `export`
function declaration(node) {
  if (node.type === 'FunctionDeclaration') return { stmt: node, name: node.id ? node.id.name : null };
  let up = node.parent;
  if (up && up.type === 'CallExpression' && up.arguments[0] === node && up.callee.type === 'Identifier' && up.callee.name === 'useCallback') up = up.parent;
  if (!up || up.type !== 'VariableDeclarator' || up.id.type !== 'Identifier' || !up.parent || up.parent.type !== 'VariableDeclaration') return null;
  return { stmt: up.parent, name: up.id.name };
}

function tagsOf(node, sourceCode) {
  const d = declaration(node);
  if (!d || !d.name) return null;
  let stmt = d.stmt;
  if (stmt.parent && /^Export/.test(stmt.parent.type)) stmt = stmt.parent;
  const doc = sourceCode.getCommentsBefore(stmt).filter((c) => c.type === 'Block' && c.value.startsWith('*')).pop();
  if (!doc) return null;
  return { name: d.name, step: /@step\b/.test(doc.value), flow: /@flow\b/.test(doc.value) };
}

// lines of code: blank lines and lines holding only a comment do not count
function codeLines(node, sourceCode) {
  const comments = sourceCode.getAllComments();
  const onlyComment = new Set();
  for (const c of comments) {
    for (let l = c.loc.start.line; l <= c.loc.end.line; l++) {
      const text = sourceCode.lines[l - 1];
      const before = l === c.loc.start.line ? text.slice(0, c.loc.start.column) : '';
      const after = l === c.loc.end.line ? text.slice(c.loc.end.column) : '';
      if (!before.trim() && !after.trim()) onlyComment.add(l);
    }
  }
  let n = 0;
  for (let l = node.loc.start.line; l <= node.loc.end.line; l++) if (sourceCode.lines[l - 1].trim() && !onlyComment.has(l)) n++;
  return n;
}

const NESTS = new Set(['IfStatement', 'SwitchStatement', 'TryStatement', 'DoWhileStatement', 'WhileStatement', 'WithStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement']);
// how deeply blocks nest inside a function (an "else if" does not nest; a function inside it is its own business)
function depthOf(node, keys, here = 0) {
  let max = here;
  for (const key of keys[node.type] || []) {
    for (const child of [].concat(node[key] || [])) {
      if (!child || typeof child.type !== 'string') continue;
      if (/Function/.test(child.type)) continue;
      const adds = NESTS.has(child.type) && !(child.type === 'IfStatement' && node.type === 'IfStatement' && node.alternate === child);
      max = Math.max(max, depthOf(child, keys, here + (adds ? 1 : 0)));
    }
  }
  return max;
}

const hooks = (create) => (context) => {
  const visit = (node) => create(context, node);
  return { FunctionDeclaration: visit, FunctionExpression: visit, ArrowFunctionExpression: visit };
};

const stepSize = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A @step function should stay within the size ceilings: lines, parameters and nesting.' },
    schema: [{ type: 'object', additionalProperties: false, properties: { maxFunctionLines: { type: 'integer', minimum: 1 }, maxParams: { type: 'integer', minimum: 1 }, maxDepth: { type: 'integer', minimum: 1 } } }],
    messages: {
      lines: 'Step "{{name}}" is {{n}} lines of code (limit {{max}}). Split out a part that has its own reason to change, or leave it if it reads as one job.',
      params: 'Step "{{name}}" takes {{n}} parameters (limit {{max}}). Pass one object, or ask whether the step does two jobs.',
      depth: 'Step "{{name}}" nests blocks {{n}} deep (limit {{max}}). Use early returns, or move the inner part into its own step.',
    },
  },
  create: hooks((context, node) => {
    const sourceCode = context.sourceCode;
    const tags = tagsOf(node, sourceCode);
    if (!tags || !tags.step) return;
    const o = { ...DEFAULTS, ...(context.options[0] || {}) };
    const name = tags.name;
    const lines = codeLines(node, sourceCode);
    if (lines > o.maxFunctionLines) context.report({ node, messageId: 'lines', data: { name, n: lines, max: o.maxFunctionLines } });
    if (node.params.length > o.maxParams) context.report({ node, messageId: 'params', data: { name, n: node.params.length, max: o.maxParams } });
    const depth = depthOf(node.body, sourceCode.visitorKeys);
    if (depth > o.maxDepth) context.report({ node, messageId: 'depth', data: { name, n: depth, max: o.maxDepth } });
  }),
};

const stepName = {
  meta: {
    type: 'suggestion',
    docs: { description: 'The name of a @step or @flow function is what the map shows, so it must say what the code does.' },
    schema: [{ type: 'object', additionalProperties: false, properties: { bannedNames: { type: 'array', items: { type: 'string' } } } }],
    messages: { vague: '"{{name}}" is too vague for a name on the map (it matches {{pattern}}). Use a verb and a noun that say what it does, such as checkPaymentForm.' },
  },
  create: hooks((context, node) => {
    const tags = tagsOf(node, context.sourceCode);
    if (!tags || !(tags.step || tags.flow)) return;
    const banned = ((context.options[0] || {}).bannedNames || DEFAULTS.bannedNames).map((p) => new RegExp(p));
    const hit = banned.find((re) => re.test(tags.name));
    if (hit) context.report({ node, messageId: 'vague', data: { name: tags.name, pattern: String(hit) } });
  }),
};

const plugin = {
  meta: { name: 'flowdelta' },
  rules: { 'step-size': stepSize, 'step-name': stepName },
  // a flat-config entry built from the "lint" section of flowdelta.config.json; `files` limits where it applies (default: all JavaScript and TypeScript)
  configs: {
    recommended(lint = {}, { files = ['**/*.{js,jsx,mjs,cjs,ts,tsx}'] } = {}) {
      const level = lint.severity === 'error' ? 'error' : 'warn';
      return {
        name: 'flowdelta/recommended',
        files: lint.paths && lint.paths.length ? lint.paths : files,
        plugins: { flowdelta: plugin },
        rules: {
          'flowdelta/step-size': [level, { maxFunctionLines: lint.maxFunctionLines ?? DEFAULTS.maxFunctionLines, maxParams: lint.maxParams ?? DEFAULTS.maxParams, maxDepth: lint.maxDepth ?? DEFAULTS.maxDepth }],
          'flowdelta/step-name': [level, { bannedNames: lint.bannedNames ?? DEFAULTS.bannedNames }],
        },
      };
    },
  },
};

module.exports = plugin;
