// Builds one self-contained HTML page (no network, no external files) from flow.json, or from base + head + diff.
import { readFileSync } from 'node:fs';

const asset = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');
const safeJson = (x) => JSON.stringify(x).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// overview: { actors, features } (the display order) turns the page into the whole-application view, with every flow in head grouped under its actor and feature
export function renderHtml({ head, base = null, diff = null, statuses = null, focus = [], title, snippets = { head: {}, base: {} }, overview = null, coverage = null } = {}) {
  const data = { head, base, diff, statuses, focus, snippets, title: title ?? head.project ?? 'flowdelta', ...(overview ? { overview } : {}), ...(coverage ? { coverage } : {}) };
  const pageTitle = String(data.title).replace(/[<&>]/g, '');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${pageTitle} · flow map</title>
<style>${asset('client.css')}</style></head>
<body><div id="app"></div>
<script id="flowdelta-data" type="application/json">${safeJson(data)}</script>
<script>${asset('client.js')}</script>
</body></html>
`;
}
