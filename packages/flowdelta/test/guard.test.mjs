import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check } from '../scripts/guard-commit.mjs';

const blocked = [
  'git commit --no-verify -m "x"',
  'git commit -n -m "x"',
  'git commit -nm "x"',
  'git commit -an',
  'git commit -m "x" --no-verify',
  'git commit -m x -n',
  'git add -A && git commit --no-verify -m "x"',
  'npm test; git commit -n',
  'git -C sub commit --no-verify',
  'git -c core.hooksPath=/dev/null commit -m x',
  'git -ccore.hooksPath=/dev/null commit -m x',
  'git config core.hooksPath /dev/null',
  'git config --unset core.hooksPath',
  'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x',
  'sudo git commit --no-verify',
  '/usr/bin/git commit --no-verify',
  'git commit --amend --no-verify --no-edit',
  'git commit --no-verif -m x',          // git accepts any unambiguous abbreviation
  'git commit --no-veri -m x',
  'git commit --no-v',
  'git --config-env=core.hooksPath=H commit -m x',
  'git --config-env core.hooksPath=H commit -m x',
  'env -i git commit -n -m x',
  'env -u X git commit -n',
  'sudo -u root git commit -n',
  'timeout 60 git commit -n -m x',
  'nice -n 5 git commit --no-verify',
  'xargs git commit -n',
  '`git commit -n`',
  'echo $(git commit -n)',
  'GIT_CONFIG_PARAMETERS="core.hookspath=/dev/null" git commit -m x',
  'git commit -nu',
];
const allowed = [
  'git commit -m "x"',
  'git commit -am "tidy"',
  'git commit -m "explain why we never use --no-verify here"',
  'git commit -m "fix -n handling"',
  'git commit -m "x" -m "y -n"',
  'git commit -F msg.txt',
  'git commit --amend --no-edit',
  'git commit --allow-empty -m x',
  'git commit -mn',                      // the message is "n"
  'git commit -uno -m x',                // -u with the value "no"
  'git commit --no-edit',
  'git commit --no-status',
  'git commit --verify',
  'env -i git status',
  'sudo -u root git log -n 3',
  'xargs echo -n',
  'git commit -m "x" -S',
  'git status',
  'git log -n 5',
  'git diff -n',
  'git config user.name x',
  'git config --get core.hooksPath',
  'git push origin main',
  'echo "git commit --no-verify"',
  'npm run flowdelta:check && git commit -m x',
  'ls -n',
  '',
];

test('commands that would skip the hook are refused', () => {
  for (const c of blocked) assert.ok(check(c), `should block: ${c}`);
});
test('ordinary commands are left alone, including messages that mention the flags', () => {
  for (const c of allowed) assert.equal(check(c), null, `should allow: ${c}`);
});
const guard = fileURLToPath(new URL('../scripts/guard-commit.mjs', import.meta.url));
const run = (input) => spawnSync('node', [guard], { input, encoding: 'utf8' });
test('as a hook: exit 2 with a message to the agent, exit 0 otherwise, and never in the way of input it cannot read', () => {
  const bad = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit --no-verify -m x' } }));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /pre-commit check/);
  assert.match(bad.stderr, /flowdelta:check/);
  assert.equal(run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git commit -m x' } })).status, 0);
  assert.equal(run(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'a' } })).status, 0);
  assert.equal(run('not json').status, 0);
  assert.equal(run('').status, 0);
});
