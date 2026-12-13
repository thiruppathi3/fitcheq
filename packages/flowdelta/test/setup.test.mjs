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

test('--check reports what is missing, changes nothing, and exits 1', () => {
  const d = project();
  try {
    const r = run(d, '--check');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /MISSING\s+commit hook/);
    assert.match(r.stdout, /MISSING\s+agent guard/);
    assert.match(r.stdout, /MISSING\s+skills/);
    assert.ok(!existsSync(join(d, '.githooks')) && !existsSync(join(d, '.claude')));
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '');
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test('setup fixes all three, then --check passes, and running it again changes nothing', () => {
  const d = project();
  try {
    const r = run(d);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(sh(d, 'git', ['config', '--get', 'core.hooksPath']).stdout.trim(), '.githooks');
    assert.ok(statSync(join(d, '.githooks/pre-commit')).mode & 0o111, 'the hook is executable');
    assert.match(readFileSync(join(d, '.githooks/pre-commit'), 'utf8'), /npm run --silent flowdelta:check/);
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

test('the installed hook really blocks a commit when its check fails, and allows one when it passes', () => {
  const d = project();
  try {
    sh(d, 'git', ['config', 'user.email', 't@example.com']); sh(d, 'git', ['config', 'user.name', 't']);
    assert.equal(run(d, '--check-cmd', 'false').status, 0);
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

test('outside a git repository the hook cannot be set up, and it says so', () => {
  const d = mkdtempSync(join(tmpdir(), 'flowdelta-nogit-'));
  try {
    const r = run(d, '--check');
    assert.equal(r.status, 1);
    assert.match(r.stdout, /not a git repository/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
