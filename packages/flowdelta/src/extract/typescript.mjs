// The TypeScript adapter: reads @flow and @step tags with ts-morph and writes a flow.json (v1).
//
//   - A function whose doc comment has @flow is the entry of a flow; a function with @step is a step.
//   - A node's children are the tagged steps it calls, in the order they appear in its body (calls inside nested functions count).
//   - Comments inside a body can add what a call can't show. Put them on one `//` line, after the code or on the line above it:
//       // @outcome error Show what is wrong  @when something is wrong      an exit of the flow
//       (a comment on its own line applies to the next line of code, or to the line above when the next line only closes a block)
//       // @calls refreshLists                                              a step reached by wiring the code can't show
//       // @links Open home screen                                          continue in another flow (a portal)
// Not read in v1: calls written as `obj.method()`.
// testReach is null unless a coverage report is passed (see coverage.mjs).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Node, Project, SyntaxKind } from 'ts-morph';
import { hashLines } from '../hash.mjs';
import { reachOf } from './coverage.mjs';
import { parseComment, parseOutcome, parseTrigger, slug, splitList } from './tags.mjs';

const VERBS = { tap: 'Tap', route: 'Open', action: 'Run', schedule: 'At', link: 'Open link', command: 'Run', db: 'Database' };
const pkgVersion = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const posix = (p) => p.split('\\').join('/');

function openProject(root, config) {
  const include = config.sources?.include ?? ['**/*.ts', '**/*.tsx'];
  const exclude = config.sources?.exclude ?? ['**/node_modules/**'];
  const project = config.tsconfig
    ? new Project({ tsConfigFilePath: join(root, config.tsconfig), skipAddingFilesFromTsConfig: true })
    : new Project({ compilerOptions: { allowJs: true, jsx: 4 }, skipFileDependencyResolution: true });
  project.addSourceFilesAtPaths([...include.map((g) => join(root, g)), ...exclude.map((g) => '!' + join(root, g))]);
  return project;
}

// the function-like node that holds the code, and the node whose doc comment and lines stand for it
function declarationOf(node) {
  if (Node.isFunctionDeclaration(node)) return { name: node.getName(), body: node, outer: node };
  if (Node.isVariableStatement(node)) {
    const fnOf = (i) => {
      if (i && (Node.isArrowFunction(i) || Node.isFunctionExpression(i))) return i;
      // React's useCallback(fn, deps): the function is the first argument
      if (i && Node.isCallExpression(i) && i.getExpression().getText() === 'useCallback') { const first = i.getArguments()[0]; if (first && (Node.isArrowFunction(first) || Node.isFunctionExpression(first))) return first; }
      return null;
    };
    const d = node.getDeclarations().find((x) => fnOf(x.getInitializer()));
    if (d) return { name: d.getName(), body: fnOf(d.getInitializer()), outer: node, variable: d };
  }
  return null;
}

function findDeclarations(project, root) {
  const found = [];
  for (const sf of project.getSourceFiles()) {
    const file = posix(relative(root, sf.getFilePath()));
    const text = sf.getFullText();
    sf.forEachDescendant((node) => {
      if (!Node.isFunctionDeclaration(node) && !Node.isVariableStatement(node)) return;
      const d = declarationOf(node);
      const docs = node.getJsDocs?.() ?? [];
      if (!d || !d.name || !docs.length) return;
      const { tags, description } = parseComment(docs[docs.length - 1].getText());
      if (!('flow' in tags) && !('step' in tags)) return;
      const line = node.getStartLineNumber(), endLine = node.getEndLineNumber();
      found.push({ ...d, sf, file, text, tags, description, isFlow: 'flow' in tags, line, endLine, key: file + '#' + d.name });
    });
  }
  return found;
}

export function extractTypeScript({ root = '.', config, coverage = null }) {
  const problems = [];
  const warn = (severity, file, line, message) => problems.push({ severity, file, line, message });
  const project = openProject(root, config);
  const decls = findDeclarations(project, root);
  const byName = new Map();
  for (const d of decls) byName.set(d.name, [...(byName.get(d.name) ?? []), d]);

  const lint = config.lint ?? {};
  const vocab = (kind, value, list, d) => { if (value && list && !list.includes(value)) warn('warn', d.file, d.line, `${kind} "${value}" is not in flowdelta.config.json (${list.join(', ')})`); };

  // which tagged declaration does this call mean? The language service says where the callee is defined, so an import alias
  // (`signIn as doSignIn`) and same-named functions in different files are both handled. If it cannot tell, a unique name decides.
  const declOfNode = new Map();
  for (const d of decls) for (const n of [d.outer, d.variable, d.body]) if (n) declOfNode.set(n, d);
  function resolveCall(call) {
    const callee = call.getExpression();
    if (!Node.isIdentifier(callee)) return null;
    let defs = [];
    try { defs = callee.getDefinitionNodes(); } catch { /* unresolved: fall back to the name */ }
    for (const n of defs) { const hit = declOfNode.get(n) ?? declOfNode.get(n.getParent()?.getParent()); if (hit) return hit; }
    const candidates = byName.get(callee.getText());
    return !defs.length && candidates?.length === 1 ? candidates[0] : null;
  }
  // "@calls name" or "@calls folder/file.ts#name" (the path part tells same-named functions apart)
  function resolveNamed(ref, d, line) {
    const [path, name] = ref.includes('#') ? ref.split('#') : [null, ref];
    const found = (byName.get(name) ?? []).filter((c) => !path || c.file.endsWith(path));
    if (found.length === 1) return found[0];
    warn('warn', d.file, line, found.length ? `@calls ${ref} matches ${found.length} functions; write it as path#name` : `@calls ${ref}: no @step or @flow function has that name`);
    return null;
  }

  // every comment tag in a body: [{line, col, tags}]
  function commentEvents(d) {
    const lines = d.text.split('\n');
    const out = [];
    for (let i = d.line; i <= d.endLine; i++) {
      const raw = lines[i - 1] ?? '';
      const at = raw.indexOf('// @');
      if (at < 0 || !/\/\/\s*@(?:outcome|calls|links|when|for)\b/.test(raw.slice(at))) continue;
      const { tags } = parseComment(raw.slice(at));
      const alone = raw.slice(0, at).trim() === '';
      let target = i, col = alone ? 0 : at;
      if (alone) {
        target = i + 1; while (target <= d.endLine && /^\s*(\/\/.*)?$/.test(lines[target - 1] ?? '')) target++;   // the next line of code: not blank, not another comment
        // a comment just before a line that only closes a block ("} catch", "}") belongs to the last line of that block, not to the closer
        if (/^\s*[}\])]/.test(lines[target - 1] ?? '')) {
          let prev = i - 1; while (prev > d.line && /^\s*(\/\/.*)?$/.test(lines[prev - 1] ?? '')) prev--;
          if (prev >= d.line) { target = prev; col = (lines[prev - 1] ?? '').length; }   // after anything else on that line
        }
      }
      out.push({ line: target, col, tags });
    }
    return out;
  }

  const used = new Set();
  const flowsByLabel = new Map();   // for portals

  function build(d, flowId, path, ids, actor) {
    const uniqueId = (base) => { let id = base, n = 1; while (ids.has(id)) id = base + '#' + ++n; ids.add(id); return id; };
    const node = (extra) => ({ source: { file: d.file, line: d.line, endLine: d.endLine }, hash: hashLines(d.text, d.line, d.endLine), testReach: reachOf(coverage, d.file, d.line, d.endLine), children: [], ...extra });
    const events = [];
    for (const call of d.body.getDescendantsOfKind(SyntaxKind.CallExpression)) {
      const target = resolveCall(call);
      if (!target || target === d) { if (target === d) warn('warn', d.file, call.getStartLineNumber(), `"${d.name}" calls itself`); continue; }
      const nearest = call.getAncestors().find((a) => decls.some((x) => x.outer === a || x.body === a));
      if (nearest && nearest !== d.outer && nearest !== d.body) continue;   // belongs to a nested tagged step
      const { line, column } = d.sf.getLineAndColumnAtPos(call.getStart());
      events.push({ line, col: column, kind: 'step', target });
    }
    for (const c of commentEvents(d)) {
      const base = { line: c.line, col: c.col, when: c.tags.when, only: splitList(c.tags.for) };
      if ('outcome' in c.tags) { const o = parseOutcome(c.tags.outcome); if (o?.label) events.push({ ...base, kind: 'outcome', ...o }); else warn('warn', d.file, c.line, '@outcome needs ok or error, then a label'); }
      for (const ref of splitList(c.tags.calls)) { const t = resolveNamed(ref, d, c.line); if (t) events.push({ ...base, kind: 'step', target: t }); }
      if ('links' in c.tags) events.push({ ...base, kind: 'portal', to: c.tags.links });
    }
    events.sort((a, b) => a.line - b.line || a.col - b.col);
    for (let k = events.length - 1; k >= 0; k--) if (events[k].only?.length && !events[k].only.includes(actor)) events.splice(k, 1);   // "@for Owner": only in that actor's flow

    const children = [];
    let outcomes = 0;
    for (const e of events) {
      if (e.kind === 'step') {
        if (path.includes(e.target.key)) { warn('warn', d.file, e.line, `cycle: "${e.target.name}" is already on the way here`); continue; }
        used.add(e.target.key);
        const child = build(e.target, flowId, [...path, e.target.key], ids, actor);
        if (e.when) child.edgeLabel = e.when;
        children.push(child);
      } else if (e.kind === 'outcome') {
        const n = node({ id: uniqueId(d.name + '/exit-' + ++outcomes), kind: 'outcome', label: e.label, outcome: e.outcome });
        n.source = { file: d.file, line: e.line, endLine: e.line }; n.hash = hashLines(d.text, e.line, e.line); n.testReach = reachOf(coverage, d.file, e.line, e.line, { exit: true });
        if (e.when) n.edgeLabel = e.when;
        children.push(n);
      } else {
        const n = node({ id: uniqueId(d.name + '/link-' + slug(e.to)), kind: 'portal', label: 'Continue: ' + e.to, linksTo: '@' + e.to });
        n.source = { file: d.file, line: e.line, endLine: e.line }; n.hash = hashLines(d.text, e.line, e.line); n.testReach = reachOf(coverage, d.file, e.line, e.line, { exit: true });
        if (e.when) n.edgeLabel = e.when;
        children.push(n);
      }
    }
    if (children.filter((c) => c.kind === 'step').length > (lint.maxStepsPerOrchestrator ?? 8)) warn('warn', d.file, d.line, `"${d.name}" calls more than ${lint.maxStepsPerOrchestrator ?? 8} steps; consider splitting the flow`);

    const t = d.tags;
    const isRoot = path.length === 1 && d.isFlow;
    const extra = { id: uniqueId(d.name), symbol: d.name, children };
    if (d.description) extra.description = d.description;
    if (isRoot) {
      const trig = parseTrigger(t.trigger);
      return node({ ...extra, kind: 'entry', label: trig ? `${VERBS[trig.type] ?? trig.type} “${trig.text}”` : t.flow });
    }
    if (t.layer) { vocab('layer', t.layer, config.layers, d); extra.layer = t.layer; }
    return node({ ...extra, kind: 'step', label: t.step || t.flow });
  }

  const flows = [];
  for (const d of decls.filter((x) => x.isFlow).sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)) {
    const t = d.tags;
    const trig = parseTrigger(t.trigger);
    const missing = ['feature', 'actor', 'trigger'].filter((k) => !t[k]);
    if (!t.flow) missing.unshift('flow label');
    if (missing.length || !trig?.type) { used.add(d.key); warn('error', d.file, d.line, `flow "${d.name}" is missing ${missing.length ? missing.map((m) => '@' + m).join(', ') : 'a trigger type'}`); continue; }
    const actors = splitList(t.actor);
    vocab('feature', t.feature, config.features, d); for (const a of actors) vocab('actor', a, config.actors, d);
    vocab('trigger', trig.type, config.triggers ?? ['tap', 'route', 'action', 'schedule', 'link', 'command', 'db'], d);
    const touches = splitList(t.touches);
    for (const e of touches) vocab('entity', e, config.entities, d);
    used.add(d.key);
    // @actor Owner, Trainer: one flow for each, with the same steps except those marked "@for <actor>"
    for (const actor of actors) {
      const several = actors.length > 1;
      const id = slug(t.feature) + '/' + d.name + (several ? '.' + slug(actor) : '');
      if (flows.some((f) => f.id === id)) { warn('error', d.file, d.line, `two flows have the id "${id}"`); continue; }
      const label = several ? `${t.flow} (${actor.toLowerCase()})` : t.flow;
      const flow = { id, label, feature: t.feature, actor, trigger: trig, root: build(d, id, [d.key], new Set(), actor) };
      if (d.description) flow.description = d.description;
      if (touches.length) flow.touches = touches;
      flows.push(flow);
      flowsByLabel.set(label, flow); flowsByLabel.set(id, flow);
    }
  }

  // a portal may also name a hand-mapped flow committed in the maps folder (a flow this extractor cannot read, such as one on the server)
  let committed = null;
  const committedFlows = () => {
    if (committed) return committed;
    committed = new Map();
    const dir = join(root, config.outDir || 'docs/flowdelta');
    if (!existsSync(dir)) return committed;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.flow.json')).sort()) {
      let doc; try { doc = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { continue; }
      if (doc.generator?.name === 'flowdelta-typescript') continue;   // those are extracted here already
      for (const fl of doc.flows || []) { committed.set(fl.id, fl); committed.set(fl.label, fl); }
    }
    return committed;
  };

  // portals name a flow by its label or id
  for (const flow of flows) (function walk(n) {
    if (n.kind === 'portal') {
      const target = flowsByLabel.get(n.linksTo.slice(1)) || committedFlows().get(n.linksTo.slice(1));
      if (target) n.linksTo = target.id; else { warn('warn', n.source.file, n.source.line, `@links ${n.linksTo.slice(1)}: no flow has that label or id`); n.linksTo = n.linksTo.slice(1); }
    }
    n.children.forEach(walk);
  })(flow.root);

  for (const d of decls) if (!used.has(d.key)) warn('warn', d.file, d.line, `step "${d.name}" is not reached from any flow (call it from a flow, or add "// @calls ${d.name}")`);
  for (const f of flows) {
    let outcomes = 0; (function walk(n) { if (n.kind === 'outcome') outcomes++; n.children.forEach(walk); })(f.root);
    if (!outcomes) warn('warn', f.root.source.file, f.root.source.line, `flow "${f.label}" has no outcome (add "// @outcome ok <what the person sees>" or "// @outcome error ...")`);
  }

  const doc = { schemaVersion: 1, generator: { name: 'flowdelta-typescript', version: pkgVersion }, project: config.project, flows };
  return { doc, problems };
}
