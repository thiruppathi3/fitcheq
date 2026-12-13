// Extracts the flows as they were at a git ref, without touching the working tree: the source folders are unpacked
// with `git archive` into a temporary folder, extracted there, and the folder is deleted.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { extractTypeScript } from './typescript.mjs';

const git = (cwd, args, opts = {}) => {
  const r = spawnSync('git', args, { cwd, maxBuffer: 512 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${String(r.stderr ?? '').trim()}`);
  return r.stdout;
};

// "native/src/**/*.ts" -> "native/src": the folder a source glob starts in
export const globFolder = (g) => g.split('/').filter((_, i, a) => !a.slice(0, i + 1).some((s) => /[*?[{]/.test(s))).join('/');

// inside: optional function(tmpRoot) run on the unpacked tree before it is deleted; its answer comes back as `inside`
export function extractFromRef({ root = '.', ref, config, inside = null }) {
  const abs = realpathSync(resolve(root));   // real paths, so a symlinked folder (/var -> /private/var) still compares equal to git's answer
  const top = realpathSync(String(git(abs, ['rev-parse', '--show-toplevel'])).trim());
  const prefix = abs === top ? '' : abs.slice(top.length + 1) + '/';
  const wanted = [...new Set([...(config.sources?.include ?? []).map(globFolder), config.tsconfig, inside && config.outDir].filter(Boolean))].map((p) => prefix + p);
  const present = wanted.filter((p) => String(git(top, ['ls-tree', ref, '--', p])).trim());
  const tmp = mkdtempSync(join(tmpdir(), 'flowdelta-'));
  try {
    if (present.length) {
      const tar = git(top, ['archive', '--format=tar', ref, '--', ...present]);
      const x = spawnSync('tar', ['-x', '-C', tmp], { input: tar });
      if (x.status !== 0) throw new Error('could not unpack the archive: ' + String(x.stderr));
    }
    // the tsconfig may extend packages from node_modules; borrow the ones installed in the working tree
    for (const dir of new Set(['.', config.tsconfig ? dirname(config.tsconfig) : '.'])) {
      const from = join(abs, dir, 'node_modules'), to = join(tmp, prefix, dir, 'node_modules');
      if (existsSync(from) && !existsSync(to)) { mkdirSync(dirname(to), { recursive: true }); symlinkSync(from, to, 'dir'); }
    }
    const sha = String(git(top, ['rev-parse', ref])).trim();
    const extracted = extractTypeScript({ root: join(tmp, prefix), config });
    return { ...extracted, sha, inside: inside ? inside(join(tmp, prefix), extracted) : null };
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
