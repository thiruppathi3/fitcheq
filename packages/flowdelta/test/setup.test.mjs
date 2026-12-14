import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const setup = fileURLToPath(new URL('../scripts/setup.mjs', import.meta.url));
const sh = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8' });
const run = (dir, ...extra) => sh(dir, 'node', [setup, '--root', dir, ...extra]);
const project = () => { const d = mkdtempSync(join(tmpdir(), 'flowdelta-setup-')); sh(d, 'git', ['init', '-q']); return d; };

test('--check reports what is missing, changes nothing, and exits 1; the commit hook is not part of it unless asked for', () => {
  const d = project();
  try {
    const r = run(d, '--check');
    assert.equal(r.status, 1);
    assert.doesNotMatch(r.stdout, /MISSING\s+commit hook/);          // opt-in: a project that has no hook is not told it is missing one
    assert.match(r.stdout, /skipped\s+commit hook/);
    assert.match(run(d, '--check', '--hooks').stdout, /MISSING\s+commit hook/);
    assert.match(r.stdout, /MISSING\s+agent guard/);
    assert.match(r.stdout, /MISSING\s+skills/);
    assert.ok(!existsSync(join(d, '.githooks')) && !existsSync(join(d, '.claude')));
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('setup installs the guard and the skills but NOT the commit hook; --check passes, and running it again changes nothing', () => {
  const d = project();
  try {
    const r = run(d);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '', 'git config is left alone');
    assert.ok(!existsSync(join(d, '.githooks')), 'no hook file is created');
    const s = JSON.parse(readFileSync(join(d, '.claude/settings.json'), 'utf8'));
    assert.equal(s.hooks.PreToolUse.length, 1);
    assert.equal(s.hooks.PreToolUse[0].matcher, 'Bash');
    assert.match(s.hooks.PreToolUse[0].hooks[0].command, /^node "\$CLAUDE_PROJECT_DIR\/.*guard-commit\.mjs"$/);
    assert.ok(existsSync(join(d, '.claude/skills/flowdelta-author/SKILL.md')));
    assert.equal(run(d, '--check').status, 0);
    const before = readFileSync(join(d, '.claude/settings.json'), 'utf8');
    assert.equal(run(d).status, 0);
    assert.equal(readFileSync(join(d, '.claude/settings.json'), 'utf8'), before);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('--hooks installs the commit hook (executable, pointed at by core.hooksPath), --check --hooks then passes, and it is idempotent', () => {
  const d = project();
  try {
    const r = run(d, '--hooks');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '.githooks');
    assert.ok(statSync(join(d, '.githooks/pre-commit')).mode & 0o111, 'the hook is executable');
    assert.match(readFileSync(join(d, '.githooks/pre-commit'), 'utf8'), /npm run --silent flowdelta:check/);
    assert.equal(run(d, '--check', '--hooks').status, 0);
    assert.equal(run(d, '--hooks').status, 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('plain setup does not bring the hook back after it was removed', () => {
  const d = project();
  try {
    assert.equal(run(d, '--hooks').status, 0);
    rmSync(join(d, '.githooks'), { recursive: true, force: true }); sh(d, 'git', ['config', '--unset', 'core.hooksPath']);
    assert.equal(run(d).status, 0);
    assert.ok(!existsSync(join(d, '.githooks')), 'still no hook');
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '');
    assert.equal(run(d, '--check').status, 0);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('the installed hook really blocks a commit when its check fails, and allows one when it passes', () => {
  const d = project();
  try {
    sh(d, 'git', ['config', 'user.email', 't@example.com']); sh(d, 'git', ['config', 'user.name', 't']);
    assert.equal(run(d, '--hooks', '--check-cmd', 'false').status, 0);
    writeFileSync(join(d, 'a.txt'), 'x'); sh(d, 'git', ['add', '.']);
    assert.notEqual(sh(d, 'git', ['commit', '-q', '-m', 'x']).status, 0, 'blocked');
    assert.equal(sh(d, 'git', ['commit', '-q', '--no-verify', '-m', 'x']).status, 0, 'a person can still skip it themselves');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('existing settings are kept; an unreadable settings file is not overwritten', () => {
  const d = project();
  try {
    mkdirSync(join(d, '.claude'));
    const mine = { permissions: { allow: ['Bash(ls)'] }, hooks: { PreToolUse: [{ matcher: 'Write', hooks: [{ type: 'command', command: 'echo hi' }] }] } };
    writeFileSync(join(d, '.claude/settings.json'), JSON.stringify(mine));
    assert.equal(run(d).status, 0);
    const s = JSON.parse(readFileSync(join(d, '.claude/settings.json'), 'utf8'));
    assert.deepEqual(s.permissions, mine.permissions);
    assert.equal(s.hooks.PreToolUse.length, 2);
    assert.equal(s.hooks.PreToolUse[0].matcher, 'Write');

    writeFileSync(join(d, '.claude/settings.json'), '{ not json');
    const r = run(d);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /not valid JSON/);
    assert.equal(readFileSync(join(d, '.claude/settings.json'), 'utf8'), '{ not json');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('outside a git repository the hook cannot be set up (when asked for), and it says so', () => {
  const d = mkdtempSync(join(tmpdir(), 'flowdelta-nogit-'));
  try {
    const r = run(d, '--check', '--hooks');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /not a git repository/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
