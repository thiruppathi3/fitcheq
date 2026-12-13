#!/usr/bin/env node
// A Claude Code PreToolUse hook for the Bash tool: refuses commands that would skip the project's git hooks, so an agent cannot get past the flowdelta
// pre-commit check. Reads the tool call as JSON on stdin; exit 2 blocks the call and sends the message to the agent, exit 0 lets it through.
//
// What it refuses:  git commit --no-verify (or -n, also inside a cluster such as -an)  ·  git -c core.hooksPath=…  ·  git config … core.hooksPath
//                   ·  GIT_CONFIG_* variables that set core.hooksPath
// It is a guard rail against shortcuts, not a security boundary: a command built at run time (an eval, a script file) is not looked into.
// It applies to agent tool calls only. A person in their own terminal is not affected.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// split a command line into segments (at && || ; | & and newlines) of words, honouring quotes and backslashes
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
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')') { endSeg(); continue; }
    cur += c; has = true;
  }
  endWord();
  return segments.filter((s) => s.length);
}

const VALUE_FLAGS = new Set(['-m', '-F', '-C', '-c', '-t', '--message', '--file', '--reuse-message', '--reedit-message', '--template', '--author', '--date', '--cleanup', '--fixup', '--squash']);
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'nohup', 'time']);
const hookspath = /core\.hookspath/i;

// why this segment is refused, or null
export function problem(seg) {
  let i = 0;
  const envs = [];
  while (i < seg.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i]) || WRAPPERS.has(seg[i]))) { if (seg[i].includes('=')) envs.push(seg[i]); i++; }
  if (envs.some((e) => /^GIT_CONFIG/.test(e) && hookspath.test(seg.join(' ')))) return 'it overrides core.hooksPath through the environment';
  if (!/(^|\/)git$/.test(seg[i] || '')) return null;
  i++;
  // global options before the subcommand
  while (i < seg.length && seg[i].startsWith('-')) {
    if (seg[i] === '-c') { if (hookspath.test(seg[i + 1] || '')) return 'it overrides core.hooksPath'; i += 2; continue; }
    if (/^-c.+/.test(seg[i]) && hookspath.test(seg[i])) return 'it overrides core.hooksPath';
    if (seg[i] === '-C' || seg[i] === '--git-dir' || seg[i] === '--work-tree' || seg[i] === '--namespace') { i += 2; continue; }
    i++;
  }
  const sub = seg[i++];
  const rest = seg.slice(i);
  if (sub === 'config') {
    const reads = rest.some((w) => ['--get', '--get-all', '--get-regexp', '--list', '-l'].includes(w));
    return !reads && rest.some((w) => hookspath.test(w)) ? 'it changes core.hooksPath' : null;
  }
  if (sub !== 'commit') return null;
  for (let k = 0; k < rest.length; k++) {
    const w = rest[k];
    if (w === '--') break;
    if (w === '--no-verify') return 'it passes --no-verify';
    if (VALUE_FLAGS.has(w)) { k++; continue; }
    if (/^--[a-z-]+=/.test(w) || w.startsWith('--')) continue;
    if (/^-[A-Za-z]+/.test(w)) {
      for (const ch of w.slice(1)) {
        if (ch === 'n') return 'it passes -n (the short form of --no-verify)';
        if ('mFCct'.includes(ch)) break;   // the rest of the cluster, or the next word, is the value of this option
      }
      if (/^-[A-Za-z]*[mFCct]$/.test(w)) k++;
    }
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
