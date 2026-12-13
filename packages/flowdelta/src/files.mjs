// Finds the committed flow maps. They may sit in sub-folders of the maps folder, so a project can group them.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function listFlowFiles(dir) {
  if (!dir || !existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) out.push(...listFlowFiles(join(dir, e.name))); }
    else if (e.name.endsWith('.flow.json')) out.push(join(dir, e.name));
  }
  return out.sort();
}
