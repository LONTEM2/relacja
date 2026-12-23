import { elkLayout } from './elk.js';
const NS = 'http://www.w3.org/2000/svg';
export const FONT = "Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif";
export const THEMES = {
  kalka: { bg: '#17426F', grid: '#2A5684', card: '#F5F8F6', ink: '#10243A', muted: '#50677D', rule: '#C3D0DA', line: '#C6DDF2', label: '#F3F8FC', pkBg: '#FFE7A3', pk: '#8F5C00', fkBg: '#C9EDE3', fk: '#08614F', hot: '#FFC83D', err: '#C81E3A', view: '#DDE9F5', shadow: '#0D2C4F' },
  papier: { bg: '#E6ECEF', grid: '#D5DEE3', card: '#FFFFFF', ink: '#10243A', muted: '#50677D', rule: '#C3D0DA', line: '#33648F', label: '#173F66', pkBg: '#FFE7A3', pk: '#8F5C00', fkBg: '#C9EDE3', fk: '#08614F', hot: '#C96A00', err: '#C81E3A', view: '#EAF1F8', shadow: '#C2CDD5' },
};
const ROW = 23, PAD = 12, HEAD = 44, ICON = 40;
const cv = document.createElement('canvas').getContext('2d'); const mc = new Map();
const tw = (s, font) => { const k = font + '|' + s; let w = mc.get(k); if (w === undefined) { cv.font = `${font} ${FONT}`; w = cv.measureText(s).width; if (mc.size > 8000) mc.clear(); mc.set(k, w); } return w; };
const clip = (s, font, max) => { if (tw(s, font) <= max) return s; let a = 0, b = s.length; while (a < b) { const m = (a + b + 1) >> 1; tw(s.slice(0, m) + '…', font) <= max ? a = m : b = m - 1; } return s.slice(0, a).trimEnd() + '…'; };
const wrap = (s, font, max, lines) => { const out = []; let cur = ''; for (const w of s.split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (cur && tw(t, font) > max) { out.push(cur); cur = w; } else cur = t; } if (cur) out.push(cur); if (out.length > lines) { out[lines - 1] = out.slice(lines - 1).join(' '); out.length = lines; } return out.map(l => clip(l, font, max)); };
export const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? b : c}`;
const el = (n, at, ...ch) => { const e = document.createElementNS(NS, n); for (const k in at) if (at[k] !== undefined && at[k] !== null) e.setAttribute(k, at[k]); for (const c of ch) if (c != null) e.append(c); return e; };
const txt = (x, y, s, size, fill, more) => el('text', { x, y, 'font-size': size, fill, ...more }, s);

function measure(t, opts) {
  const cols = t.columns, showD = opts.desc;
  const nameW = Math.max(0, ...cols.map(c => tw(clip(c.name, '600 13.5px', 240), '600 13.5px')));
  const typeW = Math.max(0, ...cols.map(c => tw(clip(c.type || '', '13px', 140), '13px')));
  const flags = c => [!c.nn && !t.view && !t.dynamic ? 'null' : '', c.uq && !c.pk ? 'unique' : '', c.auto ? 'auto' : '', c.gen ? 'wyliczana' : '', c.def ? '= ' + clip(c.def, '12px', 90) : ''].filter(Boolean).join(', ');
  const flagW = Math.max(0, ...cols.map(c => tw(flags(c), '12px')));
  const descW = showD ? Math.max(0, ...cols.map(c => Math.min(230, tw(c.desc || '', '12px')))) : 0; const ys = [], hs = []; let yy = 2; for (const c of cols) { const rh = showD && c.desc ? ROW + 15 : ROW; ys.push(yy); hs.push(rh); yy += rh; }
  const xT = ICON + nameW + 14, xF = xT + typeW + (flagW ? 14 : 0), xD = Math.max(xF + flagW, ICON + descW);
  let w = Math.max(cols.length ? xD + PAD : 0, tw(t.name, '600 17px') + 100, 190); w = Math.ceil(Math.min(w, 820));
  const desc = showD && t.desc ? wrap(t.desc, '13px', w - 2 * PAD, 2) : [];
  const head = HEAD + desc.length * 17 + (desc.length ? 5 : 0);
  const notes = (t.notes || []).slice(0, 8).map(n => clip(n, '12px', w - 2 * PAD));
  const h = head + (cols.length ? yy : ROW) + 4 + (notes.length ? notes.length * 18 + 9 : 0);
  return { w, h, head, ys, hs, end: cols.length ? yy : ROW, desc, notes, xT, xF, xD, flags, descW };
}
function key(x, y, color) { return el('g', { transform: `translate(${x} ${y})`, fill: 'none', stroke: color, 'stroke-width': 1.7, 'stroke-linecap': 'round' }, el('circle', { cx: 3.4, cy: 0, r: 2.9 }), el('path', { d: 'M6.4 0H14M11.2 0V3M14 0V3.4' })); }

function drawNode(t, m, th) {
  const g = el('g', { class: 'node', 'data-id': t.id, tabindex: 0, role: 'button', 'aria-label': `${t.view ? 'Widok' : 'Tabela'} ${t.name}` });
  g.append(el('rect', { x: 4, y: 5, width: m.w, height: m.h, rx: 3, fill: th.shadow, opacity: .55 }));
  g.append(el('rect', { class: 'frame', width: m.w, height: m.h, rx: 3, fill: t.view ? th.view : th.card, stroke: th.ink, 'stroke-width': 1.2, 'stroke-dasharray': t.view ? '5 3' : null }));
  g.append(txt(PAD, 16, t.view ? '«widok»' : '«tabela»', 11.5, th.muted));
  if (t.count !== undefined) g.append(txt(m.w - PAD, 16, plural(t.count, 'wiersz', 'wiersze', 'wierszy'), 11.5, th.muted, { 'text-anchor': 'end' }));
  g.append(txt(PAD, 36, clip(t.name, '600 17px', m.w - 2 * PAD - (t.err ? 24 : 0)), 17, th.ink, { 'font-weight': 600 }));
  if (t.err) g.append(el('circle', { cx: m.w - PAD - 8, cy: 30, r: 8, fill: th.err }), txt(m.w - PAD - 8, 34.5, '!', 13, '#fff', { 'text-anchor': 'middle', 'font-weight': 700 }));
  m.desc.forEach((l, i) => g.append(txt(PAD, HEAD + 12 + i * 17, l, 13, th.muted)));
  g.append(el('path', { d: `M0 ${m.head}H${m.w}`, stroke: th.ink, 'stroke-width': 1.2 }));
  if (!t.columns.length) g.append(txt(PAD, m.head + 16, t.view ? 'kolumny pojawią się po wykonaniu' : 'brak kolumn', 12.5, th.muted));
  t.columns.forEach((c, i) => {
    const y = m.head + m.ys[i], H = m.hs[i], b = y + 16; const r = el('g', { class: 'col', 'data-col': c.name.toLowerCase() });
    const bg = c.pk ? th.pkBg : c.fk ? th.fkBg : 'transparent';
    r.append(el('rect', { class: 'cbg', x: 1, y, width: m.w - 2, height: H, fill: bg }));
    if (c.pk && c.fk) r.append(el('rect', { x: 1, y, width: ICON / 2, height: H, fill: th.fkBg }), key(3.5, y + 11, th.fk), key(21.5, y + 11, th.pk));
    else if (c.pk) r.append(key(PAD, y + 11, th.pk)); else if (c.fk) r.append(key(PAD, y + 11, th.fk));
    else r.append(el('circle', { cx: PAD + 7, cy: y + 11.5, r: 2, fill: th.muted }));
    r.append(txt(ICON, b, clip(c.name, '600 13.5px', 240), 13.5, th.ink, { 'font-weight': c.pk || c.fk ? 600 : 400, 'text-decoration': c.pk ? 'underline' : null }));
    if (c.type) r.append(txt(m.xT, b, clip(c.type, '13px', 140), 13, th.muted));
    const f = m.flags(c); if (f) r.append(txt(m.xF, b, f, 12, th.muted));
    if (H > ROW) r.append(txt(ICON, b + 15, clip(c.desc, '12px', m.w - ICON - PAD), 12, th.muted));
    r.append(el('title', {}, [`${c.name} ${c.type || ''}`.trim(), [c.pk && 'klucz główny', c.fk && 'klucz obcy', c.nn && 'NOT NULL', c.uq && 'UNIQUE', c.auto && 'numerowana automatycznie', c.def && 'domyślnie ' + c.def].filter(Boolean).join(', '), c.desc].filter(Boolean).join('\n')));
    g.append(r);
  });
  if (m.notes.length) { const y = m.head + m.end + 2; g.append(el('path', { d: `M0 ${y}H${m.w}`, stroke: th.ink, 'stroke-width': 1.2 })); m.notes.forEach((n, i) => g.append(txt(PAD, y + 17 + i * 18, n, 12, th.muted))); }
  return g;
}

function roundPath(p, r = 7) {
  p = p.filter((a, i) => !i || Math.hypot(a.x - p[i - 1].x, a.y - p[i - 1].y) > .3);
  let d = `M${p[0].x} ${p[0].y}`;
  for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1]; const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y), k = Math.min(r, l1 / 2, l2 / 2); d += `L${b.x + (a.x - b.x) / l1 * k} ${b.y + (a.y - b.y) / l1 * k}Q${b.x} ${b.y} ${b.x + (c.x - b.x) / l2 * k} ${b.y + (c.y - b.y) / l2 * k}`; }
  const z = p[p.length - 1]; return d + `L${z.x} ${z.y}`;
}

/* Trasowanie ortogonalne po ręcznym przesunięciu tabel (A* na rzadkiej siatce) */
function route(a, b, sa, sb, rects, used) {
  const G = 20, A = { x: a.x + sa * G, y: a.y }, B = { x: b.x + sb * G, y: b.y };
  const xs = new Set([A.x, B.x, (A.x + B.x) / 2]), ys = new Set([A.y, B.y]);
  for (const r of rects) { xs.add(r.x - G).add(r.x + r.w + G).add(r.x - G - 13).add(r.x + r.w + G + 13); ys.add(r.y - G).add(r.y + r.h + G); }
  const X = [...xs].sort((p, q) => p - q), Y = [...ys].sort((p, q) => p - q), W = X.length, H = Y.length;
  const hit = (x1, y1, x2, y2) => { const l = Math.min(x1, x2), r = Math.max(x1, x2), t = Math.min(y1, y2), u = Math.max(y1, y2); return rects.some(q => r > q.x - 9 && l < q.x + q.w + 9 && u > q.y - 9 && t < q.y + q.h + 9); };
  const over = (x1, y1, x2, y2) => { let c = 0; for (const s of used) { if (x1 === x2 && s.x1 === s.x2 && Math.abs(s.x1 - x1) < 5) c += Math.max(0, Math.min(Math.max(y1, y2), Math.max(s.y1, s.y2)) - Math.max(Math.min(y1, y2), Math.min(s.y1, s.y2))); else if (y1 === y2 && s.y1 === s.y2 && Math.abs(s.y1 - y1) < 5) c += Math.max(0, Math.min(Math.max(x1, x2), Math.max(s.x1, s.x2)) - Math.max(Math.min(x1, x2), Math.min(s.x1, s.x2))); } return c * 1.5; };
  const si = X.indexOf(A.x) + Y.indexOf(A.y) * W, ti = X.indexOf(B.x) + Y.indexOf(B.y) * W;
  const dist = new Map(), prev = new Map(), heap = [];
  const push = (f, s) => { heap.push([f, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return r; };
  const s0 = si * 2; dist.set(s0, 0); push(0, s0); let end = -1, guard = 0;
  while (heap.length && guard++ < 60000) {
    const [, s] = pop(), n = s >> 1, d = s & 1, x = n % W, y = (n / W) | 0, g = dist.get(s);
    if (n === ti) { end = s; break; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const nd = dx ? 0 : 1;
      if (hit(X[x], Y[y], X[nx], Y[ny])) continue;
      const nn = nx + ny * W, ns = nn * 2 + nd; let c = g + Math.abs(X[nx] - X[x]) + Math.abs(Y[ny] - Y[y]) + (nd !== d ? 45 : 0) + over(X[x], Y[y], X[nx], Y[ny]); if (nn === ti && nd) c += 45;
      if (c < (dist.get(ns) ?? 1e12)) { dist.set(ns, c); prev.set(ns, s); push(c + Math.abs(X[nx] - B.x) + Math.abs(Y[ny] - B.y), ns); }
    }
  }
  let mid;
  if (end >= 0) { mid = []; for (let s = end; s !== undefined; s = prev.get(s)) { const n = s >> 1; mid.unshift({ x: X[n % W], y: Y[(n / W) | 0] }); } }
  else { const m = (A.x + B.x) / 2; mid = [A, { x: m, y: A.y }, { x: m, y: B.y }, B]; }
  const pts = [a, ...mid, b], out = [];
  for (const p of pts) { const u = out.at(-1), v = out.at(-2); if (u && v && ((u.x === v.x && p.x === u.x) || (u.y === v.y && p.y === u.y))) out[out.length - 1] = p; else out.push(p); }
  for (let i = 1; i < out.length; i++) used.push({ x1: out[i - 1].x, y1: out[i - 1].y, x2: out[i].x, y2: out[i].y });
  return out;
}

export class Diagram {
  constructor(host, cb) {
    this.host = host; this.cb = cb; this.opts = { desc: true, theme: 'kalka' }; this.pos = {}; this.past = {}; this.pinned = false;
    this.nodes = new Map(); this.rels = []; this.edges = {}; this.v = { x: 0, y: 0, k: 1 }; this.auto = true; this.seq = 0; this.first = true;
    this.pat = 'g' + Math.random().toString(36).slice(2);
    this.svg = el('svg', { class: 'sheet', 'font-family': FONT }); this.world = el('g', { class: 'world' }); this.ge = el('g', { class: 'edges' }); this.gn = el('g', { class: 'nodes' }); this.gl = el('g', { class: 'labels' });
    this.world.append(this.ge, this.gn, this.gl); host.append(this.svg); this.bg();
    this.svg.append(this.world); this.events();
    this.ro = new ResizeObserver(() => { if (this.auto) this.fit(false); }); this.ro.observe(host);
  }
  destroy() { this.ro.disconnect(); this.svg.remove(); this.dead = true; }
  get th() { return THEMES[this.opts.theme]; }
  bg() {
    this.svg.querySelectorAll('defs,.bg').forEach(e => e.remove()); const t = this.th;
    this.patEl = el('pattern', { id: this.pat, width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, el('path', { d: 'M24 0H0V24', fill: 'none', stroke: t.grid, 'stroke-width': 1 }));
    this.svg.prepend(el('defs', {}, this.patEl), el('rect', { class: 'bg', width: '100%', height: '100%', fill: t.bg }), el('rect', { class: 'bg', width: '100%', height: '100%', fill: `url(#${this.pat})` })); this.host.style.background = t.bg;
  }
  setOpts(o) { Object.assign(this.opts, o); this.bg(); this.sig = null; for (const n of this.nodes.values()) n.sig = ''; if (this.last) this.update(this.last); }
  update(data) { // {tables, rels}
    this.last = data; const ids = new Set(data.tables.map(t => t.id));
    const gone = [...this.nodes.keys()].filter(k => !ids.has(k)), fresh = data.tables.filter(t => !this.nodes.has(t.id));
    if (gone.length === 1 && fresh.length === 1 && this.pos[gone[0]]) this.pos[fresh[0].id] = this.pos[gone[0]]; else for (const t of fresh) if (!this.pos[t.id] && this.past[t.id]) this.pos[t.id] = this.past[t.id]; // zmiana nazwy w trakcie pisania
    for (const k of gone) { this.nodes.get(k).g.remove(); this.nodes.delete(k); if (this.pos[k]) this.past[k] = this.pos[k]; delete this.pos[k]; }
    for (const t of data.tables) {
      const sig = JSON.stringify([t.name, t.desc, t.columns, t.notes, t.count, t.err, t.view], (k, v) => k === 's' || k === 'e' ? undefined : v); let n = this.nodes.get(t.id);
      if (n && n.sig === sig) { n.t = t; continue; }
      const m = measure(t, this.opts), g = drawNode(t, m, this.th);
      if (n) { g.setAttribute('class', n.g.getAttribute('class')); g.style.transform = n.g.style.transform; n.g.replaceWith(g); Object.assign(n, { t, m, g, sig }); }
      else { n = { t, m, g, sig }; this.nodes.set(t.id, n); g.classList.add('enter'); this.gn.append(g); }
    }
    this.rels = data.rels.filter(r => ids.has(r.child) && ids.has(r.parent));
    const sig = JSON.stringify([data.tables.map(t => { const m = this.nodes.get(t.id).m; return [t.id, m.w, m.h, m.head, t.columns.map(c => c.name)]; }), this.rels.map(r => [r.id, r.child, r.parent, r.childCols, r.parentCols, r.one, r.required, r.onDelete, r.use, r.bad])]);
    if (sig !== this.sig) { this.sig = sig; this.layout(); }
    this.mark();
  }
  port(r, side) { // y zakotwiczenia przy wierszu kolumny
    const n = this.nodes.get(side === 'p' ? r.parent : r.child), c = (side === 'p' ? r.parentCols : r.childCols)[0]; const i = c ? n.t.columns.findIndex(x => x.name.toLowerCase() === c.toLowerCase()) : -1;
    const y = i < 0 ? 28 : n.m.head + n.m.ys[i] + ROW / 2; const k = (side === 'p' ? r.parent : r.child) + '|' + side + i, g = this.slots.get(k); if (!g) return y;
    return Math.round((y + (g.indexOf(r) - (g.length - 1) / 2) * Math.min(11, 17 / g.length)) * 10) / 10;
  }
  slot() { // kilka relacji przy jednym kluczu dostaje osobne punkty zaczepienia
    this.slots = new Map(); for (const r of this.rels) for (const side of 'pc') { if (r.use) continue; const id = side === 'p' ? r.parent : r.child, c = (side === 'p' ? r.parentCols : r.childCols)[0], n = this.nodes.get(id); const i = c ? n.t.columns.findIndex(x => x.name.toLowerCase() === c.toLowerCase()) : -1; const k = id + '|' + side + i; (this.slots.get(k) || this.slots.set(k, []).get(k)).push(r); }
    const ord = [...this.nodes.keys()]; for (const [k, g] of this.slots) g.sort((a, b) => { const s = k.includes('|p') ? 'child' : 'parent'; return ord.indexOf(a[s]) - ord.indexOf(b[s]); });
  }
  async layout() {
    this.slot();
    const seq = ++this.seq; if (!this.nodes.size) { this.ge.replaceChildren(); this.gl.replaceChildren(); this.edges = {}; return; }
    if (this.pinned) { this.placeNew(); this.apply(); this.reroute(); return; }
    const ports = new Map(); const port = (id, y, side) => { const k = `${id}|${side}|${y}`; if (!ports.has(id)) ports.set(id, new Map()); ports.get(id).set(k, { id: k, x: side === 'E' ? this.nodes.get(id).m.w : 0, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': side === 'E' ? 'EAST' : 'WEST' } }); return k; };
    const edges = this.rels.map(r => { const self = r.child === r.parent; return { id: r.id, sources: [port(r.parent, this.port(r, 'p'), 'E')], targets: [port(r.child, this.port(r, 'c'), self ? 'E' : 'W')] }; });
    const b = this.host.getBoundingClientRect(); let res;
    try {
      res = await elkLayout({ id: 'root', layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.aspectRatio': String(Math.max(.4, Math.min(3, (b.width || 1) / (b.height || 1))).toFixed(1)), 'elk.layered.spacing.nodeNodeBetweenLayers': '66', 'elk.spacing.nodeSelfLoop': '34', 'elk.spacing.nodeNode': '40', 'elk.layered.spacing.edgeNodeBetweenLayers': '34', 'elk.spacing.edgeNode': '26', 'elk.layered.spacing.edgeEdgeBetweenLayers': '15', 'elk.spacing.edgeEdge': '15', 'elk.spacing.componentComponent': '56', 'elk.layered.considerModelOrder.strategy': 'PREFER_NODES', 'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX', 'elk.layered.thoroughness': '12', 'elk.padding': '[top=0,left=0,bottom=0,right=0]' },
        children: [...this.nodes].map(([id, n]) => ({ id, width: n.m.w, height: n.m.h, ports: [...(ports.get(id)?.values() || [])], layoutOptions: { 'elk.portConstraints': 'FIXED_POS', 'elk.spacing.nodeSelfLoop': '34' } })), edges });
    } catch (e) { console.error(e); return; }
    if (seq !== this.seq || this.dead || this.pinned) return;
    for (const c of res.children) this.pos[c.id] = { x: Math.round(c.x), y: Math.round(c.y) };
    this.edges = {}; for (const e of res.edges) { const s = e.sections?.[0]; if (s) this.edges[e.id] = [s.startPoint, ...(s.bendPoints || []), s.endPoint].map(p => ({ x: p.x, y: p.y })); }
    this.apply(); this.drawEdges(!this.first); if (this.auto) this.fit(!this.first); this.first = false; this.cb.moved?.();
  }
  placeNew() {
    const R = 40, rect = id => ({ ...this.pos[id], w: this.nodes.get(id).m.w, h: this.nodes.get(id).m.h });
    for (const [id, n] of this.nodes) {
      if (this.pos[id]) continue; const placed = [...this.nodes.keys()].filter(k => k !== id && this.pos[k]).map(rect);
      const rel = this.rels.find(r => (r.child === id && this.pos[r.parent]) || (r.parent === id && this.pos[r.child])); const o = rel && rect(rel.child === id ? rel.parent : rel.child);
      const p = o ? { x: rel.child === id ? o.x + o.w + 90 : o.x - n.m.w - 90, y: o.y } : { x: 0, y: placed.length ? Math.max(...placed.map(r => r.y + r.h)) + 50 : 0 };
      for (let g = 0; g < 200; g++) { const hit = placed.find(r => p.x < r.x + r.w + R && p.x + n.m.w + R > r.x && p.y < r.y + r.h + R && p.y + n.m.h + R > r.y); if (!hit) break; p.y = hit.y + hit.h + R + 1; }
      this.pos[id] = p;
    }
  }
  apply() { for (const [id, n] of this.nodes) { const p = this.pos[id]; if (p) n.g.style.transform = `translate(${p.x}px,${p.y}px)`; if (n.g.classList.contains('enter')) requestAnimationFrame(() => requestAnimationFrame(() => n.g.classList.remove('enter'))); } }
  reroute(only) {
    const rects = [...this.nodes].map(([id, n]) => ({ ...this.pos[id], w: n.m.w, h: n.m.h })), used = [];
    for (const r of this.rels) {
      if (only && r.child !== only && r.parent !== only) continue;
      const P = this.nodes.get(r.parent), C = this.nodes.get(r.child), p = this.pos[r.parent], c = this.pos[r.child]; if (!p || !c) continue;
      let sp = 1, sc = -1; if (r.child === r.parent) sc = 1; else if (c.x >= p.x + P.m.w + 40) { } else if (c.x + C.m.w + 40 <= p.x) { sp = -1; sc = 1; } else { const R = Math.abs(p.x + P.m.w - c.x - C.m.w), L = Math.abs(p.x - c.x); sp = sc = R <= L ? 1 : -1; }
      const a = { x: p.x + (sp > 0 ? P.m.w : 0), y: p.y + this.port(r, 'p') }, b = { x: c.x + (sc > 0 ? C.m.w : 0), y: c.y + this.port(r, 'c') };
      this.edges[r.id] = route(a, b, sp, sc, rects, used);
    }
    this.drawEdges(false);
  }
  drawEdges(fade) {
    const th = this.th; this.ge.replaceChildren(); this.gl.replaceChildren(); const boxes = [], said = new Set();
    const place = (q, s, t, off) => { const w = tw(t, '600 13px') + 2; let best; for (const [dx, dy] of [[0, -7], [0, 16], [30, -7], [30, 16], [60, -7], [60, 16]]) { const x = q.x + s * (off + dx), y = q.y + dy, b = { x1: s > 0 ? x : x - w, x2: s > 0 ? x + w : x, y1: y - 10, y2: y + 1, t }; best ||= [x, y, b]; if (!boxes.some(o => o.x1 < b.x2 && o.x2 > b.x1 && o.y1 < b.y2 && o.y2 > b.y1)) { best = [x, y, b]; break; } } boxes.push(best[2]); return { x: best[0], y: best[1] }; };
    for (const r of this.rels) {
      const p = this.edges[r.id]; if (!p || p.length < 2) continue; const a = p[0], b = p.at(-1); const sa = Math.sign(p[1].x - a.x) || 1, sb = Math.sign(p.at(-2).x - b.x) || -1;
      const col = r.bad ? th.err : th.line; const g = el('g', { class: 'edge', 'data-id': r.id, stroke: col, fill: 'none', 'stroke-width': 1.7 }); const start = { x: a.x + sa * (r.onDelete === 'CASCADE' ? 18 : 0), y: a.y };
      const d = roundPath([start, ...p.slice(1)]);
      g.append(el('path', { d, class: 'hit', stroke: 'transparent', 'stroke-width': 14 }), el('path', { d, class: 'ln', 'stroke-dasharray': r.use || r.bad ? '6 4' : null }));
      if (r.use) g.append(el('path', { class: 'ln', d: `M${a.x + sa * 9} ${a.y - 5}L${a.x} ${a.y}L${a.x + sa * 9} ${a.y + 5}` }));
      else if (r.onDelete === 'CASCADE') g.append(el('path', { class: 'dm', d: `M${a.x} ${a.y}l${sa * 9} -5.5l${sa * 9} 5.5l${-sa * 9} 5.5z`, fill: col }));
      else g.append(el('path', { class: 'ln', d: `M${a.x + sa * 10} ${a.y - 5}L${a.x + sa} ${a.y}L${a.x + sa * 10} ${a.y + 5}` }));
      const lab = (q, s, t, off) => el('text', { ...place(q, s, t, off), 'text-anchor': s > 0 ? 'start' : 'end', 'font-size': 13, 'font-weight': 600, fill: th.label, stroke: th.bg, 'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round', 'data-edge': r.id }, t);
      if (r.use) { if (!said.has(r.child)) said.add(r.child), this.gl.append(lab(b, sb, '«używa»', 6)); } else this.gl.append(lab(a, sa, r.required ? '1' : '0..1', r.onDelete === 'CASCADE' ? 20 : 12), lab(b, sb, r.one ? '0..1' : '0..*', 6));
      g.append(el('title', {}, r.use ? `Widok ${r.child} korzysta z ${r.parent}` : this.relText(r)));
      this.ge.append(g);
    }
    if (fade) for (const g of [this.ge, this.gl]) { g.style.transition = 'none'; g.style.opacity = 0; requestAnimationFrame(() => requestAnimationFrame(() => { g.style.transition = ''; g.style.opacity = ''; })); }
  }
  relText(r) { const n = id => this.nodes.get(id)?.t.name || id; return `${n(r.child)}.${r.childCols.join('+')} wskazuje na ${n(r.parent)}.${r.parentCols.join('+')}` + (r.onDelete ? `\nON DELETE ${r.onDelete}` : '') + (r.onUpdate ? `\nON UPDATE ${r.onUpdate}` : ''); }
  bounds() { let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9; for (const [id, n] of this.nodes) { const p = this.pos[id]; if (!p) continue; x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x + n.m.w); y2 = Math.max(y2, p.y + n.m.h); } for (const k in this.edges) for (const p of this.edges[k]) { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); } return x1 > x2 ? null : { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; }
  fit(anim = true) {
    this.auto = true; const b = this.bounds(), W = this.host.clientWidth, H = this.host.clientHeight; if (!b || !W || !H) return; const px = 28, pt = 60, pb = 28;
    const k = Math.max(.08, Math.min(1.1, (W - 2 * px) / b.w, (H - pt - pb) / b.h)); this.view({ k, x: (W - b.w * k) / 2 - b.x * k, y: pt + (H - pt - pb - b.h * k) / 2 - b.y * k }, anim);
  }
  view(v, anim) { this.v = v; this.world.classList.toggle('anim', !!anim); this.world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.k})`; let g = 24 * v.k; while (g < 14) g *= 4; this.patEl.setAttribute('patternTransform', `translate(${v.x} ${v.y}) scale(${g / 24})`); this.cb.zoom?.(v.k); }
  zoom(f, cx = this.host.clientWidth / 2, cy = this.host.clientHeight / 2, anim) { this.auto = false; const k = Math.max(.08, Math.min(3, this.v.k * f)), r = k / this.v.k; this.view({ k, x: cx - (cx - this.v.x) * r, y: cy - (cy - this.v.y) * r }, anim); }
  arrange() { this.pinned = false; this.auto = true; this.sig = null; this.layout(); this.cb.moved?.(); }
  reveal(id) { const n = this.nodes.get(id), p = this.pos[id]; if (!n || !p) return; const { x, y, k } = this.v, W = this.host.clientWidth, H = this.host.clientHeight; const l = p.x * k + x, t = p.y * k + y; if (l < 0 || t < 50 || l + n.m.w * k > W || t + n.m.h * k > H) { this.auto = false; this.view({ k, x: W / 2 - (p.x + n.m.w / 2) * k, y: H / 2 - (p.y + n.m.h / 2) * k }, true); } }
  select(id) { this.sel = id; this.mark(); }
  mark(hoverNode, hoverEdge) {
    if (hoverNode !== undefined) this.hn = hoverNode; if (hoverEdge !== undefined) this.he = hoverEdge; const act = this.rels.filter(r => r.id === this.he || (this.hn && (r.child === this.hn || r.parent === this.hn))); const on = new Set(act.map(r => r.id)), cols = new Set(); const near = new Set([this.hn]);
    for (const r of act) { near.add(r.child).add(r.parent); r.childCols.forEach(c => cols.add(r.child + '|' + c.toLowerCase())); r.parentCols.forEach(c => cols.add(r.parent + '|' + c.toLowerCase())); }
    const dim = !!(this.hn || this.he) && this.rels.length > 0; this.svg.style.setProperty('--hot', this.th.hot);
    for (const [id, n] of this.nodes) { n.g.classList.toggle('sel', id === this.sel); n.g.classList.toggle('dim', dim && !near.has(id)); n.g.querySelectorAll('.col').forEach(c => c.classList.toggle('hot', cols.has(id + '|' + c.dataset.col))); }
    this.ge.querySelectorAll('.edge').forEach(g => { g.classList.toggle('hot', on.has(g.dataset.id)); g.classList.toggle('dim', dim && !on.has(g.dataset.id)); }); this.gl.querySelectorAll('text').forEach(t => t.classList.toggle('dim', dim && !on.has(t.dataset.edge)));
  }
  events() {
    const s = this.svg; let drag = null;
    s.addEventListener('wheel', e => { e.preventDefault(); const r = s.getBoundingClientRect(); this.zoom(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0014)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    s.addEventListener('pointerdown', e => { if (e.button > 1) return; const g = e.target.closest?.('.node'); const id = e.button === 0 && g?.dataset.id; drag = { id, x: e.clientX, y: e.clientY, v: { ...this.v }, p: id && { ...this.pos[id] }, moved: false }; s.setPointerCapture(e.pointerId); });
    s.addEventListener('pointermove', e => {
      if (!drag) { const n = e.target.closest?.('.node')?.dataset.id || null, ed = e.target.closest?.('.edge')?.dataset.id || null; if (n !== (this.hn || null) || ed !== (this.he || null)) this.mark(n, ed); return; }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true; s.classList.add('dragging');
      if (drag.id && this.pos[drag.id] && drag.p) { this.pinned = true; this.auto = false; this.pos[drag.id] = { x: Math.round(drag.p.x + dx / this.v.k), y: Math.round(drag.p.y + dy / this.v.k) }; const n = this.nodes.get(drag.id); if (!n) return; n.g.classList.add('drag'); this.gn.append(n.g); this.apply(); cancelAnimationFrame(this.rf); this.rf = requestAnimationFrame(() => this.reroute(drag?.id)); }
      else { this.auto = false; this.view({ k: drag.v.k, x: drag.v.x + dx, y: drag.v.y + dy }); }
    });
    const up = () => { if (!drag) return; const d = drag; drag = null; s.classList.remove('dragging'); if (d.id) { this.nodes.get(d.id)?.g.classList.remove('drag'); if (d.moved) { cancelAnimationFrame(this.rf); this.reroute(); this.cb.moved?.(); } else this.cb.pick?.(this.nodes.get(d.id)?.t); } };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up); s.addEventListener('pointerleave', () => { if (!drag) this.mark(null, null); });
    s.addEventListener('keydown', e => { const g = e.target.closest?.('.node'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.cb.pick?.(this.nodes.get(g.dataset.id)?.t); } });
  }
  toSvg() {
    const b = this.bounds(); if (!b) return null; const m = 40, th = this.th, W = Math.ceil(b.w + 2 * m), H = Math.ceil(b.h + 2 * m); const o = el('svg', { xmlns: NS, width: W, height: H, viewBox: `${b.x - m} ${b.y - m} ${W} ${H}`, 'font-family': FONT });
    o.append(el('rect', { x: b.x - m, y: b.y - m, width: W, height: H, fill: th.bg }), this.ge.cloneNode(true)); for (const [id, n] of this.nodes) { const c = n.g.cloneNode(true); c.removeAttribute('style'); c.removeAttribute('tabindex'); c.setAttribute('transform', `translate(${this.pos[id].x} ${this.pos[id].y})`); o.append(c); } o.append(this.gl.cloneNode(true));
    o.querySelectorAll('.hit').forEach(e => e.remove()); o.querySelectorAll('[class],[style]').forEach(e => { e.removeAttribute('class'); e.removeAttribute('style'); });
    return { text: new XMLSerializer().serializeToString(o), w: W, h: H };
  }
  async toPng() { const s = this.toSvg(); if (!s) return null; const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.text); await im.decode(); const k = Math.min(2, 12000 / Math.max(s.w, s.h)); const c = document.createElement('canvas'); c.width = s.w * k; c.height = s.h * k; const x = c.getContext('2d'); x.scale(k, k); x.drawImage(im, 0, 0); return c.toDataURL('image/png').split(',')[1]; }
}
