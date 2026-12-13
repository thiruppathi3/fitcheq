// Reads the code each node stands for, so the viewer can show it. Snippets go into the HTML only, never into flow.json.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const MAX_LINES = 60;

export const fromDisk = (root) => (file) => { try { return readFileSync(join(root, file), 'utf8'); } catch { return null; } };
export const fromGit = (ref, cwd = process.cwd()) => (file) => {
  try { return execFileSync('git', ['show', `${ref}:${file}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
};

function cut(text, line, endLine) {
  const lines = text.split('\n');
  const from = Math.max(1, line), to = Math.min(lines.length, endLine ?? line);
  const slice = lines.slice(from - 1, Math.min(to, from - 1 + MAX_LINES));
  const indent = Math.min(...slice.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length), Infinity);
  const body = slice.map((l) => (Number.isFinite(indent) ? l.slice(indent) : l)).join('\n');
  return { from, text: body + (to - from + 1 > MAX_LINES ? `\n… (${to - from + 1 - MAX_LINES} more lines)` : '') };
}

// -> { [flowId]: { [nodeId]: { from, text } } }
export function collectSnippets(doc, read) {
  const out = {};
  for (const flow of doc.flows) {
    const m = (out[flow.id] = {});
    (function walk(n) {
      if (n.source.endLine) {
        const file = read(n.source.file);
        if (file != null) m[n.id] = cut(file, n.source.line, n.source.endLine);
      }
      n.children.forEach(walk);
    })(flow.root);
  }
  return out;
}
