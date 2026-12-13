// The v1 node hash: sha256 of the node's source lines (line..endLine) with all whitespace removed, first 16 hex characters.
// Hand-written maps and extractor adapters must use the same rule, so `check` can tell whether the code behind a node changed.
import { createHash } from 'node:crypto';

export function hashLines(text, line, endLine = line) {
  const body = text.split('\n').slice(line - 1, endLine).join('\n').replace(/\s+/g, '');
  return createHash('sha256').update(body).digest('hex').slice(0, 16);
}
