(function () {
  const D = JSON.parse(document.getElementById('flowdelta-data').textContent);
  const NW = 252, NH = 54, GX = 100, GY = 16, PAD = 26, TOP = 34;
  const LAYER = { ui: '#0f9d58', client: '#7e57c2', auth: '#ef6c00', business: '#1565c0', api: '#b8860b', db: '#546e7a' };
  const STATUS = { added: ['#e6f4ea', '#1e8e3e', '+'], removed: ['#fce8e6', '#d93025', '−'], changed: ['#fff3cd', '#b06000', '✎'], moved: ['#e3efff', '#1a73e8', '↔'], ancestor: ['#f3e8fd', '#7b1fa2', '•'] };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const hasDiff = !!D.diff;
  const st = { flow: 0, view: hasDiff ? 'diff' : 'map', expanded: new Set(), selected: null, dev: -1, rootId: null, zoom: 1, cov: false, back: [] };   // rootId: overview mode, the node the view starts from (null = the whole application); back: the portals followed, newest last, so "Back" returns to the one that was clicked

  const COV = D.coverage || null;   // { head, base? }: which files the flows point at
  const OV = D.overview || null;   // overview mode: every flow in one tree, application > actor > feature > flow > steps
  let flows = D.head.flows;
  const curFlow = () => flows[st.flow];
  const baseFlow = () => (D.base ? D.base.flows.find((f) => f.id === curFlow().id) : null);
  const statusMaps = () => (D.statuses && D.statuses[curFlow().id]) || { base: {}, head: {} };
  const deviations = () => (hasDiff ? (D.diff.flows.find((f) => f.flowId === curFlow().id)?.deviations ?? []) : []);
  const walk = (n, f, parent) => { f(n, parent); n.children.forEach((c) => walk(c, f, n)); };
  const count = (n) => 1 + n.children.reduce((a, c) => a + count(c), 0);
  const parentsOf = (root) => { const m = new Map(); walk(root, (n, p) => m.set(n.id, p || null)); return m; };
  const find = (id) => { let hit = null; for (const r of [curFlow().root, baseFlow()?.root].filter(Boolean)) walk(r, (n) => { if (n.id === id && !hit) hit = n; }); return hit; };
  const viewRoot = () => (st.rootId && find(st.rootId)) || curFlow().root;
  const allIds = () => { const s = new Set(); for (const r of [viewRoot(), baseFlow()?.root].filter(Boolean)) walk(r, (n) => s.add(n.id)); return s; };

  function display(root, own) {
    const out = {};
    (function w(n) { const below = n.children.map(w).some(Boolean); const s = own[n.id] || 'same'; out[n.id] = s === 'same' && below ? 'ancestor' : s; return s !== 'same' || below; })(root);
    return out;
  }
  const diffView = () => hasDiff && st.view === 'diff';

  // map view: everything open. diff view: only the changed area open, unchanged siblings closed.
  function defaultExpanded() {
    if (OV) {   // under a group: groups open, flows closed. From a flow or a step: everything below it open
      if (viewRoot().kind !== 'group') return allIds();
      const set = new Set(); walk(viewRoot(), (n) => { if (n.kind === 'group') set.add(n.id); }); return set;
    }
    if (!diffView()) return allIds();
    const set = new Set(), f = curFlow(), b = baseFlow(), maps = statusMaps();
    const trees = [[f.root, display(f.root, maps.head)]];
    if (b) trees.push([b.root, display(b.root, maps.base)]);
    for (const [root, disp] of trees) walk(root, (n) => { if (disp[n.id] && disp[n.id] !== 'same') set.add(n.id); });
    if (!set.size) set.add(f.root.id);
    return set;
  }

  function layout(root) {
    const nodes = []; let y = 0;
    (function place(n, d) {
      const open = st.expanded.has(n.id) && n.children.length;
      const item = { n, d, open, hidden: n.children.length && !open ? count(n) - 1 : 0, kids: [] };
      nodes.push(item);
      if (open) { n.children.forEach((c) => item.kids.push(place(c, d + 1))); item.y = (item.kids[0].y + item.kids.at(-1).y) / 2; }
      else { item.y = y; y += NH + GY; }
      return item;
    })(root, 0);
    return nodes;
  }

  // One synthetic flow whose tree is the whole application. Node ids are prefixed with the flow id so they stay unique; `orig` and `flowId` find the code snippet again.
  function overviewFlow() {
    const all = D.head.flows, ids = new Set(all.map((f) => f.id));
    const clone = (n, f) => ({ ...n, id: f.id + '::' + n.id, orig: n.id, flowId: f.id, jump: n.linksTo && ids.has(n.linksTo) ? 'flow::' + n.linksTo : undefined, children: n.children.map((c) => clone(c, f)) });
    const inOrder = (known, found) => [...known.filter((x) => found.includes(x)), ...found.filter((x) => !known.includes(x))];
    const group = (id, label, level, children) => ({ id, kind: 'group', level, label, chip: level, children });
    const flowNode = (f) => ({ ...clone(f.root, f), id: 'flow::' + f.id, symbol: undefined, label: f.label.replace(new RegExp(' \\(' + f.actor.toLowerCase() + '\\)$', 'i'), ''), description: f.description, trigger: f.trigger, touches: f.touches, chip: 'flow', flowNode: true });
    const actors = inOrder(OV.actors || [], [...new Set(all.map((f) => f.actor))]);
    const root = group('app', D.head.project || D.title, 'application', actors.map((a) => {
      const own = all.filter((f) => f.actor === a);
      return group('actor::' + a, a, 'actor', inOrder(OV.features || [], [...new Set(own.map((f) => f.feature))]).map((ft) => group('feature::' + a + '::' + ft, ft, 'feature', own.filter((f) => f.feature === ft).map(flowNode))));
    }));
    return { id: 'overview', label: 'Whole application', actor: '', feature: '', trigger: { type: '', text: '' }, root, total: all.length, actors: actors.length };
  }

  const ICON = {
    play: (x, y, c) => `<path d="M${x},${y} L${x + 9},${y + 5.5} L${x},${y + 11} Z" fill="${c}"/>`,
    check: (x, y, c) => `<path d="M${x},${y + 6} L${x + 4},${y + 10} L${x + 11},${y + 1}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    cross: (x, y, c) => `<path d="M${x},${y} L${x + 10},${y + 10} M${x + 10},${y} L${x},${y + 10}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`,
    out: (x, y, c) => `<path d="M${x},${y + 11} L${x + 10},${y + 1} M${x + 3},${y} H${x + 11} V${y + 8}" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  };

  function nodeShape(n, x, y, fill, stroke, sw, uid) {
    if (n.kind === 'portal') {
      const cut = 16;
      return `<polygon class="box" points="${x + cut},${y} ${x + NW - cut},${y} ${x + NW},${y + NH / 2} ${x + NW - cut},${y + NH} ${x + cut},${y + NH} ${x},${y + NH / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    }
    if (n.kind === 'entry' || n.kind === 'outcome' || n.kind === 'group') return `<rect class="box" x="${x}" y="${y}" width="${NW}" height="${NH}" rx="${NH / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
    const bar = LAYER[n.layer] || '#9aa0a6';
    return `<clipPath id="${uid}"><rect x="${x}" y="${y}" width="${NW}" height="${NH}" rx="9"/></clipPath>`
      + `<rect class="box" x="${x}" y="${y}" width="${NW}" height="${NH}" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
      + `<rect x="${x}" y="${y}" width="10" height="${NH}" fill="${bar}" clip-path="url(#${uid})"/>`;
  }

  // untested nodes get a dashed red outline just outside the node, in the node's shape. Tested and unknown nodes stay plain: only the gaps stand out
  const UNTESTED = '#d93025';
  function testRing(n, x, y) {
    if (n.testReach !== false) return '';
    const p = 4.5, dash = 'stroke-width="2" stroke-dasharray="6 4" stroke-linecap="round" stroke-linejoin="round"';
    if (n.kind === 'portal') { const cut = 16; return `<polygon class="testring" aria-hidden="true" points="${x + cut},${y - p} ${x + NW - cut},${y - p} ${x + NW + p},${y + NH / 2} ${x + NW - cut},${y + NH + p} ${x + cut},${y + NH + p} ${x - p},${y + NH / 2}" fill="none" stroke="${UNTESTED}" ${dash}/>`; }
    const rx = n.kind === 'entry' || n.kind === 'outcome' ? NH / 2 + p : 9 + p;
    return `<rect class="testring" aria-hidden="true" x="${x - p}" y="${y - p}" width="${NW + 2 * p}" height="${NH + 2 * p}" rx="${rx}" fill="none" stroke="${UNTESTED}" ${dash}/>`;
  }

  function paneSvg(root, disp, side) {
    const nodes = layout(root), byId = new Map(nodes.map((p) => [p.n.id, p]));
    const dv = diffView(), parents = parentsOf(root);
    const pathIds = new Set(); for (let c = st.selected && parents.has(st.selected) ? st.selected : null; c; c = parents.get(c)?.id) pathIds.add(c);
    const nextIds = new Set((st.selected && byId.get(st.selected)?.open ? byId.get(st.selected).n.children.map((c) => c.id) : []));
    const W = (Math.max(...nodes.map((p) => p.d)) + 1) * (NW + GX) + PAD * 2, H = Math.max(...nodes.map((p) => p.y)) + NH + PAD + TOP;
    const X = (d) => PAD + d * (NW + GX), Y = (v) => v + TOP;
    let s = `<svg width="${Math.round(W * st.zoom)}" height="${Math.round(H * st.zoom)}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="group" aria-label="${side} flow map">`;
    // changed area: a soft shaded region behind each cluster of connected changed steps
    if (dv) {
      const changed = (id) => { const k = disp[id] || 'same'; return k !== 'same' && k !== 'ancestor'; };
      const group = new Map(); nodes.forEach((q) => { if (changed(q.n.id)) group.set(q.n.id, q.n.id); });
      const root0 = (id) => { while (group.get(id) !== id) id = group.get(id); return id; };
      nodes.forEach((q) => q.kids.forEach((c) => { if (changed(q.n.id) && changed(c.n.id)) group.set(root0(c.n.id), root0(q.n.id)); }));
      const boxes = new Map();
      nodes.forEach((q) => {
        if (!changed(q.n.id)) return;
        const g = root0(q.n.id), b = boxes.get(g) || { x1: 1e9, y1: 1e9, x2: -1e9, y2: -1e9 };
        b.x1 = Math.min(b.x1, X(q.d)); b.y1 = Math.min(b.y1, Y(q.y)); b.x2 = Math.max(b.x2, X(q.d) + NW); b.y2 = Math.max(b.y2, Y(q.y) + NH);
        boxes.set(g, b);
      });
      boxes.forEach((b) => {
        s += `<rect class="area" x="${b.x1 - 20}" y="${b.y1 - 24}" width="${b.x2 - b.x1 + 52}" height="${b.y2 - b.y1 + 46}" rx="18" fill="#fff4cc" fill-opacity=".75" stroke="#f2b600" stroke-opacity=".7" stroke-width="1.5" stroke-dasharray="7 5"/>`
          + `<text x="${b.x1 - 8}" y="${b.y1 - 9}" font-size="10.5" font-weight="700" letter-spacing=".06em" fill="#9a6b00">CHANGED AREA</text>`;
      });
    }
    nodes.forEach((p) => p.kids.forEach((c) => {
      const x1 = X(p.d) + NW, y1 = Y(p.y) + NH / 2, x2 = X(c.d), y2 = Y(c.y) + NH / 2, mx = (x1 + x2) / 2;
      const status = disp[c.n.id] || 'same', hot = dv && status !== 'same';
      const onPath = pathIds.has(c.n.id) && pathIds.has(p.n.id), isNext = p.n.id === st.selected;
      const col = onPath || isNext ? '#1a73e8' : hot ? STATUS[status][1] : '#b9bdc3';
      const w = onPath ? 4 : isNext ? 3.2 : hot ? 3.6 : 2;
      s += `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${col}" stroke-width="${w}"${status === 'removed' ? ' stroke-dasharray="6 4"' : isNext && !onPath ? ' stroke-dasharray="2 5" stroke-linecap="round"' : ''}/>`;
      if (c.n.edgeLabel) { const lx = mx, ly = (y1 + y2) / 2 - 6, t = clip(c.n.edgeLabel, 26); s += `<text x="${lx}" y="${ly}" font-size="11" text-anchor="middle" fill="#555" stroke="#fcfcfd" stroke-width="4" paint-order="stroke">${esc(t)}</text>`; }
    }));
    nodes.forEach((p, i) => {
      const n = p.n, status = dv ? (disp[n.id] || 'same') : 'same', sel = st.selected === n.id;
      const x = X(p.d), y = Y(p.y), layerCol = LAYER[n.layer] || '#9aa0a6';
      const isEntry = n.kind === 'entry', isOk = n.kind === 'outcome' && n.outcome !== 'error', isErr = n.kind === 'outcome' && n.outcome === 'error', isPortal = n.kind === 'portal';
      let fill = '#fff', stroke = '#9aa0a6', ink = '#202124', icon = '';
      if (isEntry) { fill = '#263238'; stroke = '#263238'; ink = '#fff'; icon = ICON.play(x + 20, y + NH / 2 - 5.5, '#fff'); }
      else if (isOk) { fill = '#e6f4ea'; stroke = '#1e8e3e'; icon = ICON.check(x + 20, y + NH / 2 - 5.5, '#1e8e3e'); }
      else if (isErr) { fill = '#fce8e6'; stroke = '#d93025'; icon = ICON.cross(x + 20, y + NH / 2 - 5, '#d93025'); }
      else if (isPortal) { fill = '#e0f7fa'; stroke = '#00838f'; icon = ICON.out(x + 24, y + NH / 2 - 5.5, '#00838f'); }
      else if (n.kind === 'group') { const app = n.level === 'application'; fill = app ? '#263238' : n.level === 'actor' ? '#e8eaf0' : '#f1f3f4'; stroke = app ? '#263238' : n.level === 'actor' ? '#5c6bc0' : '#9aa0a6'; ink = app ? '#fff' : '#202124'; }
      else { fill = layerCol + '14'; stroke = layerCol; }
      if (n.flowNode) { fill = '#fff'; stroke = '#263238'; ink = '#202124'; icon = ICON.play(x + 20, y + NH / 2 - 5.5, '#263238'); }
      if (dv && status !== 'same' && status !== 'ancestor') {
        fill = STATUS[status][0]; stroke = STATUS[status][1];
        if (isEntry) { ink = '#202124'; icon = ICON.play(x + 20, y + NH / 2 - 5.5, '#202124'); }   // the dark start pill turns light, so its text and icon go dark
      }
      const sw = sel ? 3.5 : dv && status !== 'same' && status !== 'ancestor' ? 3 : 2;
      s += `<g class="node${sel ? ' sel' : ''}"${dv && (status === 'same') ? ' opacity=".72"' : ''} data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.symbol || n.label)}${p.hidden ? ', ' + p.hidden + ' hidden steps' : ''}">`;
      s += `<title>${esc(n.symbol ? n.symbol + ': ' : '')}${esc(n.label)}${n.description ? ' — ' + esc(n.description) : ''}</title>`;
      s += testRing(n, x, y);
      if (sel) s += `<rect x="${x - 10}" y="${y - 10}" width="${NW + 20}" height="${NH + 20}" rx="${n.kind === 'step' ? 19 : NH / 2 + 10}" fill="none" stroke="#1a73e8" stroke-opacity=".35" stroke-width="5"/>`;
      s += nodeShape(n, x, y, fill, sel ? '#1a73e8' : stroke, sw, `${side}-${i}`);
      const tx = x + (n.kind === 'step' || n.kind === 'group' ? 22 : 42), name = n.symbol || n.label, mono = n.symbol ? ' font-family="ui-monospace,SFMono-Regular,Menlo,monospace"' : '';
      const room = n.kind === 'step' || n.kind === 'group' ? 27 : n.flowNode ? 25 : 22;
      s += icon + `<text x="${tx}" y="${y + 22}" font-size="${n.symbol ? 12.5 : 13}" font-weight="700"${mono} fill="${ink}">${esc(clip(name, room - (n.children.length && !n.flowNode ? 3 : 0)))}</text>`;
      // second line: layer / kind chip, then test note
      const chipText = n.chip || n.layer || (isEntry ? 'start' : isPortal ? 'goes to flow' : isErr ? 'error' : isOk ? 'done' : n.kind);
      const chipCol = n.kind === 'group' ? '#78909c' : n.flowNode ? '#546e7a' : n.layer ? layerCol : isEntry ? '#90a4ae' : isErr ? '#d93025' : isOk ? '#1e8e3e' : isPortal ? '#00838f' : '#757575';
      const cw = chipText.length * 6.1 + 14;
      s += `<rect x="${tx}" y="${y + 29}" width="${cw}" height="16" rx="8" fill="${chipCol}"/><text x="${tx + cw / 2}" y="${y + 40.5}" font-size="10" font-weight="700" fill="#fff" text-anchor="middle">${esc(chipText)}</text>`;
      if (n.testReach === false) s += `<text x="${tx + cw + 7}" y="${y + 40.5}" font-size="10.5" font-weight="700" fill="#c5221f">no test</text>`;
      else if (n.testReach === true && n.kind === 'step') s += `<text x="${tx + cw + 7}" y="${y + 40.5}" font-size="10.5" fill="#6b7280">tested</text>`;
      s += '</g>';
      if (dv && status !== 'same') s += `<g class="badge"><circle cx="${x + 2}" cy="${y + 2}" r="11" fill="${STATUS[status][1]}" stroke="#fff" stroke-width="2"/><text x="${x + 2}" y="${y + 6.5}" font-size="13" font-weight="800" fill="#fff" text-anchor="middle">${STATUS[status][2]}</text></g>`;
      // expand / collapse control, on the right edge of the node
      if (n.children.length) {
        const cx = x + NW, cy = y + NH / 2;
        s += `<g class="tog" data-toggle="${esc(n.id)}" role="button" tabindex="0" aria-label="${p.open ? 'Collapse' : 'Expand'} ${esc(n.symbol || n.label)}"><title>${p.open ? 'Collapse the steps after this one' : 'Show the ${p.hidden} steps after this one'.replace('${p.hidden}', p.hidden)}</title>`
          + (p.open ? `<circle cx="${cx}" cy="${cy}" r="11" fill="#fff" stroke="#5f6368" stroke-width="2"/><path d="M${cx - 5},${cy} H${cx + 5}" stroke="#3c4043" stroke-width="2.4" stroke-linecap="round"/>`
            : `<circle cx="${cx}" cy="${cy}" r="12.5" fill="#3c4043" stroke="#fff" stroke-width="2"/><text x="${cx}" y="${cy + 4.5}" font-size="12" font-weight="800" fill="#fff" text-anchor="middle">${p.hidden}</text>`) + '</g>';
      }
    });
    return s + '</svg>';
  }

  const legendHtml = () => {
    const layers = Object.entries(LAYER).map(([k, v]) => `<span><i class="sw" style="background:${v}"></i>${k}</span>`).join('');
    const shapes = OV ? `<span><i class="sh pill dark"></i>application</span><span><i class="sh pill"></i>actor, feature, flow</span><span><i class="sh rect"></i>step</span><span><i class="sh hex"></i>another flow</span><span><i class="sh pill okc"></i>done</span><span><i class="sh pill errc"></i>error</span>` : `<span><i class="sh pill dark"></i>start</span><span><i class="sh rect"></i>step</span><span><i class="sh hex"></i>another flow</span><span><i class="sh pill okc"></i>done</span><span><i class="sh pill errc"></i>error</span>`;
    const stat = diffView() ? '<span><i class="area"></i>changed area</span>' + Object.entries(STATUS).map(([k, v]) => `<span><i class="dot" style="background:${v[1]}">${v[2]}</i>${k}</span>`).join('') : '';
    const tests = '<span><i class="ring no"></i>no test</span><span class="mut">no outline: tested, or not known</span>';
    return `<div class="legend"><b>Layer</b> ${layers}<b>Shape</b> ${shapes}<b>Tests</b> ${tests}${stat ? '<b>Change</b> ' + stat : ''}</div>`;
  };

  // the way down from the application to the node the view starts from, each part a link back to that level
  function crumbs() {
    const parents = parentsOf(curFlow().root), trail = [];
    for (let n = viewRoot(); n; n = parents.get(n.id)) trail.unshift(n);
    const below = []; walk(viewRoot(), (n) => { if (n.flowNode) below.push(n); });
    const links = trail.map((n, i) => (i === trail.length - 1 ? `<b>${esc(n.label)}</b>` : `<a href="#" data-root="${esc(n.id)}">${esc(n.label)}</a>`)).join(' › ');
    return `${links} · ${below.length} flow${below.length === 1 ? '' : 's'}${st.rootId ? '' : ' · right-click anything and choose “Show flow from here”'}`;
  }
  function setRoot(id) {
    st.rootId = id && id !== curFlow().root.id ? id : null; st.selected = null; st.expanded = defaultExpanded(); render();
    document.querySelectorAll('.pane').forEach((p) => p.scrollTo(0, 0));
  }
  const inView = (id) => { let hit = false; walk(viewRoot(), (n) => { if (n.id === id) hit = true; }); return hit; };
  // follow a portal: remember where from, so "Back" can return to that exact step
  function followPortal(fromId, toId) {
    if (fromId) st.back.push({ from: fromId, to: toId });
    if (!inView(toId)) { st.rootId = null; st.expanded = defaultExpanded(); }
    st.expanded.add(toId); go(toId);
  }
  function goBack() { const b = st.back.pop(); if (b) go(b.from); else render(); }
  const backNode = () => (st.back.length ? find(st.back.at(-1).from) : null);
  function hideMenu() { const m = document.getElementById('ctx'); if (m) m.remove(); }
  function showMenu(x, y, id) {
    hideMenu();
    const n = find(id), m = document.createElement('div'); m.id = 'ctx'; m.setAttribute('role', 'menu');
    const here = id === viewRoot().id;
    const target = n.jump ? find(n.jump) : null, from = backNode();
    const items = [
      target ? `<button role="menuitem" data-act="jump" class="go">Go to flow: <b>${esc(target.label)}</b> ▸</button>` : '',
      from ? `<button role="menuitem" data-act="back" class="go">◂ Back to <b>${esc(nameOf(from))}</b></button>` : '',
      n.children.length && !here ? `<button role="menuitem" data-act="root">Show flow from here</button>` : '',
      st.rootId ? `<button role="menuitem" data-act="whole">Show entire view</button>` : '',
    ].filter(Boolean);
    m.innerHTML = items.length ? items.join('') : `<button role="menuitem" disabled>Nothing below this step</button>`;
    m.style.left = Math.min(x, innerWidth - 300) + 'px'; m.style.top = Math.min(y, innerHeight - 140) + 'px';
    m.onclick = (ev) => { const b = ev.target.closest('button'), a = b && b.dataset.act; hideMenu(); if (a === 'root') setRoot(id); if (a === 'whole') setRoot(null); if (a === 'jump') followPortal(id, n.jump); if (a === 'back') goBack(); };
    document.body.appendChild(m);
  }

  // zoom: the drawing is scaled through its viewBox; the point at the middle of the pane stays put
  const ZOOMS = [0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 2, 2.5];
  function zoomTo(z, anchor) {
    z = Math.min(ZOOMS[ZOOMS.length - 1], Math.max(ZOOMS[0], z)); if (z === st.zoom) return;
    const k = z / st.zoom, spots = {};
    document.querySelectorAll('.pane').forEach((p) => {
      const ax = anchor ? anchor.x : p.clientWidth / 2, ay = anchor ? anchor.y : p.clientHeight / 2;
      spots[p.id] = [(p.scrollLeft + ax) * k - ax, (p.scrollTop + ay) * k - ay];
    });
    st.zoom = z; render();
    document.querySelectorAll('.pane').forEach((p) => { if (spots[p.id]) p.scrollTo(spots[p.id][0], spots[p.id][1]); });
  }
  const zoomStep = (dir) => zoomTo(dir > 0 ? (ZOOMS.find((v) => v > st.zoom + 1e-6) || st.zoom) : ([...ZOOMS].reverse().find((v) => v < st.zoom - 1e-6) || st.zoom));
  function fitWidth() {
    const pane = document.querySelector('.pane'), svg = pane && pane.querySelector('svg'); if (!svg) return;
    const w = svg.viewBox.baseVal.width; zoomTo(Math.min(1, Math.max(ZOOMS[0], (pane.clientWidth - 8) / w)));
  }

  // ---- coverage panel: what the flows cover, and (in a diff) how that moved between before and after
  const pct = (c) => (c.inScope ? Math.round((c.covered.length / c.inScope) * 100) : 100);
  const fileList = (files, cls = '') => files.length ? `<ul class="covl ${cls}">${files.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="hint">none</p>';
  const fnKey = (g) => g.file + '::' + g.name;
  function covBlock(c, label) {
    return `<h4>${label} · ${pct(c)}%</h4><div class="bar"><i style="width:${pct(c)}%"></i></div>
      <p class="hint">${c.covered.length} of ${c.inScope} files in scope are in a flow · ${c.ignored.length} ignored on purpose</p>
      <h5>In no flow (${c.uncovered.length})</h5>${fileList(c.uncovered)}
      <details><summary>Functions in mapped files that no step covers (${c.gaps.length})</summary><ul class="covl">${c.gaps.map((g) => `<li>${esc(g.file)}${g.line ? ':' + g.line : ''} <b>${esc(g.name)}</b></li>`).join('')}</ul></details>
      <details><summary>Ignored on purpose (${c.ignored.length})</summary><ul class="covl">${c.ignored.map((i) => `<li>${esc(i.file)}<br><span class="hint">${esc(i.reason || '')}</span></li>`).join('')}</ul></details>`;
  }
  // overview, started from a node: the files the flows under it point at, and the functions in them no step covers
  function subtreeCov() {
    const steps = new Map(), flowIds = new Set();
    walk(viewRoot(), (n) => { if (n.kind === 'group' || !n.source) return; steps.set(n.source.file, (steps.get(n.source.file) || 0) + 1); if (n.flowId) flowIds.add(n.flowId); });
    const files = [...steps.keys()].sort(), set = new Set(files), h = COV.head;
    return { files, steps, flows: flowIds.size, gaps: h.gaps.filter((g) => set.has(g.file)), pct: h.inScope ? Math.round((files.filter((f) => h.covered.includes(f)).length / h.inScope) * 100) : 0 };
  }
  function covSubtree() {
    const c = subtreeCov(), trail = crumbs().replace(/ · .*$/, '').replace(/<[^>]+>/g, '');
    return `<div class="covhead"><b>Coverage</b><button id="covClose" aria-label="Close">✕</button></div>
      <p class="hint">For <b>${esc(trail)}</b> only: the files its ${c.flows} flow${c.flows === 1 ? '' : 's'} point at. Files that no flow reaches belong to the whole application: use <a href="#" id="covWhole">Show entire view</a> for them.</p>
      <h4>${c.files.length} file${c.files.length === 1 ? '' : 's'} · ${c.pct}% of the ${COV.head.inScope} in scope</h4><div class="bar"><i style="width:${c.pct}%"></i></div>
      <h5>Files these flows touch</h5><ul class="covl">${c.files.map((f) => `<li>${esc(f)} <span class="hint">${c.steps.get(f)} step${c.steps.get(f) === 1 ? '' : 's'}</span></li>`).join('')}</ul>
      <h5 class="bad">Functions in those files that no step covers (${c.gaps.length})</h5>${c.gaps.length ? `<ul class="covl bad">${c.gaps.map((g) => `<li>${esc(g.file)} <b>${esc(g.name)}</b></li>`).join('')}</ul>` : '<p class="hint">none</p>'}`;
  }
  function covPanel() {
    if (OV && st.rootId) return `<div id="covpanel" role="dialog" aria-label="Coverage">${covSubtree()}</div>`;
    const h = COV.head, b = COV.base;
    let body;
    if (b) {
      const bu = new Set(b.uncovered), hu = new Set(h.uncovered), bc = new Set(b.covered), hc = new Set(h.covered);
      const bg = new Set(b.gaps.map(fnKey)), hg = new Set(h.gaps.map(fnKey));
      const newlyUncovered = h.uncovered.filter((f) => !bu.has(f)), nowCovered = h.covered.filter((f) => !bc.has(f)), stillUncovered = h.uncovered.filter((f) => bu.has(f));
      const newFns = h.gaps.filter((g) => !bg.has(fnKey(g))), doneFns = b.gaps.filter((g) => !hg.has(fnKey(g)));
      const d = pct(h) - pct(b);
      body = `<div class="cmp"><div><b>Before</b><br><span class="big">${pct(b)}%</span><br><span class="hint">${b.covered.length}/${b.inScope} files</span></div><div class="arrow">→</div><div><b>After</b><br><span class="big">${pct(h)}%</span><br><span class="hint">${h.covered.length}/${h.inScope} files</span></div><div class="delta ${d < 0 ? 'down' : d > 0 ? 'up' : ''}">${d > 0 ? '+' : ''}${d} pt</div></div>
        <h5 class="bad">New code in no flow (${newlyUncovered.length})</h5>${fileList(newlyUncovered, 'bad')}
        <h5 class="good">Now in a flow (${nowCovered.length})</h5>${fileList(nowCovered, 'good')}
        <h5 class="bad">New functions no step covers (${newFns.length})</h5>${newFns.length ? `<ul class="covl bad">${newFns.map((g) => `<li>${esc(g.file)}${g.line ? ':' + g.line : ''} <b>${esc(g.name)}</b></li>`).join('')}</ul>` : '<p class="hint">none</p>'}
        <h5 class="good">Functions now covered or removed (${doneFns.length})</h5>${doneFns.length ? `<ul class="covl good">${doneFns.map((g) => `<li>${esc(g.file)} <b>${esc(g.name)}</b></li>`).join('')}</ul>` : '<p class="hint">none</p>'}
        <details><summary>Still in no flow (${stillUncovered.length})</summary>${fileList(stillUncovered)}</details>
        <details><summary>Full report: after</summary>${covBlock(h, 'After')}</details>
        <details><summary>Full report: before</summary>${covBlock(b, 'Before')}</details>`;
    } else body = covBlock(h, 'Coverage');
    return `<div id="covpanel" role="dialog" aria-label="Coverage"><div class="covhead"><b>Coverage</b><button id="covClose" aria-label="Close">✕</button></div>
      <p class="hint">Files in scope that a flow's step points at. Gaps are code a reviewer must read without a map${b ? '. Before and after use the maps and tags at each version' : ''}.</p>${body}</div>`;
  }

  function render() {
    const keep = {}; document.querySelectorAll('.pane').forEach((p) => { keep[p.id] = [p.scrollLeft, p.scrollTop]; });
    const f = curFlow(), b = baseFlow(), maps = statusMaps(), dv = diffView();
    const dispHead = display(f.root, maps.head), dispBase = b ? display(b.root, maps.base) : {};
    const devs = deviations(), sum = hasDiff ? D.diff.flows.find((x) => x.flowId === f.id)?.counts : null;
    const sel = st.selected ? find(st.selected) : null;
    app.innerHTML = `
      <header>
        <h1>${esc(D.title)}</h1>
        ${flows.length > 1 ? `<select id="flowSel" aria-label="Flow">${flows.map((x, i) => `<option value="${i}"${i === st.flow ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : ''}
        ${OV ? `<span class="crumb">${crumbs()}</span>`
          : `<span class="crumb">${esc(f.actor)} › ${esc(f.feature)} › <b>${esc(f.label)}</b> · trigger: ${esc(f.trigger.type)} “${esc(f.trigger.text)}”${f.touches ? ' · touches ' + esc(f.touches.join(', ')) : ''}</span>`}
        <span class="spacer"></span>
        ${hasDiff ? `<span class="seg"><button id="vMap" class="${dv ? '' : 'on'}">Map</button><button id="vDiff" class="${dv ? 'on' : ''}">Diff</button></span>` : ''}
        ${dv ? '<button id="bFocus" title="Open only the changed area">Focus changes</button>' : ''}
        ${OV && backNode() ? `<button id="bBack" class="back-btn" title="Return to the portal you came from (key B)">◂ Back to <b>${esc(nameOf(backNode()))}</b></button>` : ''}
        ${OV && st.rootId ? '<button id="bWhole" title="Back to every flow in the application">Show entire view</button>' : ''}${OV ? '<button id="bReset" title="Open down to the flows, flows closed">Show flows</button>' : ''}${COV ? `<button id="bCov" class="${st.cov ? 'on' : ''}" title="What the flows cover">Coverage ${OV && st.rootId ? subtreeCov().files.length + ' files' : (COV.base ? pct(COV.base) + '% → ' : '') + pct(COV.head) + '%'}</button>` : ''}<span class="zoom" role="group" aria-label="Zoom"><button id="zOut" title="Zoom out (-)" aria-label="Zoom out">−</button><button id="zFit" title="Fit to width (0 resets to 100%)">${Math.round(st.zoom * 100)}%</button><button id="zIn" title="Zoom in (+)" aria-label="Zoom in">+</button></span><button id="bAll">Expand all</button><button id="bNone">Collapse all</button>
      </header>
      <div class="main">
        <div class="panes">
          ${dv ? `<div class="pane" id="paneBase"><span class="tag">BEFORE · ${esc(D.diff.base.ref)}</span>${b ? paneSvg(b.root, dispBase, 'before') : '<p class="hint" style="padding:30px">This flow does not exist before.</p>'}</div>
          <div class="pane" id="paneHead"><span class="tag">AFTER · ${esc(D.diff.head.ref)}</span>${paneSvg(f.root, dispHead, 'after')}</div>`
          : `<div class="pane" id="paneHead"><span class="tag">${hasDiff ? 'AFTER · ' + esc(D.diff.head.ref) : 'FLOW MAP'}</span>${paneSvg(viewRoot(), dispHead, 'flow')}</div>`}
        </div>
        ${sel ? `<aside><button id="sideClose" class="sideclose" aria-label="Close details" title="Close (Esc)">✕</button>${sidePanel(sel, dispHead, dispBase)}</aside>` : ''}
      </div>
      ${COV && st.cov ? covPanel() : ''}
      <footer>
        ${hasDiff && dv ? `<b>${sum.added} added · ${sum.removed} removed · ${sum.changed} changed · ${sum.moved} moved · ${sum.unchanged} unchanged</b>
          &nbsp; <button id="dPrev" title="previous change (k)">◀</button><button id="dNext" title="next change (j)">▶</button><br>
          ${devs.length ? devs.map((d, i) => `<span class="dev${i === st.dev ? ' cur' : ''}" data-dev="${i}">${i + 1}. ${esc(d.pathLabels.slice(-3).join(' › '))} — ${d.change}${d.testReach === false ? ' <span class="bad">· no test</span>' : ''}</span>`).join('') : '<span class="hint">No differences in this flow.</span>'}<br>` : ''}
        ${legendHtml()}
        <span class="hint">Click a step to follow the flow to what comes next · use the ⊖ / number button on a step to collapse or expand it · arrow keys move along the flow${dv ? ' · j / k jump between changes' : ''}</span>
      </footer>`;
    document.querySelectorAll('.pane').forEach((p) => { if (keep[p.id]) p.scrollTo(keep[p.id][0], keep[p.id][1]); });
    wire();
  }

  const snip = (side, n) => ((D.snippets && D.snippets[side] && D.snippets[side][n.flowId || curFlow().id]) || {})[n.orig || n.id];
  const code = (x) => (x ? `<pre><code>${esc(x.text)}</code></pre><div class="hint">from line ${x.from}</div>` : '');
  const nameOf = (n) => n.symbol || n.label;
  const flowLabelOf = (n) => { const f = (D.head.flows || []).find((x) => x.id === n.flowId); return f ? f.label : ''; };
  // every portal (in any flow) that continues in this flow, as nodes of the whole-application tree
  const callersOf = (flowId) => {
    const out = [];
    for (const f of D.head.flows) walk(f.root, (n) => { if (n.linksTo === flowId) out.push({ id: f.id + '::' + n.id, label: n.symbol || n.label, flow: f.label }); });
    return out;
  };
  function sidePanel(n, dispHead, dispBase) {
    if (!n) return `<p class="hint">Click a step to see what it does, the code behind it, and where the flow goes next.</p>`;
    const d = deviations().find((x) => x.path.at(-1) === n.id);
    const status = dispHead[n.id] || dispBase[n.id] || 'same';
    const after = snip('head', n), before = hasDiff ? snip('base', n) : null, same = after && before && after.text === before.text;
    const parent = n.id === viewRoot().id ? null : parentsOf(curFlow().root).get(n.id);
    const next = n.children.map((c) => `<li><a href="#" data-go="${esc(c.id)}">${c.edgeLabel ? `<i>${esc(c.edgeLabel)}</i> → ` : '→ '}<code>${esc(nameOf(c))}</code></a></li>`).join('');
    const back = st.back.at(-1), backNode = back && find(back.from), inTarget = back && (n.id === back.to || n.flowId === back.to.replace(/^flow::/, ''));
    const callers = OV && n.flowNode ? callersOf(n.id.replace(/^flow::/, '')) : [];
    return `${inTarget && backNode ? `<div class="back"><a href="#" data-back>◂ Back to <code>${esc(nameOf(backNode))}</code></a> <span class="hint">in ${esc(flowLabelOf(backNode))}</span></div>` : ''}
      <h2 class="${n.symbol ? 'mono' : ''}">${esc(nameOf(n))}</h2>
      ${n.symbol ? `<div><b>${esc(n.label)}</b></div>` : ''}
      <div class="hint">${esc(n.kind === 'group' ? n.level + ' · ' + (count(n) - 1) + ' nodes below' : n.flowNode ? 'flow' : n.kind)}${n.layer ? ' · layer: ' + esc(n.layer) : ''}${diffView() ? ' · ' + status : ''}</div>
      ${n.description ? `<div class="k">What it does</div>${esc(n.description)}` : ''}
      <div class="k">Flow</div>
      ${OV && n.children.length && n.id !== viewRoot().id ? `<div><a href="#" data-root="${esc(n.id)}">Show flow from here</a></div>` : ''}
      ${parent ? `<div>from <a href="#" data-go="${esc(parent.id)}"><code>${esc(nameOf(parent))}</code></a></div>` : '<div class="hint">this is where the flow starts</div>'}
      ${n.children.length ? `<ul class="next">${next}</ul>` : '<div class="hint">the flow ends here</div>'}
      ${n.trigger ? `<div class="k">Starts when</div>${esc(n.trigger.type)} “${esc(n.trigger.text)}”${n.touches && n.touches.length ? '<br><span class="hint">touches ' + esc(n.touches.join(', ')) + '</span>' : ''}` : ''}
      ${n.source ? `<div class="k">Where</div><code>${esc(n.source.file)}:${n.source.line}${n.source.endLine ? '–' + n.source.endLine : ''}</code>` : ''}
      ${n.kind === 'group' ? '' : `<div class="k">Tests</div>${n.testReach === true ? '<span class="ok">a test reaches this step</span>' : n.testReach === false ? '<span class="bad">no test reaches this step</span>' : 'unknown'}`}
      ${callers.length ? `<div class="k">Called from</div><ul class="next">${callers.map((c) => `<li><a href="#" data-go="${esc(c.id)}"><code>${esc(c.label)}</code></a> <span class="hint">in ${esc(c.flow)}</span></li>`).join('')}</ul>` : ''}
      ${n.linksTo ? `<div class="k">Goes to flow</div>${n.jump ? `<a href="#" data-jump="${esc(n.jump)}">Open <code>${esc(n.linksTo)}</code> ▸</a>` : `<code>${esc(n.linksTo)}</code>`}` : ''}
      ${d ? `<div class="k">Change</div>${esc(d.change)}${d.before ? `<br>before: <code>${esc(d.before.file)}:${d.before.line}</code> <code>${esc(d.before.hash.slice(0, 8))}</code>` : ''}${d.after ? `<br>after: <code>${esc(d.after.file)}:${d.after.line}</code> <code>${esc(d.after.hash.slice(0, 8))}</code>` : ''}` : ''}
      ${hasDiff && before && after && !same ? `<div class="k">Code before</div>${code(before)}<div class="k">Code after</div>${code(after)}`
        : after || before ? `<div class="k">Code</div>${code(after || before)}` : n.kind === 'group' ? '' : `<div class="k">Code</div><span class="hint">No snippet: the file or lines are not available here.</span>`}`;
  }

  // bring a node, and the steps that follow it, into view in every pane
  function reveal(id, withNext) {
    document.querySelectorAll('.pane').forEach((pane) => {
      const els = [...pane.querySelectorAll('.node')].filter((e) => e.dataset.id === id || (withNext && nextOf(id).includes(e.dataset.id)));
      if (!els.length) return;
      const rs = els.map((e) => e.getBoundingClientRect()), c = pane.getBoundingClientRect();
      const left = Math.min(...rs.map((r) => r.left)), right = Math.max(...rs.map((r) => r.right)), top = Math.min(...rs.map((r) => r.top)), bottom = Math.max(...rs.map((r) => r.bottom));
      const dx = left < c.left + 30 || right > c.right - 330 ? (left + right) / 2 - (c.left + c.width / 2) : 0;
      const dy = top < c.top + 30 || bottom > c.bottom - 20 ? (top + bottom) / 2 - (c.top + c.height / 2) : 0;
      if (dx || dy) pane.scrollTo({ left: pane.scrollLeft + dx, top: pane.scrollTop + dy, behavior: 'smooth' });
    });
  }
  const nextOf = (id) => { const n = find(id); return n && st.expanded.has(id) ? n.children.map((c) => c.id) : []; };

  // overview mode: opening a flow shows all of its steps at once, not one level at a time
  const openWhole = (id) => { const n = find(id); if (OV && n && n.kind !== 'group' && !st.expanded.has(id)) walk(n, (x) => st.expanded.add(x.id)); };
  function go(id) { // select a step and show where the flow goes from it
    openWhole(id);
    const parents = parentsOf(curFlow().root);
    for (let c = parents.get(id); c; c = parents.get(c.id)) st.expanded.add(c.id);
    st.selected = id; render(); reveal(id, true);
  }
  function toggle(id) {
    if (st.expanded.has(id)) st.expanded.delete(id); else { openWhole(id); st.expanded.add(id); }
    render(); reveal(id, true);
  }
  function focusDeviation(i) {
    const devs = deviations(); if (!devs.length) return;
    st.dev = (i + devs.length) % devs.length;
    const d = devs[st.dev], id = d.path.at(-1);
    d.path.forEach((p) => st.expanded.add(p));
    st.selected = id; render(); reveal(id, false);
    document.querySelectorAll('.pane').forEach((pane) => { const el = [...pane.querySelectorAll('.node')].find((e) => e.dataset.id === id); if (el) el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); });
  }
  function setView(v) { st.view = v; st.expanded = defaultExpanded(); st.selected = null; render(); }

  function wire() {
    const $ = (q) => document.querySelector(q);
    const sel = $('#flowSel'); if (sel) sel.onchange = () => { st.flow = +sel.value; st.expanded = defaultExpanded(); st.selected = null; st.dev = -1; render(); };
    if ($('#vMap')) { $('#vMap').onclick = () => setView('map'); $('#vDiff').onclick = () => setView('diff'); }
    if ($('#bFocus')) $('#bFocus').onclick = () => { st.expanded = defaultExpanded(); st.selected = null; render(); const d = deviations()[0]; if (d) reveal(d.path.at(-1), false); };
    if ($('#bReset')) $('#bReset').onclick = () => { st.expanded = defaultExpanded(); st.selected = null; st.back = []; render(); };
    $('#bAll').onclick = () => { st.expanded = allIds(); render(); };
    $('#bNone').onclick = () => { st.expanded = new Set([viewRoot().id]); render(); };
    if ($('#dPrev')) { $('#dPrev').onclick = () => focusDeviation(st.dev - 1); $('#dNext').onclick = () => focusDeviation(st.dev + 1); }
    document.querySelectorAll('[data-dev]').forEach((e) => { e.onclick = () => focusDeviation(+e.dataset.dev); });
    document.querySelectorAll('[data-go]').forEach((e) => { e.onclick = (ev) => { ev.preventDefault(); go(e.dataset.go); }; });
    document.querySelectorAll('[data-back]').forEach((e) => { e.onclick = (ev) => { ev.preventDefault(); goBack(); }; });
    if ($('#bBack')) $('#bBack').onclick = goBack;
    document.querySelectorAll('[data-jump]').forEach((e) => { e.onclick = (ev) => { ev.preventDefault(); followPortal(st.selected, e.dataset.jump); }; });
    document.querySelectorAll('[data-root]').forEach((e) => { e.onclick = (ev) => { ev.preventDefault(); setRoot(e.dataset.root); }; });
    if ($('#bCov')) $('#bCov').onclick = () => { st.cov = !st.cov; render(); };
    if ($('#sideClose')) $('#sideClose').onclick = () => { st.selected = null; render(); };
    if ($('#covWhole')) $('#covWhole').onclick = (ev) => { ev.preventDefault(); setRoot(null); };
    if ($('#covClose')) $('#covClose').onclick = () => { st.cov = false; render(); };
    $('#zIn').onclick = () => zoomStep(1); $('#zOut').onclick = () => zoomStep(-1); $('#zFit').onclick = (ev) => (ev.shiftKey ? zoomTo(1) : fitWidth());
    document.querySelectorAll('.pane').forEach((p) => { p.onwheel = (ev) => {   // ctrl/cmd + wheel or pinch zooms; a plain wheel scrolls
      if (!(ev.ctrlKey || ev.metaKey)) return; ev.preventDefault();
      const r = p.getBoundingClientRect(); zoomTo(st.zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1), { x: ev.clientX - r.left, y: ev.clientY - r.top });
    }; });
    if ($('#bWhole')) $('#bWhole').onclick = () => setRoot(null);
    if (OV) document.querySelectorAll('.node').forEach((e) => { e.oncontextmenu = (ev) => { ev.preventDefault(); showMenu(ev.clientX, ev.clientY, e.dataset.id); }; });
    document.querySelectorAll('.tog').forEach((e) => {
      e.onclick = (ev) => { ev.stopPropagation(); toggle(e.dataset.toggle); };
      e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); toggle(e.dataset.toggle); } };
    });
    document.querySelectorAll('.node').forEach((e) => {
      e.onclick = () => go(e.dataset.id);
      e.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(e.dataset.id); } };
    });
  }

  document.addEventListener('click', hideMenu);
  document.addEventListener('scroll', hideMenu, true);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { hideMenu(); if (st.cov) { st.cov = false; render(); } else if (st.selected) { st.selected = null; render(); } }
    if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && !ev.target.closest('input,select,textarea')) { if (ev.key === '+' || ev.key === '=') zoomStep(1); else if (ev.key === '-') zoomStep(-1); else if (ev.key === '0') zoomTo(1); }
    if (ev.target.closest && ev.target.closest('select,input')) return;
    if (ev.key === 'b' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && st.back.length) return goBack();
    if (ev.key === 'j') return focusDeviation(st.dev + 1);
    if (ev.key === 'k') return focusDeviation(st.dev - 1);
    if (!st.selected || !['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
    ev.preventDefault();
    const n = find(st.selected), parents = parentsOf(curFlow().root), parent = parents.get(st.selected);
    if (ev.key === 'ArrowRight') { if (n.children.length) { st.expanded.add(n.id); go(n.children[0].id); } }
    else if (ev.key === 'ArrowLeft') { if (parent && n.id !== viewRoot().id) go(parent.id); }
    else if (parent) { const i = parent.children.findIndex((c) => c.id === n.id), t = parent.children[i + (ev.key === 'ArrowDown' ? 1 : -1)]; if (t) go(t.id); }
  });

  if (OV) flows = [overviewFlow()];
  st.expanded = defaultExpanded();
  render();
  const first = deviations()[0];
  if (first && diffView()) setTimeout(() => { st.dev = 0; st.selected = first.path.at(-1); render(); reveal(first.path.at(-1), false); }, 0);
})();
