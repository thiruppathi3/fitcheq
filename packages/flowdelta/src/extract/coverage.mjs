// Test reach from a coverage report in the Istanbul JSON format (coverage-final.json: written by jest, vitest, nyc and c8).
// A step is reached (true) if a test ran at least one statement inside its lines, not reached (false) if it has statements and none ran,
// and unknown (null) if the report does not mention the file or the lines hold no statement. An exit (one line) is judged on the last
// statement on its line, so in `if (bad) return refuse();` it is the return that counts, not the if; on a line with no statement of its own
// (an arm of a multi-line ternary) the branch arms on that line count. The report describes one checkout, so it can only be applied
// to nodes read from that same checkout.
import { readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const posix = (p) => p.split('\\').join('/');

// -> Map<repo-relative file, { statements: [{line, col, count}], branches: [{line, col, count}] }>
export function loadCoverage(file, root = '.') {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const base = realpathSync(resolve(root));
  const files = new Map();
  for (const [name, c] of Object.entries(report)) {
    if (!c?.statementMap || !c?.s) continue;
    let abs = name;
    try { abs = realpathSync(name); } catch { /* the file may be gone; use the name as written */ }
    const rel = posix(relative(base, abs));
    if (rel.startsWith('..')) continue;   // outside the root
    const statements = Object.entries(c.statementMap).map(([id, st]) => ({ line: st.start.line, col: st.start.column ?? 0, count: c.s[id] ?? 0 }));
    const branches = [];
    for (const [id, b] of Object.entries(c.branchMap ?? {})) (b.locations ?? []).forEach((loc, i) => { if (loc?.start?.line) branches.push({ line: loc.start.line, col: loc.start.column ?? 0, count: c.b?.[id]?.[i] ?? 0 }); });
    files.set(rel, { statements, branches });
  }
  return files;
}

// true / false / null for the lines `line..endLine` of `file`; `exit: true` judges the single line `line` as an exit
export function reachOf(coverage, file, line, endLine = line, { exit = false } = {}) {
  const f = coverage?.get(file);
  if (!f) return null;
  const inside = (list) => list.filter((s) => s.line >= line && s.line <= endLine);
  const statements = inside(f.statements);
  if (exit) {
    if (statements.length) { const last = statements.reduce((a, b) => (b.col >= a.col ? b : a)); return last.count > 0; }
    const arms = inside(f.branches);
    return arms.length ? arms.some((b) => b.count > 0) : null;
  }
  if (!statements.length) return null;
  return statements.some((s) => s.count > 0);
}
