#!/usr/bin/env node
// A Claude Code PreToolUse hook for the Bash tool: refuses commands that would skip the project's git hooks, so an agent cannot get past the flowdelta
// pre-commit check. Reads the tool call as JSON on stdin; exit 2 blocks the call and sends the message to the agent, exit 0 lets it through.
//
// What it refuses:  git commit --no-verify (or -n, also inside a cluster such as -an)  ·  git -c core.hooksPath=…  ·  git config … core.hooksPath
//                   ·  GIT_CONFIG_* variables that set core.hooksPath
// It is a guard rail against shortcuts, not a security boundary: a command built at run time (an eval, a script file) or a git alias is not looked into.
// It applies to agent tool calls only. A person in their own terminal is not affected.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// split a command line into segments (at && || ; | & ( ) backticks and newlines) of words, honouring quotes and backslashes
export function words(cmd) {
  const segments = [[]];
  let cur = '', has = false, q = null;
  const endWord = () => { if (has) segments[segments.length - 1].push(cur); cur = ''; has = false; };
  const endSeg = () => { endWord(); if (segments[segments.length - 1].length) segments.push([]); };
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < cmd.length) cur += cmd[++i]; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (c === '\\' && i + 1 < cmd.length) { cur += cmd[++i]; has = true; continue; }
    if (c === ' ' || c === '\t') { endWord(); continue; }
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')' || c === '`') { endSeg(); continue; }
    cur += c; has = true;
  }
  endWord();
  return segments.filter((s) => s.length);
}

const VALUE_FLAGS = new Set(['-m', '-F', '-C', '-c', '-t', '--message', '--file', '--reuse-message', '--reedit-message', '--template', '--author', '--date', '--cleanup', '--fixup', '--squash']);
const GLOBAL_WITH_VALUE = new Set(['-C', '--git-dir', '--work-tree', '--namespace', '--super-prefix']);
const hookspath = /core\.hookspath/i;

// how git itself reads a commit's short flags: in "-uno" the "no" belongs to -u, in "-nm x" the n comes first. These flags take a value (the rest of the cluster, or the next word)
const SHORT_WITH_VALUE = 'mFCct';
const SHORT_WITH_ATTACHED_VALUE = 'uS';

// why this git command (the words after "git") is refused, or null
function gitProblem(words) {
  let i = 0;
  while (i < words.length && words[i].startsWith('-')) {   // options before the subcommand
    const opt = words[i];
    if (hookspath.test(opt)) return 'it overrides core.hooksPath';
    if (opt === '-c' || opt === '--config-env') { if (hookspath.test(words[i + 1] || '')) return 'it overrides core.hooksPath'; i += 2; continue; }
    i += GLOBAL_WITH_VALUE.has(opt) ? 2 : 1;
  }
  const sub = words[i++];
  const rest = words.slice(i);
  if (sub === 'config') {
    const reads = rest.some((w) => ['--get', '--get-all', '--get-regexp', '--list', '-l'].includes(w));
    return !reads && rest.some((w) => hookspath.test(w)) ? 'it changes core.hooksPath' : null;
  }
  if (sub !== 'commit') return null;
  for (let k = 0; k < rest.length; k++) {
    const w = rest[k];
    if (w === '--') break;
    if (VALUE_FLAGS.has(w)) { k++; continue; }
    if (w.startsWith('--')) {
      // git accepts any unambiguous abbreviation of a long option, so every prefix of --no-verify counts
      if (w.length >= 6 && '--no-verify'.startsWith(w.split('=')[0])) return w === '--no-verify' ? 'it passes --no-verify' : `it passes ${w}, an abbreviation of --no-verify`;
      continue;
    }
    if (/^-[A-Za-z]+/.test(w)) {
      for (const ch of w.slice(1)) {
        if (ch === 'n') return 'it passes -n (the short form of --no-verify)';
        if (SHORT_WITH_VALUE.includes(ch) || SHORT_WITH_ATTACHED_VALUE.includes(ch)) break;   // the rest of the cluster is this flag's value
      }
      if (/^-[A-Za-z]*[mFCct]$/.test(w)) k++;
    }
  }
  return null;
}

// why this segment is refused, or null. Every "git" word counts, wherever it sits, so a wrapper (env -i, sudo -u x, timeout 5, xargs, nice) does not hide it
export function problem(seg) {
  if (seg.some((w) => /^GIT_CONFIG/.test(w)) && hookspath.test(seg.join(' '))) return 'it overrides core.hooksPath through the environment';
  for (let g = 0; g < seg.length; g++) {
    if (!/(^|\/)git$/.test(seg[g])) continue;
    const why = gitProblem(seg.slice(g + 1));
    if (why) return why;
  }
  return null;
}

export function check(command) {
  for (const seg of words(String(command || ''))) { const why = problem(seg); if (why) return why; }
  return null;
}

const MESSAGE = (why) => `Blocked: this git command would skip the project's pre-commit check (${why}).
The check makes sure the committed flow maps still match the code. Do not work around it.
Run "npm run flowdelta:check", fix what it reports (the flowdelta-sync skill explains how), and commit again without skipping.
If the check is wrong or the person really wants to skip it, ask them to run that commit themselves in their own terminal.`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { process.exit(0); }   // not a tool call we understand: do not get in the way
  const why = check(input?.tool_input?.command);
  if (why) { console.error(MESSAGE(why)); process.exit(2); }
}
