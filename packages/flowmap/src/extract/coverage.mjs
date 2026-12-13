// Test reach from a coverage report in the Istanbul JSON format (coverage-final.json: written by jest, vitest, nyc and c8).
// A step is reached (true) if a test ran at least one statement inside its lines, not reached (false) if it has statements and none ran,
// and unknown (null) if the report does not mention the file or the lines hold no statement. The report describes one checkout of the code,
// so it can only be applied to nodes read from that same checkout.
import { readFileSync, realpathSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const posix = (p) => p.split('\\').join('/');

// -> Map<repo-relative file, [{ line, count }]>, one entry per statement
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
    files.set(rel, Object.entries(c.statementMap).map(([id, st]) => ({ line: st.start.line, count: c.s[id] ?? 0 })));
  }
  return files;
}

// true / false / null for the lines `line..endLine` of `file`
export function reachOf(coverage, file, line, endLine = line) {
  const statements = coverage?.get(file);
  if (!statements) return null;
  const inside = statements.filter((s) => s.line >= line && s.line <= endLine);
  if (!inside.length) return null;
  return inside.some((s) => s.count > 0);
}
