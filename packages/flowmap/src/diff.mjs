// Compares two flow.json documents (base and head) and produces diff.json plus a per-node status map for the renderer.
// Nodes are matched by id. A node is: added, removed, changed (own hash differs), moved (different parent, or a different
// order among the siblings both sides share), or same. "ancestor" is a render-time marker for same nodes that have a changed descendant.

const index = (root) => {
  const byId = new Map();
  (function walk(n, parent, depth) {
    byId.set(n.id, { n, parent: parent?.id ?? null, depth, order: [] });
    n.children.forEach((c) => walk(c, n, depth + 1));
  })(root, null, 0);
  for (const e of byId.values()) e.order = e.n.children.map((c) => c.id);
  return byId;
};

// order of the children of `parentId` that exist on both sides
const sharedOrder = (side, other, parentId) => (side.get(parentId)?.order ?? []).filter((id) => other.has(id) && other.get(id).parent === parentId);

export function classifyTrees(baseRoot, headRoot) {
  const base = index(baseRoot), head = index(headRoot);
  const statusBase = {}, statusHead = {};
  for (const [id, h] of head) {
    const b = base.get(id);
    if (!b) { statusHead[id] = 'added'; continue; }
    if (b.n.hash !== h.n.hash) { statusHead[id] = 'changed'; continue; }
    const parentMoved = b.parent !== h.parent;
    const orderMoved = !parentMoved && h.parent && sharedOrder(head, base, h.parent).indexOf(id) !== sharedOrder(base, head, h.parent).indexOf(id);
    statusHead[id] = parentMoved || orderMoved ? 'moved' : 'same';
  }
  for (const [id, b] of base) {
    const h = head.get(id);
    statusBase[id] = !h ? 'removed' : statusHead[id];
  }
  return { base, head, statusBase, statusHead };
}

const snapshot = (e, siblingsIndex) => e && ({ file: e.n.source.file, line: e.n.source.line, hash: e.n.hash, position: siblingsIndex });
const positionOf = (map, id) => { const e = map.get(id); const p = e.parent && map.get(e.parent); return p ? p.order.indexOf(id) : 0; };

function pathTo(map, id) {
  const path = [];
  for (let cur = id; cur; cur = map.get(cur).parent) path.unshift(cur);
  return path;
}

const zero = () => ({ added: 0, removed: 0, changed: 0, moved: 0, unchanged: 0 });
const bump = (c, status) => { c[status === 'same' ? 'unchanged' : status]++; };

function diffFlow(baseFlow, headFlow) {
  const t = classifyTrees(baseFlow.root, headFlow.root);
  const counts = zero(), deviations = [];
  // visit in head order, with removed nodes listed right after the siblings that precede them in base
  const visit = (n) => {
    const id = n.id, st = t.statusHead[id];
    bump(counts, st);
    if (st !== 'same') {
      deviations.push({
        path: pathTo(t.head, id), pathLabels: pathTo(t.head, id).map((x) => (t.head.get(x).n.symbol ?? t.head.get(x).n.label)),
        change: st, testReach: n.testReach ?? null,
        before: st === 'added' ? null : snapshot(t.base.get(id), positionOf(t.base, id)),
        after: snapshot(t.head.get(id), positionOf(t.head, id)),
      });
    }
    n.children.forEach(visit);
    // base children that no longer exist under this parent
    const baseEntry = t.base.get(id);
    if (baseEntry) for (const cid of baseEntry.order) {
      if (t.statusBase[cid] === 'removed') {
        bump(counts, 'removed');
        const c = t.base.get(cid);
        deviations.push({ path: pathTo(t.base, cid), pathLabels: pathTo(t.base, cid).map((x) => (t.base.get(x).n.symbol ?? t.base.get(x).n.label)), change: 'removed', testReach: c.n.testReach ?? null, before: snapshot(c, positionOf(t.base, cid)), after: null });
      }
    }
  };
  visit(headFlow.root);
  return { t, counts, deviations };
}

export function diffFlows(baseDoc, headDoc, { baseRef = 'base', headRef = 'head', baseSha, headSha } = {}) {
  const summary = zero(), flows = [], statuses = {};
  const bFlows = new Map(baseDoc.flows.map((f) => [f.id, f])), hFlows = new Map(headDoc.flows.map((f) => [f.id, f]));
  const wholeFlow = (flow, change) => {
    const nodes = []; (function w(n) { nodes.push(n); n.children.forEach(w); })(flow.root);
    const counts = zero(); counts[change] = nodes.length; summary[change] += nodes.length;
    const snap = { file: flow.root.source.file, line: flow.root.source.line, hash: flow.root.hash, position: 0 };
    return {
      flowId: flow.id, feature: flow.feature, status: change, counts,
      deviations: [{ path: [flow.root.id], pathLabels: [flow.root.symbol ?? flow.root.label], change, testReach: flow.root.testReach ?? null, before: change === 'added' ? null : snap, after: change === 'added' ? snap : null }],
    };
  };
  for (const [id, hf] of hFlows) {
    const bf = bFlows.get(id);
    if (!bf) { flows.push(wholeFlow(hf, 'added')); continue; }
    const { t, counts, deviations } = diffFlow(bf, hf);
    for (const k of Object.keys(summary)) summary[k] += counts[k];
    statuses[id] = { base: t.statusBase, head: t.statusHead };
    flows.push({ flowId: id, feature: hf.feature, status: deviations.length ? 'changed' : 'unchanged', counts, deviations });
  }
  for (const [id, bf] of bFlows) if (!hFlows.has(id)) flows.push(wholeFlow(bf, 'removed'));
  const rev = (ref, sha) => (sha ? { ref, sha } : { ref });
  return { diff: { schemaVersion: 1, base: rev(baseRef, baseSha), head: rev(headRef, headSha), summary, flows }, statuses };
}
