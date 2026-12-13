(function () {
  const D = JSON.parse(document.getElementById('flowmap-data').textContent);
  const NW = 238, NH = 42, GX = 104, GY = 14, PAD = 18, TOP = 30;
  const COLORS = { added: ['#e6f4ea', '#1e8e3e', '＋'], removed: ['#fce8e6', '#d93025', '－'], changed: ['#fef7e0', '#b06000', '✎'], moved: ['#e8f0fe', '#1a73e8', '↔'], ancestor: ['#f3e8fd', '#7b1fa2', '⚠'], same: ['#f4f5f7', '#9aa0a6', ''] };
  const LAYER = { ui: '#3d8361', client: '#7b5ea7', auth: '#b5651d', business: '#2a6f97', api: '#8a6d00', db: '#6b6b6b' };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const hasDiff = !!D.diff;
  const st = { flow: 0, view: hasDiff ? 'diff' : 'map', expanded: new Set(), selected: null, dev: -1 };

  const flows = D.head.flows;
  const curFlow = () => flows[st.flow];
  const baseFlow = () => (D.base ? D.base.flows.find((f) => f.id === curFlow().id) : null);
  const statusMaps = () => (D.statuses && D.statuses[curFlow().id]) || { base: {}, head: {} };
  const deviations = () => (hasDiff ? (D.diff.flows.find((f) => f.flowId === curFlow().id)?.deviations ?? []) : []);

  const walk = (n, f, parent) => { f(n, parent); n.children.forEach((c) => walk(c, f, n)); };
  const parents = (root) => { const m = new Map(); walk(root, (n, p) => m.set(n.id, p ? p.id : null)); return m; };
  const count = (n) => 1 + n.children.reduce((a, c) => a + count(c), 0);

  // display status: own status, or "ancestor" when unchanged but something below it changed
  function display(root, own) {
    const out = {};
    (function w(n) { const below = n.children.map(w).some(Boolean); const s = own[n.id] || 'same'; out[n.id] = s === 'same' && below ? 'ancestor' : s; return s !== 'same' || below; })(root);
    return out;
  }

  function defaultExpanded() {
    const set = new Set(), f = curFlow(), b = baseFlow(), maps = statusMaps();
    const trees = [[f.root, display(f.root, maps.head)]];
    if (b) trees.push([b.root, display(b.root, maps.base)]);
    let anyChange = false;
    for (const [root, disp] of trees) walk(root, (n) => { if (disp[n.id] && disp[n.id] !== 'same') { set.add(n.id); anyChange = true; } });
    if (!anyChange) { set.add(f.root.id); }
    D.focus.forEach((id) => { const p = parents(f.root); for (let c = id; c; c = p.get(c)) set.add(c); });
    return set;
  }

  function layout(root, expanded) {
    const nodes = []; let y = 0;
    (function place(n, d) {
      const open = expanded.has(n.id) && n.children.length;
      const item = { n, d, open, hidden: n.children.length && !open ? count(n) - 1 : 0, kids: [] };
      nodes.push(item);
      if (open) { n.children.forEach((c) => item.kids.push(place(c, d + 1))); item.y = (item.kids[0].y + item.kids.at(-1).y) / 2; }
      else { item.y = y; y += NH + GY; }
      return item;
    })(root, 0);
    return nodes;
  }

  function paneSvg(root, disp, side) {
    const nodes = layout(root, st.expanded);
    const W = (Math.max(...nodes.map((x) => x.d)) + 1) * (NW + GX) + PAD * 2, H = Math.max(...nodes.map((x) => x.y)) + NH + PAD + TOP;
    const X = (d) => PAD + d * (NW + GX), Y = (v) => v + TOP;
    const diff = st.view === 'diff';
    let s = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${side} flow map">`;
    nodes.forEach((p) => p.kids.forEach((c) => {
      const x1 = X(p.d) + NW, y1 = Y(p.y) + NH / 2, x2 = X(c.d), y2 = Y(c.y) + NH / 2, mx = (x1 + x2) / 2;
      const status = disp[c.n.id] || 'same', hot = diff && status !== 'same';
      s += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${hot ? COLORS[status][1] : '#c4c7cc'}" stroke-width="${hot ? 3.5 : 1.8}"${status === 'removed' ? ' stroke-dasharray="6 4"' : ''}/>`;
      if (c.n.edgeLabel) s += `<text x="${mx}" y="${(y1 + y2) / 2 - 5}" font-size="11" fill="#666" text-anchor="middle">${esc(clip(c.n.edgeLabel, 26))}</text>`;
    }));
    nodes.forEach((p) => {
      const n = p.n, status = diff ? (disp[n.id] || 'same') : 'same', [bg, bd, sym] = COLORS[status];
      const x = X(p.d), y = Y(p.y), sel = st.selected === n.id, lay = LAYER[n.layer] || '#5f6368';
      const rx = n.kind === 'outcome' ? NH / 2 : n.kind === 'entry' ? 7 : 11;
      const icon = { portal: '⤴ ', entry: '◖ ', outcome: n.outcome === 'error' ? '⛔ ' : '● ' }[n.kind] || '';
      const sub = n.kind === 'step' ? (n.testReach === false ? 'no test reaches this' : (n.layer || 'step')) : n.kind === 'outcome' ? n.outcome : n.kind === 'portal' ? 'goes to another flow' : n.kind;
      s += `<g class="node" data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.symbol || n.label)}${p.hidden ? ', ' + p.hidden + ' hidden steps' : ''}">`;
      s += `<title>${esc(n.symbol ? n.symbol + ': ' : '')}${esc(n.label)}${n.description ? ' — ' + esc(n.description) : ''}</title>`;
      s += `<rect class="box" x="${x}" y="${y}" width="${NW}" height="${NH}" rx="${rx}" fill="${diff ? bg : '#fff'}" stroke="${sel ? '#1a73e8' : diff ? bd : lay}" stroke-width="${sel ? 3 : status === 'same' ? 1.5 : 2.5}"${status === 'removed' ? ' stroke-dasharray="5 3"' : ''}/>`;
      if (!diff) s += `<rect x="${x}" y="${y}" width="6" height="${NH}" rx="3" fill="${lay}"/>`;
      const name = n.symbol || n.label, mono = n.symbol ? ' font-family="ui-monospace,SFMono-Regular,Menlo,monospace"' : '';
      s += `<text x="${x + 16}" y="${y + 17}" font-size="${n.symbol ? 12 : 12.5}" font-weight="600"${mono} fill="#202124">${sym ? sym + ' ' : ''}${icon}${esc(clip(name, (n.symbol ? 25 : 27) - (n.children.length ? 0 : 5)))}</text>`;
      s += `<text x="${x + 16}" y="${y + 32}" font-size="10.5" fill="${n.testReach === false ? '#c5221f' : '#80868b'}">${esc(sub)}</text>`;
      if (n.children.length) s += `<text x="${x + NW - 10}" y="${y + 17}" font-size="12" fill="#3c4043" text-anchor="end" font-weight="700">${p.open ? '◂' : '▸'}</text>${p.open ? '' : `<text x="${x + NW - 10}" y="${y + 32}" font-size="10.5" fill="#5f6368" text-anchor="end">+${p.hidden} steps</text>`}`;
      s += '</g>';
    });
    return s + '</svg>';
  }

  function render() {
    const f = curFlow(), b = baseFlow(), maps = statusMaps();
    const dispHead = display(f.root, maps.head), dispBase = b ? display(b.root, maps.base) : {};
    const diffView = hasDiff && st.view === 'diff';
    const devs = deviations(), sum = hasDiff ? D.diff.flows.find((x) => x.flowId === f.id)?.counts : null;
    const sel = st.selected ? find(st.selected) : null;
    app.innerHTML = `
      <header>
        <h1>${esc(D.title)}</h1>
        ${flows.length > 1 ? `<select id="flowSel" aria-label="Flow">${flows.map((x, i) => `<option value="${i}"${i === st.flow ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : ''}
        <span class="crumb">${esc(f.actor)} › ${esc(f.feature)} › <b>${esc(f.label)}</b> · trigger: ${esc(f.trigger.type)} “${esc(f.trigger.text)}”${f.touches ? ' · touches ' + esc(f.touches.join(', ')) : ''}</span>
        <span class="spacer"></span>
        ${hasDiff ? `<span class="seg"><button id="vMap" class="${diffView ? '' : 'on'}">Map</button><button id="vDiff" class="${diffView ? 'on' : ''}">Diff</button></span>` : ''}
        <button id="bFocus" title="Open only the changed area">${hasDiff ? 'Focus changes' : 'Reset'}</button>
        <button id="bAll">Expand all</button><button id="bNone">Collapse all</button>
      </header>
      <div class="main">
        <div class="panes">
          ${diffView ? `<div class="pane" id="paneBase"><span class="tag">BEFORE · ${esc(D.diff.base.ref)}</span>${b ? paneSvg(b.root, dispBase, 'before') : '<p class="hint" style="padding:30px">This flow does not exist before.</p>'}</div>
          <div class="pane" id="paneHead"><span class="tag">AFTER · ${esc(D.diff.head.ref)}</span>${paneSvg(f.root, dispHead, 'after')}</div>`
          : `<div class="pane" id="paneHead"><span class="tag">${hasDiff ? 'AFTER · ' + esc(D.diff.head.ref) : 'FLOW MAP'}</span>${paneSvg(f.root, dispHead, 'flow')}</div>`}
        </div>
        <aside>${sidePanel(sel, dispHead, dispBase)}</aside>
      </div>
      <footer>
        ${hasDiff ? `<b>${sum.added} added · ${sum.removed} removed · ${sum.changed} changed · ${sum.moved} moved · ${sum.unchanged} unchanged</b>
          &nbsp; <button id="dPrev" title="previous (k)">◀</button><button id="dNext" title="next (j)">▶</button><br>
          ${devs.length ? devs.map((d, i) => `<span class="dev${i === st.dev ? ' cur' : ''}" data-dev="${i}">${i + 1}. ${esc(d.pathLabels.slice(-3).join(' › '))} — ${d.change}${d.testReach === false ? ' <span class="bad">· no test</span>' : ''}</span>`).join('') : '<span class="hint">No differences in this flow.</span>'}<br>` : ''}
        <span class="legend">${hasDiff && diffView ? Object.entries(COLORS).filter(([k]) => k !== 'same').map(([k, v]) => `<span style="color:${v[1]}">${v[2]} ${k}</span>`).join('') : Object.entries(LAYER).map(([k, v]) => `<span style="color:${v}">■ ${k}</span>`).join('')}</span>
        <span class="hint">Click a node to open or close its next steps · ${hasDiff ? 'j / k jump between changes · ' : ''}red note = no test reaches the step</span>
      </footer>`;
    wire();
  }

  function find(id) { let hit = null; for (const root of [curFlow().root, baseFlow()?.root].filter(Boolean)) walk(root, (n) => { if (n.id === id && !hit) hit = n; }); return hit; }

  const snip = (side, n) => ((D.snippets && D.snippets[side] && D.snippets[side][curFlow().id]) || {})[n.id];
  const code = (x) => (x ? `<pre><code>${esc(x.text)}</code></pre><div class="hint">from line ${x.from}</div>` : '');
  function sidePanel(n, dispHead, dispBase) {
    if (!n) return `<p class="hint">Select a node to see what it does, the code behind it and whether a test reaches it.</p>`;
    const d = deviations().find((x) => x.path.at(-1) === n.id);
    const status = dispHead[n.id] || dispBase[n.id] || 'same';
    const after = snip('head', n), before = hasDiff ? snip('base', n) : null;
    const same = after && before && after.text === before.text;
    return `<h2 class="${n.symbol ? 'mono' : ''}">${esc(n.symbol || n.label)}</h2>
      <div><b>${n.symbol ? esc(n.label) : ''}</b></div>
      <div class="hint">${esc(n.kind)}${n.layer ? ' · layer: ' + esc(n.layer) : ''}${hasDiff ? ' · ' + status : ''}</div>
      ${n.description ? `<div class="k">What it does</div>${esc(n.description)}` : ''}
      <div class="k">Where</div><code>${esc(n.source.file)}:${n.source.line}${n.source.endLine ? '–' + n.source.endLine : ''}</code>
      <div class="k">Tests</div>${n.testReach === true ? '<span class="ok">a test reaches this step</span>' : n.testReach === false ? '<span class="bad">no test reaches this step</span>' : 'unknown'}
      ${n.linksTo ? `<div class="k">Goes to flow</div><code>${esc(n.linksTo)}</code>` : ''}
      ${d ? `<div class="k">Change</div>${esc(d.change)}${d.before ? `<br>before: <code>${esc(d.before.file)}:${d.before.line}</code> <code>${esc(d.before.hash.slice(0, 8))}</code>` : ''}${d.after ? `<br>after: <code>${esc(d.after.file)}:${d.after.line}</code> <code>${esc(d.after.hash.slice(0, 8))}</code>` : ''}` : ''}
      ${hasDiff && before && after && !same ? `<div class="k">Code before</div>${code(before)}<div class="k">Code after</div>${code(after)}`
        : after || before ? `<div class="k">Code</div>${code(after || before)}` : `<div class="k">Code</div><span class="hint">No snippet: the file or lines are not available here.</span>`}
      <div class="k">Steps below</div>${n.children.length ? n.children.length + ' direct, ' + (count(n) - 1) + ' in total' : 'none'}`;
  }

  function scrollToNode(id) {
    document.querySelectorAll('.pane').forEach((pane) => {
      const el = [...pane.querySelectorAll('.node')].find((e) => e.dataset.id === id);
      if (!el) return;
      const r = el.getBoundingClientRect(), c = pane.getBoundingClientRect();
      pane.scrollTo({ left: pane.scrollLeft + r.left - c.left - c.width / 2 + r.width / 2, top: pane.scrollTop + r.top - c.top - c.height / 2 + r.height / 2, behavior: 'smooth' });
    });
  }

  function focusDeviation(i) {
    const devs = deviations(); if (!devs.length) return;
    st.dev = (i + devs.length) % devs.length;
    const d = devs[st.dev], id = d.path.at(-1);
    d.path.forEach((p) => st.expanded.add(p));
    st.selected = id; render(); scrollToNode(id);
  }

  function toggle(id) {
    const n = find(id);
    if (n && n.children.length) { if (st.expanded.has(id)) st.expanded.delete(id); else st.expanded.add(id); }
    st.selected = id; render();
  }

  function wire() {
    const $ = (q) => document.querySelector(q);
    const sel = $('#flowSel'); if (sel) sel.onchange = () => { st.flow = +sel.value; st.expanded = defaultExpanded(); st.selected = null; st.dev = -1; render(); };
    if ($('#vMap')) { $('#vMap').onclick = () => { st.view = 'map'; render(); }; $('#vDiff').onclick = () => { st.view = 'diff'; render(); }; }
    $('#bFocus').onclick = () => { st.expanded = defaultExpanded(); st.selected = null; render(); const d = deviations()[0]; if (d) scrollToNode(d.path.at(-1)); };
    $('#bAll').onclick = () => { const s = new Set(); for (const r of [curFlow().root, baseFlow()?.root].filter(Boolean)) walk(r, (n) => s.add(n.id)); st.expanded = s; render(); };
    $('#bNone').onclick = () => { st.expanded = new Set([curFlow().root.id]); render(); };
    if ($('#dPrev')) { $('#dPrev').onclick = () => focusDeviation(st.dev - 1); $('#dNext').onclick = () => focusDeviation(st.dev + 1); }
    document.querySelectorAll('[data-dev]').forEach((e) => { e.onclick = () => focusDeviation(+e.dataset.dev); });
    document.querySelectorAll('.node').forEach((e) => {
      e.onclick = () => toggle(e.dataset.id);
      e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(e.dataset.id); } };
    });
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.target.closest && ev.target.closest('select,input')) return;
    if (ev.key === 'j') focusDeviation(st.dev + 1); else if (ev.key === 'k') focusDeviation(st.dev - 1);
  });

  st.expanded = defaultExpanded();
  render();
  const first = deviations()[0];
  if (first) setTimeout(() => { st.dev = 0; scrollToNode(first.path.at(-1)); render(); scrollToNode(first.path.at(-1)); }, 0);
  else if (D.focus[0]) setTimeout(() => scrollToNode(D.focus[0]), 0);
})();
