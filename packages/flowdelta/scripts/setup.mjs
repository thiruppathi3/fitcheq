#!/usr/bin/env node
// Usage: node setup.mjs [--root .] [--check] [--hooks] [--hooks-dir .githooks] [--check-cmd "npm run --silent flowdelta:check"] [--settings .claude/settings.json] [--skills-to .claude/skills]
// The first step of using flowdelta in a project. It makes sure these are in place, and fixes what is missing:
//   1. the Claude Code guard, which stops an agent from skipping a pre-commit check with `git commit --no-verify` (an entry in .claude/settings.json)
//   2. the flowdelta skills, copied into the folder an agent reads skills from
//   3. only with --hooks: the git pre-commit hook, which runs the flow-map check before every commit (a hook file in --hooks-dir, and git's core.hooksPath
//      pointing at it). It is OFF by default: a project that does not want a commit hook is never given one, and --check does not report it missing.
// With --check it changes nothing, prints what is missing, and exits 1 if anything is. The skills run it before they start.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name, dflt) => (args.includes(name) ? args[args.indexOf(name) + 1] : dflt);
const root = resolve(opt('--root', '.'));
const checkOnly = args.includes('--check');
const withHook = args.includes('--hooks');            // the git pre-commit hook is opt-in
const hooksDir = opt('--hooks-dir', '.githooks');
const checkCmd = opt('--check-cmd', 'npm run --silent flowdelta:check');
const settingsFile = join(root, opt('--settings', '.claude/settings.json'));
const skillsTo = opt('--skills-to', '.claude/skills');
const here = dirname(fileURLToPath(import.meta.url));
const guardScript = join(here, 'guard-commit.mjs');
const guardRel = relative(root, guardScript).split('\\').join('/');
const guardCommand = `node "$CLAUDE_PROJECT_DIR/${guardRel}"`;

const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' });
const hookFile = join(root, hooksDir, 'pre-commit');
const TEMPLATE = `#!/bin/sh
# Blocks a commit when a committed flow map no longer matches the code behind it.
# Enable once per clone: node <flowdelta>/scripts/setup.mjs --hooks
if ! ${checkCmd}; then
  echo ""
  echo "Commit blocked: update the flow map first (see the flowdelta-sync skill), or skip once with: git commit --no-verify"
  exit 1
fi
`;

function readSettings() {
  if (!existsSync(settingsFile)) return { settings: {}, error: null };
  try { return { settings: JSON.parse(readFileSync(settingsFile, 'utf8')), error: null }; } catch (e) { return { settings: null, error: e.message }; }
}
const hasGuard = (s) => (s?.hooks?.PreToolUse || []).some((g) => /Bash/.test(g.matcher || '') && (g.hooks || []).some((h) => /guard-commit\.mjs/.test(h.command || '')));

const hookItem = {
    name: 'commit hook',
    state() {
      if (git('rev-parse', '--is-inside-work-tree').stdout.trim() !== 'true') return { ok: false, why: 'this folder is not a git repository', fixable: false };
      const path = git('config', '--get', 'core.hooksPath').stdout.trim().replace(/\/$/, '');
      if (!existsSync(hookFile)) return { ok: false, why: `${hooksDir}/pre-commit does not exist` };
      if (!(statSync(hookFile).mode & 0o111)) return { ok: false, why: `${hooksDir}/pre-commit is not executable` };
      if (path !== hooksDir) return { ok: false, why: `git is not using ${hooksDir} (core.hooksPath is ${path || 'not set'})` };
      return { ok: true, why: `core.hooksPath = ${hooksDir}` };
    },
    fix() {
      if (!existsSync(hookFile)) { mkdirSync(dirname(hookFile), { recursive: true }); writeFileSync(hookFile, TEMPLATE); }
      chmodSync(hookFile, 0o755);
      git('config', 'core.hooksPath', hooksDir);
    },
};

const items = [
  {
    name: 'agent guard',
    state() {
      const { settings, error } = readSettings();
      if (error) return { ok: false, why: `${relative(root, settingsFile)} is not valid JSON (${error})`, fixable: false };
      return hasGuard(settings) ? { ok: true, why: 'git commit --no-verify is refused for agents' } : { ok: false, why: `${relative(root, settingsFile)} has no hook that refuses git commit --no-verify` };
    },
    fix() {
      const { settings } = readSettings();
      settings.hooks ??= {};
      settings.hooks.PreToolUse ??= [];
      settings.hooks.PreToolUse.push({ matcher: 'Bash', hooks: [{ type: 'command', command: guardCommand, statusMessage: 'Checking the command does not skip the pre-commit check' }] });
      mkdirSync(dirname(settingsFile), { recursive: true });
      writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');
    },
  },
  {
    name: 'skills',
    state() {
      const r = spawnSync('node', [join(here, 'install-skills.mjs'), '--to', join(root, skillsTo), '--check'], { encoding: 'utf8' });
      return r.status === 0 ? { ok: true, why: `installed in ${skillsTo}` } : { ok: false, why: `not installed, or out of date, in ${skillsTo}` };
    },
    fix() { spawnSync('node', [join(here, 'install-skills.mjs'), '--to', join(root, skillsTo)], { encoding: 'utf8' }); },
  },
  ...(withHook ? [hookItem] : []),
];

let missing = 0;
console.log('flowdelta setup' + (checkOnly ? ' (check only)' : ''));
if (!withHook) console.log('  skipped  commit hook   opt-in: pass --hooks to install the git pre-commit hook');
for (const it of items) {
  let s = it.state();
  if (!s.ok && !checkOnly && s.fixable !== false) { it.fix(); const was = s.why; s = it.state(); console.log(`  ${s.ok ? 'fixed  ' : 'FAILED '}  ${it.name.padEnd(12)} ${s.ok ? `${was} -> ${s.why}` : s.why}`); if (!s.ok) missing++; continue; }
  console.log(`  ${s.ok ? 'ok     ' : 'MISSING'}  ${it.name.padEnd(12)} ${s.why}`);
  if (!s.ok) missing++;
}
if (missing) {
  console.log(checkOnly ? `\nflowdelta is not set up here. Run: node ${relative(root, join(here, 'setup.mjs')) || 'setup.mjs'} (it fixes what is missing)` : '\nsome parts could not be set up; see above');
  process.exit(1);
}
console.log('flowdelta is set up.');
