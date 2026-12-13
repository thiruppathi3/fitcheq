// Coverage gaps: which code in scope no committed flow points at. Reads the maps (hand-mapped and extracted alike) and the source files.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Node, Project } from 'ts-morph';

const posix = (p) => p.split('\\').join('/');

// -> { [file]: [[line, endLine], ...] } every source range a node in any map points at
// `extra`: more flow documents (for example flows just extracted from tags) counted on top of the committed maps; a missing folder counts as no maps
export function mappedRanges(dir, extra = []) {
  const out = {};
  const docs = [...(dir && existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.flow.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))) : []), ...extra];
  for (const doc of docs) {
    for (const flow of doc.flows) {
      (function walk(n) {
        (out[n.source.file] ||= []).push([n.source.line, n.source.endLine ?? n.source.line]);
        n.children.forEach(walk);
      })(flow.root);
    }
  }
  return out;
}

const filesOf = (root, globs, exclude) => {
  const p = new Project({ compilerOptions: { allowJs: true, jsx: 4 }, skipFileDependencyResolution: true });
  p.addSourceFilesAtPaths([...globs.map((g) => join(root, g)), ...exclude.map((g) => '!' + join(root, g))]);
  return p;
};

// the functions that live at the top of a file: declarations, and consts holding an arrow function or function expression
function topLevelFunctions(sf) {
  const found = [];
  for (const st of sf.getStatements()) {
    if (Node.isFunctionDeclaration(st) && st.getName()) found.push({ name: st.getName(), node: st });
    else if (Node.isVariableStatement(st)) {
      for (const d of st.getDeclarations()) {
        const i = d.getInitializer();
        if (i && (Node.isArrowFunction(i) || Node.isFunctionExpression(i))) found.push({ name: d.getName(), node: st });
      }
    }
  }
  return found.map(({ name, node }) => ({ name, line: node.getStartLineNumber(), endLine: node.getEndLineNumber() }));
}

/**
 * config.coverage = { scope?: globs (default: sources.include), ignore?: [{ glob, reason }] }
 * -> { files: [{ file, state: 'covered'|'uncovered'|'ignored', reason?, functions: [{ name, line, endLine, covered }] }] }
 */
export function coverageGaps({ root, config, dir, extra = [] }) {
  const cov = config.coverage ?? {}, exclude = config.sources?.exclude ?? [];
  const scope = filesOf(root, cov.scope ?? config.sources?.include ?? ['**/*.ts', '**/*.tsx'], exclude);
  const ranges = mappedRanges(dir, extra);
  const ignores = (cov.ignore ?? []).map((r) => ({ ...r, files: new Set(filesOf(root, [r.glob], []).getSourceFiles().map((s) => posix(relative(root, s.getFilePath())))) }));
  const files = scope.getSourceFiles().map((sf) => {
    const file = posix(relative(root, sf.getFilePath())), mine = ranges[file] ?? [];
    const functions = topLevelFunctions(sf).map((f) => ({ ...f, covered: mine.some(([a, b]) => a <= f.endLine && b >= f.line) }));
    const ig = ignores.find((r) => r.files.has(file));
    const state = ig ? 'ignored' : mine.length ? 'covered' : 'uncovered';
    return { file, state, ...(ig ? { reason: ig.reason } : {}), functions };
  }).sort((a, b) => a.file.localeCompare(b.file));
  return { files };
}

export const summary = (res) => {
  const by = (s) => res.files.filter((f) => f.state === s);
  const gaps = by('covered').flatMap((f) => f.functions.filter((x) => !x.covered).map((x) => ({ file: f.file, ...x })));
  return { total: res.files.length, covered: by('covered'), uncovered: by('uncovered'), ignored: by('ignored'), gaps };
};

// The numbers the pages show. withLines adds line numbers (a diff page is not committed; the overview page is, so it leaves them out and only changes when the set of files or functions does).
export function coverageData(res, { withLines = false } = {}) {
  const s = summary(res), inScope = s.total - s.ignored.length;
  return {
    inScope, covered: s.covered.map((f) => f.file), uncovered: s.uncovered.map((f) => f.file),
    ignored: s.ignored.map((f) => ({ file: f.file, reason: f.reason })),
    gaps: s.gaps.map((g) => ({ file: g.file, name: g.name, ...(withLines ? { line: g.line } : {}) })),
  };
}
