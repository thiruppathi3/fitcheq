// Reads flowdelta tags out of a comment.
//
// A tag is `@name value`. The value runs until two or more spaces, the next `@`, or the end of the line, so several tags can share a line:
//   /** @step Platform fee  @layer business   A tiered percentage of the subtotal, capped. */
// Anything on a line that is not a tag is the description (here: "A tiered percentage of the subtotal, capped.").
// Only the tags flowdelta knows are read; other doc tags (@param, @returns, ...) are left alone and do not end a description.

export const KNOWN_TAGS = ['flow', 'step', 'feature', 'actor', 'trigger', 'touches', 'layer', 'outcome', 'when', 'links', 'calls', 'for'];

// Strips the comment markers: `/** ... */`, `/* ... */`, `// ...` and the leading `*` on each line. Returns one string per line.
export function commentLines(raw) {
  return raw
    .replace(/^\s*\/\*+/, '').replace(/\*+\/\s*$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\/\/+\s?/, '').replace(/^\s*\*+ ?/, '').trim())
    .filter((l) => l !== '');
}

// -> { tags: { flow: 'Record payment', layer: 'api', ... }, description: '...' }
// A tag that appears twice keeps its first value. `tags` only has the tags that were written.
export function parseComment(raw) {
  const tags = {};
  const description = [];
  for (const line of commentLines(raw)) {
    for (const part of line.split(/\s{2,}/)) {
      const text = part.trim();
      if (!text) continue;
      // one segment can still hold several tags if they were separated by a single space: split before each known `@tag `
      const pieces = text.split(new RegExp('(?=@(?:' + KNOWN_TAGS.join('|') + ')(?:\\s|$))')).map((p) => p.trim()).filter(Boolean);
      for (const piece of pieces) {
        const m = /^@(\w+)\b\s*(.*)$/s.exec(piece);
        if (m && KNOWN_TAGS.includes(m[1])) { if (!(m[1] in tags)) tags[m[1]] = m[2].trim(); }
        else if (!/^@\w+/.test(piece)) description.push(piece);
      }
    }
  }
  return { tags, description: description.join(' ').trim() };
}

// `@trigger tap "Record payment"` -> { type: 'tap', text: 'Record payment' }; without quotes the rest of the value is the text.
export function parseTrigger(value) {
  const m = /^(\S+)\s*(.*)$/s.exec((value ?? '').trim());
  if (!m) return null;
  return { type: m[1], text: m[2].replace(/^["“”']|["“”']$/g, '').trim() };
}

// `@outcome error Show what is wrong` -> { outcome: 'error', label: 'Show what is wrong' }
export function parseOutcome(value) {
  const m = /^(ok|error)\b\s*(.*)$/s.exec((value ?? '').trim());
  return m ? { outcome: m[1], label: m[2].trim() } : null;
}

export const splitList = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

// A flow's id comes from its feature and the name of its entry function: "Fees & payments" + "PaySheet" -> "fees-payments/PaySheet".
export const slug = (text) => text.toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
